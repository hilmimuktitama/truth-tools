import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import schema from '../truth.config.schema.json' with { type: 'json' };
import config from '../truth.config.json' with { type: 'json' };
import { compileConfig } from '../src/config.js';
import { checkCertificate, loadCheckerData } from '../src/checker.js';
import { analyze } from '../src/engine.js';
import { dateFromDay, dayOffset } from '../src/dates.js';
import { renderMarkdown } from '../src/report.js';
import { fixtureDataset, finding } from './fixtures.js';

test('the shipped config and typed handoff variants validate against the 2020-12 schema', () => {
  const ajv = new Ajv2020({ strict: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  assert.ok(validate(config), ajv.errorsText(validate.errors));
  const c = structuredClone(config);
  delete c.checks.min_miss_days;
  c.rules[1].params = { days: 2, into_types: ['task'] };
  assert.ok(validate(c));
  assert.equal(compileConfig(c).checks.min_miss_days, 1);
  c.rules[1].params.applies_to = 'into_types';
  assert.ok(validate(c));
  c.rules[1].id = c.rules[0].id;
  assert.throws(() => compileConfig(c), /duplicate rule id/);
});

test('compileConfig lists every unknown key path, including template-specific parameters', () => {
  const c = structuredClone(config);
  c.extra = true;
  c.calendar.timezone = 'UTC';
  c.labels.no_contradiction = 'OK';
  c.checks.stale_export_days = 7;
  c.estimates.policy = 'other';
  c.rules[0].plain_english = 'ignored';
  c.rules[0].params.into_types = ['task'];
  c.rules[1].params.milestone_ids = ['LUM-130'];
  c.rules.push({ id: 'test', template: 'handoff_buffer', params: { days: 1, into_types: ['task'], typo: 0 } });
  assert.throws(() => compileConfig(c), error => {
    assert.match(error.message, /unknown config keys/i);
    for (const path of [
      'extra', 'calendar.timezone', 'labels.no_contradiction', 'checks.stale_export_days',
      'estimates.policy', 'rules[0].plain_english', 'rules[0].params.into_types',
      'rules[1].params.milestone_ids', 'rules[2].params.typo',
    ]) assert.ok(error.message.includes(path), path);
    return true;
  });
});

test('min_miss_days accepts only positive safe integers', () => {
  for (const value of [0, -1, 1.5, '2', null, Number.MAX_SAFE_INTEGER + 1]) {
    const checks = { ...config.checks, min_miss_days: value };
    assert.throws(() => compileConfig({ ...config, checks }), /min_miss_days/);
  }
});

test('smaller misses remain verified and listed separately, and equality counts as a contradiction', () => {
  const { dataset, dir } = fixtureDataset({
    editConfig: c => { c.checks.min_miss_days = 3; return c; },
  });
  const report = analyze(dataset);
  assert.deepEqual(report.summary, {
    contradictions: 4, below_threshold: 3, unknown: 0, check_failed: 0,
    no_contradiction_found: 19, items_checked: 22,
  });
  const data = loadCheckerData({ dataDir: dir });
  const below = report.findings.filter(f => f.status === 'below_threshold');
  assert.deepEqual(below.map(f => f.misses_by_days), [2, 1, 2]);
  for (const f of below) {
    assert.equal(f.kind, 'date_contradiction');
    assert.ok(f.checker.accepted);
    assert.equal(checkCertificate(f.certificate, 'min', { data }).date, f.earliest_possible);
  }
  assert.equal(finding(report, 'C1-LAUNCH').status, 'checked');
  const markdown = renderMarkdown(report);
  assert.match(markdown, /4 checked contradictions.*3 below threshold/);
  assert.match(markdown, /LUM-137 .*Below threshold — misses by at least 1 day .*2027-01-11/);
  assert.doesNotMatch(markdown, /Could not be verified/);
});

test('working days skip weekends and holidays in both independent calculations', () => {
  const { dataset, dir } = fixtureDataset({
    editConfig: c => {
      c.calendar.mode = 'working_days';
      c.calendar.holidays.push('2027-01-11');
      return c;
    },
  });
  const data = loadCheckerData({ dataDir: dir });
  const report = analyze(dataset);
  assert.equal(report.summary.check_failed, 0);
  const launch = finding(report, 'C1-LAUNCH');
  assert.equal(launch.earliest_possible, '2027-02-01');
  assert.equal(launch.misses_by_days, 8);
  assert.equal(launch.certificate.start.day, 14);
  assert.equal(launch.certificate.deadlineDay, 25);
  assert.equal(launch.chain[1].date, '2027-01-13');
  assert.deepEqual(launch.options.decide_now[0].effect, { new_earliest: '2027-01-20', meets_commitment: true });
  assert.deepEqual(launch.options.replan[1].effect, { new_earliest: '2026-12-31', meets_commitment: true });
  assert.equal(checkCertificate(launch.certificate, 'min', { data }).date, '2027-02-01');
  assert.equal(checkCertificate(launch.certificate, 'min').ok, false);
  assert.equal(dateFromDay(9, dataset.today, dataset.calendar), '2026-12-28');
  assert.equal(data.dateAt(9), '2026-12-28');
  assert.match(renderMarkdown(report), /8 working days/);
});

test('the same weekend date rounds forward for a block and backward for a deadline', () => {
  const { dataset, dir } = fixtureDataset({
    editConfig: c => { c.calendar.mode = 'working_days'; return c; },
    editCsv: csv => csv.replace('2026-12-31,2027-01-02', '2027-01-02,2027-01-02'),
  });
  const f = finding(analyze(dataset), 'tracker:LUM-111');
  assert.equal(f.earliest_possible, '2027-01-08');
  assert.equal(f.chain[0].date, '2027-01-04');
  assert.equal(f.misses_by_days, 5);
  const raw = loadCheckerData({ dataDir: dir });
  assert.equal(raw.byId.get('LUM-111').blockedDay, 14);
  assert.equal(raw.claims.find(c => c.id === f.id).byDay, 13);
  assert.equal(dayOffset('2026-12-13', dataset.today, dataset.calendar), -1);
  assert.equal(dayOffset('2026-12-13', dataset.today, dataset.calendar, 'block'), 0);
});

test('typed rules select only matching targets, overlap by maximum and regenerate text', () => {
  const { dataset } = fixtureDataset({
    editConfig: c => {
      c.rules[1].params = { days: 7, applies_to: 'into_types', into_types: ['milestone'] };
      return c;
    },
  });
  const report = analyze(dataset);
  const rule = report.rules.find(r => r.id === 'R-QA');
  assert.match(rule.plain_english, /7-day.*milestone/);
  assert.deepEqual(rule.affected_edges, dataset.items.filter(t => t.type === 'milestone').flatMap(t => t.deps.map(dep => [dep, t.id])));
  const launch = finding(report, 'C1-LAUNCH');
  assert.equal(launch.attribution.rule_days, 7);
  assert.equal(launch.earliest_possible, '2027-01-22');
  assert.equal(report.summary.check_failed, 0);
  assert.ok(renderMarkdown(report).includes(rule.plain_english));
});

test('switches and labels control the JSON and Markdown without leaking old dates or claims', () => {
  const { dataset } = fixtureDataset({
    editConfig: c => {
      c.checks = { date_contradiction: false, deadline_claim: false, cross_team: true };
      c.labels.contradiction = 'Dates conflict';
      return c;
    },
    editClaims: file => { file.claims.find(c => c.kind === 'needed_by').by = '2027-01-12'; return file; },
  });
  const report = analyze(dataset);
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].headline, 'Dates conflict — misses by at least 1 day');
  assert.equal(report.summary.items_checked, 1);
  const md = renderMarkdown(report);
  assert.match(md, /Dates conflict — misses by at least 1 day/);
  assert.doesNotMatch(md, /2027-01-10|2027-01-23|Jan 10|Jan 13|Cannot be true/);
  dataset.config.checks.cross_team = false;
  assert.equal(analyze(dataset).findings.length, 0);
});

test('configuration rejects negative gaps, unsupported templates, bad holidays and a calendar with no working day', () => {
  for (const change of [
    c => { c.rules[0].params.days = -1; },
    c => { c.rules[0].template = 'other'; },
    c => { c.calendar.holidays.push('2027-02-29'); },
    c => { c.calendar.weekend = [0, 1, 2, 3, 4, 5, 6]; },
  ]) {
    assert.throws(() => fixtureDataset({ editConfig: c => { change(c); return c; } }), /invalid/);
  }
});
