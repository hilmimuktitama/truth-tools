import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import "../view-model.js";

const vm = globalThis.TruthViewModel;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_PATH = path.resolve(__dirname, "../sample-report.json");
const PROBLEMS_PATH = path.resolve(__dirname, "fixtures/report-with-problems.json");
const APP_PATH = path.resolve(__dirname, "../app.js");

const sample = JSON.parse(fs.readFileSync(SAMPLE_PATH, "utf8"));
const problems = JSON.parse(fs.readFileSync(PROBLEMS_PATH, "utf8"));

function preparedFor(report) {
  return vm.prepareFindings(report.findings, report.meta.checks);
}

function layoutFor(report, filter) {
  const prepared = preparedFor(report);
  const signals = vm.getSignals(report);
  const sum = vm.summaryTiles(prepared, signals, report.meta.labels);
  return vm.layoutPipeline(vm.getPipeline(report), {
    checkCounts: vm.computeCheckCounts(prepared, signals),
    labels: report.meta.labels,
    categoryTotals: sum.counts,
    signalTotal: sum.signals,
    filter
  });
}

test("embedded sample in app.js is identical to sample-report.json", () => {
  const src = fs.readFileSync(APP_PATH, "utf8");
  const start = src.indexOf("const EMBEDDED_SAMPLE_REPORT = ");
  const end = src.indexOf("const TABS = ");
  assert.ok(start > 0 && end > start);
  const literal = src.slice(start + "const EMBEDDED_SAMPLE_REPORT = ".length, end).trim().replace(/;$/, "");
  const embedded = new Function("return (" + literal + ");")();
  assert.deepStrictEqual(embedded, sample);
});

test("sample report follows the check-registry contract", () => {
  const kinds = new Set(["source", "rule", "check", "certificate_kind", "verifier"]);
  const ids = new Set(sample.pipeline.nodes.map((n) => n.id));
  assert.equal(ids.size, sample.pipeline.nodes.length, "node ids are unique");
  for (const n of sample.pipeline.nodes) assert.ok(kinds.has(n.type), n.type);
  for (const e of sample.pipeline.edges) {
    assert.ok(ids.has(e.from) && ids.has(e.to), e.from + " -> " + e.to);
  }
  const checkIds = new Set(sample.pipeline.nodes.filter((n) => n.type === "check").map((n) => vm.checkIdFromNodeId(n.id)));
  for (const f of sample.findings) {
    assert.ok(checkIds.has(f.check_id), f.id + " has a check_id that is a pipeline node");
    assert.ok(["core_verified", "extension_verified", "signal"].includes(f.trust));
  }
  for (const s of sample.signals) {
    assert.ok(checkIds.has(s.check_id));
    assert.equal(s.trust, "signal");
  }
});

test("layoutPipeline puts nodes in the six columns and derives the Results column", () => {
  const layout = layoutFor(sample);
  assert.deepEqual(
    layout.columns.map((c) => c.title),
    ["Sources", "Rules", "Checks", "Certificate kinds", "Independent checker", "Results"]
  );
  const byKey = Object.fromEntries(layout.columns.map((c) => [c.key, c.nodes.map((n) => n.id)]));
  assert.deepEqual(byKey.source, ["source.tracker_csv", "source.status_report"]);
  assert.deepEqual(byKey.rule, ["rule.R-FREEZE", "rule.R-QA"]);
  assert.equal(byKey.check.length, 5);
  assert.deepEqual(byKey.certificate_kind, ["cert.lower_bound_chain"]);
  assert.deepEqual(byKey.verifier, ["verifier.independent_checker"]);

  const results = layout.columns.find((c) => c.key === "result").nodes;
  const counts = Object.fromEntries(results.map((n) => [n.category, n.stats.count]));
  // Same merged counts the Findings tab shows; signals are a separate result.
  assert.equal(counts.contradiction, 2);
  assert.equal(counts.check_failed, 1);
  assert.equal(counts.unknown, 1);
  assert.equal(counts.no_contradiction_found, 1);
  assert.equal(counts.signal, 3);
  assert.equal(results.find((n) => n.category === "contradiction").title, "Cannot be true");
});

test("layoutPipeline: core checks come before extensions, edges only connect shown nodes", () => {
  const layout = layoutFor(sample);
  const checks = layout.columns.find((c) => c.key === "check").nodes;
  assert.deepEqual(checks.map((n) => n.added_by), ["core", "core", "core", "extension", "extension"]);
  const shown = new Set(layout.nodeIds);
  for (const e of layout.edges) assert.ok(shown.has(e.from) && shown.has(e.to));
  // Signals come straight from checks (no certificate); proofs come out of the independent checker.
  const signalEdges = layout.edges.filter((e) => e.to === "result.signal").map((e) => e.from).sort();
  assert.deepEqual(signalEdges, ["check.done_with_open_blocker", "check.stale_export"]);
  assert.ok(layout.edges.some((e) => e.from === "verifier.independent_checker" && e.to === "result.contradiction"));
  assert.ok(layout.edges.some((e) => e.from === "check.stale_export" && e.virtual === true));
  assert.ok(layout.edges.some((e) => e.from === "source.tracker_csv" && e.to === "check.tracker_dates" && e.virtual === false));
});

