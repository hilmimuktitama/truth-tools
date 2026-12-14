import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataset } from '../src/data.js';
import { earliestSchedule } from '../src/schedule.js';
import { analyze, buildCertificate, buildWitness } from '../src/engine.js';
import { checkCertificate, checkWitness, loadCheckerData } from '../src/checker.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataset = loadDataset();
const analysis = await analyze(dataset);
const byId = (id) => analysis.findings.find((claim) => claim.id === id);
// Max-case evidence remains a checker regression test only.
const maxSchedule = earliestSchedule(dataset, { phase: 'max' });
const mobileMax = buildWitness(dataset, dataset.claims.find(c => c.id === 'C3-MOBILE-V3'), 'max', maxSchedule);
const clone = (value) => structuredClone(value);

test('the independent checker accepts the real launch certificate', () => {
  const launch = byId('C1-LAUNCH');
  const result = checkCertificate(launch.certificate, 'min');
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.ok(result.checks.some((line) => /chain total 40 days > deadline 37 days/.test(line)));
});

test('checker rejects a certificate with a wrong duration', () => {
  const launch = byId('C1-LAUNCH');
  const tampered = clone(launch.certificate);
  tampered.steps[0].days = 5; // LUM-141 est_min_days is 6
  const result = checkCertificate(tampered, 'min');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /LUM-141 duration 5 != min estimate 6/.test(line)));
});

test('checker rejects a fake dependency link', () => {
  const launch = byId('C1-LAUNCH');
  const tampered = clone(launch.certificate);
  // LUM-113 has the same 5-day min estimate, but LUM-142 does not depend on it.
  tampered.steps[2].item = 'LUM-113';
  const result = checkCertificate(tampered, 'min');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /does not depend on LUM-141/.test(line)));
  assert.ok(result.errors.some((line) => /rule step applies to LUM-142, but the last chain item is LUM-113/.test(line)));
});

test('checker rejects bad arithmetic', () => {
  const launch = byId('C1-LAUNCH');
  const tampered = clone(launch.certificate);
  tampered.totalDays += 1;
  const result = checkCertificate(tampered, 'min');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /totalDays 41 != recomputed 40/.test(line)));
});

test('checker rejects a rule offset that does not match truth.config.json', () => {
  const launch = byId('C1-LAUNCH');
  const tampered = clone(launch.certificate);
  const qa = tampered.steps.find((step) => step.kind === 'rule' && step.rule === 'R-QA');
  qa.days = 2;
  const result = checkCertificate(tampered, 'min');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /R-QA is 3 days in truth.config.json, chain uses 2/.test(line)));
});

test('checker rejects a certificate that does not exceed the deadline', () => {
  const launch = byId('C1-LAUNCH');
  const tampered = clone(launch.certificate);
  tampered.deadlineDay = 40; // moving the deadline to the earliest finish makes the "proof" moot
  const result = checkCertificate(tampered, 'min');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /deadlineDay 40 != recomputed 37/.test(line)));
});

test('checker accepts the optimistic max-case certificate', () => {
  const claim = dataset.claims.find(c => c.id === 'C2-PAYMENTS-GA');
  const certificate = buildCertificate(dataset, claim, 'max', maxSchedule);
  const result = checkCertificate(certificate, 'max');
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(certificate.case, 'max');
});

function asMaxCase(certificate) {
  const converted = clone(certificate);
  converted.case = 'max';
  let running = converted.start.runningDays;
  for (const step of converted.steps) {
    if (step.kind === 'duration') {
      step.days = dataset.byId.get(step.item).estMax;
    }
    running += step.days;
    step.runningDays = running;
  }
  converted.totalDays = running;
  converted.missesByDays = running - converted.deadlineDay;
  return converted;
}

test('a max-case chain is rejected as proof of a best-case IMPOSSIBLE claim', () => {
  const launch = byId('C1-LAUNCH');
  const maxCase = asMaxCase(launch.certificate);

  // The chain is internally valid as a max case...
  assert.equal(checkCertificate(maxCase, 'max').ok, true);

  // ...but it must not pass for the IMPOSSIBLE-EVEN-IN-BEST verdict, which
  // requires case === 'min' and min durations.
  const result = checkCertificate(maxCase, 'min');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /certificate case "max" != expected "min"/.test(line)));
  assert.ok(result.errors.some((line) => /LUM-141 duration 8 != min estimate 6/.test(line)));
});

