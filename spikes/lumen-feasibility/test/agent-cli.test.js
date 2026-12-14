import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readLog, sha256 } from '../src/agent/changelog.js';
import { diffPaths, getPath, parsePath } from '../src/agent/paths.js';
import { KEEP_SNAPSHOTS } from '../src/agent/run.js';
import { snapshotFileName } from '../src/agent/snapshots.js';
import { main } from '../src/agent/cli.js';

const ROOT = join(import.meta.dirname, '..');
const real = ['truth.config.json', 'truth.changelog.jsonl', 'out/report.json'].map(f => join(ROOT, f));
const digest = () => real.map(f => (existsSync(f) ? sha256(readFileSync(f)) : null));
const realBefore = digest();
const roots = [];
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
  assert.deepEqual(digest(), realBefore, 'tests must not touch the real config, changelog or report');
});

/** A temp project root: data and config copied, no changelog and no out/. */
function project() {
  const root = mkdtempSync(join(tmpdir(), 'truth-cli-'));
  roots.push(root);
  cpSync(join(ROOT, 'data'), join(root, 'data'), { recursive: true });
  cpSync(join(ROOT, 'truth.config.json'), join(root, 'truth.config.json'));
  return root;
}

async function truth(root, ...args) {
  const result = await main([...args, '--root', root, '--json']);
  return { code: result.code, ...JSON.parse(result.out) };
}
const reason = ['--reason', 'because the team agreed'];
const config = root => JSON.parse(readFileSync(join(root, 'truth.config.json'), 'utf8'));
const report = root => JSON.parse(readFileSync(join(root, 'out', 'report.json'), 'utf8'));
const log = root => readLog(join(root, 'truth.changelog.jsonl'));
const KEYS = ['ts', 'actor', 'source', 'command', 'path', 'before', 'after', 'reason', 'config_sha256'];

test('path syntax: dot notation, rule ids and extension ids', () => {
  const c = config(project());
  assert.equal(getPath(c, 'rules[R-QA].params.days').value, 3);
  assert.equal(getPath(c, 'rules[1].params.days').normalized, 'rules[R-QA].params.days');
  assert.equal(getPath(c, 'checks.extensions.stale_export.params.max_age_days').value, 7);
  assert.equal(getPath(c, 'rules[R-NOPE]').found, false);
  assert.throws(() => parsePath('rules..x'), /cannot read path/);
  assert.deepEqual(diffPaths({ rules: [{ id: 'A', params: { days: 1 } }] }, { rules: [{ id: 'A', params: { days: 2 } }] }),
    [{ path: 'rules[A].params.days', before: 1, after: 2 }]);
});

test('run: first run writes the report, a snapshot and only an init entry, and flags nothing', async () => {
  const root = project();
  const res = await truth(root, 'run');
  assert.equal(res.code, 0);
  assert.equal(res.ok, true);
  assert.deepEqual(Object.keys(res), ['code', 'ok', 'generated_at', 'summary', 'signals', 'failed_nodes', 'report', 'markdown', 'snapshot', 'direct_edits', 'changes']);
  assert.equal(res.direct_edits, 0);
  const r = report(root);
  assert.equal(r.schema, 'truth-report/v2');
  assert.deepEqual(r.changes, { previous_run: null, config: [], inputs: [], verdicts: [] });
  assert.ok(existsSync(join(root, res.snapshot)));
  assert.ok(existsSync(join(root, 'out', 'report.md')));
  const entries = log(root);
  assert.equal(entries.length, 1);
  assert.deepEqual(Object.keys(entries[0]), KEYS);
  assert.equal(entries[0].source, 'init');
  assert.equal(entries[0].config_sha256, sha256(readFileSync(join(root, 'truth.config.json'))));
  assert.equal((await truth(root, 'run')).direct_edits, 0);
  assert.equal(report(root).changes.previous_run.snapshot, res.snapshot);
});

