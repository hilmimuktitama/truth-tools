import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import "../view-model.js";

const vm = globalThis.TruthViewModel;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REAL_REPORT_PATH = path.resolve(__dirname, "../../lumen-feasibility/out/report.json");

test("prepareFindings sorts contradictions (largest miss first), check_failed, unknown, below_threshold, no_contradiction_found", () => {
  const findings = [
    { id: "ok-1", kind: "no_contradiction_found", status: "checked", subject: { item: "LUM-200", committed_date: "2027-02-01", source: "tracker" }, misses_by_days: null, earliest_possible: null },
    { id: "small-contra", kind: "date_contradiction", status: "checked", subject: { item: "LUM-137", committed_date: "2027-01-10", source: "tracker" }, misses_by_days: 1, earliest_possible: "2027-01-11" },
    { id: "unk-1", kind: "unknown", status: "unknown", subject: { item: "LUM-119", committed_date: "2027-01-18", source: "status_report" }, misses_by_days: null, earliest_possible: null },
    { id: "big-contra", kind: "deadline_claim", status: "checked", subject: { item: "LUM-130", committed_date: "2027-01-20", source: "status_report" }, misses_by_days: 5, earliest_possible: "2027-01-25" },
    { id: "fail-1", kind: "deadline_claim", status: "check_failed", subject: { item: "LUM-118", committed_date: "2027-01-14", source: "status_report" }, misses_by_days: null, earliest_possible: null },
    { id: "mid-contra", kind: "date_contradiction", status: "checked", subject: { item: "LUM-141", committed_date: "2027-01-08", source: "tracker" }, misses_by_days: 3, earliest_possible: "2027-01-11" }
  ];

  const sorted = vm.prepareFindings(findings, { date_contradiction: true, deadline_claim: true, cross_team: true, min_miss_days: 2 });
  assert.deepEqual(
    sorted.map((f) => [f.id, f.category]),
    [
      ["big-contra", "contradiction"],
      ["mid-contra", "contradiction"],
      ["fail-1", "check_failed"],
      ["unk-1", "unknown"],
      ["small-contra", "below_threshold"],
      ["ok-1", "no_contradiction_found"]
    ]
  );
});

test("prepareFindings merges same-item findings across sources without merging distinct commitments", () => {
  if (!fs.existsSync(REAL_REPORT_PATH)) return;
  const report = JSON.parse(fs.readFileSync(REAL_REPORT_PATH, "utf8"));
  const prepared = vm.prepareFindings(report.findings, report.meta.checks);

  // LUM-130 (status_report + tracker) merges into one card noting both sources
  const lum130Cards = prepared.filter((f) => f.subject.item === "LUM-130");
  assert.equal(lum130Cards.length, 1);
  assert.deepEqual(lum130Cards[0].sources, ["Status report", "Tracker"]);
  assert.equal(lum130Cards[0].mergedIds.length, 2);

  // LUM-112 has two distinct commitments (Mobile cross-team Jan 10 contradiction vs Payments tracker Jan 15 ok)
  const lum112Cards = prepared.filter((f) => f.subject.item === "LUM-112");
  assert.equal(lum112Cards.length, 2);
  assert.equal(lum112Cards[0].category, "contradiction");
  assert.equal(lum112Cards[1].category, "no_contradiction_found");

  // Contradictions sorted largest-miss-first
  const contras = prepared.filter((f) => f.category === "contradiction");
  assert.deepEqual(contras.map((f) => f.misses_by_days), [3, 3, 3, 2, 2, 1]);
});

test("formatOptionEffect uses real effect.new_earliest / meets_commitment and never shows legacy 'lowers by N days'", () => {
  assert.equal(
    vm.formatOptionEffect({ effect: { new_earliest: "2027-01-20", meets_commitment: true } }),
    "New earliest: Jan 20 — meets the commitment"
  );
  assert.equal(
    vm.formatOptionEffect({ effect: { new_earliest: "2027-01-22", meets_commitment: false } }),
    "New earliest: Jan 22 — still misses the commitment"
  );
  assert.equal(
    vm.formatOptionEffect({ kind: "move_date", effect: { new_earliest: "2027-01-13", meets_commitment: false } }),
    "New committed date: Jan 13 — achievable; the original date is given up"
  );
  assert.equal(
    vm.formatOptionEffect({ effect: "Lowers the minimum by 3 days" }),
    "Re-run the check to see the new earliest date"
  );
  assert.equal(
    vm.formatOptionEffect({ text: "Waive R-QA" }),
    "Re-run the check to see the new earliest date"
  );
});