test("layoutPipeline: no pipeline gives an unavailable layout", () => {
  const old = { schema: "truth-report/v2", meta: {}, findings: [] };
  assert.equal(vm.getPipeline(old), null);
  assert.deepEqual(vm.layoutPipeline(null, {}), { available: false, columns: [], edges: [], nodeIds: [] });
  assert.deepEqual(vm.getSignals(old), []);
  assert.equal(vm.pipelineHealth(null).available, false);
  assert.equal(vm.getPipeline({ pipeline: { nodes: [], edges: [] } }), null);
});

test("filterPipelineNodes: needs attention, added checks, and text search", () => {
  const nodes = problems.pipeline.nodes;
  assert.deepEqual(
    vm.filterPipelineNodes(nodes, { view: "attention" }).map((n) => [n.id, n.status]),
    [
      ["check.large_estimate_gap", "disabled"],
      ["check.owner_overload", "failed"]
    ]
  );
  assert.deepEqual(
    vm.filterPipelineNodes(nodes, { view: "extensions" }).map((n) => n.id),
    ["check.done_with_open_blocker", "check.stale_export", "check.large_estimate_gap", "check.owner_overload"]
  );
  assert.deepEqual(vm.filterPipelineNodes(nodes, { query: "QA" }).map((n) => n.id), ["rule.R-QA"]);
  assert.deepEqual(vm.filterPipelineNodes(nodes, { query: "stale" }).map((n) => n.id), ["check.stale_export"]);
  assert.equal(vm.filterPipelineNodes(nodes, { type: "rule" }).length, 2);
  assert.equal(vm.filterPipelineNodes(nodes, {}).length, nodes.length);

  const layout = layoutFor(problems, { view: "attention" });
  const shown = layout.columns.flatMap((c) => c.nodes.map((n) => n.id));
  assert.deepEqual(shown, ["check.large_estimate_gap", "check.owner_overload"]);
  assert.deepEqual(layout.edges, []);
});

test("per-check counts, filter by check and merged cards", () => {
  const prepared = preparedFor(sample);
  const counts = vm.computeCheckCounts(prepared, vm.getSignals(sample));
  assert.equal(counts.tracker_dates.findings, 2);
  // LUM-130 appears once (merged from the claim and the tracker), under BOTH checks.
  assert.equal(counts.deadline_claims.contradiction, 1);
  assert.equal(counts.tracker_dates.contradiction, 1);
  assert.equal(counts.cross_team.contradiction, 1);
  assert.equal(counts.deadline_claims.check_failed, 1);
  assert.equal(counts.deadline_claims.unknown, 1);
  assert.equal(counts.done_with_open_blocker.signals, 2);
  assert.equal(counts.stale_export.signals, 1);
  assert.equal(counts.stale_export.findings, 0);

  const launch = prepared.find((f) => f.subject.item === "LUM-130");
  assert.deepEqual(vm.getFindingCheckIds(launch).sort(), ["deadline_claims", "tracker_dates"]);
  assert.deepEqual(vm.filterByCheck(prepared, "cross_team").map((f) => f.subject.item), ["LUM-112"]);
  assert.equal(vm.filterByCheck(prepared, "all").length, prepared.length);
  assert.equal(vm.filterByCheck(prepared, "stale_export").length, 0);
  assert.deepEqual(vm.filterByCheck(vm.getSignals(sample), "stale_export").map((s) => s.id), ["signal:stale_export:export"]);
});

test("signals are never mixed into contradiction counts", () => {
  const prepared = preparedFor(sample);
  const sum = vm.summaryTiles(prepared, vm.getSignals(sample), sample.meta.labels);
  assert.deepEqual(
    sum.tiles.map((t) => [t.key, t.count]),
    [
      ["contradiction", 2],
      ["check_failed", 1],
      ["unknown", 1],
      ["signals", 3],
      ["no_contradiction_found", 1]
    ]
  );
  assert.equal(sum.counts.contradiction, 2);
  assert.equal(sum.signals, 3);
  // Without signals the other counts stay the same.
  const none = vm.summaryTiles(prepared, [], sample.meta.labels);
  assert.equal(none.counts.contradiction, 2);
  assert.equal(none.signals, 0);
});

