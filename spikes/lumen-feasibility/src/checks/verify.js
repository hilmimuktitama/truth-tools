// The trusted gate between finders and the report. A finder is not trusted.
// Every finding is matched to a claim the core derived from the raw data.
// A proof must pass the independent checker. After that, every displayed field
// is rebuilt by the core builders from the accepted proof. The finder keeps
// only its id, check_id and the proof itself. Anything else becomes check_failed.
import { checkCertificate, checkWitness } from '../checker.js';
import { dateFromDay } from '../dates.js';
import { earliestSchedule } from '../schedule.js';
import {
  baseFinding, canonicalCertificate, canonicalWitness, commitments, contradictionFinding,
  evaluateClaim, noContradictionFinding, targetOf,
} from './commitments.js';
import { trustFor } from './kinds.js';
import { CAPS, clean } from './text.js';

const sourceOf = claimId => claimId.startsWith('tracker:') ? 'tracker' : 'status_report';

/** The claim a proof refutes, compared with the claim the checker re-derived from the raw files. */
export function bindingErrors(claim, proof, raw, today) {
  const errors = [];
  const expected = raw.claims.find(c => c.id === proof?.claimId);
  if (!expected) return [`unknown claim ${proof?.claimId}`];
  if (claim.id !== expected.id) errors.push(`finding ${claim.id} is not the claim ${expected.id} its proof refutes`);
  if (targetOf(claim) !== targetOf(expected) || claim.consumer !== expected.consumer || claim.kind !== expected.kind
      || raw.today !== today) {
    errors.push('claim subject or reference day differs from the raw files');
  }
  if (claim.by !== expected.by) errors.push(`committed date ${claim.by} differs from the raw claim date ${expected.by}`);
  if (claim.source !== sourceOf(expected.id)) errors.push(`source ${claim.source} differs from the raw claim source ${sourceOf(expected.id)}`);
  return errors;
}

const FAILED_ZERO = { hard_fact_days: 0, rule_days: 0, estimate_days: 0 };

/**
 * A check_failed finding. All text is fixed or comes from the checker. The
 * finder's own words are dropped. With no matching claim, the id, item and
 * title are a synthetic `<check>:finding-<n>` name, never a finder-chosen one.
 */
function failedFinding(dataset, entry, claim, syntheticId, errors) {
  const base = claim ? baseFinding(dataset, claim) : {
    id: syntheticId, kind: 'unknown', status: 'unknown', check_kind: entry.id,
    subject: { item: syntheticId, title: syntheticId, team: '', committed_date: null, source: entry.id },
    misses_by_days: null, earliest_possible: null, chain: [], attribution: { ...FAILED_ZERO },
    options: { decide_now: [], replan: [] }, unknowns: [],
  };
  return {
    ...base, status: 'check_failed', kind: 'unknown',
    misses_by_days: null, earliest_possible: null, chain: [], attribution: { ...FAILED_ZERO },
    options: { decide_now: [], replan: [] }, unknowns: [],
    headline: `${dataset.config.labels.check_failed} — not reported as a finding`,
    checker: { accepted: false, errors: errors.slice(0, 20).map(e => clean(e, CAPS.error)), checks: [] },
    check_id: entry.id, trust: 'signal',
  };
}

/**
 * Verify one finding returned by a finder. Returns the finding as it appears in
 * the report, with `check_id` and `trust`. Never throws.
 */