test("partitionOptions places dependency removal options only under Re-plan", () => {
  const partitioned = vm.partitionOptions({
    decide_now: [
      { kind: "rule", text: "Waive R-QA", effect: { new_earliest: "2027-01-20", meets_commitment: true } },
      { kind: "remove_dependency", item: "LUM-142", source: "LUM-141", text: "Remove LUM-142's dependency on LUM-141" },
      { kind: "decouple", text: "Decouple Mobile from LUM-112" }
    ],
    replan: [
      { text: "Plan for 2027-01-23 at the earliest", date: "2027-01-23" }
    ]
  });

  assert.equal(partitioned.decide_now.length, 1);
  assert.equal(partitioned.decide_now[0].kind, "rule");
  assert.equal(partitioned.replan.length, 3);
  assert.ok(partitioned.replan.some((o) => o.kind === "remove_dependency"));
  assert.ok(partitioned.replan.some((o) => o.kind === "decouple"));
});

test("honesty invariant: isAcceptedContradiction is true only when independent checker accepted", () => {
  assert.equal(
    vm.isAcceptedContradiction({ status: "checked", kind: "deadline_claim", misses_by_days: 3, checker: { accepted: true } }),
    true
  );
  assert.equal(
    vm.isAcceptedContradiction({ status: "checked", kind: "deadline_claim", misses_by_days: 3, checker: { accepted: false } }),
    false
  );
  assert.equal(
    vm.isAcceptedContradiction({ status: "checked", kind: "deadline_claim", misses_by_days: 3 }),
    false
  );
  assert.equal(
    vm.isAcceptedContradiction({ status: "checked", kind: "no_contradiction_found", checker: { accepted: true } }),
    false
  );
  assert.equal(
    vm.getFindingCategory({ status: "checked", kind: "deadline_claim", misses_by_days: 3, checker: { accepted: false } }),
    "check_failed"
  );
  assert.equal(
    vm.getFindingCategory({ status: "checked", kind: "deadline_claim", misses_by_days: 3, checker: {} }),
    "check_failed"
  );
});

test("summarizeChanges handles first run when changes missing or previous_run is null", () => {
  const missing = vm.summarizeChanges({ findings: [] }, []);
  assert.equal(missing.isFirstRun, true);
  assert.equal(missing.hasChanges, false);
  assert.equal(missing.noReasonCount, 0);

  const first = vm.summarizeChanges({
    findings: [],
    changes: { previous_run: null, config: [], inputs: [], verdicts: [] }
  }, []);
  assert.equal(first.isFirstRun, true);
  assert.equal(first.hasChanges, false);
});

test("summarizeChanges groups changes, flags missing reasons, and surfaces direct edits first", () => {
  const report = {
    meta: { labels: { contradiction: "Cannot be true" } },
    findings: [],
    changes: {
      previous_run: { generated_at: "2026-12-13T18:30:00Z", snapshot: "out/history/prev.json" },
      config: [
        { path: "rules[R-QA].params.days", before: 2, after: 3, reason: "QA lead confirmed", actor: "agent", source: "cli" },
        { path: "rules[R-FREEZE].params.days", before: 3, after: 5, reason: null, actor: "unknown", source: "direct-edit" },
        { path: "calendar.mode", before: "calendar", after: "working_days", reason: "   ", actor: "unknown", source: "direct-edit" }
      ],
      inputs: [
        { file: "data/lumen-export.csv", before_sha256: "1111222233334444", after_sha256: "aaaabbbbccccdddd" }
      ],
      verdicts: []
    }
  };
  const sum = vm.summarizeChanges(report, []);
  assert.equal(sum.isFirstRun, false);
  assert.equal(sum.hasChanges, true);
  assert.equal(sum.noReasonCount, 2);
  assert.equal(sum.inputs.length, 1);
  assert.equal(sum.inputs[0].beforeShort, "11112222");
  assert.equal(sum.inputs[0].afterShort, "aaaabbbb");
  // Missing-reason changes come first, preserving relative order
  assert.deepEqual(
    sum.config.map((c) => [c.path, c.missingReason]),
    [
      ["rules[R-FREEZE].params.days", true],
      ["calendar.mode", true],
      ["rules[R-QA].params.days", false]
    ]
  );
});

