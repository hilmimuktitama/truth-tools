import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { DATA_DIR, loadDataset } from '../src/data.js';
import { analyze } from '../src/engine.js';
import { buildModel } from '../src/model.js';
import { isWaive, optionPriority, sortOptions } from '../src/options.js';
import { checkCertificate, checkWitness } from '../src/checker.js';
import { renderMarkdown } from '../src/report.js';
import { finding, fixtureDataset, HEADLINE_VERDICTS, verdictMap } from './fixtures.js';

const dataset = loadDataset();
const report = analyze(dataset);

test('launch misses by three days with a checked breakdown', () => {
  const launch = finding(report, 'C1-LAUNCH');
  assert.equal(launch.status, 'checked');
  assert.equal(launch.earliest_possible, '2027-01-23');
  assert.equal(launch.misses_by_days, 3);
  assert.equal(launch.certificate.deadlineDay, 37);
  assert.deepEqual(launch.attribution, { hard_fact_days: 21, rule_days: 8, estimate_days: 11 });
  assert.deepEqual(launch.chain.map(s => s.days), [21, 6, 3, 5, 5, 0]);
});

test('Payments GA has no minimum conflict, even though the maximum misses', async () => {
  const ga = finding(report, 'C2-PAYMENTS-GA');
  assert.equal(ga.headline, 'No contradiction found');
  assert.equal(ga.misses_by_days, null);
  assert.equal(ga.witness.claimEndDay, 30);
  const model = await buildModel(dataset, { claim: dataset.claims.find(c => c.id === ga.id), phase: 'max' });
  assert.equal(await model.solver.check(), 'unsat');
});

test('Mobile has no conflict and makes no delivery promise', () => {
  const mobile = finding(report, 'C3-MOBILE-V3');
  assert.equal(mobile.headline, 'No contradiction found');
  assert.equal(mobile.status, 'checked');
  assert.ok(mobile.checker.accepted);
  assert.equal(mobile.earliest_possible, null);
  assert.doesNotMatch(renderMarkdown(report), /proved possible|possible only if|becomes possible/i);
});

test('cross-team check proves the provider misses the consumer deadline', () => {
  const cross = finding(report, 'C4-MOBILE-PAYMENTS');
  assert.equal(cross.kind, 'cross_team');
  assert.equal(cross.subject.item, 'LUM-112');
  assert.equal(cross.subject.consumer_team, 'Mobile');
  assert.equal(cross.subject.committed_date, '2027-01-10');
  assert.equal(cross.earliest_possible, '2027-01-13');
  assert.equal(cross.misses_by_days, 3);
});

test('waiving a rule is never the first option when an alternative exists', () => {
  let waives = 0;
  for (const f of report.findings) {
    const flat = [...f.options.decide_now, ...f.options.replan];
    const first = flat.findIndex(o => !isWaive(o));
    for (const [i, o] of flat.entries()) {
      if (!isWaive(o)) continue;
      waives += 1;
      assert.ok(first !== -1 && first < i, `${f.id}: waive listed before any alternative`);
    }
    // Within the list: sorted by the documented priority, waive after every non-waive.
    const priorities = f.options.decide_now.map(optionPriority);
    assert.deepEqual(priorities, [...priorities].sort((a, b) => a - b), f.id);
  }
  assert.ok(waives > 0, 'fixture must contain waive options');
  assert.deepEqual(
    sortOptions([{ kind: 'rule', to: 0 }, { kind: 're_estimate' }, { kind: 'descope' }, { kind: 'unblock' }, { kind: 'rule', to: 2 }]).map(o => o.kind + (o.to === 0 ? ':waive' : '')),
    ['unblock', 'rule', 'descope', 're_estimate', 'rule:waive'],
  );
});