test("topContradictions returns at most three, biggest miss first", () => {
  const prepared = preparedFor(sample);
  const top = vm.topContradictions(prepared, 3);
  assert.deepEqual(top.map((f) => f.subject.item), ["LUM-112", "LUM-130"], "equal misses sort by item id");
  assert.equal(vm.topContradictions(prepared, 1).length, 1);
  const many = [1, 2, 3, 4].map((n) => ({ id: "c" + n, category: "contradiction" }));
  assert.equal(vm.topContradictions(many).length, 3);
});

test("pipelineHealth reports failed and disabled nodes with a reason", () => {
  const ok = vm.pipelineHealth(vm.getPipeline(sample));
  assert.deepEqual([ok.available, ok.failed.length, ok.disabled.length, ok.ok, ok.total], [true, 0, 0, 11, 11]);

  const h = vm.pipelineHealth(vm.getPipeline(problems));
  assert.equal(h.failed.length, 1);
  assert.equal(h.failed[0].id, "check.owner_overload");
  assert.match(h.failed[0].reason, /TypeError/);
  assert.equal(h.disabled.length, 1);
  assert.equal(h.disabled[0].id, "check.large_estimate_gap");
  assert.match(h.disabled[0].reason, /checks\.extensions\.large_estimate_gap/);
  assert.equal(h.ok + h.failed.length + h.disabled.length, h.total);

  const noText = vm.pipelineHealth({ nodes: [{ id: "check.x", type: "check", status: "failed" }], edges: [] });
  assert.match(noText.failed[0].reason, /no error text/);
});

test("summarizeInputs: short sha, generated time, item counts", () => {
  const inputs = vm.summarizeInputs(sample);
  assert.equal(inputs.files.length, 3);
  assert.equal(inputs.files[0].shaShort, "12f54c93");
  assert.equal(inputs.files[0].sha256.length, 64);
  assert.equal(inputs.generatedAt, "2026-12-14 09:15 UTC");
  assert.deepEqual(inputs.counts.map((c) => c.value), [31, 5]);
  assert.equal(vm.shortSha("abcdef0123456789", 6), "abcdef");
  assert.equal(vm.shortSha(""), "—");
  assert.equal(vm.formatGeneratedAt("not a date"), "not a date");
  assert.equal(vm.formatGeneratedAt(undefined), "—");
  // Older report without a pipeline falls back to coverage numbers.
  const old = { meta: { inputs: [] }, coverage: { items: 31, with_dates: 22, with_dependencies: 15 } };
  assert.deepEqual(vm.summarizeInputs(old).counts.map((c) => c.value), [31, 22, 15]);
});

test("trustLadder shows Lean as planned, and reflects other Lean states", () => {
  const ladder = vm.trustLadder(sample);
  assert.equal(ladder.lean, "planned");
  assert.equal(ladder.steps[2].statusLabel, "Planned — not yet built");
  assert.deepEqual(ladder.kinds, [{ id: "cert.lower_bound_chain", title: "Earliest-date math", lean: "planned", core: true }]);
  const inProgress = JSON.parse(JSON.stringify(sample));
  delete inProgress.meta.lean;
  inProgress.pipeline.nodes.find((n) => n.type === "certificate_kind").lean = "in_progress";
  assert.equal(vm.trustLadder(inProgress).lean, "in_progress");
  inProgress.pipeline.nodes.find((n) => n.type === "certificate_kind").lean = "proven";
  assert.equal(vm.trustLadder(inProgress).lean, "proven");
  assert.equal(vm.trustLadder({ meta: {} }).lean, "unknown");
});

test("Lean status comes from meta.lean.status; absent or unrecognised shows unknown, never verified", () => {
  const withStatus = (status) => vm.trustLadder({ meta: { lean: { status } } });
  assert.equal(withStatus("planned").lean, "planned");
  assert.equal(withStatus("verified").lean, "verified");
  assert.equal(vm.leanShortLabel(withStatus("verified").lean), "Lean: verified");
  assert.equal(withStatus("failed").lean, "failed");
  assert.equal(vm.leanShortLabel(withStatus("failed").lean), "Lean: failed");
  assert.equal(vm.leanShortLabel(vm.trustLadder({}).lean), "Lean: unknown");
  assert.equal(withStatus("totally-proven").lean, "unknown");
  assert.equal(vm.leanShortLabel(undefined), "Lean: unknown");
});

