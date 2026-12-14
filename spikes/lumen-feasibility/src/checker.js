import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Independent certificate and witness checker.
 *
 * This file is the trusted base. It imports nothing from the solver, the model
 * builder, the engine, the scheduler or the CSV loader (`data.js`): it parses
 * the three raw data files itself and re-derives every dependency, duration and
 * rule offset from them. A certificate is a claim about the data, not about Z3
 * and not about the loader that fed Z3.
 *
 * The caller must state which case it is trying to prove (`'min'` or `'max'`),
 * derived from the verdict, so a best-case chain cannot pass as a worst-case
 * proof and vice versa.
 */

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');

const STATUS_DONE = 'done';

/** Minimal RFC-4180-style CSV reader (quoted fields and doubled quotes). */
function splitCsv(text) {
  const source = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let position = 0;

  while (position < source.length) {
    const char = source[position];
    if (quoted) {
      if (char === '"') {
        if (source[position + 1] === '"') {
          field += '"';
          position += 2;
          continue;
        }
        quoted = false;
      } else {
        field += char;
      }
      position += 1;
      continue;
    }
    if (char === '"') {
      quoted = true;
      position += 1;
      continue;
    }
    if (char === ',') {
      row.push(field);
      field = '';
      position += 1;
      continue;
    }
    if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      position += 1;
      continue;
    }
    field += char;
    position += 1;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

const integer = (value) => Number.isSafeInteger(value);

/**
 * A blank or non-numeric estimate is missing data, not zero. `Number('') === 0`
 * would let an empty cell pass as a proven estimate.
 */
function readEstimate(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  return integer(Number(text)) ? Number(text) : null;
}

// Deliberately independent of the engine's UTC timestamp arithmetic. Walk the
// calendar one allowed date at a time and round at the requested boundary.
function parseDate(text) {
  const date = new Date(String(text).trim() + 'T00:00:00.000Z');
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== String(text).trim()) {
    throw new Error(`invalid date ${text}`);
  }
  return date;
}

function checkerCalendar(today, { mode, weekend, holidays }) {
  parseDate(today);
  if (!['calendar', 'working_days'].includes(mode) || !Array.isArray(weekend)
    || weekend.some(d => !integer(d) || d < 0 || d > 6) || new Set(weekend).size === 7) {
    throw new Error('invalid calendar');
  }
  holidays.forEach(parseDate);
  function advance(date, direction) {
    do {
      date.setUTCDate(date.getUTCDate() + direction);
    } while (mode === 'working_days' && (weekend.includes(date.getUTCDay())
      || holidays.includes(date.toISOString().slice(0, 10))));
  }
  function offset(text, block = false) {
    let target;
    try { target = parseDate(text); } catch { return null; }
    const date = parseDate(today);
    const direction = target >= date ? 1 : -1;
    let days = 0;
    while ((target - date) * direction > 0) {
      advance(date, direction);
      days += direction;
    }
    if (date > target && !block) return days - 1;
    if (date < target && block) return days + 1;
    return days;
  }
  function dateAt(day) {
    const date = parseDate(today);
    for (let i = 0; i < Math.abs(day); i++) {
      advance(date, Math.sign(day));
      if (date.getUTCFullYear() > 9999 || date.getUTCFullYear() < 0) throw new Error('date outside YYYY-MM-DD range');
    }
    return date.toISOString().slice(0, 10);
  }
  return { offset, dateAt };
}

/**
 * The blocked date cell when it holds text that is not a real calendar date
 * (2027-02-30). The checker treats that as missing data: a rolled-forward date
 * would move a block without any edit to the export.
 */
function invalidBlockedDate(item) {
  return (item.status === 'blocked' || item.blockedUntil != null) && item.blockedDay == null
    ? item.blockedUntil ?? '' : null;
}

/**
 * Read the raw export, rules and claims without going through `data.js`.
 * Deliberately small: it keeps only what a proof needs.
 */