test('Z3 confirms each suggested change independently and the numeric thresholds are tight', async () => {
  const f = finding(report, 'C1-LAUNCH');
  const claim = dataset.claims.find(c => c.id === f.id);
  async function fits(overrides) {
    const model = await buildModel(dataset, { claim, overrides });
    return (await model.solver.check()) === 'sat';
  }
  const choices = f.options.decide_now;
  assert.deepEqual(new Set(choices.map(o => o.kind)), new Set(['rule', 'unblock', 'descope', 're_estimate']));
  let estimates = false;
  for (const option of choices) {
    const { kind, item, ruleId, to, text } = option;
    assert.deepEqual(option.effect, { new_earliest: '2027-01-20', meets_commitment: true });
    assert.doesNotMatch(text, /move the date|plan for/i);
    if (kind === 're_estimate') estimates = true;
    if (estimates && !isWaive(option)) {
      assert.equal(kind, 're_estimate');
      assert.match(text, /only if you have evidence/);
    }
    const override = n => {
      if (kind === 'rule') return { ruleDays: { [ruleId]: n } };
      if (kind === 'unblock') return { blocked: { [item]: n } };
      return { duration: { [item]: { min: n } } };
    };
    assert.equal(await fits(override(to)), true, text);
    assert.equal(await fits(override(to + 1)), false, text);
  }
  assert.equal(f.options.replan[0].date, f.earliest_possible);
  assert.deepEqual(f.options.replan[0].effect, { new_earliest: '2027-01-23', meets_commitment: false });
  const splits = f.options.replan.filter(o => o.kind === 'remove_dependency');
  assert.equal(splits.length, 2);
  for (const { item, source, effect, text } of splits) {
    assert.deepEqual(effect, { new_earliest: '2026-12-26', meets_commitment: true });
    assert.match(text, /Split .* from .* \(changes the plan\).*2026-12-26/);
    const remove = { [item]: source };
    assert.ok(await fits({ remove, deadlines: { [f.id]: 12 } }));
    assert.equal(await fits({ remove, deadlines: { [f.id]: 11 } }), false);
  }
  assert.ok(await fits({ deadlines: { [f.id]: 40 } }));
  assert.equal(await fits({ deadlines: { [f.id]: 39 } }), false);
});

test('every source record is accounted for, including five planted tracker conflicts', () => {
  assert.deepEqual(verdictMap(report), HEADLINE_VERDICTS);
  assert.deepEqual(report.summary, { contradictions: 7, below_threshold: 0, no_contradiction_found: 19, unknown: 0, check_failed: 0, items_checked: 22 });
  assert.deepEqual(report.coverage, { items: 31, with_dates: 22, with_durations: 31, with_dependencies: 15 });
  assert.equal(report.findings.length, report.coverage.with_dates + dataset.claims.length);
  assert.deepEqual(report.findings.filter(f => f.kind === 'date_contradiction').map(f => f.subject.item),
    ['LUM-111', 'LUM-130', 'LUM-137', 'LUM-141', 'LUM-142']);
});

test('v2 evidence replays from raw inputs with matching file hashes and no Z3 import', () => {
  const source = readFileSync(join(DATA_DIR, '..', 'src', 'checker.js'), 'utf8');
  assert.doesNotMatch(source, /z3-solver/);
  const copy = JSON.parse(JSON.stringify(report));
  assert.equal(copy.schema, 'truth-report/v2');
  assert.equal(copy.meta.lean.status, 'planned');
  assert.equal(copy.meta.checker.independent, true);
  assert.equal(copy.meta.inputs.length, 3);
  for (const { path, sha256 } of copy.meta.inputs) {
    assert.equal(createHash('sha256').update(readFileSync(join(DATA_DIR, '..', path))).digest('hex'), sha256);
  }
  for (const f of copy.findings) {
    assert.ok(f.checker.accepted);
    if (f.kind === 'no_contradiction_found') {
      assert.ok(checkWitness(f.witness, 'min').ok);
    } else {
      assert.ok(checkCertificate(f.certificate, 'min').ok);
      assert.equal(f.chain.at(-1).date, f.earliest_possible);
      assert.equal(Object.values(f.attribution).reduce((a,b) => a+b), f.certificate.totalDays);
    }
  }
});

test('rule coverage lists source and target for every affected edge', () => {
  const qa = report.rules.find(r => r.id === 'R-QA');
  const expected = dataset.items.filter(i => !i.isMilestone).flatMap(i => i.deps.map(dep => [dep, i.id]));
  assert.deepEqual(qa.affected_edges, expected);
});