test('checker accepts the worst-case witness schedule for Mobile v3.0', () => {
  const result = checkWitness(mobileMax, 'max');
  assert.equal(result.ok, true, result.errors.join('\n'));
  // The witness covers LUM-120 and its transitive prerequisites only.
  assert.deepEqual(
    mobileMax.schedule.map((row) => row.id).sort(),
    ['LUM-111', 'LUM-112', 'LUM-120', 'LUM-121', 'LUM-122', 'LUM-123'],
  );
});

test('checker rejects a witness that omits an in-scope item', () => {
  const ga = byId('C2-PAYMENTS-GA'); // scope: LUM-118, LUM-112, LUM-111, LUM-113
  const tampered = clone(ga.witness);
  tampered.schedule = tampered.schedule.filter((row) => row.id !== 'LUM-113');
  const result = checkWitness(tampered, 'min');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /witness is missing item LUM-113/.test(line)), result.errors.join('\n'));
});

test('checker rejects a witness that includes an out-of-scope item', () => {
  const ga = byId('C2-PAYMENTS-GA');
  const tampered = clone(ga.witness);
  // LUM-124 is a real, well-estimated item, but LUM-118 does not need it.
  tampered.schedule.push({ id: 'LUM-124', start: 0, end: 3, days: 3 });
  const result = checkWitness(tampered, 'min');
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((line) => /witness includes LUM-124, which is outside the scope of claim C2-PAYMENTS-GA/.test(line)),
    result.errors.join('\n'),
  );
});

test('checker accepts the optimistic witness schedule for Payments GA', () => {
  const ga = byId('C2-PAYMENTS-GA');
  const result = checkWitness(ga.witness, 'min');
  assert.equal(result.ok, true, result.errors.join('\n'));
});

test('a max-case witness is rejected as a min-case witness', () => {
  const result = checkWitness(mobileMax, 'min');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /witness case "max" != expected "min"/.test(line)));
  assert.ok(result.errors.some((line) => /LUM-121 duration 8 != min estimate 5/.test(line)));
});

test('checker rejects a witness that violates a dependency plus QA offset', () => {
  const tampered = clone(mobileMax);
  const row = tampered.schedule.find((entry) => entry.id === 'LUM-121');
  row.start -= 10;
  row.end -= 10;
  const result = checkWitness(tampered, 'max');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /LUM-121 starts day .* before dependency LUM-112/.test(line)));
});

test('checker rejects a witness that misses the claimed date', () => {
  const tampered = clone(mobileMax);
  const row = tampered.schedule.find((entry) => entry.id === 'LUM-120');
  row.start += 20;
  row.end += 20;
  tampered.claimEndDay += 20;
  const result = checkWitness(tampered, 'max');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /LUM-120 ends day 73, after deadline day 68/.test(line)));
});

test('checker rejects a witness with an out-of-range duration', () => {
  const tampered = clone(mobileMax);
  const row = tampered.schedule.find((entry) => entry.id === 'LUM-123');
  row.days += 1;
  row.end += 1;
  const result = checkWitness(tampered, 'max');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /LUM-123 duration 10 outside \[6, 9\]/.test(line)));
});

test('checker rejects a witness that starts a blocked item too early', () => {
  const tampered = clone(mobileMax);
  // LUM-111 is blocked until 2026-12-31, day 17 from today.
  const row = tampered.schedule.find((entry) => entry.id === 'LUM-111');
  row.start = 0;
  row.end = row.days;
  const result = checkWitness(tampered, 'max');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /LUM-111 starts day 0 before unblock day 17/.test(line)));
});

