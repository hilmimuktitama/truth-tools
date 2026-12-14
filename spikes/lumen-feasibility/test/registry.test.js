import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkCertificate, loadCheckerData } from '../src/checker.js';
import { registry } from '../src/checks/index.js';
import { compileConfig } from '../src/config.js';
import { loadDataset } from '../src/data.js';
import { analyze } from '../src/engine.js';
import { renderMarkdown } from '../src/report.js';
import { scaffold } from '../tools/check-new.js';
import { validateEntry } from '../tools/check-validate.js';
import config from '../truth.config.json' with { type: 'json' };
import golden from './golden/baseline-findings.json' with { type: 'json' };

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Additive fields: check_id/trust (registry) and chain-step rule_id/edge (rule links for the dashboard).
const stripStep = ({ rule_id, edge, ...step }) => step;
const strip = ({ check_id, trust, ...rest }) => (Array.isArray(rest.chain) ? { ...rest, chain: rest.chain.map(stripStep) } : rest);

function fake(id, run, manifest = {}) {
  return {
    id, run, added_by: 'extension', file: `src/checks/extensions/${id}.js`, loadError: null,
    manifest: {
      id, title: `Fake ${id}`, question: 'q?', how_it_decides: 'h', reads: ['tracker export (CSV)'], emits: 'signal',
      config_key: `checks.extensions.${id}`, params: null, added_by: 'extension', tests: [], ...manifest,
    },
  };
}

/** Analyze the demo data with extra in-memory finders switched on. */
function analyzeWith(...extra) {
  const dataset = loadDataset();
  dataset.config.checks.extensions = { ...dataset.config.checks.extensions };
  for (const entry of extra) dataset.config.checks.extensions[entry.id] = { enabled: true, params: {} };
  return { dataset, report: analyze(dataset, { registry: [...registry, ...extra] }) };
}

const node = (report, id) => report.pipeline.nodes.find(n => n.id === id);
const base = analyze(loadDataset());
const baseSummary = base.summary;

test('the registry loads the three core finders and both extensions with valid manifests', () => {
  const ids = registry.map(e => e.id);
  for (const id of ['deadline_claims', 'cross_team', 'tracker_dates', 'done_with_open_blocker', 'stale_export']) {
    assert.ok(ids.includes(id), id);
  }
  const known = ['deadline_claims', 'cross_team', 'tracker_dates', 'done_with_open_blocker', 'stale_export'];
  for (const entry of registry.filter(e => known.includes(e.id))) {
    assert.equal(entry.loadError, null, entry.id);
    assert.equal(entry.manifest.id, entry.id);
    if (entry.added_by === 'core') assert.equal(typeof entry.run, 'function');
    else assert.equal(entry.isolated, true);
  }
  assert.deepEqual(registry.filter(e => e.added_by === 'core').map(e => e.manifest.emits), Array(3).fill('lower_bound_chain'));
  for (const id of ['done_with_open_blocker', 'stale_export']) {
    const entry = registry.find(e => e.id === id);
    assert.equal(entry.manifest.emits, 'signal');
    assert.equal(entry.manifest.added_by, 'extension');
  }
});

test('findings equal the pre-refactor baseline once check_id and trust are ignored', () => {
  assert.deepEqual(base.findings.map(strip), golden.findings);
  assert.deepEqual(base.summary, golden.summary);
  for (const f of base.findings) {
    assert.ok(f.check_id);
    assert.equal(f.trust, f.status === 'unknown' ? 'signal' : 'core_verified');
  }
  assert.deepEqual(base.signals.map(s => s.id), ['signal:done_with_open_blocker:LUM-138']);
});

test('a finder that throws gets a failed node, and the other finders still run', () => {
  const { report } = analyzeWith(fake('boom', () => { throw new Error('kaboom'); }));
  const n = node(report, 'check.boom');
  assert.equal(n.status, 'failed');
  assert.match(n.error, /kaboom/);
  assert.equal(report.findings.filter(f => f.check_id === 'boom').length, 0);
  assert.deepEqual(report.findings.map(strip), golden.findings);
  assert.equal(node(report, 'check.tracker_dates').status, 'ok');
});

test('a malformed signal fails the node and keeps its other output out of the report', () => {
  const { report } = analyzeWith(fake('bad_signal', () => ({ signals: [{ id: 'x', headline: 'no evidence', severity: 'warn', subject: {} }] })));
  assert.equal(node(report, 'check.bad_signal').status, 'failed');
  assert.deepEqual(report.signals.filter(s => s.check_id === 'bad_signal'), []);
});

