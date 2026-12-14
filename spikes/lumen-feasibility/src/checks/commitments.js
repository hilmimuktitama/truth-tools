// Shared logic of the three core date finders. It builds the proof object for
// each commitment but never calls the checker: the registry verifies proofs.
import { dateFromDay } from '../dates.js';
import { optionsFor } from '../options.js';
import { scopeOf } from '../schedule.js';

export const targetOf = claim => claim.kind === 'needed_by' ? claim.provider : claim.item;

export function buildCertificate(dataset, claim, phase, schedule) {
  const chain = schedule.chainToEnd(targetOf(claim));
  const [start, ...steps] = chain.steps;
  if (start.kind === 'blocked_until') start.date = dataset.byId.get(start.item).blockedUntil;
  return {
    claimId: claim.id, case: phase, deadline: claim.by, deadlineDay: claim.byDay,
    start, steps, totalDays: chain.total, missesByDays: chain.total - claim.byDay,
  };
}

export function buildWitness(dataset, claim, phase, schedule) {
  const target = targetOf(claim);
  const scope = scopeOf(dataset, target);
  return {
    claimId: claim.id, case: phase, deadline: claim.by, deadlineDay: claim.byDay,
    schedule: schedule.schedule.filter(row => scope.has(row.id))
      .map(({ id, start, end, days }) => ({ id, start, end, days })),
    claimEndDay: schedule.endOf(target),
  };
}

/** Every commitment in report order, tagged with the config switch (`check`) that enables it. */
export function commitments(dataset) {
  const claims = dataset.claims.map(c => ({
    ...c, source: 'status_report', check: c.kind === 'needed_by' ? 'cross_team' : 'deadline_claim',
  }));
  for (const item of dataset.items) {
    if (item.plannedEnd) claims.push({
      id: `tracker:${item.id}`, item: item.id, kind: 'finish_by',
      by: item.plannedEnd, byDay: item.plannedEndDay, source: 'tracker', check: 'date_contradiction',
    });
  }
  return claims;
}

function gaps(dataset, claim) {
  const unknowns = [];
  const target = targetOf(claim);
  function add(item, field, why_needed) {
    unknowns.push({ item, field, why_needed });
  }
  if (claim.byDay == null) {
    add(target, claim.source === 'tracker' ? 'planned_end' : 'by', 'A valid committed date is required for comparison.');
  }
  if (claim.kind === 'needed_by' && !dataset.byId.has(claim.consumer)) {
    add(claim.consumer, 'consumer', 'Identify the team waiting for delivery.');
  }
  if (!dataset.byId.has(target)) {
    add(target, 'item', 'The work item is missing from the export.');
    return unknowns;
  }
  for (const id of scopeOf(dataset, target)) {
    const item = dataset.byId.get(id);
    if (item.status === 'done') continue;
    if (item.estMin == null) add(id, 'est_min_days', 'The minimum time for this work is unknown.');
    if ((item.blockedUntil || item.status === 'blocked') && item.blockedDay == null) {
      add(id, 'blocked_until_earliest', 'The earliest release from this block is unknown.');
    }
  }
  return unknowns;
}

function explain(dataset, certificate) {
  const { start, steps } = certificate;
  const attribution = { hard_fact_days: 0, rule_days: 0, estimate_days: 0 };
  const chain = [];
  function add(id, fact_type, detail, days, running, extra = {}) {
    chain.push({
      step: chain.length + 1, item: id, title: dataset.byId.get(id).title, fact_type, detail, days,
      date: dateFromDay(running, dataset.today, dataset.calendar), ...extra,
    });
    if (fact_type !== 'unknown_as_zero') attribution[`${fact_type}_days`] += days;
  }
  if (start.kind === 'blocked_until') {
    add(start.item, 'hard_fact', `Blocked until ${start.date}`, start.day, start.day);
  } else {
    add(steps[0].item, 'hard_fact', 'Count remaining work from today', 0, 0);
  }
  let previous;
  for (const step of steps) {
    const { item, days, runningDays } = step;
    if (step.kind === 'rule') {
      const rule = dataset.rules.find(r => r.id === step.rule);
      const name = rule.template === 'freeze_before' ? 'code freeze' : 'handoff buffer';
      add(step.edge[0], 'rule', `${step.rule} adds a ${days}-day ${name} after ${step.edge[1]}`, days, runningDays,
        { rule_id: step.rule, edge: { from: step.edge[1], to: step.edge[0] } });
      continue;
    }
    const prefix = previous ? `After ${previous}, ` : '';
    if (dataset.byId.get(item).status === 'done') {
      add(item, 'hard_fact', 'Already completed', 0, runningDays);
    } else if (step.unknownAsZero) {
      add(item, 'unknown_as_zero', prefix + 'duration unknown — counted as 0, so the real miss can only be larger', 0, runningDays);
    } else if (days === 0 && dataset.byId.get(item).isMilestone) {
      add(item, 'estimate', prefix + 'the milestone adds no further work', 0, runningDays);
    } else {
      add(item, 'estimate', prefix + `minimum work is ${days} ${days === 1 ? 'day' : 'days'}`, days, runningDays);
    }
    previous = item;
  }
  return { chain, attribution };
}