test('a chain through a done item at non-zero days is rejected', () => {
  const certificate = {
    claimId: 'C1-LAUNCH',
    case: 'min',
    deadline: '2027-01-20',
    deadlineDay: 37,
    start: { kind: 'today', day: 0, runningDays: 0 },
    steps: [
      { kind: 'duration', item: 'LUM-161', days: 3, runningDays: 3 },
      { kind: 'rule', rule: 'R-QA', edge: ['LUM-160', 'LUM-161'], days: 3, runningDays: 6 },
      { kind: 'duration', item: 'LUM-160', days: 4, runningDays: 10 },
      { kind: 'rule', rule: 'R-FREEZE', edge: ['LUM-130', 'LUM-160'], days: 5, runningDays: 15 },
      { kind: 'duration', item: 'LUM-130', days: 0, runningDays: 15 },
    ],
    totalDays: 15,
    missesByDays: -22,
  };

  const rejected = checkCertificate(certificate, 'min');
  assert.equal(rejected.ok, false);
  assert.ok(
    rejected.errors.some((line) => /LUM-161 duration 3 != min estimate 0/.test(line)),
    rejected.errors.join('\n'),
  );

  // LUM-161 is done, so 0 days is the only accepted duration.
  const legal = clone(certificate);
  legal.steps[0].days = 0;
  legal.steps[0].runningDays = 0;
  legal.steps[1].runningDays = 3;
  legal.steps[2].runningDays = 7;
  legal.steps[3].runningDays = 12;
  legal.steps[4].runningDays = 12;
  legal.totalDays = 12;
  legal.missesByDays = 12 - 37;
  const acceptedButShort = checkCertificate(legal, 'min');
  assert.equal(acceptedButShort.errors.length, 1, acceptedButShort.errors.join('\n'));
  assert.ok(/chain total 12 does not exceed deadline 37/.test(acceptedButShort.errors[0]));
});

test('the cross-team contradiction certificate is accepted', () => {
  const cross = byId('C4-MOBILE-PAYMENTS');
  assert.equal(cross.kind, 'cross_team');
  assert.ok(cross.certificate);
  const result = checkCertificate(cross.certificate, 'min');
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.ok(result.checks.some((line) => /chain total 30 days > deadline 27 days/.test(line)));
  assert.equal(cross.certificate.steps.at(-1).item, 'LUM-112');
});

test('the cross-team contradiction certificate is rejected when tampered', () => {
  const cross = byId('C4-MOBILE-PAYMENTS');
  const tampered = clone(cross.certificate);
  const step = tampered.steps.find((entry) => entry.kind === 'duration' && entry.item === 'LUM-112');
  step.days = 5;
  const result = checkCertificate(tampered, 'min');
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((line) => /LUM-112 duration 5 != min estimate 6/.test(line)));

  const wrongCase = clone(cross.certificate);
  wrongCase.case = 'max';
  assert.equal(checkCertificate(wrongCase, 'min').ok, false);
});

/** Checker data plus one claim whose item is not in the export at all. */
function dataWithUnknownItemClaim() {
  const data = loadCheckerData();
  return {
    ...data,
    claims: [
      ...data.claims,
      {
        id: 'C-UNKNOWN-ITEM',
        kind: 'finish_by',
        item: 'LUM-999',
        by: '2027-01-20',
        byDay: 37,
        text: 'An item that is not in the export',
      },
    ],
  };
}

test('checkWitness rejects a claim item that is not in the export instead of throwing', () => {
  const data = dataWithUnknownItemClaim();
  const witness = {
    claimId: 'C-UNKNOWN-ITEM',
    case: 'min',
    deadline: '2027-01-20',
    deadlineDay: 37,
    schedule: [],
    claimEndDay: 0,
  };
  assert.doesNotThrow(() => checkWitness(witness, 'min', { data }));
  const result = checkWitness(witness, 'min', { data });
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((line) => /C-UNKNOWN-ITEM names work item LUM-999/.test(line)),
    result.errors.join('\n'),
  );
});

test('checkCertificate rejects a claim item that is not in the export instead of throwing', () => {
  const data = dataWithUnknownItemClaim();
  const certificate = {
    claimId: 'C-UNKNOWN-ITEM',
    case: 'min',
    deadline: '2027-01-20',
    deadlineDay: 37,
    start: { kind: 'today', day: 0, runningDays: 0 },
    steps: [],
    totalDays: 0,
    missesByDays: -37,
  };
  assert.doesNotThrow(() => checkCertificate(certificate, 'min', { data }));
  const result = checkCertificate(certificate, 'min', { data });
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((line) => /C-UNKNOWN-ITEM names work item LUM-999/.test(line)),
    result.errors.join('\n'),
  );
});

test('checker import graph contains only Node built-ins', () => {
  const source = readFileSync(join(ROOT, 'src', 'checker.js'), 'utf8');
  assert.doesNotMatch(source, /\b(?:import|require)\s*\(/);
  const imports = [...source.matchAll(/\b(?:from|import)\s*['"]([^'"]+)['"]/g)].map(m => m[1]);
  assert.ok(imports.length > 0);
  for (const specifier of imports) assert.match(specifier, /^node:/);
});