test("trust tiers carry one plain sentence each; unknown tiers are labelled honestly", () => {
  for (const tier of ["core_verified", "extension_verified", "signal"]) {
    const t = vm.trustTierMeta(tier);
    assert.ok(t.label.length > 0 && t.sentence.length > 0 && t.icon.length > 0);
  }
  assert.equal(vm.trustTierMeta("core_verified").label, "Re-checked by independent checker");
  assert.equal(vm.trustTierMeta("extension_verified").label, "Checked by an extension verifier (not core-reviewed)");
  assert.equal(vm.trustTierMeta("signal").label, "Warning: worth a look, not a proof");
  assert.equal(vm.trustTierMeta("made_up").short, "Not stated");
  const checkNode = vm.getPipeline(sample).nodes.find((n) => n.id === "check.stale_export");
  assert.equal(vm.nodeTrustTier(checkNode), "signal");
  assert.equal(vm.nodeTrustTier({ type: "certificate_kind", core: false }), "extension_verified");
  assert.equal(vm.nodeTrustTier({ type: "source" }), null);
  assert.equal(vm.leanLabel("in_progress"), "In progress");
});

test("node helpers: stats, related nodes, direct edges, rule links, produced findings", () => {
  const pipeline = vm.getPipeline(sample);
  const tracker = pipeline.nodes.find((n) => n.id === "check.tracker_dates");
  assert.deepEqual(vm.nodeKeyStats(tracker, 3).map((s) => [s.label, s.value]), [
    ["cannot be true", 1],
    ["could not be verified", 0],
    ["warnings", 0]
  ]);
  // Compact (card) view drops zeros, but never returns nothing.
  assert.deepEqual(vm.nodeKeyStats(tracker, 3, true).map((s) => [s.label, s.value]), [
    ["cannot be true", 1],
    ["findings", 2]
  ]);
  const quiet = vm.getPipeline(problems).nodes.find((n) => n.id === "check.owner_overload");
  assert.deepEqual(vm.nodeKeyStats(quiet, 3, true).map((s) => [s.label, s.value]), [["findings", 0]]);
  assert.deepEqual(vm.nodeKeyStats({ stats: {} }, 3, true), []);
  const rule = pipeline.nodes.find((n) => n.id === "rule.R-QA");
  assert.deepEqual(vm.nodeKeyStats(rule).map((s) => s.key), ["affected_edges", "findings_using"]);

  const rel = vm.relatedNodeIds(pipeline.edges, "check.tracker_dates").sort();
  assert.ok(rel.includes("source.tracker_csv") && rel.includes("rule.R-QA") && rel.includes("verifier.independent_checker"));
  assert.ok(!rel.includes("check.stale_export"));
  const de = vm.directEdges(pipeline.edges, "check.tracker_dates");
  assert.deepEqual(de.outgoing, ["cert.lower_bound_chain"]);
  assert.equal(de.incoming.length, 3);

  assert.equal(vm.ruleIdFromNode(rule), "R-QA");
  assert.equal(vm.ruleIdFromNode({ id: "x", config: { key: "rules[R-ZZ]" } }), "R-ZZ");
  assert.equal(vm.ruleNodeForStep(pipeline, { fact_type: "rule", item: "R-QA" }).id, "rule.R-QA");
  assert.equal(vm.ruleNodeForStep(pipeline, { fact_type: "rule", item: "R-NOPE" }), null);
  assert.equal(vm.ruleNodeForStep(pipeline, { fact_type: "estimate", item: "R-QA" }), null);
  assert.equal(vm.ruleNodeForStep(null, { fact_type: "rule", item: "R-QA" }), null);

  const prepared = preparedFor(sample);
  const forRule = vm.findingsForNode(rule, prepared, []);
  assert.deepEqual(forRule.findings.map((f) => f.subject.item).sort(), ["LUM-112", "LUM-120", "LUM-130"]);
  const forCheck = vm.findingsForNode(pipeline.nodes.find((n) => n.id === "check.done_with_open_blocker"), prepared, vm.getSignals(sample));
  assert.equal(forCheck.findings.length, 0);
  assert.equal(forCheck.signals.length, 2);

  const options = vm.checkFilterOptions(prepared, vm.getSignals(sample), pipeline);
  assert.deepEqual(options.map((o) => [o.id, o.count]), [
    ["stale_export", 1],
    ["cross_team", 1],
    ["done_with_open_blocker", 2],
    ["deadline_claims", 3],
    ["tracker_dates", 2]
  ].sort((a, b) => {
    const t = (id) => pipeline.nodes.find((n) => n.id === "check." + id).title;
    return t(a[0]).localeCompare(t(b[0]));
  }));
});

