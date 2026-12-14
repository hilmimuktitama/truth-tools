import test from 'node:test';
import assert from 'node:assert/strict';

import { analyze } from '../../src/engine.js';
import { makeContext } from '../../src/checks/context.js';
import { manifest, run } from '../../src/checks/extensions/done_with_open_blocker.js';
import { loadDataset } from '../../src/data.js';
import { fixtureDataset } from '../fixtures.js';

test('done_with_open_blocker is a signal-only extension', () => {
  assert.equal(manifest.emits, 'signal');
  assert.equal(manifest.added_by, 'extension');
});

test('the demo data has no done item with a future block', () => {
  assert.deepEqual(run({ ...makeContext(loadDataset()), params: {} }), { signals: [] });
});

test('a done item blocked until a future date raises one signal with evidence', () => {
  const { dataset } = fixtureDataset({
    editCsv: csv => csv.replace(/^(LUM-138,.*,done,2,3,,)(,)/m, '$12027-01-04$2'),
  });
  const { signals } = run({ ...makeContext(dataset), params: {} });
  assert.equal(signals.length, 1);
  assert.equal(signals[0].id, 'signal:done_with_open_blocker:LUM-138');
  assert.equal(signals[0].headline, 'LUM-138 is done but still marked blocked until 2027-01-04');
  assert.ok(signals[0].evidence.some(e => e.field === 'blocked_until_earliest' && e.value === '2027-01-04'));
});

test('a done item with a past block date raises nothing', () => {
  const { dataset } = fixtureDataset({
    editCsv: csv => csv.replace(/^(LUM-138,.*,done,2,3,,)(,)/m, '$12026-12-01$2'),
  });
  assert.deepEqual(run({ ...makeContext(dataset), params: {} }), { signals: [] });
});

test('the signal reaches report.signals and never changes the contradiction summary', () => {
  const { dataset } = fixtureDataset({
    editCsv: csv => csv.replace(/^(LUM-138,.*,done,2,3,,)(,)/m, '$12027-01-04$2'),
  });
  const report = analyze(dataset);
  assert.equal(report.signals.length, 1);
  assert.equal(report.signals[0].trust, 'signal');
  assert.equal(report.signals[0].check_id, 'done_with_open_blocker');
  assert.equal(report.summary.contradictions, 7);
  assert.equal(report.findings.filter(f => f.check_id === 'done_with_open_blocker').length, 0);
});