export function loadCheckerData({ dataDir = DATA_DIR, configPath = join(dataDir, '..', 'truth.config.json') } = {}) {
  const claimsFile = readJson(join(dataDir, 'claims.json'));
  const config = readJson(configPath);
  if (config.estimates?.missing_duration_in_refutation !== 'zero_lower_bound') {
    throw new Error('unknown estimate policy');
  }
  const table = splitCsv(readFileSync(join(dataDir, 'lumen-export.csv'), 'utf8'));

  const today = String(claimsFile.today);
  // Every day offset below is relative to `today`, so an unreadable base date
  // is a broken input, not a claim that can be reported as UNKNOWN.
  const { offset, dateAt } = checkerCalendar(today, config.calendar);
  if (table.length === 0) throw new Error('lumen-export.csv is empty');
  const columns = new Map(table[0].map((name, position) => [name.trim(), position]));
  const cell = (row, name) => {
    const position = columns.get(name);
    if (position == null) throw new Error(`lumen-export.csv is missing column ${name}`);
    return (row[position] ?? '').trim();
  };

  const rows = new Map();
  for (const row of table.slice(1)) {
    const id = cell(row, 'id');
    if (!id) throw new Error('lumen-export.csv contains a row without an id');
    if (rows.has(id)) throw new Error(`duplicate work item id ${id}`);

    const estMin = readEstimate(cell(row, 'est_min_days'));
    const estMax = readEstimate(cell(row, 'est_max_days'));
    const blockedUntil = cell(row, 'blocked_until_earliest') || null;
    const dependsOn = cell(row, 'depends_on');

    const type = (columns.has('type') && cell(row, 'type')) || (estMin === 0 && estMax === 0 ? 'milestone' : 'task');
    rows.set(id, {
      type,
      plannedEnd: cell(row, 'planned_end'),
      id,
      title: cell(row, 'title'),
      status: cell(row, 'status'),
      estMin,
      estMax,
      deps: dependsOn ? dependsOn.split(';').map((value) => value.trim()).filter(Boolean) : [],
      blockedUntil,
      blockedDay: blockedUntil ? offset(blockedUntil, true) : null,
      isMilestone: type === 'milestone',
    });
  }

  const rules = config.rules.map(({ id, template, params }) => {
    const { days, milestone_ids, applies_to, into_types } = params;
    if (!integer(days) || days < 0) throw new Error(`invalid gap for ${id}`);
    let matches;
    if (template === 'freeze_before' && Array.isArray(milestone_ids)) {
      matches = item => milestone_ids.includes(item.id);
    } else if (template === 'handoff_buffer' && applies_to === 'into_non_milestones') {
      matches = item => !item.isMilestone;
    } else if (template === 'handoff_buffer' && (applies_to === 'into_types' || applies_to == null) && Array.isArray(into_types)) {
      matches = item => into_types.includes(item.type);
    } else throw new Error(`invalid rule ${id}`);
    return { id, days, matches };
  });

  const claims = claimsFile.claims.map(claim => ({ ...claim, byDay: offset(claim.by) }));
  for (const item of rows.values()) {
    if (item.plannedEnd) {
      claims.push({
        id: `tracker:${item.id}`, kind: 'finish_by', item: item.id,
        by: item.plannedEnd, byDay: offset(item.plannedEnd),
      });
    }
  }
  if (new Set(claims.map(c => c.id)).size !== claims.length) throw new Error('ambiguous claim IDs');

  for (const row of rows.values()) {
    for (const dep of row.deps) {
      if (!rows.has(dep)) throw new Error(`${row.id} depends on unknown item ${dep}`);
    }
  }

  return { today, dateAt, items: [...rows.values()], byId: rows, rules, claims };
}

/** The item whose finish the chain must prove. */
function chainTarget(claim) {
  return claim.kind === 'needed_by' ? claim.provider : claim.item;
}

/**
 * The item and its transitive prerequisites: the only items a witness may and
 * must contain. Derived from the raw CSV rows this file parsed itself, so a
 * witness cannot widen or narrow the claim's scope.
 */
function witnessScope(data, rootId) {
  const scope = new Set();
  const pending = [rootId];
  while (pending.length > 0) {
    const id = pending.pop();
    if (scope.has(id)) continue;
    const item = data.byId.get(id);
    if (!item) continue;
    scope.add(id);
    if (item.status !== STATUS_DONE) pending.push(...item.deps);
  }
  return scope;
}

/** Re-derive the required offset between a dependency's end and the target's start. */
function requiredOffset(data, targetId, sourceId) {
  const target = data.byId.get(targetId);
  if (!target) return null;
  // Nothing may constrain a finished item: it already ends at day 0.
  if (target.status === STATUS_DONE) return 0;
  return Math.max(0, ...data.rules.filter(rule => rule.matches(target)).map(rule => rule.days));
}