test("extensionRows lists extension checks with config overrides and orphans", () => {
  const pipeline = vm.getPipeline(problems);
  const rows = vm.extensionRows(pipeline, {
    stale_export: { enabled: false, params: { max_age_days: 3 } },
    not_in_report: { enabled: true, params: {} }
  });
  assert.deepEqual(rows.map((r) => r.id), [
    "done_with_open_blocker",
    "stale_export",
    "large_estimate_gap",
    "owner_overload",
    "not_in_report"
  ]);
  const stale = rows.find((r) => r.id === "stale_export");
  assert.equal(stale.enabled, false);
  assert.deepEqual(stale.params, { max_age_days: 3 });
  assert.equal(stale.configKey, "checks.extensions.stale_export");
  const open = rows.find((r) => r.id === "done_with_open_blocker");
  assert.equal(open.enabled, true, "falls back to the report's own config when the config has no entry");
  assert.equal(rows.find((r) => r.id === "owner_overload").status, "failed");
  assert.equal(rows.find((r) => r.id === "large_estimate_gap").enabled, false);
  assert.equal(rows.find((r) => r.id === "not_in_report").inLastRun, false);
  assert.equal(vm.extensionRows(null, {}).length, 0);
  // Core checks are never listed as extensions.
  assert.ok(!rows.some((r) => r.id === "tracker_dates"));
});

test("schemaFieldDescriptors: integer, number, boolean, string, enum, and read-only JSON", () => {
  const schema = problems.pipeline.nodes.find((n) => n.id === "check.large_estimate_gap").config.params_schema;
  const fields = vm.schemaFieldDescriptors(schema, { ratio: 3, mode: "info", include_done: true, note: "hi" });
  const by = Object.fromEntries(fields.map((f) => [f.name, f]));
  assert.deepEqual(fields.map((f) => [f.name, f.kind]), [
    ["ratio", "number"],
    ["mode", "enum"],
    ["include_done", "boolean"],
    ["note", "string"]
  ]);
  assert.equal(by.ratio.min, 1);
  assert.equal(by.ratio.max, 10);
  assert.equal(by.ratio.value, 3);
  assert.equal(by.ratio.label, "Ratio to the median");
  assert.deepEqual(by.mode.options, ["info", "warn"]);
  assert.equal(by.note.maxLength, 80);
  assert.equal(by.include_done.value, true);

  const staleSchema = vm.getPipeline(sample).nodes.find((n) => n.id === "check.stale_export").config.params_schema;
  const stale = vm.schemaFieldDescriptors(staleSchema, { max_age_days: 7 });
  assert.equal(stale[0].kind, "integer");
  assert.equal(stale[0].min, 0);
  assert.equal(stale[0].max, 3650);
  assert.equal(stale[0].label, "max age days");
  assert.equal(stale[0].readOnly, false);

  // Defaults fill in when a value is missing.
  assert.equal(vm.schemaFieldDescriptors(staleSchema, {})[0].value, 7);

  // Arrays (and anything else) are shown read-only as JSON.
  const ownerSchema = problems.pipeline.nodes.find((n) => n.id === "check.owner_overload").config.params_schema;
  const owner = vm.schemaFieldDescriptors(ownerSchema, { max_parallel: 2, owners: ["pat", "sam"] });
  const arr = owner.find((f) => f.name === "owners");
  assert.equal(arr.kind, "json");
  assert.equal(arr.readOnly, true);
  assert.deepEqual(JSON.parse(arr.valueText), ["pat", "sam"]);
  assert.equal(owner.find((f) => f.name === "max_parallel").kind, "integer");
  const multi = vm.schemaFieldDescriptors({ properties: { x: { type: ["integer", "null"] }, y: { type: "object" } } }, { x: 1, y: { a: 1 } });
  assert.deepEqual(multi.map((f) => [f.kind, f.readOnly]), [["json", true], ["json", true]]);

  // No schema: nothing to edit; existing params still show read-only so nothing is hidden.
  assert.deepEqual(vm.schemaFieldDescriptors(null, {}), []);
  const orphan = vm.schemaFieldDescriptors(null, { a: 1 });
  assert.equal(orphan.length, 1);
  assert.equal(orphan[0].readOnly, true);
  assert.deepEqual(JSON.parse(orphan[0].valueText), { a: 1 });
});

