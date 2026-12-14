// Regression tests for robustness gaps G1 to G6 (second adversarial review).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { registry } from '../src/checks/index.js';
import { loadExtension } from '../src/checks/extension-loader.js';
import { checkParamsSchema } from '../src/checks/schema-subset.js';
import { clean, md } from '../src/checks/text.js';
import { extensionParams } from '../src/config.js';
import { loadDataset } from '../src/data.js';
import { analyze } from '../src/engine.js';
import { renderMarkdown } from '../src/report.js';
import { validateEntry } from '../tools/check-validate.js';
import { loadCheckerData } from '../src/checker.js';

const ROOT = join(import.meta.dirname, '..');
const strip = ({ check_id, trust, ...rest }) => (Array.isArray(rest.chain)
  ? { ...rest, chain: rest.chain.map(({ rule_id, edge, ...step }) => step) } : rest);
const base = analyze(loadDataset());
const tmp = mkdtempSync(join(tmpdir(), 'lumen-robust-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const manifestSource = (id, emits, extra = {}) => `export const manifest = ${JSON.stringify({
  id, title: `T ${id}`, question: 'q?', how_it_decides: 'h', reads: ['tracker export (CSV)'], emits,
  config_key: `checks.extensions.${id}`, params: null, added_by: 'extension', tests: [], ...extra,
})};\n`;

function hostile(id, body, { emits = 'signal', ...extra } = {}) {
  const file = join(tmp, `${id}.js`);
  writeFileSync(file, manifestSource(id, emits, extra) + body);
  return loadExtension(file);
}

function fake(id, run, extra = {}) {
  return {
    id, run, added_by: 'extension', file: `src/checks/extensions/${id}.js`, loadError: null,
    manifest: { id, title: id, question: 'q?', how_it_decides: 'h', reads: ['tracker export (CSV)'], emits: 'lower_bound_chain',
      config_key: `checks.extensions.${id}`, params: null, added_by: 'extension', tests: [], ...extra },
  };
}

function analyzeWith(entries, options) {
  const dataset = loadDataset();
  dataset.config.checks.extensions = { ...dataset.config.checks.extensions };
  for (const entry of entries) dataset.config.checks.extensions[entry.id] = { enabled: true, params: {} };
  return analyze(dataset, { registry: [...registry, ...entries], ...options });
}
const node = (report, id) => report.pipeline.nodes.find(n => n.id === id);
const ok = report => assert.deepEqual(report.findings.map(strip).filter(f => !f.id.includes(':finding-')), base.findings.map(strip));

// G1
test('G1: 130,000 findings or 150,000 signals fail that node only and do not crash the run', () => {
  const finding = { id: 'tracker:LUM-111', status: 'unknown' };
  const signal = { id: 's', severity: 'info', subject: {}, headline: 'h', evidence: [{ source: 'a', locator: 'b' }] };
  const many = fake('many_findings', () => ({ findings: Array.from({ length: 130_000 }, () => finding) }));
  const lots = fake('many_signals', () => ({ signals: Array.from({ length: 150_000 }, () => signal) }), { emits: 'signal' });
  const report = analyzeWith([many, lots]);
  assert.equal(node(report, 'check.many_findings').status, 'failed');
  assert.match(node(report, 'check.many_findings').error, /limit is 1000/);
  assert.equal(node(report, 'check.many_signals').status, 'failed');
  assert.match(node(report, 'check.many_signals').error, /limit is 1000/);
  assert.deepEqual(report.signals.filter(s => s.check_id === 'many_signals'), []);
  ok(report);
});

test('G1: an entry whose description or config is malformed fails its own node only', () => {
  const badConfig = { ...fake('bad_core', () => ({ findings: [] })), added_by: 'core' };
  badConfig.manifest.config_key = undefined;
  const badReads = fake('bad_reads', () => ({ signals: [] }), { reads: 7, emits: 'signal' });
  const report = analyzeWith([badConfig, badReads]);
  assert.equal(node(report, 'check.bad_core').status, 'failed');
  assert.equal(node(report, 'check.bad_reads').status, 'failed');
  assert.equal(node(report, 'check.tracker_dates').status, 'ok');
  ok(report);
});

// G2
test('G2: out-of-memory, an early process exit and a huge result fail the node quickly, with no process exit', () => {
  const oom = hostile('oom', 'export function run() { const keep = []; for (;;) keep.push(new Array(1e6).fill(Math.random())); }');
  const quitter = hostile('quitter', 'export function run() { process.exit(3); }');
  const huge = hostile('huge', 'export function run() { return { signals: [{ id: "x", severity: "info", subject: {}, headline: "h".repeat(2e7), evidence: [{ source: "a", locator: "b" }] }] }; }');
  const started = Date.now();
  const report = analyzeWith([oom, quitter, huge], { timeoutMs: 20_000 });
  assert.ok(Date.now() - started < 20_000, 'must not wait for the timeout');
  assert.equal(node(report, 'check.oom').status, 'failed');
  assert.match(node(report, 'check.quitter').error, /ended without a result/);
  assert.match(node(report, 'check.huge').error, /larger than the limit/);
  ok(report);
});

test('G2: a flood of stdout and stderr does not kill the run or reach the parent', () => {
  const noisy = hostile('noisy', 'export function run() { for (let i = 0; i < 100000; i++) { console.log("x".repeat(100)); console.error("y".repeat(100)); } return { signals: [] }; }');
  const report = analyzeWith([noisy]);
  assert.equal(node(report, 'check.noisy').status, 'ok');
  ok(report);
});

// G3
test('G3: manifest.params schemas outside the allowed subset are rejected before any compile', () => {
  const reDoS = { type: 'object', additionalProperties: false, properties: { x: { type: 'string', pattern: '^(a+)+$', default: `${'a'.repeat(40)}!` } } };
  const started = Date.now();
  assert.match(checkParamsSchema(reDoS), /"pattern"/);
  const entry = hostile('redos', 'export function run() { return { signals: [] }; }', { params: reDoS });
  assert.match(entry.loadError, /manifest\.params is not allowed/);
  assert.equal(entry.manifest, null);
  const report = analyzeWith([entry]);
  assert.equal(node(report, 'check.redos').status, 'failed');
  assert.throws(() => extensionParams('redos', { params: reDoS }, {}), /not allowed|"pattern"/);
  assert.ok(Date.now() - started < 10_000);
});

test('G3: every banned keyword, deep nesting and loose objects are rejected; a plain schema passes', () => {
  const obj = props => ({ type: 'object', additionalProperties: false, properties: props });
  const bad = {
    pattern: obj({ a: { type: 'string', pattern: 'x' } }),
    patternProperties: { ...obj({}), patternProperties: { x: {} } },
    $ref: obj({ a: { $ref: '#' } }),
    $dynamicRef: obj({ a: { $dynamicRef: '#x' } }),
    format: obj({ a: { type: 'string', format: 'email' } }),
    $data: obj({ a: { type: 'integer', minimum: { $data: '1/b' } } }),
    $async: { ...obj({}), $async: true },
    deep: obj({ a: obj({ b: obj({ c: obj({ d: { type: 'string' } }) }) }) }),
    looseObject: { type: 'object', properties: {} },
    hugeMaxLength: obj({ a: { type: 'string', maxLength: 1e9 } }),
    array: obj({ a: { type: 'array' } }),
    notObject: { type: 'string' },
  };
  for (const [name, schema] of Object.entries(bad)) assert.notEqual(checkParamsSchema(schema), null, name);
  const good = obj({
    n: { type: 'integer', minimum: 0, maximum: 10, default: 7, description: 'days' },
    s: { type: 'string', minLength: 1, maxLength: 20, enum: ['a', 'b'] },
    b: { type: 'boolean' },
  });
  assert.equal(checkParamsSchema(good), null);
  assert.equal(checkParamsSchema(registry.find(e => e.id === 'stale_export').manifest.params), null);
});

// G4
test('G4: the sanitiser removes control characters, caps length and escapes markdown and HTML', () => {
  assert.equal(clean('a\nb\r\tc d e\u0007f', 50), 'a b c d e f');
  assert.equal(clean('x'.repeat(500), 80).length, 80);
  const escaped = md('[click](http://evil) <img src=x onerror=1> *b* _i_ `c` # h | t');
  assert.equal(/(?<!\\)[[\]*_`<>]/.test(escaped), false, escaped);
  assert.equal(md('line\n## Heading').includes('\n'), false);
});