test("summarizeChanges orders verdict changes: worsened first, then changed, then cleared, with honest labels", () => {
  const report = {
    meta: { labels: { contradiction: "Cannot be true" } },
    findings: [
      { id: "F-CLEARED", subject: { item: "LUM-120", title: "Mobile v3" } },
      { id: "F-SMALLER", subject: { item: "LUM-111", title: "API freeze" } },
      { id: "F-NEW-BIG", subject: { item: "LUM-130", title: "Launch" } },
      { id: "F-NEW-SMALL", subject: { item: "LUM-137", title: "DR drill" } },
      { id: "F-FAIL", subject: { item: "LUM-118", title: "GA cut" } }
    ],
    changes: {
      previous_run: { generated_at: "2026-12-13T18:30:00Z" },
      config: [],
      inputs: [],
      verdicts: [
        { finding_id: "F-CLEARED", before: "contradiction", after: "no_contradiction_found", misses_before: 4, misses_after: null },
        { finding_id: "F-SMALLER", before: "contradiction", after: "contradiction", misses_before: 5, misses_after: 2 },
        { finding_id: "F-NEW-SMALL", before: "no_contradiction_found", after: "contradiction", misses_before: null, misses_after: 1 },
        { finding_id: "F-FAIL", before: "no_contradiction_found", after: "check_failed", misses_before: null, misses_after: null },
        { finding_id: "F-NEW-BIG", before: "no_contradiction_found", after: "contradiction", misses_before: null, misses_after: 3 }
      ]
    }
  };
  const sum = vm.summarizeChanges(report, []);
  assert.deepEqual(
    sum.verdicts.map((v) => [v.findingId, v.direction]),
    [
      ["F-NEW-BIG", "worsened"],
      ["F-NEW-SMALL", "worsened"],
      ["F-FAIL", "worsened"],
      ["F-SMALLER", "changed"],
      ["F-CLEARED", "cleared"]
    ]
  );
  // Honesty invariant: cleared verdict never says "on track" or "ok"
  const cleared = sum.verdicts.find((v) => v.findingId === "F-CLEARED");
  assert.equal(cleared.afterLabel, "Not proven wrong");
  assert.equal(cleared.item, "LUM-120");
  // Same-verdict miss change formats as "5d → 2d late"
  const smaller = sum.verdicts.find((v) => v.findingId === "F-SMALLER");
  assert.equal(smaller.sameVerdictMissChange, true);
  assert.equal(smaller.missChangeText, "5d → 2d late");
});

test("sample-report.json includes realistic changes covering CLI reason, direct edit, input file, and two verdict changes", () => {
  const sample = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../sample-report.json"), "utf8"));
  const prepared = vm.prepareFindings(sample.findings, sample.meta.checks);
  const sum = vm.summarizeChanges(sample, prepared);
  assert.equal(sum.isFirstRun, false);
  assert.ok(sum.config.some((c) => c.source === "cli" && !c.missingReason));
  assert.ok(sum.config.some((c) => c.source === "direct-edit" && c.missingReason));
  assert.equal(sum.noReasonCount, 1);
  assert.ok(sum.inputs.length >= 1);
  assert.ok(sum.verdicts.length >= 2);
  assert.equal(sum.verdicts[0].direction, "worsened");
});

