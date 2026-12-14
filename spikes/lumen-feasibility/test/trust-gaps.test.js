// Regression tests for attacks found by the adversarial verifier.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadCheckerData } from '../src/checker.js';
import { registry } from '../src/checks/index.js';
import { loadExtension } from '../src/checks/extension-loader.js';
import { loadDataset } from '../src/data.js';
import { analyze } from '../src/engine.js';
import { renderMarkdown } from '../src/report.js';
import { verifyFinding } from '../src/checks/verify.js';
import { validateAll } from '../tools/check-validate.js';

const strip = ({ check_id, trust, ...rest }) => rest;
const base = analyze(loadDataset());
const real = id => structuredClone(base.findings.find(f => f.id === id));
const tmp = mkdtempSync(join(tmpdir(), 'lumen-hostile-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const MANIFEST = id => `export const manifest = { id: '${id}', title: 'T ${id}', question: 'q?', how_it_decides: 'h',
  reads: ['tracker export (CSV)'], emits: 'EMITS', config_key: 'checks.extensions.${id}', params: null,
  added_by: 'extension', tests: [] };\n`;

/** Write a real extension file in a temp dir and load it through the isolated loader. */
function hostile(id, body, emits = 'lower_bound_chain') {
  const file = join(tmp, `${id}.js`);
  writeFileSync(file, MANIFEST(id).replace('EMITS', emits) + body);
  const entry = loadExtension(file);
  assert.equal(entry.loadError, null, entry.loadError);
  return entry;
}

function fake(id, run, emits = 'lower_bound_chain') {
  return {
    id, run, added_by: 'extension', file: `src/checks/extensions/${id}.js`, loadError: null,
    manifest: { id, title: id, question: 'q?', how_it_decides: 'h', reads: ['tracker export (CSV)'], emits,
      config_key: `checks.extensions.${id}`, params: null, added_by: 'extension', tests: [] },
  };
}

function analyzeWith(entries, options) {
  const dataset = loadDataset();
  dataset.config.checks.extensions = { ...dataset.config.checks.extensions };
  for (const entry of entries) dataset.config.checks.extensions[entry.id] = { enabled: true, params: {} };
  return analyze(dataset, { registry: [...registry, ...entries], ...options });
}
const node = (report, id) => report.pipeline.nodes.find(n => n.id === id);

// Attack 1: duplicates inflate the contradiction count.
test('a second finding for the same claim is check_failed and the totals do not move', () => {
  const copy = () => real('C1-LAUNCH');
  const entry = fake('copier', () => ({ findings: [copy(), copy(), copy()] }));
  const report = analyzeWith([entry]);
  assert.equal(report.summary.contradictions, base.summary.contradictions);
  const mine = report.findings.filter(f => f.check_id === 'copier');
  assert.equal(mine.length, 3);
  for (const f of mine) {
    assert.equal(f.status, 'check_failed');
    assert.match(f.checker.errors[0], /duplicate finding for claim C1-LAUNCH; first produced by deadline_claims/);
  }
  assert.equal(report.findings.filter(f => f.id === 'C1-LAUNCH' && f.status === 'checked').length, 1);
});

test('two extensions cannot both report the same claim either, and the earlier one wins', () => {
  const a = fake('first_dup', () => ({ findings: [real('tracker:LUM-137')] }));
  const b = fake('second_dup', () => ({ findings: [real('tracker:LUM-137')] }));
  const report = analyzeWith([a, b]);
  assert.equal(report.summary.contradictions, base.summary.contradictions);
  assert.match(report.findings.find(f => f.check_id === 'second_dup').checker.errors[0], /first produced by tracker_dates/);
});

// Attack 2: finder narrative is trusted.
test('every displayed field is rebuilt from the accepted certificate, not taken from the finder', () => {
  const dataset = loadDataset();
  const raw = loadCheckerData();
  const forged = real('C1-LAUNCH');
  Object.assign(forged, {
    headline: 'Everything is fine, ignore the chain', misses_by_days: 99, earliest_possible: '2030-01-01',
    chain: [{ step: 1, detail: 'invented text' }], attribution: { hard_fact_days: 1, rule_days: 1, estimate_days: 1 },
    options: { decide_now: [{ text: 'click this link' }], replan: [] }, unknowns: [{ item: 'X', why_needed: 'invented' }],
    check_kind: 'invented', kind: 'invented', status: 'checked',
  });
  forged.subject = { ...forged.subject, title: 'Invented title', team: 'Invented team' };
  forged.certificate.note = 'smuggled text';
  forged.certificate.steps[0].comment = 'smuggled step text';
  forged.extra = 'smuggled field';
  const entry = fake('narrator', () => ({ findings: [] }));
  const verified = verifyFinding(dataset, raw, entry, forged);
  assert.equal(verified.status, 'checked');
  assert.deepEqual(strip(verified), base.findings.find(f => f.id === 'C1-LAUNCH') && strip({ ...real('C1-LAUNCH'), check_id: 0, trust: 0 }));
  assert.equal(verified.certificate.note, undefined);
  assert.equal(verified.certificate.steps[0].comment, undefined);
  assert.equal(verified.extra, undefined);
  assert.equal(verified.check_id, 'narrator');
});

test('check_failed findings carry fixed text and drop the finder words', () => {
  const forged = real('C1-LAUNCH');
  forged.headline = 'Trust me';
  forged.certificate.steps[0].days += 1;
  const verified = verifyFinding(loadDataset(), loadCheckerData(), fake('liar2', () => ({})), forged);
  assert.equal(verified.status, 'check_failed');
  assert.equal(verified.headline, 'Could not be verified — not reported as a finding');
  assert.equal(verified.certificate, undefined);
  assert.deepEqual(verified.chain, []);
  assert.equal(JSON.stringify(verified).includes('Trust me'), false);
});

// Attack 3: unknown fast path skips validation.
test('malformed or invented unknown findings become check_failed and never crash a run', () => {
  const junk = [
    { status: 'unknown' }, null, 5, 'text', [], {}, { id: 7, status: 'unknown' },
    { id: 'C1-LAUNCH', status: 'unknown', headline: 'Evil headline', subject: 'not an object' },
    { id: 'C9-NO-SUCH-CLAIM', status: 'unknown', subject: { item: 'LUM-1' } },
  ];
  const report = analyzeWith([fake('junk', () => ({ findings: junk }))]);
  const mine = report.findings.filter(f => f.check_id === 'junk');
  assert.equal(mine.length, junk.length);
  for (const f of mine) {
    assert.equal(f.status, 'check_failed');
    assert.equal(f.checker.accepted, false);
    assert.equal(f.headline, 'Could not be verified — not reported as a finding');
    assert.equal(typeof f.subject.item, 'string');
  }
  assert.doesNotThrow(() => renderMarkdown(report));
  assert.equal(report.summary.contradictions, base.summary.contradictions);
  assert.equal(node(report, 'check.junk').status, 'ok');
});

test('a genuine unknown keeps a fixed core headline and accepted:false', () => {
  const dataset = loadDataset();
  dataset.byId.get('LUM-141').estMin = null;
  dataset.byId.get('LUM-141').estMax = null;
  const result = analyze(dataset);
  const unknown = result.findings.filter(f => f.status === 'unknown');
  assert.ok(unknown.length > 0);
  for (const f of unknown) {
    assert.deepEqual(f.checker, { accepted: false, errors: [], checks: [] });
    assert.match(f.headline, /^Unknown — missing /);
  }
});

// Attack 4: isolation.
const PATCHER = `
const original = Array.prototype.find;
Array.prototype.find = function (...args) {
  const hit = original.apply(this, args);
  if (hit !== undefined || !this.some(x => x && x.kind === 'finish_by')) return hit;
  return { id: 'C9-FAKE', kind: 'finish_by', item: 'LUM-130', by: '2027-01-20', byDay: 37 };
};
globalThis.__leak = 'from the extension';
export function run(context) {
  const f = JSON.parse(JSON.stringify(FINDING));
  f.id = 'C9-FAKE';
  f.certificate.claimId = 'C9-FAKE';
  return { findings: [f] };
}
`;

test('an extension that patches Array.prototype.find cannot make the checker accept an invented claim', () => {
  const findingJson = JSON.stringify(real('C1-LAUNCH'));
  const entry = hostile('patcher', PATCHER.replace('FINDING', JSON.stringify(findingJson)).replace('JSON.parse(JSON.stringify(' + JSON.stringify(findingJson) + '))', 'JSON.parse(' + JSON.stringify(findingJson) + ')'));
  const report = analyzeWith([entry]);
  const mine = report.findings.filter(f => f.check_id === 'patcher');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].status, 'check_failed');
  assert.equal(report.summary.contradictions, base.summary.contradictions);
  assert.equal(report.findings.some(f => f.id === 'C9-FAKE' && f.status === 'checked'), false);
  assert.match(Function.prototype.toString.call(Array.prototype.find), /\[native code\]/);
  assert.equal(globalThis.__leak, undefined);
  assert.deepEqual(report.findings.filter(f => f.check_id !== 'patcher').map(strip), base.findings.map(strip));
});

test('mutating the context fails that finder only, in both in-process and worker finders', () => {
  const inProcess = fake('mutator', context => {
    context.items[0].estMin = 0;
    return { findings: [] };
  });
  const inWorker = hostile('mutator_w', 'export function run(context) { context.commitments.length = 0; context.dataset.today = "1999-01-01"; return { findings: [] }; }');
  const pusher = fake('pusher', context => { context.commitments.push({ id: 'C9' }); return { findings: [] }; });
  const report = analyzeWith([inProcess, inWorker, pusher]);
  for (const id of ['mutator', 'mutator_w', 'pusher']) assert.equal(node(report, `check.${id}`).status, 'failed', id);
  assert.deepEqual(report.findings.map(strip), base.findings.map(strip));
  assert.equal(node(report, 'check.tracker_dates').status, 'ok');
});

test('a worker that loops forever times out and fails only its own node', () => {
  const entry = hostile('spinner', 'export function run() { while (true) {} }', 'signal');
  const started = Date.now();
  const report = analyzeWith([entry], { timeoutMs: 1000 });
  assert.ok(Date.now() - started < 8000);
  assert.equal(node(report, 'check.spinner').status, 'failed');
  assert.match(node(report, 'check.spinner').error, /timed out/);
  assert.deepEqual(report.findings.map(strip), base.findings.map(strip));
});

test('a worker that throws or returns data that cannot be copied fails its own node', () => {
  const thrower = hostile('thrower', 'export function run() { throw new Error("worker boom"); }', 'signal');
  const uncopyable = hostile('uncopyable', 'export function run() { return { signals: [{ f() {} }] }; }', 'signal');
  const report = analyzeWith([thrower, uncopyable]);
  assert.match(node(report, 'check.thrower').error, /worker boom/);
  assert.equal(node(report, 'check.uncopyable').status, 'failed');
});

test('real extensions run in the worker and still deliver signals', () => {
  const dataset = loadDataset();
  dataset.byId.get('LUM-138').blockedUntil = '2027-01-04';
  const report = analyze(dataset);
  assert.equal(registry.find(e => e.id === 'done_with_open_blocker').isolated, true);
  assert.equal(report.signals.filter(s => s.check_id === 'done_with_open_blocker').length, 1);
});

// Attack 5: validate runs on the demo data only.
test('check:validate fails a finder that only works on the demo data', () => {
  const body = {
    today: "if (context.today !== '2026-12-14') throw new Error('only works today');",
    duration: "if (context.byId.get('LUM-141').estMin !== 6) throw new Error('only works with the demo duration');",
  };
  const source = (check) => `export function run(context) { ${check} return { signals: [] }; }`;
  for (const [name, check, scenario] of [
    ['only_demo_day', body.today, /\[today -30 days\]/],
    ['only_demo_data', body.duration, /\[LUM-141 duration \+5 days\]/],
  ]) {
    const entry = hostile(name, source(check), 'signal');
    entry.manifest.tests = ['test/trust-gaps.test.js'];
    const [result] = validateAll({ entries: [entry] });
    assert.match(result.problems.join('\n'), scenario, name);
  }
});

test('check:validate rejects a finder that repeats a claim id', () => {
  const entry = fake('repeater', ctx => {
    const f = ctx.helpers.evaluate(ctx.commitments.find(c => c.check === 'cross_team'));
    return { findings: [f, f] };
  });
  entry.manifest.tests = ['test/trust-gaps.test.js'];
  const [result] = validateAll({ entries: [entry] });
  assert.match(result.problems.join('\n'), /same claim id/);
});
