import test from 'node:test';
import assert from 'node:assert/strict';

import { checkCertificate, checkWitness, loadCheckerData } from '../src/checker.js';
import { analyze } from '../src/engine.js';
import { buildModel } from '../src/model.js';
import { earliestSchedule } from '../src/schedule.js';
import { cloneDataset, fixtureDataset } from './fixtures.js';

const REAL = cloneDataset();
const analysis = await analyze(REAL);
const claimOf = (id) => REAL.claims.find((claim) => claim.id === id);

/**
 * LUM-161 is done and LUM-101 is done. The export records no dependency
 * between them, so the test adds one: a finished item that depends on another
 * finished item. Nothing may constrain a done item, so the model must stay
 * satisfiable instead of reporting a false IMPOSSIBLE.
 */
function datasetWithDoneDependency() {
  const dataset = cloneDataset();
  dataset.byId.get('LUM-161').deps = ['LUM-101'];
  return dataset;
}

test('a done item that depends on another done item keeps the model satisfiable', async () => {
  const dataset = datasetWithDoneDependency();
  for (const phase of ['min', 'max']) {
    const model = await buildModel(dataset, {
      phase,
      claim: claimOf('C3-MOBILE-V3'),
    });
    assert.equal(await model.solver.check(), 'sat', `${phase} model must be satisfiable`);
  }
});

test('the done dependency does not change the Mobile v3.0 verdict or the schedule', async () => {
  const dataset = datasetWithDoneDependency();
  const withDep = await analyze(dataset);
  const before = analysis.findings.find((claim) => claim.id === 'C3-MOBILE-V3');
  const after = withDep.findings.find((claim) => claim.id === 'C3-MOBILE-V3');

  assert.equal(after.kind, before.kind);
  assert.equal(after.witness.claimEndDay, before.witness.claimEndDay);

  const schedule = earliestSchedule(dataset, { phase: 'max' });
  assert.equal(schedule.endOf('LUM-161'), 0);
  assert.equal(
    schedule.endOf('LUM-160'),
    earliestSchedule(REAL, { phase: 'max' }).endOf('LUM-160'),
  );
});

test('the checker ignores dependency and rule constraints into a done item', () => {
  const data = loadCheckerData();
  data.byId.get('LUM-161').deps = ['LUM-101'];

  const mobile = analysis.findings.find((claim) => claim.id === 'C3-MOBILE-V3');
  const result = checkWitness(mobile.witness, 'min', { data });

  assert.equal(result.ok, true, result.errors.join('\n'));

  // The same witness is checked against the unmodified data too.
  assert.equal(checkWitness(mobile.witness, 'min').ok, true);
});

test('a stale block on a completed item cannot support a false day-49 refutation alongside a day-13 witness', async () => {
  const { dataset, dir } = fixtureDataset({
    editCsv: csv => csv.replace(/^(LUM-141,.*?)blocked,6,8,,2027-01-04/m, '$1done,6,8,,2027-01-19'),
  });
  const data = loadCheckerData({ dataDir: dir });
  const claim = dataset.claims.find(c => c.id === 'C1-LAUNCH');
  const schedule = earliestSchedule(dataset);
  assert.equal(schedule.endOf('LUM-141'), 0);
  assert.equal(schedule.endOf('LUM-130'), 13);
  const witness = analyze(dataset).findings.find(f => f.id === claim.id).witness;
  assert.ok(checkWitness(witness, 'min', { data }).ok);
  const model = await buildModel(dataset, { claim, overrides: { deadlines: { [claim.id]: 13 } } });
  assert.equal(await model.solver.check(), 'sat');
  const forged = structuredClone(analysis.findings.find(f => f.id === claim.id).certificate);
  Object.assign(forged.start, { date: '2027-01-19', day: 36, runningDays: 36 });
  forged.steps[0].days = 0;
  for (const step of forged.steps) step.runningDays += 9;
  forged.totalDays = 49;
  forged.missesByDays = 12;
  const result = checkCertificate(forged, 'min', { data });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(), /LUM-141 is done/);
});