const fieldLabels = {
  est_min_days: 'minimum duration', blocked_until_earliest: 'unblock date',
  planned_end: 'committed date', by: 'claim date', item: 'work item', consumer: 'receiving team',
};

/** The claim-derived part of a finding. Every displayed field starts here, never from a finder. */
export function baseFinding(dataset, claim) {
  const id = targetOf(claim);
  const item = dataset.byId.get(id);
  return {
    id: claim.id, kind: 'unknown', status: 'unknown', check_kind: claim.check,
    subject: {
      item: id, title: item?.title ?? id, team: item?.team ?? '',
      committed_date: claim.byDay == null ? null : claim.by, source: claim.source,
      ...(claim.kind === 'needed_by' && { consumer: claim.consumer, consumer_team: dataset.byId.get(claim.consumer)?.team }),
    },
    misses_by_days: null, earliest_possible: null, chain: [],
    attribution: { hard_fact_days: 0, rule_days: 0, estimate_days: 0 },
    options: { decide_now: [], replan: [] }, unknowns: gaps(dataset, claim),
    checker: { accepted: false, errors: [], checks: [] },
  };
}

/** Headline and fields of a finding that has no proof because data is missing. */
export function unknownFinding(dataset, claim) {
  const base = baseFinding(dataset, claim);
  const fields = base.unknowns.map(g => `${fieldLabels[g.field]} for ${g.item}`).join(', ');
  return { ...base, headline: `${dataset.config.labels.unknown} — missing ${fields}` };
}

export function noContradictionFinding(dataset, claim, witness) {
  return {
    ...baseFinding(dataset, claim), status: 'checked', kind: 'no_contradiction_found',
    headline: dataset.config.labels.no_contradiction_found, witness,
  };
}

/** Every displayed field of a contradiction, rebuilt from a certificate by the core builders. */
export function contradictionFinding(dataset, claim, certificate, earliest) {
  const n = certificate.missesByDays;
  const below = n < dataset.config.checks.min_miss_days;
  const unit = dataset.calendar.mode === 'working_days' ? 'working day' : 'day';
  return {
    ...baseFinding(dataset, claim), status: below ? 'below_threshold' : 'checked', kind: claim.check, certificate,
    headline: `${below ? 'Below threshold' : dataset.config.labels.contradiction} — misses by at least ${n} ${unit}${n === 1 ? '' : 's'}`,
    misses_by_days: n, earliest_possible: earliest,
    ...explain(dataset, certificate), options: optionsFor(dataset, certificate, earliest),
  };
}

const pick = (source, keys) => Object.fromEntries(keys.filter(k => source?.[k] !== undefined).map(k => [k, source[k]]));

/** Copy only the fields the checker defines, so a finder cannot smuggle text inside a proof. */
export function canonicalCertificate(c) {
  return {
    ...pick(c, ['claimId', 'case', 'deadline', 'deadlineDay']),
    start: pick(c.start, ['kind', 'item', 'date', 'day', 'runningDays']),
    steps: c.steps.map(step => ({
      ...pick(step, ['kind', 'item', 'rule', 'days', 'runningDays', 'unknownAsZero']),
      ...(Array.isArray(step.edge) && { edge: [step.edge[0], step.edge[1]] }),
    })),
    ...pick(c, ['totalDays', 'missesByDays']),
  };
}

export function canonicalWitness(w) {
  return {
    ...pick(w, ['claimId', 'case', 'deadline', 'deadlineDay']),
    schedule: w.schedule.map(row => pick(row, ['id', 'start', 'end', 'days'])),
    ...pick(w, ['claimEndDay']),
  };
}

/** Build one unverified finding with the core builders. The registry verifies its proof. */
export function evaluateClaim(dataset, claim, schedule) {
  const id = targetOf(claim);
  const item = dataset.byId.get(id);
  const unknowns = gaps(dataset, claim);
  const miss = item && claim.byDay != null && schedule.endOf(id) > claim.byDay;
  if (unknowns.length && (!miss || unknowns.some(g => g.field !== 'est_min_days'))) {
    return unknownFinding(dataset, claim);
  }
  const proof = (miss ? buildCertificate : buildWitness)(dataset, claim, 'min', schedule);
  if (!miss) return noContradictionFinding(dataset, claim, proof);
  return contradictionFinding(dataset, claim, proof, dateFromDay(proof.totalDays, dataset.today, dataset.calendar));
}
