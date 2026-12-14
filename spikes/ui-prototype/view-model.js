/* Pure view-model helpers for findings list (categorization, merging, sorting)
 * and options formatting / partitioning.
 * Usable both in the browser via <script src="view-model.js"> (including file://)
 * and in Node via require('./view-model.js').
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.TruthViewModel = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const CATEGORY_ORDER = {
    contradiction: 0,
    check_failed: 1,
    unknown: 2,
    below_threshold: 3,
    no_contradiction_found: 4
  };

  function formatIsoShortDate(iso, includeYear) {
    if (!iso || typeof iso !== "string") return "—";
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!m) return iso;
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    if (month < 0 || month > 11) return iso;
    const base = MONTHS[month] + " " + day;
    return includeYear ? base + ", " + year : base;
  }

  function formatSourceLabel(source) {
    if (source === "status_report") return "Status report";
    if (source === "tracker") return "Tracker";
    return String(source || "Unknown source");
  }

  function getFindingCategory(finding, minMissDays) {
    const threshold = Number.isSafeInteger(minMissDays) && minMissDays >= 1 ? minMissDays : 1;
    if (!finding) return "unknown";
    if (
      finding.status === "check_failed" ||
      (finding.status === "checked" && finding.checker && finding.checker.accepted !== true)
    ) {
      return "check_failed";
    }
    if (finding.status === "unknown" || finding.kind === "unknown") {
      return "unknown";
    }
    if (finding.kind === "below_threshold") {
      return "below_threshold";
    }
    if (finding.kind === "no_contradiction_found") {
      return "no_contradiction_found";
    }
    if (typeof finding.misses_by_days === "number" && finding.misses_by_days < threshold) {
      return "below_threshold";
    }
    return "contradiction";
  }

  function isFindingEnabledByChecks(finding, checks) {
    if (!checks) return true;
    const checkKind = finding.check_kind || finding.kind;
    if (checkKind === "date_contradiction" && checks.date_contradiction === false) return false;
    if (checkKind === "cross_team" && checks.cross_team === false) return false;
    if (checkKind === "deadline_claim" && checks.deadline_claim === false) return false;
    return true;
  }

  function mergeKeyForFinding(finding, category) {
    const s = finding.subject || {};
    return JSON.stringify([
      s.item || finding.id || "",
      s.committed_date || "",
      s.consumer || "",
      category,
      finding.misses_by_days == null ? null : finding.misses_by_days,
      finding.earliest_possible || ""
    ]);
  }

  function prepareFindings(findings, checks) {
    const list = Array.isArray(findings) ? findings : [];
    const minMiss =
      checks && Number.isSafeInteger(checks.min_miss_days) && checks.min_miss_days >= 1
        ? checks.min_miss_days
        : 1;

    const groups = new Map();
    for (let i = 0; i < list.length; i += 1) {
      const f = list[i];
      if (!isFindingEnabledByChecks(f, checks)) continue;
      const category = getFindingCategory(f, minMiss);
      const key = mergeKeyForFinding(f, category);
      if (!groups.has(key)) {
        groups.set(key, { category: category, members: [f] });
      } else {
        groups.get(key).members.push(f);
      }
    }

    const merged = [];
    groups.forEach(function (group) {
      const members = group.members;
      let primary = members[0];
      for (let i = 1; i < members.length; i += 1) {
        if (
          (!Array.isArray(primary.chain) || primary.chain.length === 0) &&
          Array.isArray(members[i].chain) &&
          members[i].chain.length > 0
        ) {
          primary = members[i];
        }
      }

      const rawSources = [];
      const sourceLabels = [];
      const mergedIds = [];
      for (let i = 0; i < members.length; i += 1) {
        const m = members[i];
        mergedIds.push(m.id);
        const rawSrc = (m.subject && m.subject.source) || "";
        if (rawSrc && rawSources.indexOf(rawSrc) === -1) {
          rawSources.push(rawSrc);
        }
        const label = formatSourceLabel(rawSrc);
        if (sourceLabels.indexOf(label) === -1) {
          sourceLabels.push(label);
        }
      }

      merged.push(
        Object.assign({}, primary, {
          subject: primary.subject || {},
          category: group.category,
          sources: sourceLabels,
          rawSources: rawSources,
          mergedIds: mergedIds,
          mergedFindings: members.slice()
        })
      );
    });

    merged.sort(function (a, b) {
      const rankDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
      if (rankDiff !== 0) return rankDiff;
      if (a.category === "contradiction" || a.category === "below_threshold") {
        const missDiff = (Number(b.misses_by_days) || 0) - (Number(a.misses_by_days) || 0);
        if (missDiff !== 0) return missDiff;
      }
      const itemA = String((a.subject && a.subject.item) || "");
      const itemB = String((b.subject && b.subject.item) || "");
      const itemCmp = itemA.localeCompare(itemB);
      if (itemCmp !== 0) return itemCmp;
      return String(a.id || "").localeCompare(String(b.id || ""));
    });

    return merged;
  }

  function isDependencyRemovalOption(opt) {
    const kind = String((opt && opt.kind) || "").toLowerCase();
    return kind === "remove_dependency" || kind === "dependency_removal" || kind === "decouple";
  }

  function formatOptionEffect(opt, dateFormatter) {
    const fmt = typeof dateFormatter === "function" ? dateFormatter : formatIsoShortDate;
    const eff = opt && opt.effect;
    if (eff && typeof eff === "object") {
      const hasDate = typeof eff.new_earliest === "string" && eff.new_earliest.trim().length > 0;
      const hasMeets = typeof eff.meets_commitment === "boolean";
      if (hasDate) {
        const dateStr = fmt(eff.new_earliest);
        if (String((opt && opt.kind) || "").toLowerCase() === "move_date") {
          return "New committed date: " + dateStr + " — achievable; the original date is given up";
        }
        if (hasMeets) {
          return (
            "New earliest: " +
            dateStr +
            (eff.meets_commitment ? " — meets the commitment" : " — still misses the commitment")
          );
        }
        return "New earliest: " + dateStr;
      }
      if (hasMeets) {
        return eff.meets_commitment ? "Meets the commitment" : "Still misses the commitment";
      }
    }
    return "Re-run the check to see the new earliest date";
  }

  function partitionOptions(options) {
    const decideNow = [];
    const replan = [];
    const rawDecide = Array.isArray(options && options.decide_now) ? options.decide_now : [];
    const rawReplan = Array.isArray(options && options.replan) ? options.replan : [];
    const seenReplan = new Set();

    function pushReplan(opt) {
      const sig = JSON.stringify([opt.kind || "", opt.text || "", opt.date || "", opt.item || "", opt.source || ""]);
      if (seenReplan.has(sig)) return;
      seenReplan.add(sig);
      replan.push(opt);
    }

    for (let i = 0; i < rawReplan.length; i += 1) {
      pushReplan(rawReplan[i]);
    }
    for (let i = 0; i < rawDecide.length; i += 1) {
      const opt = rawDecide[i];
      if (isDependencyRemovalOption(opt)) {
        pushReplan(opt);
      } else {
        decideNow.push(opt);
      }
    }

    return {
      decide_now: decideNow,
      replan: replan
    };
  }


  /* ------------------------------------------------------------------
   * Check registry / pipeline helpers (contract: docs/design/check-registry.md)
   * Everything below renders purely from report data: no check ids are hard-coded.
   * ------------------------------------------------------------------ */

  const TRUST_TIERS = {
    core_verified: {
      key: "core_verified",
      icon: "✓",
      short: "Core verified",
      label: "Re-checked by independent checker",
      sentence:
        "A core proof kind: the independent checker re-reads your raw files and re-checks every step, so you can rely on a “Cannot be true” from this check."
    },
    extension_verified: {
      key: "extension_verified",
      icon: "◐",
      short: "Extension verified",
      label: "Checked by an extension verifier (not core-reviewed)",
      sentence:
        "Its proof is checked by a verifier that was added later and has not been reviewed by the core team, so treat it as a strong hint and ask for a review."
    },
    signal: {
      key: "signal",
      icon: "◇",
      short: "Warning",
      label: "Warning: worth a look, not a proof",
      sentence: "This check gives no proof. It points at something worth a look and is never counted as “Cannot be true”."
    }
  };

  const LEAN_LABELS = {
    planned: "Planned — not yet built",
    in_progress: "In progress",
    proven: "Proven in Lean",
    verified: "Verified in Lean",
    failed: "Lean proof failed",
    unknown: "Unknown — the report gives no proof status"
  };
  const LEAN_SHORT = {
    planned: "Lean: planned",
    in_progress: "Lean: in progress",
    proven: "Lean: proven",
    verified: "Lean: verified",
    failed: "Lean: failed",
    unknown: "Lean: unknown"
  };

  /* Only these report values are trusted; anything else shows as unknown. */
  function normalizeLean(status) {
    return typeof status === "string" && Object.prototype.hasOwnProperty.call(LEAN_SHORT, status) && status !== "unknown"
      ? status
      : "unknown";
  }

  function leanShortLabel(status) {
    return LEAN_SHORT[normalizeLean(status)];
  }

  const NODE_TYPE_LABELS = {
    source: "Source",
    rule: "Team rule",
    check: "Check",
    certificate_kind: "Certificate kind",
    verifier: "Independent checker",
    result: "Result"
  };

  const PIPELINE_COLUMNS = [
    { key: "source", title: "Sources", hint: "Files the tool reads", types: ["source"] },
    { key: "rule", title: "Rules", hint: "Your team rules", types: ["rule"] },
    { key: "check", title: "Checks", hint: "Look for problems", types: ["check"] },
    { key: "certificate_kind", title: "Certificate kinds", hint: "What counts as proof", types: ["certificate_kind"] },
    { key: "verifier", title: "Independent checker", hint: "Re-checks every proof", types: ["verifier"] },
    { key: "result", title: "Results", hint: "What you see", types: ["result"] }
  ];

  const RESULT_DEFS = [
    { category: "contradiction", fallback: "Cannot be true", blurb: "Proven by a certificate that the independent checker accepted." },
    { category: "check_failed", fallback: "Could not be verified", blurb: "A check ran, but its result was rejected or could not be completed. Nothing is claimed." },
    { category: "unknown", fallback: "Unknown", blurb: "Facts are missing, so the tool cannot say either way." },
    { category: "below_threshold", fallback: "Below threshold", blurb: "A real but small miss, below your “highlight misses of at least” setting." },
    { category: "no_contradiction_found", fallback: "No contradiction found", blurb: "Your own numbers do not rule the date out. This is not a guarantee." },
    { category: "signal", fallback: "Warnings", blurb: "Worth a look, not proofs. Never counted as contradictions." }
  ];

  const STAT_LABELS = {
    items: "items",
    claims: "claims",
    findings: "findings",
    contradictions: "cannot be true",
    check_failed: "could not be verified",
    below_threshold: "below threshold",
    signals: "warnings",
    affected_edges: "links affected",
    findings_using: "findings using it",
    accepted: "accepted",
    rejected: "rejected",
    count: "in this run"
  };

  const STAT_SINGULAR = {
    findings: "finding",
    signals: "warning",
    items: "item",
    claims: "claim",
    affected_edges: "link affected",
    findings_using: "finding using it"
  };

  const STAT_PRIORITY = [
    "contradictions", "check_failed", "signals", "findings", "affected_edges", "findings_using",
    "accepted", "rejected", "items", "claims", "below_threshold"
  ];

  const EXTENSION_ID_RE = /^[a-z][a-z0-9_]*$/;

  function isObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function trustTierMeta(tier) {
    return (
      TRUST_TIERS[tier] || {
        key: "unknown",
        icon: "?",
        short: "Not stated",
        label: "Trust tier not stated",
        sentence: "The report does not say how far this result can be trusted."
      }
    );
  }

  function leanLabel(status) {
    return LEAN_LABELS[normalizeLean(status)];
  }

  function nodeTypeLabel(type) {
    return NODE_TYPE_LABELS[type] || String(type || "Node");
  }

  function getPipeline(report) {
    const p = report && report.pipeline;
    if (isObject(p) && Array.isArray(p.nodes) && p.nodes.length > 0) {
      return { nodes: p.nodes.filter(isObject), edges: Array.isArray(p.edges) ? p.edges.filter(isObject) : [] };
    }
    return null;
  }

  function getSignals(report) {
    return report && Array.isArray(report.signals) ? report.signals.filter(isObject) : [];
  }

  function checkIdFromNodeId(nodeId) {
    const text = String(nodeId == null ? "" : nodeId);
    return text.indexOf("check.") === 0 ? text.slice("check.".length) : text;
  }

  function ruleIdFromNode(node) {
    if (!node) return "";
    const id = String(node.id || "");
    if (id.indexOf("rule.") === 0) return id.slice("rule.".length);
    const key = node.config && node.config.key;
    const m = /^rules\[(.+)\]$/.exec(String(key || ""));
    return m ? m[1] : id;
  }

  function findNode(pipeline, nodeId) {
    if (!pipeline) return null;
    return pipeline.nodes.find(function (n) { return n.id === nodeId; }) || null;
  }

  function checkNodeById(pipeline, checkId) {
    if (!pipeline || !checkId) return null;
    return (
      pipeline.nodes.find(function (n) {
        return n.type === "check" && checkIdFromNodeId(n.id) === checkId;
      }) || null
    );
  }

  /* Which check(s) produced a finding card. Merged cards can carry several. */
  function getFindingCheckIds(finding) {
    const out = [];
    const members = finding && Array.isArray(finding.mergedFindings) && finding.mergedFindings.length
      ? finding.mergedFindings
      : [finding];
    members.forEach(function (m) {
      if (m && m.check_id && out.indexOf(m.check_id) === -1) out.push(m.check_id);
    });
    return out;
  }

  function filterByCheck(list, checkId) {
    if (!checkId || checkId === "all") return list.slice();
    return list.filter(function (item) {
      if (item && item.check_id === checkId) return true;
      return getFindingCheckIds(item).indexOf(checkId) !== -1;
    });
  }

  function emptyCounts() {
    return {
      contradiction: 0, check_failed: 0, unknown: 0, below_threshold: 0,
      no_contradiction_found: 0, signals: 0, findings: 0
    };
  }

  /* Per-check result counts. `prepared` are the merged cards from prepareFindings. */
  function computeCheckCounts(prepared, signals) {
    const out = {};
    function slot(id) {
      if (!out[id]) out[id] = emptyCounts();
      return out[id];
    }
    (Array.isArray(prepared) ? prepared : []).forEach(function (f) {
      getFindingCheckIds(f).forEach(function (id) {
        const c = slot(id);
        c.findings += 1;
        if (c[f.category] != null) c[f.category] += 1;
      });
    });
    (Array.isArray(signals) ? signals : []).forEach(function (sig) {
      if (!sig.check_id) return;
      const c = slot(sig.check_id);
      c.signals += 1;
    });
    return out;
  }

  function summaryTiles(prepared, signals, labels) {
    const l = labels || {};
    const counts = { contradiction: 0, check_failed: 0, unknown: 0, below_threshold: 0, no_contradiction_found: 0 };
    (Array.isArray(prepared) ? prepared : []).forEach(function (f) {
      if (counts[f.category] != null) counts[f.category] += 1;
    });
    const signalCount = Array.isArray(signals) ? signals.length : 0;
    return {
      counts: counts,
      signals: signalCount,
      tiles: [
        { key: "contradiction", tone: "contra", count: counts.contradiction, label: l.contradiction || "Cannot be true" },
        { key: "check_failed", tone: "failed", count: counts.check_failed, label: l.check_failed || "Could not be verified" },
        { key: "unknown", tone: "unknown", count: counts.unknown, label: l.unknown || "Unknown" },
        { key: "signals", tone: "signal", count: signalCount, label: "Warnings (not proofs)" },
        { key: "no_contradiction_found", tone: "ok", count: counts.no_contradiction_found, label: l.no_contradiction_found || "No contradiction found" }
      ]
    };
  }

  function topContradictions(prepared, limit) {
    const n = Number.isSafeInteger(limit) && limit > 0 ? limit : 3;
    return (Array.isArray(prepared) ? prepared : [])
      .filter(function (f) { return f.category === "contradiction"; })
      .slice(0, n);
  }

  /* Failed and disabled nodes, each with a reason a PM can read. */
  function pipelineHealth(pipeline) {
    if (!pipeline) {
      return { available: false, total: 0, ok: 0, failed: [], disabled: [] };
    }
    const failed = [];
    const disabled = [];
    let ok = 0;
    pipeline.nodes.forEach(function (n) {
      if (n.status === "failed") {
        failed.push({
          id: n.id,
          title: n.title || n.id,
          type: n.type,
          reason: n.error ? String(n.error) : "The engine reported a failure but gave no error text."
        });
      } else if (n.status === "disabled") {
        const key = n.config && n.config.key;
        disabled.push({
          id: n.id,
          title: n.title || n.id,
          type: n.type,
          reason: key ? "Switched off in config (" + key + ")." : "Switched off in config."
        });
      } else {
        ok += 1;
      }
    });
    return { available: true, total: pipeline.nodes.length, ok: ok, failed: failed, disabled: disabled };
  }

  function shortSha(sha, length) {
    const text = String(sha || "");
    if (!text) return "—";
    const n = Number.isSafeInteger(length) && length > 0 ? length : 8;
    return text.length > n ? text.slice(0, n) : text;
  }

  function formatGeneratedAt(iso) {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(String(iso || "").trim());
    if (!m) return iso ? String(iso) : "—";
    const zone = m[3] === "Z" ? " UTC" : m[3] ? " " + m[3] : "";
    return m[1] + " " + m[2] + zone;
  }

  function summarizeInputs(report) {
    const meta = (report && report.meta) || {};
    const files = (Array.isArray(meta.inputs) ? meta.inputs : []).map(function (inp) {
      return { path: String(inp.path || ""), sha256: String(inp.sha256 || ""), shaShort: shortSha(inp.sha256, 8) };
    });
    const pipeline = getPipeline(report);
    const counts = [];
    if (pipeline) {
      pipeline.nodes.forEach(function (n) {
        if (n.type !== "source" || !isObject(n.stats)) return;
        Object.keys(n.stats).forEach(function (k) {
          if (typeof n.stats[k] === "number") {
            counts.push({ label: (n.title || n.id) + " — " + (STAT_LABELS[k] || k.replace(/_/g, " ")), value: n.stats[k] });
          }
        });
      });
    }
    if (!counts.length) {
      const cov = (report && report.coverage) || {};
      if (cov.items != null) counts.push({ label: "Items in tracker export", value: cov.items });
      if (cov.with_dates != null) counts.push({ label: "Items with dates", value: cov.with_dates });
      if (cov.with_dependencies != null) counts.push({ label: "Items with dependencies", value: cov.with_dependencies });
    }
    return {
      files: files,
      counts: counts,
      generatedAt: formatGeneratedAt(meta.generated_at),
      today: meta.today || ""
    };
  }

  function trustLadder(report) {
    const meta = (report && report.meta) || {};
    const pipeline = getPipeline(report);
    const kinds = pipeline
      ? pipeline.nodes
          .filter(function (n) { return n.type === "certificate_kind"; })
          .map(function (n) { return { id: n.id, title: n.title || n.id, lean: n.lean || "planned", core: n.core !== false }; })
      : [];
    let overall = meta.lean && meta.lean.status ? normalizeLean(meta.lean.status) : "";
    if (!overall && kinds.length) {
      if (kinds.length && kinds.every(function (k) { return k.lean === "proven"; })) overall = "proven";
      else if (kinds.some(function (k) { return k.lean === "in_progress" || k.lean === "proven"; })) overall = "in_progress";
      else overall = "planned";
    }
    if (!overall) overall = "unknown";
    return {
      steps: [
        { level: 1, title: "Found by the tool", status: "active" },
        { level: 2, title: "Re-checked by an independent checker", status: "active" },
        { level: 3, title: "Checker's core rule proven in Lean", status: overall, statusLabel: leanLabel(overall) }
      ],
      lean: overall,
      leanLabel: leanLabel(overall),
      kinds: kinds
    };
  }

  /* ---- Pipeline layout ---- */

  function filterPipelineNodes(nodes, filter) {
    const f = filter || {};
    const query = String(f.query || "").trim().toLowerCase();
    return (Array.isArray(nodes) ? nodes : []).filter(function (n) {
      if (f.view === "attention" && n.status !== "failed" && n.status !== "disabled") return false;
      if (f.view === "extensions" && n.added_by !== "extension") return false;
      if (f.type && f.type !== "all" && n.type !== f.type) return false;
      if (query) {
        const hay = [n.id, n.title, n.plain_english, n.question, n.config && n.config.key]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (hay.indexOf(query) === -1) return false;
      }
      return true;
    });
  }

  function resultNodes(counts, labels) {
    const l = labels || {};
    return RESULT_DEFS.map(function (def) {
      const n = def.category === "signal" ? counts.signals : counts.byCategory[def.category] || 0;
      const title = def.category === "signal" ? def.fallback : l[def.category] || def.fallback;
      return {
        id: "result." + def.category,
        type: "result",
        category: def.category,
        title: title,
        plain_english: def.blurb,
        status: "ok",
        stats: { count: n },
        virtual: true
      };
    });
  }

  /* Build columns + edges for the diagram. Real nodes come from `pipeline`;
   * the Results column is derived from the findings so it always matches the Findings tab. */
  function layoutPipeline(pipeline, options) {
    const opts = options || {};
    if (!pipeline) return { available: false, columns: [], edges: [], nodeIds: [] };
    const perCheck = opts.checkCounts || {};
    const totals = { byCategory: {}, signals: 0 };
    Object.keys(perCheck).forEach(function (id) {
      ["contradiction", "check_failed", "unknown", "below_threshold", "no_contradiction_found"].forEach(function (cat) {
        totals.byCategory[cat] = (totals.byCategory[cat] || 0) + perCheck[id][cat];
      });
      totals.signals += perCheck[id].signals;
    });
    // Findings with no check_id (older engines) still need to be counted.
    if (opts.categoryTotals) {
      totals.byCategory = Object.assign({}, opts.categoryTotals);
      if (typeof opts.signalTotal === "number") totals.signals = opts.signalTotal;
    }

    const verifierNodes = pipeline.nodes.filter(function (n) { return n.type === "verifier"; });
    const results = resultNodes(totals, opts.labels).filter(function (r) {
      return r.stats.count > 0 || r.category === "contradiction" || r.category === "no_contradiction_found";
    });

    const allNodes = pipeline.nodes.concat(results);
    const visible = filterPipelineNodes(allNodes, opts.filter);
    const visibleIds = {};
    visible.forEach(function (n) { visibleIds[n.id] = true; });

    const edges = pipeline.edges.map(function (e) { return { from: e.from, to: e.to, virtual: false }; });
    results.forEach(function (r) {
      if (r.stats.count === 0) return;
      const cat = r.category;
      if (cat === "signal" || cat === "unknown") {
        pipeline.nodes.forEach(function (n) {
          if (n.type !== "check") return;
          const c = perCheck[checkIdFromNodeId(n.id)];
          if (c && (cat === "signal" ? c.signals : c.unknown) > 0) edges.push({ from: n.id, to: r.id, virtual: true });
        });
      } else if (verifierNodes.length) {
        verifierNodes.forEach(function (v) { edges.push({ from: v.id, to: r.id, virtual: true }); });
      } else {
        pipeline.nodes.forEach(function (n) {
          if (n.type !== "check") return;
          const c = perCheck[checkIdFromNodeId(n.id)];
          if (c && c[cat] > 0) edges.push({ from: n.id, to: r.id, virtual: true });
        });
      }
    });

    const columns = PIPELINE_COLUMNS.map(function (col) {
      const colNodes = visible.filter(function (n) { return col.types.indexOf(n.type) !== -1; });
      if (col.key === "check") {
        // Core checks first, then extensions; otherwise keep report order.
        colNodes.sort(function (a, b) {
          return (a.added_by === "extension" ? 1 : 0) - (b.added_by === "extension" ? 1 : 0);
        });
      }
      return { key: col.key, title: col.title, hint: col.hint, nodes: colNodes };
    });

    const known = {};
    columns.forEach(function (c) { c.nodes.forEach(function (n) { known[n.id] = true; }); });
    // Nodes of an unexpected type still show up, in a trailing column, so nothing is hidden silently.
    const stray = visible.filter(function (n) { return !known[n.id]; });
    if (stray.length) columns.push({ key: "other", title: "Other", hint: "Not part of the standard flow", nodes: stray });

    return {
      available: true,
      columns: columns,
      edges: edges.filter(function (e) { return visibleIds[e.from] && visibleIds[e.to]; }),
      nodeIds: visible.map(function (n) { return n.id; })
    };
  }

  /* Nodes upstream and downstream of one node, for highlighting its path. */
  function relatedNodeIds(edges, nodeId) {
    const list = Array.isArray(edges) ? edges : [];
    const out = {};
    function walk(start, dirFrom, dirTo) {
      const seen = {};
      const queue = [start];
      while (queue.length) {
        const cur = queue.shift();
        list.forEach(function (e) {
          if (e[dirFrom] === cur && !seen[e[dirTo]]) {
            seen[e[dirTo]] = true;
            out[e[dirTo]] = true;
            queue.push(e[dirTo]);
          }
        });
      }
    }
    walk(nodeId, "from", "to");
    walk(nodeId, "to", "from");
    return Object.keys(out);
  }

  function directEdges(edges, nodeId) {
    const list = Array.isArray(edges) ? edges : [];
    return {
      incoming: list.filter(function (e) { return e.to === nodeId; }).map(function (e) { return e.from; }),
      outgoing: list.filter(function (e) { return e.from === nodeId; }).map(function (e) { return e.to; })
    };
  }

  /* Stats for a node. `compact` drops zero values (cards stay short) but never returns nothing. */
  function nodeKeyStats(node, limit, compact) {
    const stats = node && isObject(node.stats) ? node.stats : {};
    const keys = Object.keys(stats).filter(function (k) {
      return stats[k] !== null && stats[k] !== undefined && typeof stats[k] !== "object";
    });
    keys.sort(function (a, b) {
      const ia = STAT_PRIORITY.indexOf(a);
      const ib = STAT_PRIORITY.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    const all = keys.map(function (k) {
      const plural = STAT_LABELS[k] || k.replace(/_/g, " ");
      return { key: k, label: stats[k] === 1 && STAT_SINGULAR[k] ? STAT_SINGULAR[k] : plural, value: stats[k] };
    });
    let picked = all;
    if (compact) {
      picked = all.filter(function (s) { return s.value !== 0; });
      if (!picked.length && all.length) {
        picked = [all.find(function (s) { return s.key === "findings"; }) || all[0]];
      }
    }
    return Number.isSafeInteger(limit) && limit > 0 ? picked.slice(0, limit) : picked;
  }

  /* Trust tier shown on a node card (null when the node type carries no tier). */
  function nodeTrustTier(node) {
    if (!node) return null;
    if (node.type === "check") return node.trust || (node.emits === "signal" ? "signal" : null);
    if (node.type === "certificate_kind") return node.core === false ? "extension_verified" : "core_verified";
    return null;
  }

  function nodeStatusMeta(status) {
    if (status === "failed") return { key: "failed", icon: "✕", label: "Failed" };
    if (status === "disabled") return { key: "disabled", icon: "⏸", label: "Switched off" };
    return { key: "ok", icon: "●", label: "Working" };
  }

  /* Findings and signals a node produced or took part in (for click-through). */
  function findingsForNode(node, prepared, signals) {
    const list = Array.isArray(prepared) ? prepared : [];
    const sigs = Array.isArray(signals) ? signals : [];
    if (!node) return { findings: [], signals: [] };
    if (node.type === "check") {
      const id = checkIdFromNodeId(node.id);
      return { findings: filterByCheck(list, id), signals: filterByCheck(sigs, id) };
    }
    if (node.type === "rule") {
      const ruleId = ruleIdFromNode(node);
      return {
        findings: list.filter(function (f) {
          const members = f.mergedFindings && f.mergedFindings.length ? f.mergedFindings : [f];
          return members.some(function (m) {
            const inChain = (m.chain || []).some(function (st) { return stepUsesRule(st, ruleId, m); });
            const steps = m.certificate && Array.isArray(m.certificate.steps) ? m.certificate.steps : [];
            return inChain || steps.some(function (st) { return st.kind === "rule" && st.rule === ruleId; });
          });
        }),
        signals: []
      };
    }
    if (node.type === "result") {
      if (node.category === "signal") return { findings: [], signals: sigs.slice() };
      return { findings: list.filter(function (f) { return f.category === node.category; }), signals: [] };
    }
    return { findings: [], signals: [] };
  }

  /* Which rule a "Team rule" chain step comes from. Order: step.rule_id, then the matching
   * certificate.steps[].rule, then (old reports only) the rule id named in `detail`, then `item`. */
  function ruleIdForStep(step, finding, knownRuleIds) {
    if (!step || step.fact_type !== "rule") return "";
    if (step.rule_id) return String(step.rule_id);
    if (finding && Array.isArray(finding.chain) && finding.certificate && Array.isArray(finding.certificate.steps)) {
      const chainRules = finding.chain.filter(function (s) { return s.fact_type === "rule"; });
      const certRules = finding.certificate.steps.filter(function (s) { return s.kind === "rule"; });
      const idx = chainRules.indexOf(step);
      if (idx !== -1 && certRules[idx] && certRules[idx].rule) return String(certRules[idx].rule);
    }
    const ids = Array.isArray(knownRuleIds) ? knownRuleIds : [];
    const detail = String(step.detail || "");
    for (let i = 0; i < ids.length; i += 1) {
      const escaped = String(ids[i]).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp("(^|[^A-Za-z0-9_-])" + escaped + "($|[^A-Za-z0-9_-])").test(detail)) return String(ids[i]);
    }
    return step.item ? String(step.item) : "";
  }

  function pipelineRuleIds(pipeline) {
    return pipeline ? pipeline.nodes.filter(function (n) { return n.type === "rule"; }).map(ruleIdFromNode) : [];
  }

  function stepUsesRule(step, ruleId, finding, knownRuleIds) {
    return Boolean(ruleId) && ruleIdForStep(step, finding, knownRuleIds || [ruleId]) === ruleId;
  }

  /* "LUM-141 → LUM-142 (+3 days)" for a rule chain step. */
  function ruleStepEdgeText(step) {
    if (!step || step.fact_type !== "rule" || !isObject(step.edge) || !step.edge.from || !step.edge.to) return "";
    const days = Number.isFinite(Number(step.days)) ? Number(step.days) : null;
    const base = step.edge.from + " → " + step.edge.to;
    return days === null ? base : base + " (+" + days + " day" + (days === 1 ? "" : "s") + ")";
  }

  /* A "Team rule" chain step links to the rule node, if the pipeline has one. */
  function ruleNodeForStep(pipeline, step, finding) {
    if (!pipeline || !step || step.fact_type !== "rule") return null;
    const id = ruleIdForStep(step, finding, pipelineRuleIds(pipeline));
    return pipeline.nodes.find(function (n) { return n.type === "rule" && ruleIdFromNode(n) === id; }) || null;
  }

  function checkFilterOptions(prepared, signals, pipeline) {
    const counts = computeCheckCounts(prepared, signals);
    const titles = {};
    if (pipeline) {
      pipeline.nodes.forEach(function (n) {
        if (n.type === "check") titles[checkIdFromNodeId(n.id)] = n.title || checkIdFromNodeId(n.id);
      });
    }
    return Object.keys(counts)
      .map(function (id) {
        return { id: id, title: titles[id] || id, count: counts[id].findings + counts[id].signals };
      })
      .sort(function (a, b) { return a.title.localeCompare(b.title); });
  }


  /* ---- Node detail helpers (produced findings, rule facts, extension failures) ---- */

  const EXTENSION_FAILURE_TEXT = "This check reported something the independent checker could not confirm";

  function describeProducedFinding(f) {
    const subject = (f && f.subject) || {};
    return {
      id: f && f.id,
      item: subject.item || "",
      title: subject.title || "",
      category: (f && f.category) || "unknown",
      missDays: f && typeof f.misses_by_days === "number" ? f.misses_by_days : null
    };
  }

  /* Contradictions, failures and unknowns first; "no contradiction found" is collapsed apart. */
  function groupProducedFindings(list) {
    const rows = (Array.isArray(list) ? list : []).map(describeProducedFinding);
    return {
      primary: rows.filter(function (r) { return r.category !== "no_contradiction_found"; }),
      ok: rows.filter(function (r) { return r.category === "no_contradiction_found"; })
    };
  }

  const TEMPLATE_LABELS = {
    freeze_before: "Code freeze (freeze_before)",
    handoff_buffer: "Handoff buffer (handoff_buffer)"
  };

  function templateLabel(template) {
    return TEMPLATE_LABELS[template] || String(template || "Not stated");
  }

  function describeRuleParams(params) {
    if (!isObject(params)) return [];
    return Object.keys(params).map(function (name) {
      const v = params[name];
      return { name: name, value: Array.isArray(v) ? v.join(", ") : isObject(v) ? JSON.stringify(v) : String(v) };
    });
  }

  /* "A → B (+3 days)": each affected dependency link with the days the rule adds. */
  function ruleAffectedLinks(rule) {
    const pairs = rule && Array.isArray(rule.affected_edges) ? rule.affected_edges : [];
    const days = rule && isObject(rule.params) && Number.isFinite(Number(rule.params.days)) ? Number(rule.params.days) : null;
    return pairs.map(function (p) {
      const base = p[0] + " → " + p[1];
      return days === null ? base : base + " (+" + days + " day" + (days === 1 ? "" : "s") + ")";
    });
  }

  /* An extension's failed finding gets no narrative of its own: its text is not trusted. */
  function extensionFailureNode(finding, pipeline) {
    if (!finding || finding.status !== "check_failed" || !pipeline) return null;
    const ids = getFindingCheckIds(finding);
    for (let i = 0; i < ids.length; i += 1) {
      const node = checkNodeById(pipeline, ids[i]);
      if (node && node.added_by === "extension") return node;
    }
    return null;
  }

  function displayHeadline(finding, pipeline) {
    if (extensionFailureNode(finding, pipeline)) return EXTENSION_FAILURE_TEXT;
    return (finding && finding.headline) || "";
  }

  /* ---- Extension settings rows ---- */

  function extensionRows(pipeline, extensionsConfig) {
    const cfg = isObject(extensionsConfig) ? extensionsConfig : {};
    const rows = [];
    const seen = {};
    if (pipeline) {
      pipeline.nodes.forEach(function (n) {
        if (n.type !== "check" || n.added_by !== "extension") return;
        const id = checkIdFromNodeId(n.id);
        seen[id] = true;
        const entry = isObject(cfg[id]) ? cfg[id] : null;
        const nodeCfg = isObject(n.config) ? n.config : {};
        rows.push({
          id: id,
          node: n,
          title: n.title || id,
          configKey: "checks.extensions." + id,
          enabled: entry ? entry.enabled === true : nodeCfg.enabled === true,
          params: entry && isObject(entry.params) ? entry.params : isObject(nodeCfg.params) ? nodeCfg.params : {},
          schema: nodeCfg.params_schema || null,
          status: n.status || "ok",
          error: n.error || null,
          inLastRun: true
        });
      });
    }
    Object.keys(cfg).forEach(function (id) {
      if (seen[id]) return;
      rows.push({
        id: id, node: null, title: id, configKey: "checks.extensions." + id,
        enabled: cfg[id].enabled === true, params: isObject(cfg[id].params) ? cfg[id].params : {},
        schema: null, status: "unknown", error: null, inLastRun: false
      });
    });
    return rows;
  }

  /* ---- JSON Schema -> form field descriptors ---- */

  function isScalar(v) {
    return typeof v === "string" || typeof v === "number" || typeof v === "boolean";
  }

  function describeField(name, schema, value, required) {
    const s = isObject(schema) ? schema : {};
    const base = {
      name: name,
      label: s.title || name.replace(/_/g, " "),
      description: s.description || "",
      required: required,
      hasDefault: s.default !== undefined,
      default: s.default,
      value: value !== undefined ? value : s.default
    };
    const type = s.type;
    if (Array.isArray(s.enum) && s.enum.length > 0 && s.enum.every(isScalar) && (type === undefined || typeof type === "string")) {
      return Object.assign(base, { kind: "enum", options: s.enum.slice(), readOnly: false });
    }
    if (type === "integer" || type === "number") {
      return Object.assign(base, {
        kind: type,
        min: typeof s.minimum === "number" ? s.minimum : null,
        max: typeof s.maximum === "number" ? s.maximum : null,
        readOnly: false
      });
    }
    if (type === "boolean") return Object.assign(base, { kind: "boolean", readOnly: false });
    if (type === "string") {
      return Object.assign(base, {
        kind: "string",
        minLength: Number.isSafeInteger(s.minLength) ? s.minLength : null,
        maxLength: Number.isSafeInteger(s.maxLength) ? s.maxLength : null,
        pattern: typeof s.pattern === "string" ? s.pattern : null,
        readOnly: false
      });
    }
    return Object.assign(base, {
      kind: "json",
      readOnly: true,
      valueText: JSON.stringify(base.value === undefined ? null : base.value, null, 2)
    });
  }

  function schemaFieldDescriptors(schema, values) {
    const vals = isObject(values) ? values : {};
    if (isObject(schema) && isObject(schema.properties) && Object.keys(schema.properties).length > 0) {
      const required = Array.isArray(schema.required) ? schema.required : [];
      return Object.keys(schema.properties).map(function (name) {
        return describeField(name, schema.properties[name], vals[name], required.indexOf(name) !== -1);
      });
    }
    // No usable schema: show whatever params exist as read-only JSON, so nothing is hidden.
    if (Object.keys(vals).length > 0) {
      return [
        {
          name: "params", label: "params", kind: "json", readOnly: true, required: false, description: "",
          value: vals, valueText: JSON.stringify(vals, null, 2)
        }
      ];
    }
    return [];
  }

  /* Validate one edited value. `input` is a string, or a boolean for boolean fields. */
  function coerceFieldValue(field, input) {
    if (!field || field.readOnly || field.kind === "json") return { ok: false, error: "This setting is read-only here." };
    const blank = input === "" || input === null || input === undefined;
    if (field.kind === "boolean") return { ok: true, value: input === true || input === "true" };
    if (blank) {
      if (field.required) return { ok: false, error: "A value is required." };
      return { ok: true, unset: true };
    }
    if (field.kind === "integer" || field.kind === "number") {
      const n = Number(input);
      if (!Number.isFinite(n)) return { ok: false, error: "Enter a number." };
      if (field.kind === "integer" && !Number.isInteger(n)) return { ok: false, error: "Enter a whole number." };
      if (field.min !== null && n < field.min) return { ok: false, error: "Must be at least " + field.min + "." };
      if (field.max !== null && n > field.max) return { ok: false, error: "Must be at most " + field.max + "." };
      return { ok: true, value: n };
    }
    if (field.kind === "enum") {
      const match = field.options.find(function (o) { return String(o) === String(input); });
      if (match === undefined) return { ok: false, error: "Choose one of the listed options." };
      return { ok: true, value: match };
    }
    if (field.kind === "string") {
      const text = String(input);
      if (field.minLength !== null && text.length < field.minLength) return { ok: false, error: "Use at least " + field.minLength + " characters." };
      if (field.maxLength !== null && text.length > field.maxLength) return { ok: false, error: "Use at most " + field.maxLength + " characters." };
      if (field.pattern) {
        let re = null;
        try { re = new RegExp(field.pattern); } catch (_e) { re = null; }
        if (re && !re.test(text)) return { ok: false, error: "Does not match the expected format." };
      }
      return { ok: true, value: text };
    }
    return { ok: false, error: "Unsupported setting." };
  }

  /* ---- "Add a check with your AI agent" prompt ---- */

  const ID_STOPWORDS = [
    "a", "an", "the", "when", "if", "is", "are", "to", "of", "that", "for", "with", "and", "or", "it",
    "this", "any", "i", "we", "me", "my", "our", "please", "want", "check", "warn", "tell", "show",
    "flag", "be", "has", "have", "in", "on", "at", "by", "as", "from", "than", "then", "so"
  ];

  function suggestCheckId(description) {
    const words = String(description || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(function (w) { return w && ID_STOPWORDS.indexOf(w) === -1; })
      .slice(0, 4);
    let id = words.join("_").replace(/^[0-9_]+/, "").slice(0, 40).replace(/_+$/, "");
    if (!EXTENSION_ID_RE.test(id)) id = "my_new_check";
    return id;
  }

  const PROMPT_PLACEHOLDER = "(Describe the check you want in the box above, in plain words.)";

  function buildAgentPrompt(description) {
    const text = String(description || "").trim();
    const wish = text || PROMPT_PLACEHOLDER;
    const suggested = suggestCheckId(text);
    return [
      "You are adding a new check to Truth Tools. Work inside spikes/lumen-feasibility.",
      "Follow spikes/lumen-feasibility/AGENTS.md exactly. Read it first.",
      "",
      "The check I want, in my words:",
      '"""',
      wish,
      '"""',
      "",
      "Steps:",
      "1. Choose a short snake_case id (suggestion: " + suggested + "). Run: npm run check:new -- <id>",
      "   Add --signal if the check cannot prove anything and should only point at something worth a look.",
      "2. Fill in the manifest in src/checks/extensions/<id>.js: title, question, how_it_decides (plain English),",
      "   reads, emits, config_key and params. Implement run(context). Write tests in test/extensions/<id>.test.js.",
      "3. Run: npm run check:validate",
      "4. Run: npm test",
      "5. Enable the check in truth.config.json under checks.extensions.<id>, for example",
      '   { "enabled": true, "params": {} }.',
      "6. Re-run: npm run demo. Then tell me what the new node shows in the dashboard under \"How it checks\".",
      "",
      "Rules you must keep:",
      "- Do not edit src/checker.js, certificate kinds, or other checks. Those need a human reviewer.",
      "- Do not read files inside the check. Use only the data in context.",
      "- Only say \"cannot be true\" with a certificate of a known kind that the checker accepts.",
      "  If you cannot build one, emit signals instead.",
      "- If any step fails, stop and report the exact error. Do not work around it."
    ].join("\n");
  }

  /* ---- Visual-first dashboard helpers (pure, report-driven) ---- */

  function parseIsoDayMs(iso) {
    if (!iso || typeof iso !== "string") return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function daysBetweenIso(fromIso, toIso) {
    const a = parseIsoDayMs(fromIso);
    const b = parseIsoDayMs(toIso);
    if (a === null || b === null) return null;
    return Math.round((b - a) / 86400000);
  }

  /* Honesty invariant: "Cannot be true" ONLY for findings the independent checker accepted. */
  function isAcceptedContradiction(finding, minMissDays) {
    if (!finding) return false;
    const cat = finding.category || getFindingCategory(finding, minMissDays);
    if (cat !== "contradiction") return false;
    return Boolean(finding.checker && finding.checker.accepted === true);
  }

  function shortTrustBadge(tier) {
    if (tier === "core_verified") {
      return { icon: "✓", label: "Re-checked", tone: "core", title: TRUST_TIERS.core_verified.label };
    }
    if (tier === "extension_verified") {
      return { icon: "◐", label: "Extension", tone: "ext", title: TRUST_TIERS.extension_verified.label };
    }
    if (tier === "signal") {
      return { icon: "◇", label: "Warning", tone: "signal", title: TRUST_TIERS.signal.label };
    }
    return { icon: "?", label: "Unverified", tone: "unknown", title: "Trust tier not stated" };
  }

  function shortActionLabel(opt) {
    if (!opt) return "";
    const kind = String(opt.kind || "").toLowerCase();
    const text = String(opt.text || "").trim();
    if (kind === "rule") {
      if (opt.ruleId && Number.isFinite(opt.to) && opt.to === 0) {
        return "Waive " + opt.ruleId;
      }
      if (opt.ruleId && Number.isFinite(opt.from) && Number.isFinite(opt.to)) {
        return opt.ruleId + " " + opt.from + "d → " + opt.to + "d";
      }
      const ridMatch = text.match(/\(([A-Z][A-Z0-9_-]*)\)/);
      const rid = opt.ruleId || (ridMatch ? ridMatch[1] : "");
      if (/^waive\b/i.test(text) && rid) return "Waive " + rid;
      const rangeMatch = text.match(/from\s+(\d+)\s*(?:days?\s*)?to\s+(\d+)\s*days?/i);
      if (rid && rangeMatch) return rid + " " + rangeMatch[1] + "d → " + rangeMatch[2] + "d";
      if (text) return text.length > 28 ? text.slice(0, 26).trim() + "…" : text;
    }
    if (kind === "unblock") {
      const dm = text.match(/(\d{4}-\d{2}-\d{2})/);
      const item = opt.item || "";
      if (item && dm) return "Clear " + item + " blocker by " + formatIsoShortDate(dm[1]);
      if (dm) return "Clear blocker by " + formatIsoShortDate(dm[1]);
    }
    if (kind === "descope") {
      const cut = Number.isFinite(opt.from) && Number.isFinite(opt.to) ? opt.from - opt.to : null;
      if (opt.item && cut !== null && cut > 0) return "Cut " + cut + "d on " + opt.item;
      if (opt.item) return "Cut scope on " + opt.item;
    }
    if (kind === "re_estimate") {
      if (opt.item && Number.isFinite(opt.to)) return "Re-est " + opt.item + " → " + opt.to + "d";
    }
    if (kind === "move_date") {
      const d = opt.date || (opt.effect && opt.effect.new_earliest);
      if (d) return "Move → " + formatIsoShortDate(d);
    }
    if (isDependencyRemovalOption(opt)) {
      if (opt.item && opt.source) return "Split " + opt.item + " / " + opt.source;
      if (opt.item) return "Decouple " + opt.item;
    }
    return text.length > 28 ? text.slice(0, 26).trim() + "…" : text;
  }

  function formatUnknowns(unknowns) {
    if (!Array.isArray(unknowns) || unknowns.length === 0) return [];
    return unknowns.map(function (u) {
      if (typeof u === "string") return u;
      if (u && typeof u === "object") {
        const field = u.field ? String(u.field).replace(/_/g, " ") : "";
        if (field) return field;
        if (u.why_needed) return String(u.why_needed);
        if (u.text) return String(u.text);
      }
      return "missing fact";
    }).filter(Boolean);
  }

  function shortOptionOutcome(opt) {
    if (!opt || !opt.effect || typeof opt.effect !== "object") {
      return { text: "Re-run", meets: null };
    }
    const eff = opt.effect;
    const d = typeof eff.new_earliest === "string" && eff.new_earliest.trim() ? formatIsoShortDate(eff.new_earliest) : "";
    const kind = String(opt.kind || "").toLowerCase();
    if (kind === "move_date") {
      return { text: d ? "New date " + d : "New date", meets: false };
    }
    /* No tick on re-estimates or rule options: they rest on a guess or a team decision. */
    const noTick = kind === "re_estimate" || kind === "rule";
    if (d && typeof eff.meets_commitment === "boolean") {
      return { text: eff.meets_commitment ? (noTick ? d : d + " ✓") : d + " (late)", meets: noTick ? null : eff.meets_commitment };
    }
    if (d) return { text: d, meets: null };
    if (typeof eff.meets_commitment === "boolean") {
      return { text: eff.meets_commitment ? "Meets date ✓" : "Still late", meets: eff.meets_commitment };
    }
    return { text: "Re-run", meets: null };
  }

  function topActionForFinding(finding) {
    if (!finding) return null;
    const part = partitionOptions(finding.options);
    const decide = part.decide_now || [];
    const replan = part.replan || [];
    /* Engine order is kept. Rule waivers and cuts are the last resort. */
    const notRule = function (o) { return o && o.kind !== "rule"; };
    let best =
      decide.find(notRule) ||
      replan.find(function (o) { return o && o.kind === "move_date"; }) ||
      replan.find(notRule) ||
      decide[0] ||
      replan[0] ||
      null;
    if (!best) return null;
    return {
      label: shortActionLabel(best),
      kind: best.kind || "",
      ruleId: best.ruleId || "",
      meets: Boolean(best.effect && best.effect.meets_commitment === true)
    };
  }

  function computeTimelineScale(findings, todayIso) {
    const list = Array.isArray(findings) ? findings : [];
    let maxDays = 1;
    const entries = new Map();

    for (let i = 0; i < list.length; i += 1) {
      const f = list[i];
      const s = f.subject || {};
      const cDays = daysBetweenIso(todayIso, s.committed_date);
      const eDays = daysBetweenIso(todayIso, f.earliest_possible);
      const miss = typeof f.misses_by_days === "number" ? f.misses_by_days : (cDays !== null && eDays !== null ? Math.max(0, eDays - cDays) : 0);
      const committed = cDays !== null ? Math.max(1, cDays) : Math.max(1, (eDays || 10) - miss);
      const earliest = eDays !== null ? Math.max(committed, eDays) : committed + miss;
      if (earliest > maxDays) maxDays = earliest;
      entries.set(f.id, { committed: committed, earliest: earliest, miss: miss });
    }

    const scaleMax = Math.max(maxDays, 7);
    const bars = new Map();
    entries.forEach(function (val, id) {
      const committedPct = Math.max(8, Math.min(92, (val.committed / scaleMax) * 100));
      const earliestPct = Math.max(committedPct, Math.min(100, (val.earliest / scaleMax) * 100));
      const overrunPct = Math.max(val.miss > 0 ? 4 : 0, earliestPct - committedPct);
      const adjustedCommitted = earliestPct > 100 ? Math.max(8, 100 - overrunPct) : committedPct;
      bars.set(id, {
        committedDays: val.committed,
        earliestDays: val.earliest,
        missDays: val.miss,
        committedPct: Number(adjustedCommitted.toFixed(2)),
        overrunPct: Number(Math.min(100 - adjustedCommitted, overrunPct).toFixed(2)),
        earliestPct: Number(Math.min(100, adjustedCommitted + Math.min(100 - adjustedCommitted, overrunPct)).toFixed(2))
      });
    });

    return {
      maxDays: scaleMax,
      barFor: function (id) {
        return bars.get(id) || { committedDays: 0, earliestDays: 0, missDays: 0, committedPct: 0, overrunPct: 0, earliestPct: 0 };
      }
    };
  }

  function computeChainSegments(finding, todayIso, ruleIds) {
    const chain = Array.isArray(finding && finding.chain) ? finding.chain : [];
    const s = (finding && finding.subject) || {};
    let totalDays = 0;
    for (let i = 0; i < chain.length; i += 1) {
      totalDays += Math.max(0, Number(chain[i].days) || 0);
    }
    const cDaysRaw = daysBetweenIso(todayIso, s.committed_date);
    const committedDays = cDaysRaw !== null ? Math.max(0, cDaysRaw) : Math.max(0, totalDays - (Number(finding && finding.misses_by_days) || 0));
    const scaleDays = Math.max(totalDays, committedDays, 1);

    let cursor = 0;
    const segments = [];
    for (let i = 0; i < chain.length; i += 1) {
      const step = chain[i];
      const days = Math.max(0, Number(step.days) || 0);
      const startPct = (cursor / scaleDays) * 100;
      const widthPct = (days / scaleDays) * 100;
      cursor += days;
      const rId = step.fact_type === "rule" ? ruleIdForStep(step, finding, ruleIds || []) : "";
      segments.push({
        index: i,
        step: step.step || i + 1,
        factType: step.fact_type || "estimate",
        item: step.item || "",
        title: step.title || "",
        detail: step.detail || "",
        days: days,
        date: step.date || "",
        ruleId: rId,
        edge: step.edge || null,
        startPct: Number(startPct.toFixed(2)),
        widthPct: Number(widthPct.toFixed(2))
      });
    }

    return {
      totalDays: totalDays,
      committedDays: committedDays,
      scaleDays: scaleDays,
      committedPct: Number(Math.max(0, Math.min(100, (committedDays / scaleDays) * 100)).toFixed(2)),
      endPct: Number(Math.max(0, Math.min(100, (totalDays / scaleDays) * 100)).toFixed(2)),
      segments: segments
    };
  }

  /* Plain rule name for chips: report rule name/title, else the pipeline title after "ID · ", else the ID. */
  function ruleDisplayName(ruleObj, pNode, rid) {
    const own = ruleObj && (ruleObj.name || ruleObj.title);
    if (own && String(own).trim()) return String(own).trim();
    const t = pNode && typeof pNode.title === "string" ? pNode.title : "";
    const idx = t.indexOf(" · ");
    if (idx !== -1 && t.slice(idx + 3).trim()) return t.slice(idx + 3).trim();
    return rid;
  }

  /* Where a claim came from, for the small badge on list rows. */
  const DISPLAY_TITLES = { "Lower-bound chain": "Earliest-date math" };
  function displayTitle(title) {
    return Object.prototype.hasOwnProperty.call(DISPLAY_TITLES, title) ? DISPLAY_TITLES[title] : title;
  }

  function claimSourceLabel(finding) {
    if (!finding) return "";
    if (finding.kind === "cross_team") return "Cross-team";
    if (Array.isArray(finding.sources) && finding.sources.length) return finding.sources.join(" + ");
    return formatSourceLabel(finding.subject && finding.subject.source);
  }

  /* Copy shown in the UI. Kept here so tests can pin it. */
  const UI_COPY = {
    howCheckedPill: "How it's checked",
    readOnlyLine: "Read-only. Copy this and paste it into your AI agent.",
    addCheckButton: "Ask agent: add check",
    notProvenNote: "not the same as on track",
    customChecksNote: "Custom checks show warnings, not proofs.",
    checkCountNote: "One date can fail more than one check, so check counts can add up to more than the total.",
    howToReadTitle: "How to read this",
    howToRead: [
      "Red = this date cannot be met. It is proved from the work chain and team rules.",
      "Grey \"Not proven wrong\" = no proof it is late. It is NOT the same as on track.",
      "Purple chips = team rules that add days (for example QA handoff).",
      "This page is read-only. Use \"Ask agent\" to copy a request for your AI agent."
    ]
  };

  function rulesInFinding(finding, report) {
    if (!finding || !Array.isArray(finding.chain)) return [];
    const rulesList = Array.isArray(report && report.rules) ? report.rules : [];
    const pipeline = getPipeline(report);
    const knownIds = rulesList.map(function (r) { return r.id; }).filter(Boolean);
    if (pipeline) {
      pipeline.nodes.forEach(function (n) {
        if (n.type === "rule") {
          const rid = ruleIdFromNode(n);
          if (rid && knownIds.indexOf(rid) === -1) knownIds.push(rid);
        }
      });
    }

    const byId = new Map();
    for (let i = 0; i < finding.chain.length; i += 1) {
      const step = finding.chain[i];
      if (!step || step.fact_type !== "rule") continue;
      const rid = ruleIdForStep(step, finding, knownIds);
      if (!rid) continue;
      if (!byId.has(rid)) {
        const ruleObj = rulesList.find(function (r) { return r.id === rid; }) || null;
        const pNode = pipeline ? findNode(pipeline, "rule." + rid) : null;
        const days = ruleObj && ruleObj.params && Number.isFinite(ruleObj.params.days)
          ? ruleObj.params.days
          : (Number(step.days) || 0);
        byId.set(rid, {
          id: rid,
          title: (pNode && pNode.title) || (rid + (ruleObj ? " · " + templateLabel(ruleObj.template).split(" (")[0] : "")),
          name: ruleDisplayName(ruleObj, pNode, rid),
          template: (ruleObj && ruleObj.template) || "",
          params: (ruleObj && ruleObj.params) || (pNode && pNode.config && pNode.config.params) || {},
          days: days,
          plainEnglish: (ruleObj && ruleObj.plain_english) || (pNode && pNode.plain_english) || "",
          affectedLinks: ruleObj ? ruleAffectedLinks(ruleObj) : [],
          edgesInFinding: []
        });
      }
      const edgeText = ruleStepEdgeText(step);
      if (edgeText && byId.get(rid).edgesInFinding.indexOf(edgeText) === -1) {
        byId.get(rid).edgesInFinding.push(edgeText);
      }
    }
    return Array.from(byId.values());
  }

  function shortStepSummary(step) {
    if (!step) return "";
    const ft = step.fact_type || "estimate";
    const days = Number(step.days) || 0;
    if (ft === "hard_fact") {
      if (step.date) return "Blocked until " + formatIsoShortDate(step.date);
      return step.detail || "Hard fact";
    }
    if (ft === "rule") {
      const edge = ruleStepEdgeText(step);
      if (edge) return edge;
      return step.detail || ("Rule +" + days + "d");
    }
    if (ft === "unknown_as_zero") {
      return "Missing duration (0d)";
    }
    if (days === 0) return "Milestone (0d)";
    return days + "d min work";
  }

  /* ---- Read-only rule scope + "What changed" + "Ask agent" helpers ---- */

  function describeRuleScope(rule) {
    if (!rule || !rule.params) return "—";
    if (rule.template === "freeze_before") {
      const ids = Array.isArray(rule.params.milestone_ids) ? rule.params.milestone_ids : [];
      return ids.length ? "before " + ids.join(", ") : "milestones";
    }
    if (rule.template === "handoff_buffer") {
      if (Array.isArray(rule.params.into_types) && rule.params.into_types.length) {
        return "into " + rule.params.into_types.join(", ");
      }
      return "into non-milestones";
    }
    return "custom scope";
  }

  const VERDICT_SEVERITY = {
    contradiction: 4,
    check_failed: 3,
    unknown: 2,
    below_threshold: 1,
    no_contradiction_found: 0,
    absent: 0
  };

  const DIRECTION_ORDER = {
    worsened: 0,
    changed: 1,
    cleared: 2
  };

  function shortVerdictLabel(code, labels) {
    const l = labels || {};
    if (code === "contradiction") return l.contradiction || "Cannot be true";
    if (code === "no_contradiction_found") return "Not proven wrong";
    if (code === "check_failed") return "Could not verify";
    if (code === "unknown") return "Needs info";
    if (code === "below_threshold") return "Below threshold";
    if (code === "absent") return "Removed";
    return String(code || "Unknown");
  }

  function formatChangeValue(val) {
    if (val === undefined || val === null) return "unset";
    if (typeof val === "boolean" || typeof val === "number") return String(val);
    if (typeof val === "string") return val;
    if (Array.isArray(val)) return val.join(", ");
    try {
      return JSON.stringify(val);
    } catch (_e) {
      return String(val);
    }
  }

  function classifyVerdictDirection(before, after, missesBefore, missesAfter) {
    const bRank = Object.prototype.hasOwnProperty.call(VERDICT_SEVERITY, before) ? VERDICT_SEVERITY[before] : 1;
    const aRank = Object.prototype.hasOwnProperty.call(VERDICT_SEVERITY, after) ? VERDICT_SEVERITY[after] : 1;
    if (aRank > bRank) return "worsened";
    if (before === "contradiction" && after === "contradiction") {
      if ((Number(missesAfter) || 0) > (Number(missesBefore) || 0)) return "worsened";
      return "changed";
    }
    if (aRank < bRank) {
      if (after === "no_contradiction_found" || after === "absent") return "cleared";
      return "changed";
    }
    return "changed";
  }

  /* Merge verdict changes by item id. Each group lists distinct changes; claims that changed
     the same way share one change with several sources. No change is dropped. */
  function groupVerdictsByItem(verdicts) {
    const groups = [];
    const byItem = new Map();
    verdicts.forEach(function (v) {
      let g = byItem.get(v.item);
      if (!g) {
        g = { item: v.item, title: v.title, openId: v.openId, direction: v.direction, changes: [] };
        byItem.set(v.item, g);
        groups.push(g);
      }
      if (!g.title && v.title) g.title = v.title;
      if (!g.openId && v.openId) g.openId = v.openId;
      if ((DIRECTION_ORDER[v.direction] || 0) < (DIRECTION_ORDER[g.direction] || 0)) g.direction = v.direction;
      const key = JSON.stringify([v.before, v.after, v.missesBefore, v.missesAfter]);
      let c = g.changes.find(function (x) { return x.key === key; });
      if (!c) {
        c = {
          key: key, before: v.before, after: v.after, beforeLabel: v.beforeLabel, afterLabel: v.afterLabel,
          missesBefore: v.missesBefore, missesAfter: v.missesAfter,
          sameVerdictMissChange: v.sameVerdictMissChange, missChangeText: v.missChangeText,
          direction: v.direction, sources: []
        };
        g.changes.push(c);
      }
      const src = v.sourceLabel || v.findingId;
      if (src && c.sources.indexOf(src) === -1) c.sources.push(src);
    });
    return groups;
  }

  function summarizeChanges(report, preparedFindings) {
    const ch = report && report.changes;
    if (!ch || typeof ch !== "object" || ch.previous_run == null) {
      return {
        isFirstRun: true,
        hasChanges: false,
        previousRun: null,
        verdicts: [],
        verdictGroups: [],
        config: [],
        inputs: [],
        noReasonCount: 0,
        totalCount: 0
      };
    }

    const labels = (report.meta && report.meta.labels) || {};
    const rawFindings = Array.isArray(report.findings) ? report.findings : [];
    const prepared = Array.isArray(preparedFindings) ? preparedFindings : [];

    function lookupFinding(findingId) {
      let rawMatch = null;
      for (let i = 0; i < rawFindings.length; i += 1) {
        if (rawFindings[i].id === findingId) {
          rawMatch = rawFindings[i];
          break;
        }
      }
      const rawSrc = rawMatch && rawMatch.subject && rawMatch.subject.source ? formatSourceLabel(rawMatch.subject.source) : "";
      for (let i = 0; i < prepared.length; i += 1) {
        const pf = prepared[i];
        if (pf.id === findingId || (Array.isArray(pf.mergedIds) && pf.mergedIds.indexOf(findingId) !== -1)) {
          return {
            openId: pf.id,
            item: (pf.subject && pf.subject.item) || "",
            title: (pf.subject && pf.subject.title) || "",
            sourceLabel: rawSrc
          };
        }
      }
      if (rawMatch) {
        return {
          openId: null,
          item: (rawMatch.subject && rawMatch.subject.item) || "",
          title: (rawMatch.subject && rawMatch.subject.title) || "",
          sourceLabel: rawSrc
        };
      }
      return { openId: null, item: "", title: "", sourceLabel: "" };
    }

    const rawVerdicts = Array.isArray(ch.verdicts) ? ch.verdicts : [];
    const verdicts = rawVerdicts.map(function (v) {
      const info = lookupFinding(v.finding_id);
      const dir = classifyVerdictDirection(v.before, v.after, v.misses_before, v.misses_after);
      const mb = typeof v.misses_before === "number" ? v.misses_before : null;
      const ma = typeof v.misses_after === "number" ? v.misses_after : null;
      const sameVerdictMissChange =
        v.before === "contradiction" &&
        v.after === "contradiction" &&
        mb !== null &&
        ma !== null &&
        mb !== ma;
      return {
        findingId: v.finding_id || "",
        openId: info.openId,
        item: info.item || v.finding_id || "",
        title: info.title || "",
        sourceLabel: info.sourceLabel || "",
        before: v.before || "absent",
        after: v.after || "absent",
        beforeLabel: shortVerdictLabel(v.before, labels),
        afterLabel: shortVerdictLabel(v.after, labels),
        missesBefore: mb,
        missesAfter: ma,
        sameVerdictMissChange: sameVerdictMissChange,
        missChangeText: sameVerdictMissChange ? mb + "d → " + ma + "d late" : "",
        direction: dir
      };
    });

    verdicts.sort(function (a, b) {
      const d = DIRECTION_ORDER[a.direction] - DIRECTION_ORDER[b.direction];
      if (d !== 0) return d;
      const ma = (b.missesAfter || 0) - (a.missesAfter || 0);
      if (ma !== 0) return ma;
      const mb = (b.missesBefore || 0) - (a.missesBefore || 0);
      if (mb !== 0) return mb;
      return String(a.findingId).localeCompare(String(b.findingId));
    });

    const verdictGroups = groupVerdictsByItem(verdicts);

    const rawConfig = Array.isArray(ch.config) ? ch.config : [];
    const config = rawConfig.map(function (c, idx) {
      const reasonText = typeof c.reason === "string" ? c.reason.trim() : "";
      const missingReason = reasonText.length === 0;
      return {
        _idx: idx,
        path: c.path || "",
        before: c.before,
        after: c.after,
        beforeText: formatChangeValue(c.before),
        afterText: formatChangeValue(c.after),
        reason: reasonText || null,
        missingReason: missingReason,
        actor: c.actor || (c.source === "direct-edit" ? "direct edit" : "agent"),
        source: c.source || "cli",
        ts: c.ts || ""
      };
    });

    /* Surface missing-reason direct edits first, preserving original order within each group. */
    config.sort(function (a, b) {
      if (a.missingReason !== b.missingReason) return a.missingReason ? -1 : 1;
      return a._idx - b._idx;
    });

    const noReasonCount = config.filter(function (c) { return c.missingReason; }).length;

    const rawInputs = Array.isArray(ch.inputs) ? ch.inputs : [];
    const inputs = rawInputs.map(function (inp) {
      return {
        file: inp.file || "",
        beforeSha: inp.before_sha256 || "",
        afterSha: inp.after_sha256 || "",
        beforeShort: shortSha(inp.before_sha256, 8),
        afterShort: shortSha(inp.after_sha256, 8)
      };
    });

    const totalCount = verdicts.length + config.length + inputs.length;
    return {
      isFirstRun: false,
      hasChanges: totalCount > 0,
      previousRun: ch.previous_run,
      verdicts: verdicts,
      verdictGroups: verdictGroups,
      config: config,
      inputs: inputs,
      noReasonCount: noReasonCount,
      totalCount: totalCount
    };
  }

  function buildAgentRequest(req) {
    if (!req || typeof req !== "object") return "Update Truth Tools config and re-run. Reason: __";
    if (req.kind === "rule") {
      const id = req.ruleId || "RULE";
      const tmpl = req.template ? " (" + req.template.replace(/_/g, " ") + ")" : "";
      const days = req.days != null ? req.days : "__";
      return "Change rule " + id + tmpl + " from " + days + " to __ days. Reason: __";
    }
    if (req.kind === "step") {
      if (req.factType === "rule" && req.ruleId) {
        return buildAgentRequest({ kind: "rule", ruleId: req.ruleId, days: req.days });
      }
      if (req.factType === "hard_fact") {
        return "Update " + (req.item || "item") + " blocked-until date from " + (req.date || "__") + " to __ and re-run. Reason: __";
      }
      return "Update " + (req.item || "item") + " minimum duration from " + (req.days != null ? req.days : "__") + " to __ days and re-run. Reason: __";
    }
    if (req.kind === "option") {
      return "For " + (req.item || "this item") + ": " + (req.label || "apply change") + ", then re-run. Reason: __";
    }
    if (req.kind === "check") {
      const stateWord = req.enabled === false ? "Enable" : "Disable or tune";
      return stateWord + " check " + (req.checkId || req.title || "check") + " and re-run. Reason: __";
    }
    if (req.kind === "calendar") {
      const mode = req.mode === "working_days" ? "working days" : "calendar days";
      return "Update calendar (currently " + mode + ") to __ and re-run. Reason: __";
    }
    if (req.kind === "threshold") {
      return "Change min_miss_days from " + (req.minMiss || 1) + " to __ days and re-run. Reason: __";
    }
    if (req.kind === "add_rule") {
      return "Add a new team rule (handoff buffer or code freeze) of __ days for __ and re-run. Reason: __";
    }
    return String(req.text || "Update Truth Tools config and re-run. Reason: __");
  }

  return {
    CATEGORY_ORDER: CATEGORY_ORDER,
    formatIsoShortDate: formatIsoShortDate,
    formatSourceLabel: formatSourceLabel,
    getFindingCategory: getFindingCategory,
    prepareFindings: prepareFindings,
    isDependencyRemovalOption: isDependencyRemovalOption,
    formatOptionEffect: formatOptionEffect,
    partitionOptions: partitionOptions,
    EXTENSION_FAILURE_TEXT: EXTENSION_FAILURE_TEXT,
    describeProducedFinding: describeProducedFinding,
    groupProducedFindings: groupProducedFindings,
    templateLabel: templateLabel,
    ruleIdForStep: ruleIdForStep,
    ruleStepEdgeText: ruleStepEdgeText,
    describeRuleParams: describeRuleParams,
    ruleAffectedLinks: ruleAffectedLinks,
    extensionFailureNode: extensionFailureNode,
    displayHeadline: displayHeadline,
    TRUST_TIERS: TRUST_TIERS,
    PIPELINE_COLUMNS: PIPELINE_COLUMNS,
    trustTierMeta: trustTierMeta,
    groupVerdictsByItem: groupVerdictsByItem,
    leanLabel: leanLabel,
    leanShortLabel: leanShortLabel,
    nodeTypeLabel: nodeTypeLabel,
    getPipeline: getPipeline,
    getSignals: getSignals,
    checkIdFromNodeId: checkIdFromNodeId,
    ruleIdFromNode: ruleIdFromNode,
    findNode: findNode,
    checkNodeById: checkNodeById,
    getFindingCheckIds: getFindingCheckIds,
    filterByCheck: filterByCheck,
    computeCheckCounts: computeCheckCounts,
    summaryTiles: summaryTiles,
    topContradictions: topContradictions,
    pipelineHealth: pipelineHealth,
    shortSha: shortSha,
    formatGeneratedAt: formatGeneratedAt,
    summarizeInputs: summarizeInputs,
    trustLadder: trustLadder,
    filterPipelineNodes: filterPipelineNodes,
    layoutPipeline: layoutPipeline,
    relatedNodeIds: relatedNodeIds,
    directEdges: directEdges,
    nodeKeyStats: nodeKeyStats,
    nodeTrustTier: nodeTrustTier,
    nodeStatusMeta: nodeStatusMeta,
    findingsForNode: findingsForNode,
    ruleNodeForStep: ruleNodeForStep,
    checkFilterOptions: checkFilterOptions,
    extensionRows: extensionRows,
    schemaFieldDescriptors: schemaFieldDescriptors,
    coerceFieldValue: coerceFieldValue,
    suggestCheckId: suggestCheckId,
    buildAgentPrompt: buildAgentPrompt,
    daysBetweenIso: daysBetweenIso,
    isAcceptedContradiction: isAcceptedContradiction,
    shortTrustBadge: shortTrustBadge,
    shortActionLabel: shortActionLabel,
    shortOptionOutcome: shortOptionOutcome,
    topActionForFinding: topActionForFinding,
    ruleDisplayName: ruleDisplayName,
    displayTitle: displayTitle,
    claimSourceLabel: claimSourceLabel,
    UI_COPY: UI_COPY,
    computeTimelineScale: computeTimelineScale,
    computeChainSegments: computeChainSegments,
    rulesInFinding: rulesInFinding,
    shortStepSummary: shortStepSummary,
    describeRuleScope: describeRuleScope,
    shortVerdictLabel: shortVerdictLabel,
    formatChangeValue: formatChangeValue,
    summarizeChanges: summarizeChanges,
    buildAgentRequest: buildAgentRequest,
    formatUnknowns: formatUnknowns
  };
});