test('a finding without a certificate becomes check_failed, never a contradiction', () => {
  const lie = { id: 'tracker:LUM-111', kind: 'deadline_claim', status: 'checked', headline: 'Cannot be true', subject: { item: 'LUM-130', committed_date: '2027-01-20', source: 'tracker' } };
  const entry = fake('liar', () => ({ findings: [lie] }), { emits: 'lower_bound_chain' });
  const { report } = analyzeWith(entry);
  const found = report.findings.filter(f => f.check_id === 'liar');
  assert.equal(found.length, 1);
  assert.equal(found[0].status, 'check_failed');
  assert.equal(found[0].checker.accepted, false);
  assert.match(found[0].checker.errors[0], /no certificate/);
  assert.equal(report.summary.contradictions, baseSummary.contradictions);
  assert.equal(report.summary.check_failed, baseSummary.check_failed + 1);
  assert.equal(node(report, 'check.liar').stats.check_failed, 1);
});

test('a certificate the checker rejects becomes check_failed', () => {
  const real = base.findings.find(f => f.id === 'C1-LAUNCH');
  const forged = structuredClone(real);
  forged.id = 'C1-LAUNCH';
  forged.certificate.steps.find(s => s.kind === 'duration' && s.days > 0).days -= 1;
  const entry = fake('forger', () => ({ findings: [forged] }), { emits: 'lower_bound_chain' });
  const { report } = analyzeWith(entry);
  const found = report.findings.find(f => f.check_id === 'forger');
  assert.equal(found.status, 'check_failed');
  assert.ok(found.checker.errors.length);
  assert.equal(found.certificate, undefined);
  assert.equal(report.summary.contradictions, baseSummary.contradictions);
});

test('a certificate cannot be attached to a claim, date or source it does not refute', () => {
  const real = base.findings.find(f => f.id === 'C1-LAUNCH');
  const variants = {
    'other item': f => { f.subject.item = 'LUM-118'; },
    'other committed date': f => { f.subject.committed_date = '2027-03-01'; },
    'other source': f => { f.subject.source = 'tracker'; },
    'other claim id': f => { f.id = 'C2-PAYMENTS-GA'; },
    'invented claim id': f => { f.id = 'C9-INVENTED'; f.certificate.claimId = 'C9-INVENTED'; },
  };
  for (const [name, change] of Object.entries(variants)) {
    const copy = structuredClone(real);
    change(copy);
    const { report } = analyzeWith(fake('binder', () => ({ findings: [copy] }), { emits: 'lower_bound_chain' }));
    const found = report.findings.find(f => f.check_id === 'binder');
    assert.equal(found.status, 'check_failed', name);
    assert.equal(report.summary.contradictions, baseSummary.contradictions, name);
  }
});

test('the checker itself rejects a certificate whose claim it cannot re-derive', () => {
  const raw = loadCheckerData();
  const launch = base.findings.find(f => f.id === 'C1-LAUNCH').certificate;
  assert.equal(checkCertificate(launch, 'min', { data: raw }).ok, true);
  const check = change => {
    const copy = structuredClone(launch);
    change(copy);
    return checkCertificate(copy, 'min', { data: raw });
  };
  assert.match(check(c => { c.claimId = 'C9-INVENTED'; }).errors[0], /unknown claim/);
  assert.equal(check(c => { c.deadline = '2027-03-01'; }).ok, false);
  assert.equal(check(c => { c.claimId = 'tracker:LUM-137'; }).ok, false);
  const other = check(c => { c.claimId = 'C2-PAYMENTS-GA'; });
  assert.equal(other.ok, false);
  assert.ok(other.errors.some(e => /not at the claimed item|deadline/.test(e)));
});

test('a signal-only check that returns findings is check_failed', () => {
  const real = structuredClone(base.findings.find(f => f.id === 'C1-LAUNCH'));
  const { report } = analyzeWith(fake('sneaky', () => ({ findings: [real] })));
  const found = report.findings.find(f => f.check_id === 'sneaky');
  assert.equal(found.status, 'check_failed');
  assert.equal(report.summary.contradictions, baseSummary.contradictions);
});