/**
 * Days an item occupies in a proof chain. A done item is already finished, so
 * it contributes 0 days whatever its historical estimate. A missing estimate
 * returns null and needs an explicit zero lower bound in a min proof.
 */
function expectedDuration(item, phase) {
  if (item.status === STATUS_DONE) return 0;
  return phase === 'min' ? item.estMin : item.estMax;
}

/**
 * Verify an "impossible"/"misses" certificate in the case the verdict requires.
 *
 * @param {object} certificate
 * @param {'min'|'max'} expectedCase
 * @param {{data?: object}} [options] parsed checker data (defaults to the raw files)
 * @returns {{ok: boolean, errors: string[], checks: string[]}}
 */
export function checkCertificate(certificate, expectedCase, { data = loadCheckerData() } = {}) {
  const errors = [];
  const checks = [];

  if (expectedCase !== 'min' && expectedCase !== 'max') {
    return {
      ok: false,
      errors: [`expected case must be "min" or "max", got ${JSON.stringify(expectedCase)}`],
      checks,
    };
  }

  const claim = data.claims.find((entry) => entry.id === certificate?.claimId);
  if (!claim) {
    return { ok: false, errors: [`unknown claim ${certificate?.claimId}`], checks };
  }
  if (claim.kind !== 'finish_by' && claim.kind !== 'needed_by') {
    errors.push(`claim ${claim.id} has unsupported kind ${claim.kind}`);
    return { ok: false, errors, checks };
  }
  // A certificate for an item the export does not contain has nothing to
  // prove: reject it like a forged claim instead of reading a missing row.
  const target = chainTarget(claim);
  if (!data.byId.has(target)) {
    return {
      ok: false,
      errors: [`claim ${claim.id} names work item ${target}, which is not in the export`],
      checks,
    };
  }
  if (certificate.case !== expectedCase) {
    errors.push(
      `certificate case ${JSON.stringify(certificate.case)} != expected ${JSON.stringify(expectedCase)}`
      + ` for this verdict`,
    );
  }

  const deadlineDay = claim.byDay;
  if (deadlineDay == null) {
    errors.push(`claim ${claim.id} has no usable date (${JSON.stringify(claim.by ?? '')})`);
  }
  if (certificate.deadline !== claim.by) {
    errors.push(`certificate deadline ${certificate.deadline} != claim date ${claim.by}`);
  }
  if (certificate.deadlineDay !== deadlineDay) {
    errors.push(`certificate deadlineDay ${certificate.deadlineDay} != recomputed ${deadlineDay}`);
  } else if (deadlineDay != null) {
    checks.push(`deadline ${claim.by} = day ${deadlineDay} from today`);
  }

  const start = certificate.start;
  if (!start) {
    errors.push('certificate has no start fact');
    return { ok: false, errors, checks };
  }
  if (!integer(start.runningDays)) errors.push('start.runningDays is not an integer');

  if (start.kind === 'blocked_until') {
    const item = data.byId.get(start.item);
    if (!item) {
      errors.push(`start fact names unknown item ${start.item}`);
    } else {
      if (item.status === STATUS_DONE) errors.push(`${item.id} is done and cannot supply a blocked start`);
      if (item.blockedUntil == null || item.blockedUntil !== start.date) {
        errors.push(`${start.item} is blocked until ${item.blockedUntil}, certificate says ${start.date}`);
      }
      const badBlockedDate = invalidBlockedDate(item);
      if (badBlockedDate != null) {
        errors.push(
          `${start.item} has no usable blocked_until_earliest in the export (${JSON.stringify(badBlockedDate)})`,
        );
      }
      if (start.day !== item.blockedDay) {
        errors.push(`${start.item} blocked day ${start.day} does not match ${item.blockedUntil}`);
      }
      if (start.runningDays !== start.day) {
        errors.push(`start runningDays ${start.runningDays} != day ${start.day}`);
      }
      checks.push(`${start.item} blocked until ${start.date} (day ${start.day})`);
    }
  } else if (start.kind === 'today') {
    if (start.day !== 0 || start.runningDays !== 0) errors.push('today start fact must be day 0');
    checks.push('chain starts today (day 0)');
  } else {
    errors.push(`unknown start fact kind ${start.kind}`);
  }

  let running = start.runningDays;
  let lastItem = null;
  let pendingRule = null;
  const usedItems = new Set();
  const steps = Array.isArray(certificate.steps) ? certificate.steps : [];
  if (steps[0]?.kind !== 'duration') errors.push('certificate must start with an item duration');

  if (start.kind === 'blocked_until' && steps[0]?.kind === 'duration' && steps[0].item !== start.item) {
    errors.push(`first duration ${steps[0].item} does not match blocked item ${start.item}`);
  }
  if (start.kind === 'today' && steps[0]?.kind === 'duration') {
    const first = data.byId.get(steps[0].item);
    if (first?.status !== STATUS_DONE && first?.blockedDay != null && first.blockedDay > 0) {
      errors.push(`chain starts today but ${first.id} is blocked until ${first.blockedUntil}`);
    }
  }

  steps.forEach((step, index) => {
    if (!integer(step?.days)) {
      errors.push(`step ${index} days is not an integer`);
      return;
    }
    running += step.days;
    if (step.runningDays !== running) {
      errors.push(`step ${index} runningDays ${step.runningDays} != recomputed ${running}`);
    }

    if (step.kind === 'duration') {
      const item = data.byId.get(step.item);
      if (!item) {
        errors.push(`step ${index} names unknown item ${step.item}`);
        return;
      }
      if (usedItems.has(step.item)) errors.push(`item ${step.item} appears twice in the chain`);
      usedItems.add(step.item);

      const expected = expectedDuration(item, expectedCase);
      if (expected == null) {
        if (expectedCase !== 'min' || step.days !== 0 || step.unknownAsZero !== true) {
          errors.push(`${item.id} has no usable est_${expectedCase}_days in the export, requires an explicit min zero bound`);
        }
      } else if (step.unknownAsZero) {
        errors.push(`${item.id} has a known duration`);
      } else if (step.days !== expected) {
        errors.push(
          `${step.item} duration ${step.days} != ${expectedCase} estimate ${expected}`
          + (item.status === STATUS_DONE ? ' (item is already done)' : ''),
        );
      }
      if (step.days < 0) errors.push(`${step.item} has a negative duration`);

      if (lastItem !== null) {
        // A finished item ends at day 0 whatever happened before it, so a chain
        // may not continue into it: no dependency or rule applies there.
        if (item.status === STATUS_DONE) {
          errors.push(`${item.id} is already done; no dependency or rule applies into it`);
          return;
        }
        if (!item.deps.includes(lastItem)) {
          errors.push(`${step.item} does not depend on ${lastItem} (fake dependency link)`);
        }
        const required = requiredOffset(data, step.item, lastItem);
        const recorded = pendingRule ? pendingRule.days : 0;
        if (required !== recorded) {
          errors.push(
            `${step.item} <- ${lastItem} needs a ${required}-day rule offset, chain records ${recorded}`,
          );
        }
      }
      lastItem = step.item;
      pendingRule = null;
      return;
    }

    if (step.kind === 'rule') {
      const rule = data.rules.find((entry) => entry.id === step.rule);
      if (!rule) {
        errors.push(`step ${index} names unknown rule ${step.rule}`);
        return;
      }
      if (step.days !== rule.days) {
        errors.push(`${rule.id} is ${rule.days} days in truth.config.json, chain uses ${step.days}`);
      }
      if (!Array.isArray(step.edge) || step.edge.length !== 2) {
        errors.push(`rule step ${index} has no edge pair`);
        return;
      }
      const [edgeTarget, source] = step.edge;
      if (source !== lastItem) {
        errors.push(`rule step applies to ${source}, but the last chain item is ${lastItem}`);
      }
      const next = steps[index + 1];
      if (!next || next.kind !== 'duration') {
        errors.push(`rule step ${index} is not followed by a duration step`);
      } else if (next.item !== edgeTarget) {
        errors.push(`rule step edge target ${edgeTarget} != next duration ${next.item}`);
      }
      const targetItem = data.byId.get(edgeTarget);
      if (!targetItem) {
        errors.push(`rule step names unknown target ${edgeTarget}`);
        return;
      }
      if (targetItem.status === STATUS_DONE) {
        errors.push(`no rule applies into ${edgeTarget}: the item is already done`);
      }
      if (!targetItem.deps.includes(source)) {
        errors.push(`${edgeTarget} does not depend on ${source} (fake rule application)`);
      }
      const required = requiredOffset(data, edgeTarget, source);
      if (required !== step.days) {
        errors.push(
          `${rule.id} does not apply to ${edgeTarget} <- ${source} with ${step.days} days`
          + ` (expected ${required})`,
        );
      }
      if (!rule.matches(targetItem)) errors.push(`${rule.id} does not apply to ${edgeTarget}`);
      checks.push(`${rule.id}: ${source} -> ${edgeTarget} +${step.days} days`);
      pendingRule = step;
      return;
    }

    errors.push(`step ${index} has unknown kind ${step.kind}`);
  });

  if (pendingRule) errors.push('certificate ends with a rule offset, not an item duration');
  if (lastItem !== target) {
    errors.push(`chain ends at ${lastItem}, not at the claimed item ${target}`);
  }

  const total = running;
  if (certificate.totalDays !== total) {
    errors.push(`certificate totalDays ${certificate.totalDays} != recomputed ${total}`);
  }
  const misses = total - deadlineDay;
  if (certificate.missesByDays !== misses) {
    errors.push(`certificate missesByDays ${certificate.missesByDays} != recomputed ${misses}`);
  }
  if (!(total > deadlineDay)) {
    errors.push(`chain total ${total} does not exceed deadline ${deadlineDay}`);
  } else {
    checks.push(
      `chain total ${total} days > deadline ${deadlineDay} days (misses by ${misses})`,
    );
  }
  if (usedItems.size === 0) errors.push('certificate has no durations');

  if (!integer(total)) errors.push('invalid total');
  if (!errors.length) {
    try {
      return { ok: true, errors, checks, date: data.dateAt(total) };
    } catch (error) {
      errors.push(error.message);
    }
  }
  return { ok: false, errors, checks };
}

