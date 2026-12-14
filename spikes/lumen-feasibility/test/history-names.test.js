// Snapshot names in out/history: Windows-safe, time-ordered, unique, and
// backward compatible with the old `2026-12-14T00:15:37.236Z.json` names.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { KEEP_SNAPSHOTS } from '../src/agent/run.js';
import { snapshotFileName, snapshotTime, sortSnapshots } from '../src/agent/snapshots.js';
import { main } from '../src/agent/cli.js';

const ROOT = join(import.meta.dirname, '..');
const roots = [];
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** A temp project root: data and config copied, no changelog and no out/. */
function project() {
  const root = mkdtempSync(join(tmpdir(), 'truth-history-'));
  roots.push(root);
  cpSync(join(ROOT, 'data'), join(root, 'data'), { recursive: true });
  cpSync(join(ROOT, 'truth.config.json'), join(root, 'truth.config.json'));
  return root;
}

async function truth(root, ...args) {
  const result = await main([...args, '--root', root, '--json']);
  return { code: result.code, ...JSON.parse(result.out) };
}
const report = root => JSON.parse(readFileSync(join(root, 'out', 'report.json'), 'utf8'));
const history = root => readdirSync(join(root, 'out', 'history'));

test('snapshot names are Windows-safe, keep the real time and sort as strings', () => {
  const name = snapshotFileName('2026-12-14T00:15:37.236Z');
  assert.equal(name, '20261214T001537.236Z.json');
  assert.match(name, /^[0-9A-Za-z._-]+$/);
  assert.equal(name.includes(':'), false);
  assert.equal(snapshotTime(name), Date.parse('2026-12-14T00:15:37.236Z'));

  const times = ['1999-01-02T03:04:05.006Z', '2026-01-01T00:00:00.000Z', '2026-12-14T00:15:37.236Z'];
  const names = times.map(iso => snapshotFileName(iso));
  assert.deepEqual([...names].sort(), names, 'plain string sort must equal time order');
  assert.deepEqual(names.map(snapshotTime), times.map(Date.parse));
});

test('old and new names sort by time, not by byte order', () => {
  // Byte order puts every `2021-…` (old) before every `2021…` (new), so the
  // December old-style run would look newest-to-oldest the wrong way round.
  const names = ['2021-12-31T23:59:59.999Z.json', '20210601T000000.000Z.json', '20210531T235959.999Z.json'];
  const expected = ['20210531T235959.999Z.json', '20210601T000000.000Z.json', '2021-12-31T23:59:59.999Z.json'];
  assert.deepEqual(sortSnapshots(names), expected);
  assert.deepEqual(sortSnapshots(names.toReversed()), expected);
});

test('a second run in the same millisecond gets a collision suffix', () => {
  const iso = '2026-12-14T00:15:37.236Z';
  const names = [];
  for (const expected of ['20261214T001537.236Z.json', '20261214T001537.236Z-1.json', '20261214T001537.236Z-2.json']) {
    const name = snapshotFileName(iso, names);
    assert.equal(name, expected);
    assert.match(name, /^[0-9A-Za-z._-]+$/);
    names.push(name);
  }
  assert.equal(sortSnapshots(names).at(-1), names.at(-1));
});

test('run writes new-style names and previous_run points at the previous file', async () => {
  const root = project();
  const first = await truth(root, 'run');
  const second = await truth(root, 'run');
  for (const res of [first, second]) assert.match(res.snapshot, /^out\/history\/\d{8}T\d{6}\.\d{3}Z(-\d+)?\.json$/);
  assert.notEqual(first.snapshot, second.snapshot);
  assert.match(report(root).meta.generated_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(report(root).changes.previous_run.snapshot, first.snapshot);
  assert.deepEqual(history(root).sort(), [first, second].map(res => res.snapshot.split('/').at(-1)).sort());
});

test('previous_run keeps reading an old-style snapshot name', async () => {
  const root = project();
  await truth(root, 'run');
  const written = report(root);
  const dir = join(root, 'out', 'history');
  const oldName = '2026-12-13T23:00:00.000Z.json';
  writeFileSync(join(dir, oldName), JSON.stringify(written));
  for (const name of readdirSync(dir)) if (name !== oldName) rmSync(join(dir, name));
  const res = await truth(root, 'run');
  assert.equal(res.code, 0);
  const { previous_run: previous } = report(root).changes;
  assert.equal(previous.snapshot, `out/history/${oldName}`);
  assert.equal(previous.generated_at, written.meta.generated_at);
  assert.match(res.snapshot, /^out\/history\/[0-9A-Za-z._-]+\.json$/);
  assert.notEqual(res.snapshot, `out/history/${oldName}`);
});

test('pruning keeps the newest 20 by time across old and new names', async () => {
  const root = project();
  const dir = join(root, 'out', 'history');
  mkdirSync(dir, { recursive: true });
  // 19 new-style January 2021 runs, plus one old-style December 2021 run that
  // byte order would place first (and delete) but time order makes the newest.
  for (let i = 1; i <= 19; i += 1) {
    writeFileSync(join(dir, `202101${String(i).padStart(2, '0')}T000000.000Z.json`), '{}');
  }
  writeFileSync(join(dir, '2021-12-31T23:59:59.999Z.json'), '{}');
  await truth(root, 'run');
  const names = history(root);
  assert.equal(names.length, KEEP_SNAPSHOTS);
  assert.ok(names.includes('2021-12-31T23:59:59.999Z.json'));
  assert.ok(!names.includes('20210101T000000.000Z.json'));
  assert.equal(names.includes(snapshotFileName(report(root).meta.generated_at)), true);
});