test('signals appear in report.signals and never in the contradiction summary', () => {
  const signal = { id: 'signal:noisy:1', severity: 'warn', subject: { item: 'LUM-130' }, headline: 'Noisy',
    evidence: [{ source: 'data/lumen-export.csv', locator: 'row LUM-130', field: 'status', value: 'x' }] };
  const { report } = analyzeWith(fake('noisy', () => ({ signals: [signal] })));
  assert.deepEqual(report.summary, baseSummary);
  const noisy = report.signals.filter(s => s.check_id === 'noisy');
  assert.equal(noisy.length, 1);
  assert.equal(noisy[0].trust, 'signal');
  assert.equal(node(report, 'check.noisy').stats.signals, 1);
  assert.equal(node(report, 'check.noisy').trust, 'signal');
  assert.match(renderMarkdown(report), /## Signals \(not proofs\)[\s\S]*Noisy/);
  assert.equal(report.findings.length, base.findings.length);
});

test('unknown extension ids are rejected by compileConfig', () => {
  const c = structuredClone(config);
  c.checks.extensions.not_a_check = { enabled: true, params: {} };
  assert.throws(() => compileConfig(c), /unknown config keys: checks\.extensions\.not_a_check/);
});

test('extension params are validated against the manifest and defaults are filled', () => {
  for (const params of [{ max_age_days: 'seven' }, { max_age_days: -1 }, { max_age_days: 1.5 }, { other: 1 }]) {
    const c = structuredClone(config);
    c.checks.extensions.stale_export.params = params;
    assert.throws(() => compileConfig(c), /invalid params for extension stale_export/, JSON.stringify(params));
  }
  const c = structuredClone(config);
  c.checks.extensions.done_with_open_blocker.params = { anything: 1 };
  assert.throws(() => compileConfig(c), /invalid params for extension done_with_open_blocker/);
  delete c.checks.extensions.done_with_open_blocker.params;
  c.checks.extensions.stale_export = { enabled: false };
  const compiled = compileConfig(c);
  assert.deepEqual(compiled.checks.extensions.stale_export, { enabled: false, params: { max_age_days: 7 } });
  c.checks.extensions.stale_export = { enabled: true, params: {}, extra: 1 };
  assert.throws(() => compileConfig(c), /checks\.extensions\.stale_export\.extra/);
});

test('checks.stale_export_days stays an unknown key and checks.extensions is optional', () => {
  const c = structuredClone(config);
  c.checks.stale_export_days = 7;
  assert.throws(() => compileConfig(c), /checks\.stale_export_days/);
  delete c.checks.stale_export_days;
  delete c.checks.extensions;
  assert.equal(compileConfig(c).checks.extensions, undefined);
  const report = analyze({ ...loadDataset(), config: compileConfig(c) });
  assert.equal(node(report, 'check.stale_export').status, 'disabled');
});

test('the pipeline follows the contract with real stats', () => {
  const { nodes, edges } = base.pipeline;
  const ids = new Set(nodes.map(n => n.id));
  for (const e of edges) assert.ok(ids.has(e.from) && ids.has(e.to), `${e.from} -> ${e.to}`);
  assert.deepEqual([...new Set(nodes.map(n => n.type))].sort(), ['certificate_kind', 'check', 'rule', 'source', 'verifier']);
  assert.equal(node(base, 'source.tracker_csv').stats.items, 31);
  const qa = node(base, 'rule.R-QA');
  assert.deepEqual(qa.config, { key: 'rules[R-QA]', params: { days: 3, applies_to: 'into_non_milestones' } });
  assert.equal(qa.stats.affected_edges, base.rules.find(r => r.id === 'R-QA').affected_edges.length);
  assert.equal(qa.stats.findings_using, base.findings.filter(f => f.certificate?.steps.some(s => s.rule === 'R-QA')).length);
  const tracker = node(base, 'check.tracker_dates');
  assert.equal(tracker.stats.findings, 22);
  assert.equal(tracker.trust, 'core_verified');
  assert.deepEqual(tracker.config, { key: 'checks.date_contradiction', enabled: true, params: null, params_schema: null });
  assert.equal(node(base, 'check.stale_export').config.params.max_age_days, 7);
  assert.equal(node(base, 'check.stale_export').config.params_schema.properties.max_age_days.default, 7);
  assert.equal(node(base, 'cert.lower_bound_chain').lean, 'planned');
  assert.equal(node(base, 'cert.lower_bound_chain').title, 'Earliest-date math');
  assert.deepEqual(node(base, 'verifier.independent_checker').stats, { accepted: 26, rejected: 0 });
  assert.equal(edges.some(e => e.from === 'source.tracker_csv' && e.to === 'check.tracker_dates'), true);
});

test('a switched-off check is a disabled node and produces no findings', () => {
  const dataset = loadDataset();
  dataset.config.checks.cross_team = false;
  const report = analyze(dataset);
  assert.equal(node(report, 'check.cross_team').status, 'disabled');
  assert.equal(report.findings.some(f => f.check_id === 'cross_team'), false);
});

test('report.md explains how the result was checked and lists signals separately', () => {
  const text = renderMarkdown(base);
  assert.match(text, /## How this was checked/);
  assert.match(text, /## Signals \(not proofs\)/);
  assert.match(text, /Tracker due dates/);
});

test('check:validate rejects bad manifests and finders that throw or import', () => {
  const dataset = loadDataset();
  const raw = loadCheckerData();
  const root = mkdtempSync(join(tmpdir(), 'lumen-validate-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'src', 'checks', 'extensions'), { recursive: true });
  mkdirSync(join(root, 'test'));
  writeFileSync(join(root, 'test', 'odd.test.js'), '');
  writeFileSync(join(root, 'src', 'checks', 'extensions', 'odd.js'), "import { readFileSync } from 'node:fs';\n");
  const run = () => ({ signals: [] });
  const problems = (entry, opts = {}) => validateEntry(entry, { dataset, raw, root, ...opts }).join('\n');
  const ok = { tests: ['test/odd.test.js'] };
  assert.match(problems(fake('odd', run, { ...ok, emits: 'magic_proof' })), /not a known certificate kind/);
  assert.match(problems(fake('odd', run, { tests: ['test/nope.test.js'] })), /does not exist/);
  assert.match(problems(fake('odd', run, { ...ok, reads: ['the internet'] })), /unknown source/);
  assert.match(problems(fake('odd', run, { ...ok, params: { type: 'nonsense' } })), /is not allowed/);
  assert.match(problems(fake('odd', run, ok)), /must not import anything/);
  writeFileSync(join(root, 'src', 'checks', 'extensions', 'odd.js'), 'export const manifest = {};\n');
  assert.equal(problems(fake('odd', run, ok)), '');
  assert.match(problems(fake('odd', () => { throw new Error('x'); }, ok)), /run\(context\) failed: x/);
  assert.match(problems(fake('odd', () => ({ findings: [{ id: 'x' }] }), ok)), /may not return findings/);
});

test('check:validate accepts a certificate emitter whose certificates verify and tamper-fail', () => {
  const dataset = loadDataset();
  const raw = loadCheckerData();
  const manifest = { emits: 'lower_bound_chain', tests: ['test/registry.test.js'] };
  const good = fake('stale_export', ctx => ({
    findings: ctx.commitments.filter(c => c.check === 'cross_team').map(c => ctx.helpers.evaluate(c)),
  }), manifest);
  good.manifest.id = 'stale_export';
  assert.deepEqual(validateEntry(good, { dataset, raw }), []);
  const forging = fake('stale_export', () => {
    const f = structuredClone(base.findings.find(x => x.id === 'C1-LAUNCH'));
    f.certificate.steps[0].days += 1;
    return { findings: [f] };
  }, manifest);
  assert.match(validateEntry(forging, { dataset, raw }).join('\n'), /was rejected/);
});

const scaffolded = [];
after(() => {
  for (const id of scaffolded) {
    rmSync(join(ROOT, 'src', 'checks', 'extensions', `${id}.js`), { force: true });
    rmSync(join(ROOT, 'test', 'extensions', `${id}.test.js`), { force: true });
  }
});

test('check:new scaffolds an extension that passes check:validate and its own test', () => {
  for (const signal of [true, false]) {
    const id = `tmp_scaffold_${process.pid}_${signal ? 's' : 'c'}`;
    scaffolded.push(id);
    const { source, test: testFile } = scaffold(id, { signal });
    assert.ok(existsSync(source) && existsSync(testFile));
    assert.throws(() => scaffold(id, { signal }), /already exists/);
    const validate = spawnSync(process.execPath, [join(ROOT, 'tools', 'check-validate.js')], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(validate.status, 0, validate.stdout + validate.stderr);
    assert.match(validate.stdout, new RegExp(`ok\\s+${id}`));
    execFileSync(process.execPath, ['--test', testFile], { cwd: ROOT, stdio: 'pipe' });
    rmSync(source);
    rmSync(testFile);
    assert.equal(readFileSync(join(ROOT, 'package.json'), 'utf8').includes(id), false);
  }
  assert.throws(() => scaffold('Bad-Id'), /snake_case/);
});
