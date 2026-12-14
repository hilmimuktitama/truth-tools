import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCertificate, checkWitness, loadCheckerData } from '../src/checker.js';
import { buildCertificate, buildWitness } from '../src/engine.js';
import { earliestSchedule } from '../src/schedule.js';
import { fixtureDataset } from './fixtures.js';

// Generate the oracle's own input first, then serialize it for both parsers.
// Row order is topological by construction. No production graph/date/rule
// helper is used to decide whether an assignment is legal.
function generate(random) {
  const count = 1 + random(7);
  const tasks = [];
  for (let i = 0; i < count; i++) {
    const milestone = random(4) === 0;
    const min = milestone ? 0 : 1 + random(2);
    tasks.push({
      id: 'T' + i, done: random(5) === 0, milestone, min, max: milestone ? 0 : min + random(2),
      block: random(2) ? 1 + random(4) : 0,
      deps: tasks.filter(() => random(3) === 0).map(t => t.id),
      freeze: milestone && random(2) === 0,
    });
  }
  const handoff = random(3);
  const freeze = random(3);
  const intoMilestones = random(2) === 0;
  const gap = t => Math.max(t.freeze ? freeze : 0, t.milestone === intoMilestones ? handoff : 0);
  const target = tasks.at(-1);
  const scope = new Set([target.id]);
  for (const task of tasks.toReversed()) {
    if (scope.has(task.id) && !task.done) for (const dep of task.deps) scope.add(dep);
  }
  return { tasks, scope, target, gap, handoff, freeze, intoMilestones };
}

const date = day => new Date(Date.UTC(2026, 11, 14 + day)).toISOString().slice(0, 10);

function fixture(plan, deadline) {
  return fixtureDataset({
    editCsv: csv => [csv.split('\n')[0], ...plan.tasks.map(t => [
      t.id, t.id, 'Example', 'Owner', t.done ? 'done' : t.block ? 'blocked' : 'not started',
      t.min, t.max, t.deps.join(';'), t.block ? date(t.block) : '', '', t.milestone ? 'milestone' : 'task',
    ].join(','))].join('\n'),
    editClaims: file => ({ today: file.today, claims: [
      { id: 'claim', kind: 'finish_by', item: plan.target.id, by: date(deadline) },
    ] }),
    editConfig: config => ({
      ...config, rules: [
        { id: 'gap', template: 'handoff_buffer', params: plan.intoMilestones
          ? { days: plan.handoff, applies_to: 'into_types', into_types: ['milestone'] }
          : { days: plan.handoff, applies_to: 'into_non_milestones' } },
        { id: 'freeze', template: 'freeze_before', params: {
          days: plan.freeze, milestone_ids: plan.tasks.filter(t => t.freeze).map(t => t.id).concat('unused'),
        } },
      ],
    }),
  });
}

// Enumerate candidate finishes in order. For each, assign every in-scope
// item's start backwards, pruning assignments only when a constraint fails.
// A serial schedule needs at most 4 days of blocking plus 3+2 per task.
function bruteForce(plan, phase) {
  const tasks = plan.tasks.filter(t => plan.scope.has(t.id)).reverse();
  const starts = {};
  function search(index, limit) {
    if (index === tasks.length) return true;
    const task = tasks[index];
    const days = task.done ? 0 : task[phase];
    for (let start = task.done ? 0 : limit - days; start >= (task.done ? 0 : task.block); start--) {
      const conflict = tasks.slice(0, index).some(child => !child.done && child.deps.includes(task.id)
        && start + days + plan.gap(child) > starts[child.id]);
      if (conflict) continue;
      starts[task.id] = start;
      if (search(index + 1, limit)) return true;
    }
    return false;
  }
  for (let limit = 0; limit <= 4 + 5 * tasks.length; ++limit) {
    if (search(0, limit)) return limit;
  }
  assert.fail('no legal serial schedule');
}

function legal(plan, witness, deadline, phase) {
  const rows = new Map(witness.schedule.map(row => [row.id, row]));
  assert.deepEqual(new Set(rows.keys()), plan.scope);
  assert.equal(rows.size, witness.schedule.length);
  for (const task of plan.tasks.filter(t => plan.scope.has(t.id))) {
    const row = rows.get(task.id);
    assert.equal(row.days, row.end - row.start);
    if (task.done) {
      assert.equal(row.end, 0);
      assert.equal(row.days, 0);
      continue;
    }
    assert.equal(row.days, task[phase]);
    assert.ok(row.start >= task.block);
    for (const dep of task.deps) assert.ok(row.start >= rows.get(dep).end + plan.gap(task));
  }
  assert.equal(rows.get(plan.target.id).end, witness.claimEndDay);
  assert.ok(witness.claimEndDay <= deadline);
}

test('300 random plans × both cases agree with brute force and never admit conflicting evidence', () => {
  let seed = 0x85fd472a;
  function random(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * n);
  }
  let acceptedChains = 0;
  let acceptedWitnesses = 0;
  for (let i = 0; i < 300; i++) {
    const plan = generate(random);
    const deadline = random(10);
    const { dataset, dir } = fixture(plan, deadline);
    const data = loadCheckerData({ dataDir: dir });
    const claim = dataset.claims[0];
    for (const phase of ['min', 'max']) {
      const truth = bruteForce(plan, phase);
      const schedule = earliestSchedule(dataset, { phase });
      const certificate = buildCertificate(dataset, claim, phase, schedule);
      const witness = buildWitness(dataset, claim, phase, schedule);
      const context = JSON.stringify({ i, phase, plan, deadline, truth });
      assert.equal(schedule.endOf(claim.item), truth, context);
      const chains = [certificate];
      const first = plan.tasks.find(t => t.id === certificate.steps[0].item);
      if (first.done && first.block) {
        const stale = structuredClone(certificate);
        stale.start = { kind: 'blocked_until', item: first.id, day: first.block, date: date(first.block), runningDays: first.block };
        for (const step of stale.steps) step.runningDays += first.block;
        stale.totalDays += first.block;
        stale.missesByDays += first.block;
        chains.push(stale);
      }
      const altered = structuredClone(witness);
      const row = altered.schedule[random(altered.schedule.length)];
      row.start--;
      row.end--;
      if (row.id === claim.item) altered.claimEndDay--;
      const accepted = chains.filter(c => checkCertificate(c, phase, { data }).ok);
      const feasible = [witness, altered].filter(w => checkWitness(w, phase, { data }).ok);
      assert.ok(!(accepted.length && feasible.length), context);
      assert.equal(accepted.includes(certificate), truth > deadline, context);
      assert.equal(feasible.includes(witness), truth <= deadline, context);
      for (const c of accepted) assert.ok(c.totalDays <= truth && c.totalDays > deadline, context);
      for (const w of feasible) legal(plan, w, deadline, phase);
      acceptedChains += accepted.length;
      acceptedWitnesses += feasible.length;
    }
  }
  assert.ok(acceptedChains > 100 && acceptedWitnesses > 100);
});