/**
 * Verify a witness schedule in the case the verdict requires.
 *
 * A witness proves one claim, so it lists exactly the claim item and its
 * transitive prerequisites. The checker derives that scope itself from the raw
 * CSV: an in-scope item that is absent or that has no usable estimate is an
 * error, an out-of-scope item is an error, and missing data on an out-of-scope
 * item cannot affect the result.
 *
 * A `'max'` witness must use exactly the worst-case estimate for every item
 * that is not done; a `'min'` witness must use exactly the optimistic estimate.
 * Done items finish on day 0 and have no remaining duration.
 *
 * @param {object} witness
 * @param {'min'|'max'} expectedCase
 * @param {{data?: object}} [options] parsed checker data (defaults to the raw files)
 * @returns {{ok: boolean, errors: string[], checks: string[]}}
 */
export function checkWitness(witness, expectedCase, { data = loadCheckerData() } = {}) {
  const errors = [];
  const checks = [];

  if (expectedCase !== 'min' && expectedCase !== 'max') {
    return {
      ok: false,
      errors: [`expected case must be "min" or "max", got ${JSON.stringify(expectedCase)}`],
      checks,
    };
  }

  const claim = data.claims.find((entry) => entry.id === witness?.claimId);
  if (!claim) return { ok: false, errors: [`unknown claim ${witness?.claimId}`], checks };
  if (!['finish_by', 'needed_by'].includes(claim.kind)) return { ok: false, errors: ['unsupported claim'], checks };
  const target = chainTarget(claim);
  // A witness for an item the export does not contain proves nothing: reject it
  // instead of reading a row that was never scheduled.
  if (!data.byId.has(target)) {
    return {
      ok: false,
      errors: [`claim ${claim.id} names work item ${target}, which is not in the export`],
      checks,
    };
  }
  if (!Array.isArray(witness.schedule)) return { ok: false, errors: ['witness has no schedule'], checks };
  if (witness.case !== expectedCase) {
    errors.push(
      `witness case ${JSON.stringify(witness.case)} != expected ${JSON.stringify(expectedCase)}`
      + ` for this verdict`,
    );
  }

  const deadlineDay = claim.byDay;
  if (deadlineDay == null) {
    errors.push(`claim ${claim.id} has no usable date (${JSON.stringify(claim.by ?? '')})`);
  }
  if (witness.deadline !== claim.by) {
    errors.push(`witness deadline ${witness.deadline} != claim date ${claim.by}`);
  }
  if (witness.deadlineDay !== deadlineDay) {
    errors.push(`witness deadlineDay ${witness.deadlineDay} != recomputed ${deadlineDay}`);
  }

  // A witness proves one claim, so it covers exactly the claim item and its
  // transitive prerequisites. The checker derives that scope itself from the
  // CSV: an in-scope item that is missing makes the witness incomplete, and an
  // out-of-scope item (however well estimated) is not part of this proof.
  const scope = witnessScope(data, target);

  const rows = new Map();
  let incomplete = false;
  for (const row of witness.schedule) {
    if (!row || !data.byId.has(row.id)) {
      errors.push(`witness names unknown item ${row?.id}`);
      incomplete = true;
      continue;
    }
    if (!scope.has(row.id)) {
      errors.push(
        `witness includes ${row.id}, which is outside the scope of claim ${claim.id}`
        + ` (${target} and its prerequisites)`,
      );
      incomplete = true;
      continue;
    }
    if (rows.has(row.id)) {
      errors.push(`witness repeats item ${row.id}`);
      incomplete = true;
    }
    rows.set(row.id, row);
  }
  for (const id of [...scope].sort()) {
    if (!rows.has(id)) {
      errors.push(`witness is missing item ${id}`);
      incomplete = true;
    }
  }
  if (incomplete) return { ok: false, errors, checks };

  const scopeItems = [...scope].sort().map((id) => data.byId.get(id));
  for (const item of scopeItems) {
    const row = rows.get(item.id);
    if (![row.start, row.end, row.days].every(integer)) {
      errors.push(`${item.id} witness values are not integers`);
      continue;
    }
    if (row.end - row.start !== row.days) {
      errors.push(`${item.id} days ${row.days} != end-start ${row.end - row.start}`);
    }
    if (item.status === STATUS_DONE) {
      if (row.end !== 0 || row.days !== 0) errors.push(`${item.id} is done and must occupy zero remaining days at day 0`);
      continue;
    }
    const expected = expectedDuration(item, expectedCase);
    if (expected == null) {
      errors.push(`${item.id} has no usable est_${expectedCase}_days in the export`);
    } else if ((item.estMin != null && row.days < item.estMin) || (item.estMax != null && row.days > item.estMax)) {
      errors.push(`${item.id} duration ${row.days} outside [${item.estMin}, ${item.estMax}]`);
    }
    const badBlockedDate = invalidBlockedDate(item);
    if (badBlockedDate != null) {
      errors.push(
        `${item.id} has no usable blocked_until_earliest in the export (${JSON.stringify(badBlockedDate)});`
        + ' a witness cannot use it',
      );
    }
    if (expected != null && row.days !== expected) {
      errors.push(`${item.id} duration ${row.days} != ${expectedCase} estimate ${expected}`);
    }
    if (row.start < 0) errors.push(`${item.id} starts before today (day ${row.start})`);
    if (item.blockedDay != null && row.start < item.blockedDay) {
      errors.push(`${item.id} starts day ${row.start} before unblock day ${item.blockedDay}`);
    }
    for (const dep of item.deps) {
      const required = requiredOffset(data, item.id, dep);
      const depRow = rows.get(dep);
      const earliest = depRow.end + required;
      if (row.start < earliest) {
        errors.push(
          `${item.id} starts day ${row.start} before dependency ${dep} finishes day ${depRow.end}`
          + (required ? ` + ${required} rule days` : ''),
        );
      }
    }
  }

  const claimRow = rows.get(target);
  if (claimRow.end > deadlineDay) {
    errors.push(`${target} ends day ${claimRow.end}, after deadline day ${deadlineDay}`);
  }
  if (witness.claimEndDay !== claimRow.end) {
    errors.push(`witness claimEndDay ${witness.claimEndDay} != ${target} end ${claimRow.end}`);
  }
  if (errors.length === 0) {
    checks.push(
      `witness covers exactly the ${scopeItems.length} items in ${target}'s scope`
      + ' (the claim item and its transitive prerequisites)',
    );
    checks.push(
      `all ${scopeItems.length} durations, dependencies, blocks and rules hold inside the scope`,
    );
    checks.push(`every in-scope item uses its ${expectedCase} estimate (done items end on day 0)`);
    checks.push(`${target} ends ${claim.by} or earlier (day ${claimRow.end} <= ${deadlineDay})`);
  }

  return { ok: errors.length === 0, errors, checks };
}