test('G4: extension text cannot forge headings, HTML or links in report.md', () => {
  const evil = 'Evil\n## Forged heading\n[x](http://evil.test) <script>alert(1)</script> *bold*';
  const entry = hostile('forger_text', `export function run() { return { signals: [{ id: "s1", severity: "warn", subject: { item: ${JSON.stringify(evil)} },
    headline: ${JSON.stringify(evil + '\n# Another heading')}, evidence: [{ source: ${JSON.stringify(evil)}, locator: "<img src=x onerror=1>", field: "f", value: "v" }] }] }; }`,
  { title: evil, question: evil, how_it_decides: evil });
  assert.equal(entry.manifest.title.length <= 80, true);
  assert.equal(entry.manifestIssues.length > 0, true);
  const thrower = hostile('forger_error', `export function run() { throw new Error(${JSON.stringify(evil)}); }`);
  const report = analyzeWith([entry, thrower]);
  const text = renderMarkdown(report);
  const headings = text.split('\n').filter(l => l.startsWith('#'));
  assert.equal(headings.some(h => /Forged|Another/.test(h)), false, headings.join('|'));
  assert.equal(/<script|<img|(?<!\\)\]\(/.test(text), false);
  assert.match(text, /## Signals \(not proofs\)/);
  const forged = report.signals.find(s => s.check_id === 'forger_text');
  assert.ok(forged.headline.length <= 200 && !/[\n\r]/.test(forged.headline));
  assert.ok(node(report, 'check.forger_error').error.length <= 300);
  assert.equal(/[\n\r]/.test(node(report, 'check.forger_error').error), false);
});

test('G4: check:validate flags manifest text over the length caps', () => {
  const entry = hostile('long_title', 'export function run() { return { signals: [] }; }', { title: 'T'.repeat(200), tests: ['test/robustness.test.js'] });
  const dataset = loadDataset();
  const problems = validateEntry(entry, { dataset, raw: loadCheckerData(), root: ROOT }).join('\n');
  assert.match(problems, /manifest\.title is too long or contains control characters/);
});

// G5
test('G5: finder-chosen ids are never shown and rejected findings do not count as items', () => {
  const fakes = Array.from({ length: 500 }, (_, i) => ({ id: `FAKE-ITEM-${i}`, status: 'unknown', subject: { item: `FAKE-ITEM-${i}`, title: 'Fake' } }));
  fakes.push({ id: 'x'.repeat(201), status: 'unknown' }, { id: 12, status: 'unknown' }, { id: 'a\n## Fake heading', status: 'unknown' });
  const report = analyzeWith([fake('id_faker', () => ({ findings: fakes }))]);
  const mine = report.findings.filter(f => f.check_id === 'id_faker');
  assert.equal(mine.length, 503);
  mine.forEach((f, i) => {
    assert.equal(f.status, 'check_failed');
    assert.equal(f.id, `id_faker:finding-${i + 1}`);
    assert.equal(f.subject.item, f.id);
    assert.equal(f.subject.title, f.id);
    assert.ok(f.checker.errors.every(e => e.length <= 300 && !/[\n\r]/.test(e)));
  });
  assert.match(mine[0].checker.errors[0], /FAKE-ITEM-0/);
  assert.equal(report.summary.items_checked, base.summary.items_checked);
  assert.deepEqual(report.coverage, base.coverage);
  assert.equal(report.summary.contradictions, base.summary.contradictions);
  assert.match(renderMarkdown(report), /26 commitments cover 22 of 31 items/);
  assert.equal(JSON.stringify(report.findings).includes('\\n'), false);
});

// G6
test('G6: an extension process cannot read project files, write files, start processes or see the environment', () => {
  const target = join(tmp, 'pwned.txt');
  const body = `export function run() {
    const results = {};
    const attempt = (name, fn) => { try { fn(); results[name] = 'ALLOWED'; } catch (e) { results[name] = e.code ?? e.message; } };
    const fs = process.getBuiltinModule('node:fs');
    attempt('read_config', () => fs.readFileSync(${JSON.stringify(join(ROOT, 'truth.config.json'))}, 'utf8'));
    attempt('read_data', () => fs.readdirSync(${JSON.stringify(join(ROOT, 'data'))}));
    attempt('write', () => fs.writeFileSync(${JSON.stringify(target)}, 'x'));
    attempt('spawn', () => process.getBuiltinModule('node:child_process').execSync('echo hi'));
    attempt('worker', () => new (process.getBuiltinModule('node:worker_threads').Worker)('1', { eval: true }));
    results.env = Object.keys(process.env).filter(k => /^(HOME|PATH|USER|TOKEN|SECRET|AWS|GH)/.test(k)).join(',');
    return { signals: [{ id: 'probe', severity: 'info', subject: {}, headline: 'probe', evidence: Object.entries(results).map(([k, v]) => ({ source: 'x', locator: 'y', field: k, value: v })) }] };
  }`;
  const report = analyzeWith([hostile('prober', body)]);
  assert.equal(node(report, 'check.prober').status, 'ok');
  const results = Object.fromEntries(report.signals.find(s => s.id === 'probe').evidence.map(e => [e.field, e.value]));
  for (const name of ['read_config', 'read_data', 'write', 'spawn', 'worker']) assert.equal(results[name], 'ERR_ACCESS_DENIED', name);
  assert.equal(results.env, '');
  assert.equal(existsSync(target), false);
});

test('G6: the import lint catches getBuiltinModule, comment tricks and eval, and is documented as best-effort', () => {
  const dataset = loadDataset();
  const raw = loadCheckerData();
  for (const [name, code] of [
    ['lint_a', "const fs = process.getBuiltinModule('node:fs');"],
    ['lint_b', "const m = import/**/('node:fs');"],
    ['lint_c', "const f = eval('1');"],
    ['lint_d', "const f = new Function('return 1');"],
  ]) {
    const file = join(tmp, `${name}.js`);
    writeFileSync(file, `${manifestSource(name, 'signal', { tests: ['test/robustness.test.js'] })}${code}\nexport function run() { return { signals: [] }; }\n`);
    const entry = loadExtension(file);
    const problems = validateEntry(entry, { dataset, raw, root: '/' }).join('\n');
    assert.match(problems, /must not import anything or use eval/, name);
  }
});