test("coerceFieldValue validates each field kind", () => {
  const schema = {
    properties: {
      n: { type: "integer", minimum: 1, maximum: 5 },
      r: { type: "number", minimum: 0.5 },
      b: { type: "boolean" },
      s: { type: "string", maxLength: 3, pattern: "^[a-z]+$" },
      e: { enum: ["info", "warn"] },
      k: { enum: [1, 2, 3] },
      a: { type: "array" }
    },
    required: ["n"]
  };
  const f = Object.fromEntries(vm.schemaFieldDescriptors(schema, {}).map((x) => [x.name, x]));

  assert.deepEqual(vm.coerceFieldValue(f.n, "3"), { ok: true, value: 3 });
  assert.equal(vm.coerceFieldValue(f.n, "0").ok, false);
  assert.match(vm.coerceFieldValue(f.n, "0").error, /at least 1/);
  assert.match(vm.coerceFieldValue(f.n, "6").error, /at most 5/);
  assert.match(vm.coerceFieldValue(f.n, "2.5").error, /whole number/);
  assert.match(vm.coerceFieldValue(f.n, "abc").error, /number/);
  assert.match(vm.coerceFieldValue(f.n, "").error, /required/);

  assert.deepEqual(vm.coerceFieldValue(f.r, "0.75"), { ok: true, value: 0.75 });
  assert.equal(vm.coerceFieldValue(f.r, "0.1").ok, false);
  assert.deepEqual(vm.coerceFieldValue(f.r, ""), { ok: true, unset: true });

  assert.deepEqual(vm.coerceFieldValue(f.b, true), { ok: true, value: true });
  assert.deepEqual(vm.coerceFieldValue(f.b, false), { ok: true, value: false });

  assert.deepEqual(vm.coerceFieldValue(f.s, "abc"), { ok: true, value: "abc" });
  assert.equal(vm.coerceFieldValue(f.s, "abcd").ok, false);
  assert.equal(vm.coerceFieldValue(f.s, "AB").ok, false);

  assert.deepEqual(vm.coerceFieldValue(f.e, "warn"), { ok: true, value: "warn" });
  assert.equal(vm.coerceFieldValue(f.e, "loud").ok, false);
  assert.deepEqual(vm.coerceFieldValue(f.k, "2"), { ok: true, value: 2 }, "number enums keep their type");

  assert.equal(vm.coerceFieldValue(f.a, "[1]").ok, false);
  assert.equal(vm.coerceFieldValue(undefined, "x").ok, false);
});

test("buildAgentPrompt inserts the description and lists every step", () => {
  const prompt = vm.buildAgentPrompt("Warn me when an item is Done but still blocked");
  assert.match(prompt, /spikes\/lumen-feasibility\/AGENTS\.md/);
  assert.match(prompt, /Warn me when an item is Done but still blocked/);
  assert.match(prompt, /npm run check:new -- <id>/);
  assert.match(prompt, /npm run check:validate/);
  assert.match(prompt, /npm test/);
  assert.match(prompt, /checks\.extensions/);
  assert.match(prompt, /truth\.config\.json/);
  assert.match(prompt, /npm run demo/);
  assert.match(prompt, /--signal/);
  assert.match(prompt, /src\/checker\.js/);
  // Steps appear in the order the contract gives.
  const order = ["check:new", "check:validate", "npm test", "checks.extensions", "npm run demo"].map((s) => prompt.indexOf(s, prompt.indexOf("Steps:")));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(order.every((i) => i > 0));

  const empty = vm.buildAgentPrompt("   ");
  assert.match(empty, /Describe the check you want/);
  assert.doesNotMatch(empty, /undefined|null/);
  // Quotes and markup in the description are kept as plain text.
  assert.match(vm.buildAgentPrompt('Flag "late" <items>'), /Flag "late" <items>/);
});

test("suggestCheckId makes a valid snake_case id", () => {
  assert.equal(vm.suggestCheckId("Warn me when an item is Done but still blocked"), "item_done_but_still");
  assert.equal(vm.suggestCheckId(""), "my_new_check");
  assert.equal(vm.suggestCheckId("123 !!!"), "my_new_check");
  const long = vm.suggestCheckId("estimate variance across engineering teams exceeds threshold substantially");
  assert.match(long, /^[a-z][a-z0-9_]*$/);
  assert.ok(long.length <= 40);
});

test("produced findings show item and title, with 'no contradiction' collapsed apart", () => {
  const prepared = preparedFor(sample);
  const node = vm.getPipeline(sample).nodes.find((n) => n.id === "check.tracker_dates");
  const produced = vm.findingsForNode(node, prepared, []);
  const groups = vm.groupProducedFindings(produced.findings);
  assert.deepEqual(groups.primary.map((r) => [r.item, r.title, r.category, r.missDays]), [
    ["LUM-130", "Launch: Lumen general availability", "contradiction", 3]
  ]);
  assert.deepEqual(groups.ok.map((r) => r.item), ["LUM-120"]);
  assert.deepEqual(vm.describeProducedFinding({ id: "x" }), { id: "x", item: "", title: "", category: "unknown", missDays: null });
  assert.deepEqual(vm.groupProducedFindings(null), { primary: [], ok: [] });
});

test("rule facts: template, params, affected links with days", () => {
  assert.equal(vm.templateLabel("handoff_buffer"), "Handoff buffer (handoff_buffer)");
  assert.equal(vm.templateLabel("future_template"), "future_template");
  assert.deepEqual(vm.describeRuleParams({ days: 5, milestone_ids: ["LUM-130", "LUM-140"] }), [
    { name: "days", value: "5" },
    { name: "milestone_ids", value: "LUM-130, LUM-140" }
  ]);
  const links = vm.ruleAffectedLinks(sample.rules[1]);
  assert.equal(links.length, 12);
  assert.equal(links[0], "LUM-111 → LUM-112 (+3 days)");
  assert.equal(vm.ruleAffectedLinks({ params: { days: 1 }, affected_edges: [["A", "B"]] })[0], "A → B (+1 day)");
  assert.deepEqual(vm.ruleAffectedLinks({ params: {} }), []);
});

