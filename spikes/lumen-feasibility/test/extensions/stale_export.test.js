import test from 'node:test';
import assert from 'node:assert/strict';

import { makeContext } from '../../src/checks/context.js';
import { extensionParams } from '../../src/config.js';
import { manifest, run } from '../../src/checks/extensions/stale_export.js';
import { loadDataset } from '../../src/data.js';

const base = makeContext(loadDataset());
const withExport = (modifiedAt, params = {}) => ({
  ...base, exportFile: { path: 'data/lumen-export.csv', modifiedAt }, params: extensionParams('stale_export', manifest, params),
});

test('max_age_days defaults to 7', () => {
  assert.deepEqual(extensionParams('stale_export', manifest, {}), { max_age_days: 7 });
});

test('an export older than the limit raises a signal with the file as evidence', () => {
  const { signals } = run(withExport('2026-12-04T10:00:00.000Z'));
  assert.equal(signals.length, 1);
  assert.match(signals[0].headline, /10 days old \(limit 7\)/);
  assert.equal(signals[0].evidence[0].source, 'data/lumen-export.csv');
});

test('an export at the limit or newer raises nothing', () => {
  assert.deepEqual(run(withExport('2026-12-07T00:00:00.000Z')), { signals: [] });
  assert.deepEqual(run(withExport('2026-12-14T00:00:00.000Z')), { signals: [] });
});

test('the limit comes from params', () => {
  assert.equal(run(withExport('2026-12-10T00:00:00.000Z', { max_age_days: 2 })).signals.length, 1);
  assert.equal(run(withExport('2026-12-10T00:00:00.000Z', { max_age_days: 30 })).signals.length, 0);
});

test('an unknown export time raises nothing', () => {
  assert.deepEqual(run(withExport(null)), { signals: [] });
});
