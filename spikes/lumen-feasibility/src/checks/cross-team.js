import { evaluateClaim } from './commitments.js';

export const manifest = {
  id: 'cross_team',
  title: 'Cross-team delivery claims',
  question: 'Can the providing team still deliver by the date another team needs it?',
  how_it_decides: 'Builds the shortest chain of blocked dates, minimum work and team rules that leads to the provider item. If the chain ends after the needed-by date, the delivery is reported as a contradiction.',
  reads: ['status report claims', 'tracker export (CSV)', 'team rules'],
  emits: 'lower_bound_chain',
  config_key: 'checks.cross_team',
  params: null,
  added_by: 'core',
  tests: ['test/verdicts.test.js'],
};

export function run(context) {
  const findings = context.commitments.filter(c => c.check === 'cross_team')
    .map(claim => evaluateClaim(context.dataset, claim, context.schedule));
  return { findings };
}