export function verifyFinding(dataset, raw, entry, finding, index = 0) {
  const syntheticId = `${entry.id}:finding-${index + 1}`;
  let claim = null;
  const fail = errors => failedFinding(dataset, entry, claim, syntheticId, errors);
  try {
    if (!finding || typeof finding !== 'object' || Array.isArray(finding)) return fail(['finder returned something that is not a finding']);
    if (typeof finding.id !== 'string' || !finding.id.trim() || finding.id.length > 200) return fail(['finding has no usable id (a text of 1 to 200 characters)']);
    const id = finding.id;
    const kindTrust = trustFor(entry.manifest.emits);
    if (kindTrust === 'signal') return fail(['a signal-only check may not return findings; it must return signals']);
    claim = commitments(dataset).find(c => c.id === id) ?? null;
    if (!claim) return fail([`finding ${clean(id, 80)} is not a claim derived from the raw files`]);
    if (dataset.config.checks[claim.check] !== true) return fail([`the ${claim.check} source of claim ${id} is switched off`]);
    const { certificate, witness } = finding;
    if (certificate && witness) return fail(['finding carries both a certificate and a witness']);
    if (!certificate && !witness) {
      if (finding.status !== 'unknown') return fail(['finding has no certificate, so it cannot be reported']);
      // The core decides whether the data really is missing. The finder cannot claim it.
      const core = evaluateClaim(dataset, claim, earliestSchedule(dataset));
      if (core.status !== 'unknown') return fail(['finder reported missing data, but the raw files hold what the check needs']);
      return { ...core, check_id: entry.id, trust: 'signal' };
    }
    if (raw.error) return fail([raw.error]);
    const proof = certificate ? canonicalCertificate(certificate) : canonicalWitness(witness);
    const checked = (certificate ? checkCertificate : checkWitness)(proof, 'min', { data: raw });
    const errors = [...checked.errors];
    if (checked.ok) {
      errors.push(...bindingErrors(claim, proof, raw, dataset.today));
      if (certificate && checked.date !== dateFromDay(proof.totalDays, dataset.today, dataset.calendar)) errors.push('calendar dates disagree');
    }
    if (!checked.ok || errors.length) return fail(errors);
    const accepted = { accepted: true, errors: [], checks: checked.checks };
    const built = certificate
      ? contradictionFinding(dataset, claim, proof, checked.date)
      : noContradictionFinding(dataset, claim, proof);
    return { ...built, checker: accepted, check_id: entry.id, trust: kindTrust };
  } catch (error) {
    return fail([`verification threw: ${error.message}`]);
  }
}

const SEVERITIES = ['info', 'warn'];
export const MAX_FINDINGS = 1000;
export const MAX_SIGNALS = 1000;

/** Validate the signals a finder returned and copy only the known fields. Throws a plain error on bad shape. */
export function normalizeSignals(entry, signals) {
  if (!Array.isArray(signals)) throw new Error('signals must be an array');
  if (signals.length > MAX_SIGNALS) throw new Error(`returned ${signals.length} signals; the limit is ${MAX_SIGNALS}`);
  const result = [];
  for (let i = 0; i < signals.length; i += 1) {
    const signal = signals[i];
    const where = `signal ${i + 1}`;
    if (!signal || typeof signal !== 'object') throw new Error(`${where} is not an object`);
    if (typeof signal.id !== 'string' || !signal.id) throw new Error(`${where} has no id`);
    if (typeof signal.headline !== 'string' || !signal.headline) throw new Error(`${where} has no headline`);
    if (!SEVERITIES.includes(signal.severity)) throw new Error(`${where} severity must be one of ${SEVERITIES.join(', ')}`);
    if (!signal.subject || typeof signal.subject !== 'object' || Array.isArray(signal.subject)) throw new Error(`${where} has no subject`);
    if (!Array.isArray(signal.evidence) || !signal.evidence.length) throw new Error(`${where} needs at least one evidence entry`);
    const evidence = signal.evidence.slice(0, 10).map(e => {
      if (!e || typeof e.source !== 'string' || typeof e.locator !== 'string') throw new Error(`${where} has an evidence entry without source and locator`);
      return { source: clean(e.source), locator: clean(e.locator), field: clean(e.field ?? ''), value: clean(e.value ?? '') };
    });
    const subject = Object.fromEntries(Object.entries(signal.subject).slice(0, 10)
      .filter(([, v]) => typeof v === 'string').map(([k, v]) => [clean(k, 40), clean(v)]));
    result.push({
      id: clean(signal.id, CAPS.id), check_id: entry.id, severity: signal.severity, subject,
      headline: clean(signal.headline, CAPS.headline), evidence, trust: 'signal',
    });
  }
  return result;
}