test('config get, set and unset: happy paths write a log entry with the contract shape', async () => {
  const root = project();
  assert.deepEqual(await truth(root, 'config', 'get', 'rules[R-QA].params.days'), { code: 0, ok: true, path: 'rules[R-QA].params.days', value: 3 });
  assert.equal((await truth(root, 'config', 'get')).value.calendar.mode, 'calendar');
  const set = await truth(root, 'config', 'set', 'rules[R-QA].params.days', '2', ...reason, '--actor', 'tester');
  assert.equal(set.code, 0);
  assert.equal(config(root).rules[1].params.days, 2);
  assert.equal(config(root).$schema, './truth.config.schema.json');
  const [entry] = log(root);
  assert.deepEqual(Object.keys(entry), KEYS);
  assert.deepEqual({ ...entry, ts: 0, config_sha256: 0 }, {
    ts: 0, actor: 'tester', source: 'cli', command: 'config set', path: 'rules[R-QA].params.days', before: 3, after: 2,
    reason: 'because the team agreed', config_sha256: 0,
  });
  assert.equal(entry.config_sha256, sha256(readFileSync(join(root, 'truth.config.json'))));
  assert.match(entry.ts, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
  assert.equal((await truth(root, 'config', 'set', 'rules[R-QA].params.days', '2', ...reason)).changed, false);
  assert.equal(log(root).length, 1);
  const ext = await truth(root, 'config', 'set', 'checks.extensions.stale_export.params.max_age_days', '14', ...reason);
  assert.equal(ext.code, 0);
  assert.equal(config(root).checks.extensions.stale_export.params.max_age_days, 14);
  const unset = await truth(root, 'config', 'unset', 'checks.extensions.stale_export', ...reason);
  assert.equal(unset.code, 0);
  assert.equal(config(root).checks.extensions.stale_export, undefined);
  assert.equal(log(root).at(-1).after, null);
});

test('rejected writes change nothing: bad value, unknown key, bad extension params, missing reason', async () => {
  const root = project();
  const file = join(root, 'truth.config.json');
  const before = readFileSync(file);
  for (const args of [
    ['config', 'set', 'checks.min_miss_days', '"x"', ...reason],
    ['config', 'set', 'checks.nope', 'true', ...reason],
    ['config', 'set', 'rules[R-QA].params.days', '-4', ...reason],
    ['config', 'set', 'checks.extensions.stale_export.params.max_age_days', '"week"', ...reason],
    ['config', 'set', 'checks.extensions.ghost', '{"enabled":true}', ...reason],
    ['config', 'unset', 'calendar', ...reason],
    ['config', 'unset', 'rules[R-NOPE]', ...reason],
    ['config', 'set', 'checks.min_miss_days', '3'],
    ['config', 'set', 'checks.min_miss_days', '3', '--reason', '   '],
    ['rules', 'remove', 'R-QA'],
  ]) {
    const res = await truth(root, ...args);
    assert.equal(res.code, 1, args.join(' '));
    assert.equal(res.ok, false);
    assert.ok(res.errors.length >= 1);
  }
  assert.deepEqual(readFileSync(file), before);
  assert.equal(existsSync(join(root, 'truth.changelog.jsonl')), false);
  assert.deepEqual(readdirSync(root).filter(n => n.includes('.tmp')), []);
  assert.match((await truth(root, 'config', 'set', 'checks.min_miss_days', '3')).errors[0], /--reason/);
});

test('usage errors exit 2', async () => {
  const root = project();
  for (const args of [[], ['bogus'], ['config'], ['config', 'set', 'checks.min_miss_days'], ['config', 'set', 'checks.min_miss_days', 'not json'],
    ['explain'], ['--nope'], ['history', '--limit', '0'], ['rules', 'frobnicate']]) {
    const res = await main([...args, '--root', root, '--json']);
    assert.equal(res.code, 2, args.join(' '));
    assert.equal(JSON.parse(res.out).usage, true);
  }
});

test('rules list, add, update and remove', async () => {
  const root = project();
  const list = await truth(root, 'rules', 'list');
  assert.deepEqual(list.rules.map(r => r.id), ['R-FREEZE', 'R-QA']);
  assert.match(list.rules[1].plain_english, /3-day handoff buffer/);
  const rule = { id: 'R-NEW', template: 'handoff_buffer', params: { days: 1, into_types: ['task'] } };
  assert.equal((await truth(root, 'rules', 'add', JSON.stringify(rule), ...reason)).code, 0);
  assert.equal(log(root).at(-1).path, 'rules[R-NEW]');
  assert.equal((await truth(root, 'rules', 'add', JSON.stringify(rule), ...reason)).code, 1);
  assert.equal((await truth(root, 'rules', 'add', '{"id":"R-BAD","template":"nope","params":{}}', ...reason)).code, 1);
  const upd = await truth(root, 'rules', 'update', 'R-NEW', '{"params":{"days":4}}', ...reason);
  assert.equal(upd.code, 0);
  assert.deepEqual(upd.entries.map(e => [e.path, e.before, e.after]), [['rules[R-NEW].params.days', 1, 4]]);
  assert.deepEqual(config(root).rules[2].params, { days: 4, into_types: ['task'] });
  assert.equal((await truth(root, 'rules', 'update', 'R-NEW', '{"id":"R-OTHER"}', ...reason)).code, 1);
  assert.equal((await truth(root, 'rules', 'update', 'R-NOPE', '{}', ...reason)).code, 1);
  assert.equal((await truth(root, 'rules', 'remove', 'R-NEW', ...reason)).code, 0);
  assert.deepEqual(config(root).rules.map(r => r.id), ['R-FREEZE', 'R-QA']);
  assert.equal(log(root).at(-1).after, null);
});

test('checks list, enable and disable', async () => {
  const root = project();
  const list = await truth(root, 'checks', 'list');
  assert.deepEqual(list.checks.slice(0, 3).map(c => c.id), ['deadline_claims', 'cross_team', 'tracker_dates']);
  assert.equal(list.checks.find(c => c.id === 'stale_export').params.max_age_days, 7);
  assert.equal((await truth(root, 'checks', 'disable', 'cross_team', ...reason)).code, 0);
  assert.equal(config(root).checks.cross_team, false);
  assert.equal((await truth(root, 'checks', 'list')).checks.find(c => c.id === 'cross_team').enabled, false);
  assert.equal((await truth(root, 'checks', 'enable', 'cross_team', ...reason)).code, 0);
  assert.equal((await truth(root, 'checks', 'disable', 'stale_export', ...reason)).code, 0);
  assert.equal(config(root).checks.extensions.stale_export.enabled, false);
  assert.equal((await truth(root, 'checks', 'disable', 'stale_export', ...reason)).changed, false);
  assert.equal((await truth(root, 'checks', 'enable', 'no_such_check', ...reason)).code, 1);
  assert.equal((await truth(root, 'checks', 'enable', 'stale_export')).code, 1);
});

test('checks new scaffolds and checks validate passes; a repeated id is rejected', async () => {
  const id = `tmp_cli_${process.pid}`;
  const paths = [`src/checks/extensions/${id}.js`, `test/extensions/${id}.test.js`].map(p => join(ROOT, p));
  try {
    const made = await truth(project(), 'checks', 'new', id, '--signal');
    assert.equal(made.code, 0);
    assert.deepEqual(made.created, [`src/checks/extensions/${id}.js`, `test/extensions/${id}.test.js`]);
    assert.equal((await truth(project(), 'checks', 'new', id)).code, 1);
  } finally {
    for (const p of paths) rmSync(p, { force: true });
  }
  const validated = await truth(project(), 'checks', 'validate');
  assert.equal(validated.code, 0, JSON.stringify(validated));
  assert.equal(validated.ok, true);
  assert.deepEqual(validated.results.map(r => r.id).slice(0, 3), ['deadline_claims', 'cross_team', 'tracker_dates']);
});

test('history lists changelog entries newest first and honours --limit', async () => {
  const root = project();
  await truth(root, 'config', 'set', 'checks.min_miss_days', '2', ...reason);
  await truth(root, 'config', 'set', 'checks.min_miss_days', '3', ...reason);
  const all = await truth(root, 'history');
  assert.deepEqual(all.entries.map(e => e.after), [3, 2]);
  assert.equal((await truth(root, 'history', '--limit', '1')).entries.length, 1);
});

test('direct edits are detected on run, logged without a reason, and not flagged twice', async () => {
  const root = project();
  await truth(root, 'run');
  await truth(root, 'config', 'set', 'rules[R-FREEZE].params.days', '4', ...reason);
  const hand = config(root);
  hand.checks.min_miss_days = 2;
  writeFileSync(join(root, 'truth.config.json'), `${JSON.stringify(hand, null, 2)}\n`);
  writeFileSync(join(root, 'data', 'status-report.md'), 'edited\n');
  const csv = join(root, 'data', 'lumen-export.csv');
  writeFileSync(csv, readFileSync(csv, 'utf8').replace('LUM-141,Payments licensing sandbox access,Payments,J. Park,blocked,6,8', 'LUM-141,Payments licensing sandbox access,Payments,J. Park,blocked,7,8'));
  const res = await truth(root, 'run');
  assert.equal(res.direct_edits, 1);
  const { changes } = report(root);
  const byPath = Object.fromEntries(changes.config.map(c => [c.path, c]));
  assert.deepEqual(Object.keys(byPath).sort(), ['checks.min_miss_days', 'rules[R-FREEZE].params.days']);
  assert.equal(byPath['rules[R-FREEZE].params.days'].reason, 'because the team agreed');
  assert.equal(byPath['rules[R-FREEZE].params.days'].source, 'cli');
  assert.deepEqual({ ...byPath['checks.min_miss_days'], ts: 0 }, { path: 'checks.min_miss_days', before: 1, after: 2, reason: null, actor: 'unknown', ts: 0, source: 'direct-edit' });
  assert.deepEqual(changes.inputs.map(i => i.file), ['data/lumen-export.csv']);
  assert.notEqual(changes.inputs[0].before_sha256, changes.inputs[0].after_sha256);
  assert.equal((await truth(root, 'run')).direct_edits, 0);
  assert.deepEqual(report(root).changes.config, []);
  assert.equal((await truth(root, 'status')).changes.config_without_reason, 0);
});

test('changes.verdicts: setting R-QA days from 3 to 0 through the CLI clears the cross-team contradiction', async () => {
  const root = project();
  await truth(root, 'run');
  assert.equal((await truth(root, 'config', 'set', 'rules[R-QA].params.days', '0', ...reason)).code, 0);
  await truth(root, 'run');
  const { changes } = report(root);
  const cross = changes.verdicts.find(v => v.finding_id === 'C4-MOBILE-PAYMENTS');
  assert.deepEqual(cross, { finding_id: 'C4-MOBILE-PAYMENTS', before: 'contradiction', after: 'no_contradiction_found', misses_before: 3, misses_after: null });
  assert.equal(changes.config[0].path, 'rules[R-QA].params.days');
  assert.equal(changes.config[0].reason, 'because the team agreed');
  assert.deepEqual(Object.keys(changes.verdicts[0]), ['finding_id', 'before', 'after', 'misses_before', 'misses_after']);
  assert.match(readFileSync(join(root, 'out', 'report.md'), 'utf8'), /What changed since the last run/);
});

test('history snapshots are pruned to the newest 20', async () => {
  const root = project();
  mkdirSync(join(root, 'out', 'history'), { recursive: true });
  for (let i = 0; i < 25; i += 1) writeFileSync(join(root, 'out', 'history', `2020-01-${String(i + 1).padStart(2, '0')}T00:00:00.000Z.json`), '{}');
  await truth(root, 'run');
  const names = readdirSync(join(root, 'out', 'history')).sort();
  assert.equal(names.length, KEEP_SNAPSHOTS);
  assert.equal(names.at(-1), snapshotFileName(report(root).meta.generated_at));
  assert.equal(names.includes('2020-01-01T00:00:00.000Z.json'), false);
});

test('status and explain read the last report', async () => {
  const root = project();
  assert.equal((await truth(root, 'status')).code, 1);
  await truth(root, 'run');
  const status = await truth(root, 'status');
  assert.deepEqual(Object.keys(status), ['code', 'ok', 'generated_at', 'summary', 'failed_nodes', 'signals', 'changes']);
  assert.equal(status.summary.contradictions, 7);
  assert.deepEqual(status.failed_nodes, []);
  const explain = await truth(root, 'explain', 'C4-MOBILE-PAYMENTS');
  assert.equal(explain.verdict, 'contradiction');
  assert.deepEqual(explain.rules_used.map(r => r.id), ['R-QA']);
  assert.equal(explain.rules_used[0].config_path, 'rules[R-QA]');
  assert.ok(explain.chain.length > 0 && explain.options.replan.length > 0);
  const text = await main(['explain', 'C4-MOBILE-PAYMENTS', '--root', root]);
  assert.match(text.out, /C4-MOBILE-PAYMENTS · Cannot be true/);
  assert.match(text.out, /rule R-QA \(rules\[R-QA\]\)/);
  const missing = await truth(root, 'explain', 'NOPE');
  assert.equal(missing.code, 1);
  assert.ok(missing.available.includes('C1-LAUNCH'));
});

test('schema prints the config schema, with $schema allowed and unknown keys still rejected', async () => {
  const root = project();
  const res = await truth(root, 'schema');
  assert.equal(res.schema.properties.$schema.type, 'string');
  assert.equal((await truth(root, 'config', 'set', 'extra_key', '1', ...reason)).code, 1);
});

test('--json output is stable: same keys, same bytes, and real processes use the contract exit codes', async () => {
  const root = project();
  await truth(root, 'run');
  for (const args of [['status'], ['rules', 'list'], ['config', 'get', 'checks'], ['checks', 'list'], ['history'], ['explain', 'C1-LAUNCH']]) {
    const a = await main([...args, '--root', root, '--json']);
    const b = await main([...args, '--root', root, '--json']);
    assert.equal(a.out, b.out, args.join(' '));
    assert.equal(JSON.parse(a.out).ok, true);
  }
  const run = (...args) => spawnSync(process.execPath, [join(ROOT, 'bin', 'truth.js'), ...args, '--root', root], { encoding: 'utf8' });
  const good = run('status', '--json');
  assert.equal(good.status, 0);
  assert.equal(JSON.parse(good.stdout).ok, true);
  const rejected = run('config', 'set', 'checks.min_miss_days', '2', '--json');
  assert.equal(rejected.status, 1);
  assert.equal(JSON.parse(rejected.stdout).ok, false);
  const usage = run('bogus', '--json');
  assert.equal(usage.status, 2);
  assert.equal(JSON.parse(usage.stdout).usage, true);
  assert.equal(run('bogus').stderr.includes('usage: truth'), true);
});