test("timeline scale, short actions, rule extraction, and Ask agent request builders", () => {
  const scale = vm.computeTimelineScale([
    { id: "a", subject: { committed_date: "2027-01-20" }, earliest_possible: "2027-01-23", misses_by_days: 3 },
    { id: "b", subject: { committed_date: "2027-01-02" }, earliest_possible: "2027-01-04", misses_by_days: 2 }
  ], "2026-12-14");
  const barA = scale.barFor("a");
  const barB = scale.barFor("b");
  assert.equal(barA.missDays, 3);
  assert.ok(barA.committedPct > barB.committedPct);
  assert.ok(barA.overrunPct > 0);

  assert.equal(vm.shortActionLabel({ kind: "rule", ruleId: "R-QA", from: 3, to: 0, text: "Waive R-QA" }), "Waive R-QA");
  assert.equal(vm.shortActionLabel({ kind: "rule", ruleId: "R-FREEZE", from: 5, to: 2 }), "R-FREEZE 5d → 2d");
  assert.equal(vm.shortActionLabel({ kind: "rule", text: "Shorten the pre-launch code freeze (R-FREEZE) from 5 days to 2 days" }), "R-FREEZE 5d → 2d");
  assert.equal(vm.shortActionLabel({ kind: "rule", text: "Waive the 3-day QA handoff buffer (R-QA) between LUM-111 and LUM-112" }), "Waive R-QA");
  assert.equal(vm.shortActionLabel({ kind: "unblock", item: "LUM-141", text: "Unblock LUM-141 by 2027-01-01" }), "Clear LUM-141 blocker by Jan 1");
  assert.equal(vm.shortActionLabel({ kind: "move_date", date: "2027-01-23" }), "Move → Jan 23");
  assert.deepEqual(vm.formatUnknowns([{ item: "LUM-119", field: "blocked_until" }, "dependencies"]), ["blocked until", "dependencies"]);

  const ruleReq = vm.buildAgentRequest({ kind: "rule", ruleId: "R-QA", template: "handoff_buffer", days: 3 });
  assert.match(ruleReq, /R-QA/);
  assert.match(ruleReq, /from 3 to __ days/);
  assert.match(ruleReq, /Reason:/);
});

test("summarizeChanges merges verdict changes by item and keeps every source's change", () => {
  const report = {
    meta: { labels: { contradiction: "Cannot be true" } },
    findings: [
      { id: "F-STATUS", subject: { item: "LUM-130", title: "Launch", source: "status_report" } },
      { id: "F-TRACKER", subject: { item: "LUM-130", title: "Launch", source: "tracker" } },
      { id: "F-OTHER", subject: { item: "LUM-111", title: "API freeze" } }
    ],
    changes: {
      previous_run: { generated_at: "2026-12-13T18:30:00Z" }, config: [], inputs: [],
      verdicts: [
        { finding_id: "F-STATUS", before: "no_contradiction_found", after: "contradiction", misses_before: null, misses_after: 3 },
        { finding_id: "F-TRACKER", before: "contradiction", after: "contradiction", misses_before: 5, misses_after: 2 },
        { finding_id: "F-OTHER", before: "contradiction", after: "no_contradiction_found", misses_before: 4, misses_after: null }
      ]
    }
  };
  const sum = vm.summarizeChanges(report, []);
  assert.equal(sum.verdicts.length, 3);
  assert.equal(sum.verdictGroups.length, 2);
  const g = sum.verdictGroups.find((x) => x.item === "LUM-130");
  assert.equal(g.changes.length, 2);
  assert.equal(g.direction, "worsened");
  assert.deepEqual(g.changes.map((c) => [c.after, c.missesBefore, c.missesAfter]), [["contradiction", null, 3], ["contradiction", 5, 2]]);
  assert.equal(g.changes.every((c) => c.sources.length === 1), true);
  // Identical changes from two claims share one change with both sources.
  const same = vm.groupVerdictsByItem([
    { item: "LUM-1", title: "", openId: null, direction: "worsened", before: "a", after: "b", missesBefore: 1, missesAfter: 2, sourceLabel: "Status report", findingId: "x" },
    { item: "LUM-1", title: "", openId: null, direction: "worsened", before: "a", after: "b", missesBefore: 1, missesAfter: 2, sourceLabel: "Tracker", findingId: "y" }
  ]);
  assert.equal(same.length, 1);
  assert.deepEqual(same[0].changes[0].sources, ["Status report", "Tracker"]);
});

