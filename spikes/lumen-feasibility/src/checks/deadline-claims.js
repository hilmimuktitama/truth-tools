import { evaluateClaim } from './commitments.js';

export const manifest = {
  id: 'deadline_claims',
  title: 'Status report deadline claims',
  question: 'Can each date promised in the status report still be met?',
  how_it_decides: 'Builds the shortest chain of blocked dates, minimum work and team rules that leads to the promised item. If the chain ends after the promised date, the date is reported as a contradiction.',
  reads: ['status report claims', 'tracker export (CSV)', 'team rules'],
  emits: 'lower_bound_chain',
  config_key: 'checks.deadline_claim',
  params: null,
  added_by: 'core',
  tests: ['test/verdicts.test.js'],
};

export function run(context) {
  const findings = context.commitments.filter(c => c.check === 'deadline_claim')
    .map(claim => evaluateClaim(context.dataset, claim, context.schedule));
  return { findings };
}
