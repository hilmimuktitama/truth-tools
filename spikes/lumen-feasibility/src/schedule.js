import { edgeOffset } from './data.js';

export function scopeOf(dataset, root) {
  const scope = new Set();
  const stack = [root];
  while (stack.length) {
    const id = stack.pop();
    if (scope.has(id)) continue;
    const item = dataset.byId.get(id);
    scope.add(id);
    if (item.status !== 'done') stack.push(...item.deps);
  }
  return scope;
}

// A min pass with missing estimates computes lower bounds only. A row with
// unknown work anywhere in scope cannot be used as evidence of feasibility.
export function earliestSchedule(dataset, { phase = 'min', overrides = {} } = {}) {
  const rows = new Map();
  const visiting = new Set();
  function visit(id) {
    if (rows.has(id)) return rows.get(id);
    if (visiting.has(id)) throw new Error(`dependency cycle at ${id}`);
    visiting.add(id);
    const item = dataset.byId.get(id);
    const done = item.status === 'done';
    const estimate = overrides.duration?.[id]?.[phase] ?? (phase === 'min' ? item.estMin : item.estMax);
    const unknown = !done && estimate == null;
    const days = done ? 0 : estimate ?? 0;
    let start = done ? 0 : Math.max(0, overrides.blocked?.[id] ?? item.blockedDay ?? 0);
    let pred = null;
    let known = !unknown;
    if (!done) {
      for (const dep of item.deps) {
        if (overrides.remove?.[id] === dep) continue;
        const row = visit(dep);
        known &&= row.known;
        const offset = edgeOffset(dataset, id, dep, overrides);
        const candidate = row.end + offset.days;
        if (candidate > start) {
          start = candidate;
          pred = { item: dep, ...offset };
        }
      }
    }
    const row = { id, start, end: start + days, days, pred, unknown, known };
    rows.set(id, row);
    visiting.delete(id);
    return row;
  }
  for (const item of dataset.items) visit(item.id);

  function chainToEnd(id) {
    const steps = [];
    let row = rows.get(id);
    const total = row.end;
    while (true) {
      steps.push({
        kind: 'duration', item: row.id, days: row.days, runningDays: row.end,
        ...(row.unknown && { unknownAsZero: true }),
      });
      if (!row.pred) {
        steps.push(row.start > 0
          ? { kind: 'blocked_until', item: row.id, day: row.start, runningDays: row.start }
          : { kind: 'today', day: 0, runningDays: 0 });
        break;
      }
      if (row.pred.days > 0) {
        steps.push({
          kind: 'rule', rule: row.pred.ruleId, edge: [row.id, row.pred.item],
          days: row.pred.days, runningDays: row.start,
        });
      }
      row = rows.get(row.pred.item);
    }
    return { steps: steps.reverse(), total };
  }

  return {
    rows, schedule: [...rows.values()], chainToEnd,
    startOf: id => rows.get(id).start, endOf: id => rows.get(id).end,
  };
}