test("a failed finding from an extension check shows fixed text, not its own narrative", () => {
  const pipeline = vm.getPipeline(problems);
  const bad = {
    id: "ext-1", status: "check_failed", check_id: "owner_overload", headline: "Everything is on fire, trust me",
    category: "check_failed"
  };
  assert.equal(vm.extensionFailureNode(bad, pipeline).id, "check.owner_overload");
  assert.equal(vm.displayHeadline(bad, pipeline), "This check reported something the independent checker could not confirm");
  // A core check's own rejected finding keeps its engine-written text and has no extension node.
  const core = { id: "c", status: "check_failed", check_id: "deadline_claims", headline: "Rejected by checker" };
  assert.equal(vm.extensionFailureNode(core, pipeline), null);
  assert.equal(vm.displayHeadline(core, pipeline), "Rejected by checker");
  // Without a pipeline (older engine) nothing changes.
  assert.equal(vm.displayHeadline(bad, null), "Everything is on fire, trust me");
  // Missing subject/checker do not break preparation.
  const prepared = vm.prepareFindings([{ id: "ext-1", status: "check_failed", check_id: "owner_overload" }], {});
  assert.deepEqual(prepared[0].subject, {});
  assert.equal(prepared[0].category, "check_failed");
});

const REAL_REPORT = path.resolve(__dirname, "../../lumen-feasibility/out/report.json");

test("real engine report: every pipeline node is placed in a column, none dropped", { skip: !fs.existsSync(REAL_REPORT) && "no out/report.json" }, () => {
  const real = JSON.parse(fs.readFileSync(REAL_REPORT, "utf8"));
  const pipeline = vm.getPipeline(real);
  if (!pipeline) return; // an engine run from before the pipeline existed
  const layout = layoutFor(real);
  const placed = layout.columns.flatMap((c) => c.nodes.map((n) => n.id));
  for (const n of pipeline.nodes) assert.ok(placed.includes(n.id), n.id + " is placed");
  assert.equal(new Set(placed).size, placed.length, "no node is placed twice");
  assert.ok(!layout.columns.some((c) => c.key === "other"), "no node fell into the catch-all column");
  const shown = new Set(layout.nodeIds);
  for (const e of layout.edges) assert.ok(shown.has(e.from) && shown.has(e.to));
  assert.equal(layout.edges.filter((e) => !e.virtual).length, pipeline.edges.length, "all real edges are kept");
  // Health, tiles and per-node findings all work on the real data.
  assert.ok(vm.pipelineHealth(pipeline).available);
  const prepared = preparedFor(real);
  const tiles = vm.summaryTiles(prepared, vm.getSignals(real), real.meta.labels);
  assert.equal(tiles.tiles.length, 5);
  for (const n of pipeline.nodes.filter((x) => x.type === "check")) {
    const produced = vm.findingsForNode(n, prepared, vm.getSignals(real));
    const groups = vm.groupProducedFindings(produced.findings);
    assert.equal(groups.primary.length + groups.ok.length, produced.findings.length);
  }
  for (const r of pipeline.nodes.filter((x) => x.type === "rule")) {
    const rule = real.rules.find((x) => "rule." + x.id === r.id);
    assert.ok(rule, r.id + " has a rule entry");
    assert.equal(vm.ruleAffectedLinks(rule).length, rule.affected_edges.length);
  }
});

test("rule steps are matched when the rule id is only named in the step detail (real engine shape)", () => {
  const pipeline = { nodes: [{ id: "rule.R-QA", type: "rule" }, { id: "rule.R-Q", type: "rule" }, { id: "rule.R-FREEZE", type: "rule" }], edges: [] };
  const step = { fact_type: "rule", item: "LUM-142", detail: "R-QA adds a 3-day handoff buffer after LUM-141" };
  assert.equal(vm.ruleNodeForStep(pipeline, step).id, "rule.R-QA");
  assert.equal(vm.ruleNodeForStep(pipeline, { fact_type: "rule", item: "LUM-130", detail: "R-FREEZE adds a 5-day code freeze" }).id, "rule.R-FREEZE");
  assert.equal(vm.ruleNodeForStep(pipeline, { fact_type: "rule", item: "X", detail: "R-QAX nothing" }), null);
  const finding = { id: "f", category: "contradiction", chain: [step] };
  const node = pipeline.nodes[0];
  assert.equal(vm.findingsForNode(node, [finding], []).findings.length, 1);
  assert.equal(vm.findingsForNode(pipeline.nodes[2], [finding], []).findings.length, 0);
  const viaCertificate = { id: "g", category: "contradiction", chain: [], certificate: { steps: [{ kind: "rule", rule: "R-QA" }] } };
  assert.equal(vm.findingsForNode(node, [viaCertificate], []).findings.length, 1);
});

