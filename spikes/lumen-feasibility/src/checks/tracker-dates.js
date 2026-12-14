import { evaluateClaim } from './commitments.js';

export const manifest = {
  id: 'tracker_dates',
  title: 'Tracker due dates',
  question: 'Can each tracker due date still be met?',
  how_it_decides: 'Builds the shortest chain of blocked dates, minimum work and team rules that leads to each item with a due date. If the chain ends after the due date, the date is reported as a contradiction.',
  reads: ['tracker export (CSV)', 'team rules'],
  emits: 'lower_bound_chain',
  config_key: 'checks.date_contradiction',
  params: null,
  added_by: 'core',
  tests: ['test/verdicts.test.js'],
};

export function run(context) {
  const findings = context.commitments.filter(c => c.check === 'date_contradiction')
    .map(claim => evaluateClaim(context.dataset, claim, context.schedule));
  return { findings };
}
