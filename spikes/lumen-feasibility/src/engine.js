import { loadCheckerData } from './checker.js';
import { applies } from './config.js';
import { registry as defaultRegistry } from './checks/index.js';
import { commitments } from './checks/commitments.js';
import { executeCheck } from './checks/execute.js';
import { checkConfig, buildPipeline } from './checks/pipeline.js';
import { MAX_FINDINGS, normalizeSignals, verifyFinding } from './checks/verify.js';
import { CAPS, clean } from './checks/text.js';

export { buildCertificate, buildWitness } from './checks/commitments.js';

/** A finding counts as an item checked only when it is tied to a claim from the raw files. */
export const isBound = f => f.subject?.source === 'tracker' || f.subject?.source === 'status_report';

export function summarize(findings) {
  const summary = {
    contradictions: 0, below_threshold: 0, unknown: 0, check_failed: 0, no_contradiction_found: 0,
    items_checked: new Set(findings.filter(isBound).map(f => f.subject.item)).size,
  };
  for (const f of findings) {
    if (f.status === 'unknown') summary.unknown++;
    else if (f.status === 'below_threshold' && f.checker.accepted) summary.below_threshold++;
    else if (f.status !== 'checked' || !f.checker.accepted) summary.check_failed++;
    else if (f.kind === 'no_contradiction_found') summary.no_contradiction_found++;
    else summary.contradictions++;
  }
  return summary;
}

/** Run one finder. Fail closed: a throw, a timeout or a malformed result marks only that finder's node as failed. */
function runCheck(entry, dataset, params, raw, timeoutMs) {
  const result = executeCheck(entry, dataset, params, { timeoutMs });
  try {
    if (!result.ok) throw new Error(result.error);
    const output = result.output;
    if (!output || typeof output !== 'object') throw new Error('run(context) must return an object');
    if (output.findings !== undefined && !Array.isArray(output.findings)) throw new Error('findings must be an array');
    if ((output.findings?.length ?? 0) > MAX_FINDINGS) throw new Error(`returned ${output.findings.length} findings; the limit is ${MAX_FINDINGS}`);
    const signals = normalizeSignals(entry, output.signals ?? []);
    const findings = (output.findings ?? []).map((f, i) => verifyFinding(dataset, raw, entry, f, i));
    return { status: 'ok', error: null, findings, signals };
  } catch (error) {
    return { status: 'failed', error: clean(error?.message, CAPS.error), findings: [], signals: [] };
  }
}

/** One finding per claim across all finders. Core finders run first, so they win. */
function dedupe(dataset, entry, findings, owners) {
  return findings.map(f => {
    if (f.status === 'check_failed') return f;
    const first = owners.get(f.id);
    if (first !== undefined) {
      return { ...f, status: 'check_failed', kind: 'unknown', headline: `${dataset.config.labels.check_failed} — not reported as a finding`,
        misses_by_days: null, earliest_possible: null, chain: [], certificate: undefined, witness: undefined,
        attribution: { hard_fact_days: 0, rule_days: 0, estimate_days: 0 }, options: { decide_now: [], replan: [] }, unknowns: [],
        checker: { accepted: false, errors: [`duplicate finding for claim ${f.id}; first produced by ${first}`], checks: [] },
        check_id: entry.id, trust: 'signal' };
    }
    if (f.status !== 'check_failed') owners.set(f.id, entry.id);
    return f;
  }).map(f => { if (f.certificate === undefined) delete f.certificate; if (f.witness === undefined) delete f.witness; return f; });
}

export function analyze(dataset, { registry = defaultRegistry, timeoutMs } = {}) {
  let raw;
  try {
    raw = loadCheckerData({ dataDir: dataset.dataDir, configPath: dataset.configPath });
  } catch (error) {
    raw = { error: `Independent input check failed: ${error.message}` };
  }
  const outcomes = new Map();
  const owners = new Map();
  let findings = [];
  const signals = [];
  for (const entry of registry) {
    try {
      if (!entry.manifest) {
        outcomes.set(entry.id, { status: 'failed', error: clean(entry.loadError, CAPS.error), signals: [] });
        continue;
      }
      const config = checkConfig(dataset, entry);
      if (config.error) {
        outcomes.set(entry.id, { status: 'failed', error: clean(config.error, CAPS.error), signals: [] });
        continue;
      }
      if (!config.enabled) {
        outcomes.set(entry.id, { status: 'disabled', error: null, signals: [] });
        continue;
      }
      const outcome = runCheck(entry, dataset, config.params, raw, timeoutMs);
      outcome.findings = dedupe(dataset, entry, outcome.findings, owners);
      outcomes.set(entry.id, outcome);
      // Append in loops: spreading a large array into push() throws a RangeError.
      for (const finding of outcome.findings) findings.push(finding);
      for (const signal of outcome.signals) signals.push(signal);
    } catch (error) {
      outcomes.set(entry.id, { status: 'failed', error: clean(error?.message, CAPS.error), findings: [], signals: [] });
    }
  }
  // Keep the report order stable: status report claims, then tracker dates, then extension findings.
  const order = new Map(commitments(dataset).map((c, i) => [c.id, i]));
  findings = findings.map((f, i) => [f, i]).sort(([a, i], [b, j]) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || i - j)
    .map(([f]) => f);
  const { items } = dataset;
  const rules = dataset.rules.map(rule => ({
    ...rule, affected_edges: items.filter(item => applies(rule, item))
      .flatMap(item => item.deps.map(dep => [dep, item.id])),
  }));
  return {
    schema: 'truth-report/v2',
    meta: {
      today: dataset.today, generated_at: new Date().toISOString(), calendar: dataset.calendar,
      inputs: dataset.inputs, checker: { name: 'Lumen chain checker', version: '2.0', independent: true },
      lean: { status: 'planned', theorem: 'accepted refutation chains are lower bounds on every legal schedule' },
      labels: dataset.config.labels, checks: dataset.config.checks,
    },
    summary: summarize(findings), findings, signals,
    pipeline: buildPipeline({ dataset, registry, outcomes, findings, rules, raw }),
    rules,
    coverage: {
      items: items.length, with_dates: items.filter(i => i.plannedEndDay != null).length,
      with_durations: items.filter(i => i.estMin != null).length,
      with_dependencies: items.filter(i => i.deps.length).length,
    },
  };
}
