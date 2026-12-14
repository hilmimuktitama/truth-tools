// Regression proof: findings must equal a saved baseline once the new fields are ignored.
// Usage: node tools/compare-baseline.js <baseline.json> [current.json]
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const [baselinePath, currentPath = new URL('../out/report.json', import.meta.url).pathname] = process.argv.slice(2);
if (!baselinePath) throw new Error('usage: node tools/compare-baseline.js <baseline.json> [current.json]');
// Additive fields: check_id/trust (registry) and chain-step rule_id/edge (rule links for the dashboard).
const stripStep = ({ rule_id, edge, ...step }) => step;
const strip = ({ check_id, trust, ...rest }) => (Array.isArray(rest.chain) ? { ...rest, chain: rest.chain.map(stripStep) } : rest);
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
const current = JSON.parse(readFileSync(currentPath, 'utf8'));
const same = isDeepStrictEqual(baseline.findings, current.findings.map(strip))
  && isDeepStrictEqual(baseline.summary, current.summary)
  && isDeepStrictEqual(baseline.rules, current.rules)
  && isDeepStrictEqual(baseline.coverage, current.coverage);
console.log(`${same ? 'EQUAL' : 'DIFFERENT'}: ${current.findings.length} findings vs ${baseline.findings.length} baseline (check_id, trust, generated_at ignored)`);
process.exit(same ? 0 : 1);
