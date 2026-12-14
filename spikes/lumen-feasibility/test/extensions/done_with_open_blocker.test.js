import test from 'node:test';
import assert from 'node:assert/strict';

import { analyze } from '../../src/engine.js';
import { makeContext } from '../../src/checks/context.js';
import { manifest, run } from '../../src/checks/extensions/done_with_open_blocker.js';
import { loadDataset } from '../../src/data.js';
import { fixtureDataset } from '../fixtures.js';

/** Set the blocked_until_earliest cell of one CSV row (blank clears it). */
function setBlocked(id, value) {
  return (csv) => csv.replace(new RegExp(`^${id},.*$`, 'm'), (line) => {
    const cells = line.split(',');
    cells[8] = value;
    return cells.join(',');
  });
}

test('done_with_open_blocker is a signal-only extension', () => {
  assert.equal(manifest.emits, 'signal');
  assert.equal(manifest.added_by, 'extension');
});

test('the demo data has exactly one done item with a future block', () => {
  const { signals } = run({ ...makeContext(loadDataset()), params: {} });
  assert.equal(signals.length, 1);
  assert.equal(signals[0].id, 'signal:done_with_open_blocker:LUM-138');
  assert.equal(signals[0].headline, 'LUM-138 is done but still marked blocked until 2027-01-04');
  assert.ok(signals[0].evidence.some(e => e.field === 'blocked_until_earliest' && e.value === '2027-01-04'));
});

test('a done item with a past block date raises nothing', () => {
  const { dataset } = fixtureDataset({ editCsv: setBlocked('LUM-138', '2026-12-01') });
  assert.deepEqual(run({ ...makeContext(dataset), params: {} }), { signals: [] });
});

test('a done item with no block date raises nothing', () => {
  const { dataset } = fixtureDataset({ editCsv: setBlocked('LUM-138', '') });
  assert.deepEqual(run({ ...makeContext(dataset), params: {} }), { signals: [] });
});

test('the signal reaches report.signals and never changes the contradiction summary', () => {
  const report = analyze(loadDataset());
  assert.equal(report.signals.length, 1);
  assert.equal(report.signals[0].trust, 'signal');
  assert.equal(report.signals[0].check_id, 'done_with_open_blocker');
  assert.equal(report.summary.contradictions, 7);
  assert.equal(report.findings.filter(f => f.check_id === 'done_with_open_blocker').length, 0);
});
