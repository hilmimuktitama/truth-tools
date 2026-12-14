import { earliestSchedule } from './schedule.js';
import { dateFromDay } from './dates.js';

// Option order is a fixed, documented priority, never generation order.
// Safer options come first and any option that waives a rule comes last:
//   0 unblock -> 1 shorten a rule -> 2 descope (shorten work) -> 3 re-estimate
//   -> 9 waive a rule.
// `decide_now` is sorted by this priority. `replan` (move the date, then split a
// dependency) never holds a waive and keeps its generation order. The flat order
// decide_now then replan therefore never starts with a waive while another option exists.
// Ties keep generation order (stable), so the output is deterministic.
export const OPTION_PRIORITY = {
  unblock: 0, rule: 1, descope: 2, re_estimate: 3,
};
export const WAIVE_PRIORITY = 9;
export const isWaive = option => option.kind === 'rule' && option.to === 0;
export function optionPriority(option) {
  if (isWaive(option)) return WAIVE_PRIORITY;
  return OPTION_PRIORITY[option.kind] ?? WAIVE_PRIORITY - 1;
}
export function sortOptions(list) {
  return list.map((option, index) => [option, index])
    .sort(([a, i], [b, j]) => optionPriority(a) - optionPriority(b) || i - j)
    .map(([option]) => option);
}

// Replay each proposed change against the whole graph, including parallel
// paths. A shorter proof alone need not change the item's lower bound.
export function optionsFor(dataset, certificate, date) {
  const { start, steps, deadlineDay, totalDays } = certificate;
  const target = steps.at(-1).item;
  const daysText = n => `${n} ${n === 1 ? 'day' : 'days'}`;
  const decide_now = [];
  const estimates = [];
  const finish = overrides => earliestSchedule(dataset, { overrides }).endOf(target);
  const effect = end => ({
    new_earliest: dateFromDay(end, dataset.today, dataset.calendar),
    meets_commitment: end <= deadlineDay,
  });
  const replan = [{
    kind: 'move_date', date, text: `Plan for ${date} at the earliest`, effect: effect(totalDays),
  }];

  function threshold(from, override) {
    if (!from || finish(override(0)) > deadlineDay) return null;
    let low = 0;
    let high = from;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      if (finish(override(mid)) <= deadlineDay) low = mid;
      else high = mid;
    }
    return { from, to: low, effect: effect(finish(override(low))) };
  }

  if (start.kind === 'blocked_until') {
    const change = threshold(start.day, value => ({ blocked: { [start.item]: value } }));
    if (change) decide_now.push({
      ...change, kind: 'unblock', item: start.item,
      text: `Unblock ${start.item} by ${dateFromDay(change.to, dataset.today, dataset.calendar)}`,
    });
  }
  for (const id of new Set(steps.filter(s => s.kind === 'rule').map(s => s.rule))) {
    const rule = dataset.rules.find(r => r.id === id);
    const change = threshold(rule.params.days, value => ({ ruleDays: { [id]: value } }));
    if (change) decide_now.push({
      ...change, kind: 'rule', ruleId: id,
      text: change.to ? `Shorten ${id} from ${change.from} to ${daysText(change.to)}` : `Waive ${id}`,
    });
  }
  let previous;
  for (const { item, days } of steps.filter(step => step.kind === 'duration')) {
    if (previous) {
      const split = effect(finish({ remove: { [item]: previous } }));
      replan.push({
        kind: 'remove_dependency', item, source: previous, effect: split,
        text: `Split ${item} from ${previous} (changes the plan) — new earliest: ${split.new_earliest}`,
      });
    }
    previous = item;
    const change = threshold(days, value => ({ duration: { [item]: { min: value } } }));
    if (!change) continue;
    decide_now.push({
      ...change, item, kind: 'descope',
      text: `Reduce the scope of ${item} to cut at least ${daysText(days - change.to)} of work`,
    });
    estimates.push({
      ...change, item, kind: 're_estimate',
      text: `Re-estimate ${item} at ${daysText(change.to)} instead of ${days} — only if you have evidence`,
    });
  }
  return { decide_now: sortOptions([...decide_now, ...estimates]), replan };
}