test('a chain starting at a done prerequisite includes its zero duration and verifies', () => {
  const { dataset } = fixtureDataset({
    editCsv: csv => csv.replace(/^(LUM-160,.*?),4,6,/m, '$1,33,34,'),
  });
  const launch = finding(analyze(dataset), 'C1-LAUNCH');
  assert.equal(launch.status, 'checked');
  assert.equal(launch.earliest_possible, '2027-01-24');
  assert.equal(launch.certificate.steps[0].item, 'LUM-161');
  assert.equal(launch.certificate.steps[0].days, 0);
});

test('checker rejection suppresses any verdict, dates, proof, options and positive summary', () => {
  const edited = loadDataset();
  Object.assign(edited.byId.get('LUM-160'), { estMin: 33, estMax: 34 });
  edited.config.checks.date_contradiction = false;
  edited.config.checks.cross_team = false;
  const rejected = analyze(edited);
  const launch = finding(rejected, 'C1-LAUNCH');
  assert.equal(launch.status, 'check_failed');
  assert.equal(launch.kind, 'unknown');
  assert.equal(launch.checker.accepted, false);
  assert.match(launch.checker.errors.join(), /LUM-160 duration/);
  assert.equal(launch.headline, 'Could not be verified — not reported as a finding');
  assert.equal(launch.earliest_possible, null);
  assert.equal(launch.misses_by_days, null);
  assert.deepEqual(launch.chain, []);
  assert.deepEqual(launch.options, { decide_now: [], replan: [] });
  assert.equal(launch.certificate, undefined);
  assert.equal(rejected.summary.check_failed, 1);
  assert.equal(rejected.summary.contradictions, 0);
  const md = renderMarkdown(rejected);
  assert.match(md, /Could not be verified — not reported as a finding/);
  assert.doesNotMatch(md, /cannot be true|impossible|independent checker verified|2027-01-2[34]|Jan 10|Jan 13|five ways/i);
});

test('a rejected witness also fails closed', () => {
  const edited = loadDataset();
  edited.byId.get('LUM-123').estMin = 1;
  const result = finding(analyze(edited), 'C3-MOBILE-V3');
  assert.equal(result.status, 'check_failed');
  assert.equal(result.witness, undefined);
  assert.doesNotMatch(result.headline, /No contradiction/);
});

test('a competing path prevents a misleading single-change suggestion', () => {
  const { dataset } = fixtureDataset({ editCsv: csv => csv.replace(/^(LUM-160,.*?),4,6,/m, '$1,32,34,') });
  const report = analyze(dataset);
  const { decide_now, replan } = finding(report, 'C1-LAUNCH').options;
  assert.deepEqual(decide_now.map(o => o.ruleId).sort(), ['R-FREEZE', 'R-QA']);
  const split = replan.find(o => o.item === 'LUM-142');
  assert.deepEqual(split.effect, { new_earliest: '2027-01-23', meets_commitment: false });
  const markdown = renderMarkdown(report);
  assert.match(markdown, /Split LUM-142 from LUM-141 .*2027-01-23 \(misses the original commitment\)/);
  assert.doesNotMatch(markdown, /Lowers the minimum|\[object Object\]/);
});

test('a rule affecting multiple gaps can improve the finish beyond the deadline', () => {
  const f = finding(report, 'tracker:LUM-137');
  const rule = f.options.decide_now.find(o => o.kind === 'rule');
  assert.deepEqual(rule.effect, { new_earliest: '2027-01-09', meets_commitment: true });
  assert.match(renderMarkdown(report), /Shorten R-QA .*2027-01-09 \(meets the original commitment\)/);
});

test('a failed independent reload cannot publish any checked results', () => {
  const edited = loadDataset();
  edited.configPath = join(DATA_DIR, 'absent.json');
  const result = analyze(edited);
  assert.equal(result.summary.check_failed, result.findings.length);
  assert.equal(result.summary.contradictions, 0);
  assert.ok(result.findings.every(f => !f.checker.accepted && f.status === 'check_failed'));
  assert.doesNotMatch(renderMarkdown(result), /Cannot be true|independent checker verified/);
});