test("home card action chip: engine order, rule waivers last", () => {
  const unblock = { kind: "unblock", item: "LUM-111", text: "Unblock LUM-111 by 2026-12-29", effect: { meets_commitment: true, new_earliest: "2026-12-29" } };
  const rule = { kind: "rule", ruleId: "R-QA", from: 3, to: 0, text: "Waive R-QA", effect: { meets_commitment: true } };
  const top = vm.topActionForFinding({ options: { decide_now: [rule, unblock], replan: [] } });
  assert.equal(top.kind, "unblock");
  assert.equal(top.label, "Clear LUM-111 blocker by Dec 29");
  // Nothing else: a rule option is the last resort.
  assert.equal(vm.topActionForFinding({ options: { decide_now: [rule], replan: [] } }).kind, "rule");
  assert.equal(vm.topActionForFinding(null), null);
  // A replan move_date beats a decide_now rule option.
  const move = { kind: "move_date", date: "2027-01-23" };
  assert.equal(vm.topActionForFinding({ options: { decide_now: [rule], replan: [move] } }).kind, "move_date");
  // Re-estimate and rule options carry no tick.
  assert.equal(vm.shortOptionOutcome({ kind: "re_estimate", effect: { new_earliest: "2027-01-02", meets_commitment: true } }).text, "Jan 2");
  assert.equal(vm.shortOptionOutcome({ kind: "rule", effect: { new_earliest: "2027-01-02", meets_commitment: true } }).text, "Jan 2");
  assert.equal(vm.shortOptionOutcome({ kind: "unblock", effect: { new_earliest: "2027-01-02", meets_commitment: true } }).text, "Jan 2 ✓");
});

test("plain copy: how-checked pill, how-to-read, read-only line, add-check button", () => {
  const c = vm.UI_COPY;
  assert.equal(c.howCheckedPill, "How it's checked");
  assert.doesNotMatch(c.howCheckedPill, /✓|Lean/);
  assert.equal(c.howToRead.length, 4);
  assert.match(c.howToRead[1], /NOT the same as on track/);
  assert.match(c.howToRead[3], /read-only/);
  assert.equal(c.readOnlyLine, "Read-only. Copy this and paste it into your AI agent.");
  assert.equal(c.addCheckButton, "Ask agent: add check");
  assert.equal(c.notProvenNote, "not the same as on track");
  assert.equal(c.customChecksNote, "Custom checks show warnings, not proofs.");
  assert.equal(vm.displayTitle("Lower-bound chain"), "Earliest-date math");
  assert.equal(vm.displayTitle("Other"), "Other");
  // Lean status still comes from meta.lean.status only.
  assert.equal(vm.leanShortLabel("planned"), "Lean: planned");
  assert.equal(vm.shortTrustBadge("signal").label, "Warning");
});

test("claim source badge and rule display names", () => {
  assert.equal(vm.claimSourceLabel({ kind: "deadline_claim", sources: ["Status report"] }), "Status report");
  assert.equal(vm.claimSourceLabel({ kind: "cross_team", sources: ["Tracker"] }), "Cross-team");
  assert.equal(vm.claimSourceLabel({ subject: { source: "tracker" } }), "Tracker");
  assert.equal(vm.ruleDisplayName(null, { title: "R-QA · Handoff buffer" }, "R-QA"), "Handoff buffer");
  assert.equal(vm.ruleDisplayName({ name: "QA handoff" }, null, "R-QA"), "QA handoff");
  assert.equal(vm.ruleDisplayName(null, null, "R-X"), "R-X");
  const report = {
    rules: [{ id: "R-QA", template: "handoff_buffer", params: { days: 3 } }],
    pipeline: { nodes: [{ id: "rule.R-QA", type: "rule", title: "R-QA · Handoff buffer" }], edges: [] }
  };
  const rules = vm.rulesInFinding({ chain: [{ fact_type: "rule", rule_id: "R-QA", days: 3, item: "R-QA" }] }, report);
  assert.equal(rules[0].id, "R-QA");
  assert.equal(rules[0].name, "Handoff buffer");
});

test("first-run banner is hidden: summarizeChanges flags isFirstRun and app renders nothing", () => {
  assert.equal(vm.summarizeChanges({ changes: { previous_run: null } }, []).isFirstRun, true);
  const src = fs.readFileSync(path.resolve(__dirname, "../app.js"), "utf8");
  assert.doesNotMatch(src, /First run — nothing to compare/);
  assert.match(src, /if \(summary\.isFirstRun\) return "";/);
});

test("app.js: not-proven-wrong detail shows no trust tick; read-only line in both modals", () => {
  const src = fs.readFileSync(path.resolve(__dirname, "../app.js"), "utf8");
  assert.match(src, /if \(cat !== "no_contradiction_found"\) html\.push\(renderTrustChip/);
  assert.equal((src.match(/VM\.UI_COPY\.readOnlyLine/g) || []).length, 2);
  assert.match(src, /openOverlay\("modal", "how-to-read"/);
  assert.match(src, /data-open-trust="true" aria-label="How it is checked/);
  assert.doesNotMatch(src, /Re-checked <span class="trust-dot"/);
});
