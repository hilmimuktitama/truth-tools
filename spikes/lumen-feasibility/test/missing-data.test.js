import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCertificate, checkWitness, loadCheckerData } from '../src/checker.js';
import { analyze } from '../src/engine.js';
import { loadDataset } from '../src/data.js';
import { HEADLINE_VERDICTS, blankEstimateInCsv, fixtureDataset, verdictMap, finding } from './fixtures.js';

const real = analyze(loadDataset());

test('an unknown minimum without enough other evidence leaves the claim unknown', () => {
  const { dataset } = fixtureDataset({ editCsv: blankEstimateInCsv('LUM-142') });
  const launch = finding(analyze(dataset), 'C1-LAUNCH');
  assert.equal(launch.status, 'unknown');
  assert.match(launch.headline, /Unknown — missing minimum duration for LUM-142/);
  assert.equal(launch.certificate, undefined);
  assert.equal(launch.witness, undefined);
  assert.equal(launch.checker.accepted, false);
});

test('only the affected claim goes unknown and other evidence checks against the fixture', () => {
  const { dir, dataset } = fixtureDataset({ editCsv: blankEstimateInCsv('LUM-142') });
  const report = analyze(dataset);
  const data = loadCheckerData({ dataDir: dir });
  assert.deepEqual(verdictMap(report), { ...HEADLINE_VERDICTS, 'C1-LAUNCH': 'unknown' });
  for (const id of ['C2-PAYMENTS-GA', 'C3-MOBILE-V3']) {
    assert.ok(checkWitness(finding(report, id).witness, 'min', { data }).ok);
  }
  assert.ok(checkCertificate(finding(report, 'C4-MOBILE-PAYMENTS').certificate, 'min', { data }).ok);
});

test('a blank estimate outside the scope does not change any claim', () => {
  const { dataset } = fixtureDataset({ editCsv: blankEstimateInCsv('LUM-127') });
  assert.deepEqual(verdictMap(analyze(dataset)), HEADLINE_VERDICTS);
});

for (const by of ['', '2027-02-30']) {
  test(`claim date "${by}" is unknown without rolling into another month`, () => {
    const { dataset } = fixtureDataset({
      editClaims: file => {
        file.claims.find(c => c.id === 'C2-PAYMENTS-GA').by = by;
        return file;
      },
    });
    const report = analyze(dataset);
    assert.deepEqual(verdictMap(report), { ...HEADLINE_VERDICTS, 'C2-PAYMENTS-GA': 'unknown' });
    assert.equal(finding(report, 'C2-PAYMENTS-GA').unknowns[0].field, 'by');
  });
}

test('a malformed blocked date cannot silently allow a witness', () => {
  const { dir, dataset } = fixtureDataset({
    editCsv: csv => csv.replace(/^(LUM-111,.*?)2026-12-31/m, '$12027-02-30'),
  });
  const ga = finding(analyze(dataset), 'C2-PAYMENTS-GA');
  assert.equal(ga.status, 'unknown');
  assert.match(ga.headline, /unblock date for LUM-111/);
  const data = loadCheckerData({ dataDir: dir });
  const result = checkWitness(finding(real, 'C3-MOBILE-V3').witness, 'min', { data });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(), /LUM-111 has no usable blocked_until_earliest/);
});

test('a bad planned_end affects its own commitment, never a separate provider deadline', () => {
  const { dataset } = fixtureDataset({
    editCsv: csv => csv.replace(/^(LUM-111,.*?)2027-01-02/m, '$12027-04-31'),
  });
  const report = analyze(dataset);
  assert.equal(finding(report, 'tracker:LUM-111').status, 'unknown');
  assert.equal(finding(report, 'C4-MOBILE-PAYMENTS').kind, 'cross_team');
});

test('checker rejects a nonzero estimate for missing work', () => {
  const { dir } = fixtureDataset({ editCsv: blankEstimateInCsv('LUM-142') });
  const data = loadCheckerData({ dataDir: dir });
  const result = checkCertificate(finding(real, 'C1-LAUNCH').certificate, 'min', { data });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(), /LUM-142 has no usable est_min_days/);
});

test('checker rejects a witness that uses an item with a missing estimate', () => {
  const { dir } = fixtureDataset({ editCsv: blankEstimateInCsv('LUM-123') });
  const data = loadCheckerData({ dataDir: dir });
  const result = checkWitness(finding(real, 'C3-MOBILE-V3').witness, 'min', { data });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(), /LUM-123 has no usable est_min_days/);
});

test('a block alone can disprove a date even with missing work and no duration assumptions', () => {
  const { dir, dataset } = fixtureDataset({
    editCsv: csv => blankEstimateInCsv('LUM-141')(csv).replace('2027-01-08,task\nLUM-142', '2027-01-02,task\nLUM-142'),
  });
  const f = finding(analyze(dataset), 'tracker:LUM-141');
  assert.equal(f.misses_by_days, 2);
  assert.equal(f.earliest_possible, '2027-01-04');
  assert.equal(f.chain.at(-1).fact_type, 'unknown_as_zero');
  assert.match(f.chain.at(-1).detail, /duration unknown — counted as 0, so the real miss can only be larger/);
  assert.equal(f.attribution.estimate_days, 0);
  const data = loadCheckerData({ dataDir: dir });
  assert.ok(checkCertificate(f.certificate, 'min', { data }).ok);
  delete f.certificate.steps[0].unknownAsZero;
  assert.equal(checkCertificate(f.certificate, 'min', { data }).ok, false);
});