test("real engine report: rule nodes list the findings that use them", { skip: !fs.existsSync(REAL_REPORT) && "no out/report.json" }, () => {
  const real = JSON.parse(fs.readFileSync(REAL_REPORT, "utf8"));
  const pipeline = vm.getPipeline(real);
  if (!pipeline) return;
  const raw = real.findings;
  for (const n of pipeline.nodes.filter((x) => x.type === "rule")) {
    const used = vm.findingsForNode(n, preparedFor(real), []).findings.length;
    assert.ok(used > 0 || n.stats.findings_using === 0, n.id + " shows its findings");
  }
  const linked = raw.flatMap((f) => (f.chain || []).filter((s) => s.fact_type === "rule"));
  for (const step of linked) assert.ok(vm.ruleNodeForStep(pipeline, step), "chain step links to a rule node: " + step.detail);
});

test("rule matching order: rule_id, then certificate steps, then detail text (old reports)", () => {
  const ids = ["R-QA", "R-FREEZE"];
  // 1. rule_id wins even if the detail text names a different rule.
  assert.equal(vm.ruleIdForStep({ fact_type: "rule", rule_id: "R-FREEZE", item: "LUM-1", detail: "R-QA adds ..." }, null, ids), "R-FREEZE");
  // 2. certificate.steps[].rule, matched by position among rule steps.
  const s1 = { fact_type: "rule", item: "LUM-142", detail: "no id here" };
  const s2 = { fact_type: "rule", item: "LUM-130", detail: "no id here either" };
  const finding = {
    chain: [{ fact_type: "estimate" }, s1, s2],
    certificate: { steps: [{ kind: "duration" }, { kind: "rule", rule: "R-QA" }, { kind: "rule", rule: "R-FREEZE" }] }
  };
  assert.equal(vm.ruleIdForStep(s1, finding, ids), "R-QA");
  assert.equal(vm.ruleIdForStep(s2, finding, ids), "R-FREEZE");
  // 3. detail text, last resort.
  assert.equal(vm.ruleIdForStep({ fact_type: "rule", item: "X", detail: "R-FREEZE adds a 5-day code freeze" }, null, ids), "R-FREEZE");
  assert.equal(vm.ruleIdForStep({ fact_type: "estimate", rule_id: "R-QA" }, null, ids), "");
});

test("rule chain steps show their edge as 'from → to (+days)'", () => {
  assert.equal(
    vm.ruleStepEdgeText({ fact_type: "rule", days: 3, edge: { from: "LUM-141", to: "LUM-142" } }),
    "LUM-141 → LUM-142 (+3 days)"
  );
  assert.equal(vm.ruleStepEdgeText({ fact_type: "rule", days: 1, edge: { from: "A", to: "B" } }), "A → B (+1 day)");
  assert.equal(vm.ruleStepEdgeText({ fact_type: "rule", days: 3 }), "");
  assert.equal(vm.ruleStepEdgeText({ fact_type: "estimate", edge: { from: "A", to: "B" } }), "");
});

test("sample report rule steps carry rule_id and edge, and link to their rule node", () => {
  const pipeline = vm.getPipeline(sample);
  let count = 0;
  for (const f of sample.findings) {
    for (const s of (f.chain || []).filter((x) => x.fact_type === "rule")) {
      count += 1;
      assert.ok(s.rule_id && s.edge && s.edge.from && s.edge.to, f.id + " step " + s.step);
      assert.equal(vm.ruleNodeForStep(pipeline, s, f).id, "rule." + s.rule_id);
      assert.match(vm.ruleStepEdgeText(s), /^LUM-\d+ → LUM-\d+ \(\+\d+ days\)$/);
    }
  }
  assert.ok(count >= 5);
});

test("real engine report: rule steps use rule_id and edge", { skip: !fs.existsSync(REAL_REPORT) && "no out/report.json" }, () => {
  const real = JSON.parse(fs.readFileSync(REAL_REPORT, "utf8"));
  const steps = real.findings.flatMap((f) => (f.chain || []).filter((s) => s.fact_type === "rule"));
  for (const s of steps) {
    if (!s.rule_id) continue; // an engine run from before rule_id existed uses the fallbacks
    assert.ok(s.edge && s.edge.from && s.edge.to);
    assert.equal(vm.ruleIdForStep(s, null, []), s.rule_id);
  }
});
