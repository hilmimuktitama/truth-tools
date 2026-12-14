import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { loadDataset, DATA_DIR, edgeOffset } from '../src/data.js';
import { dayOffset, parseCalendarDate } from '../src/dates.js';
import { earliestSchedule } from '../src/schedule.js';
import { analyze } from '../src/engine.js';

const dataset = loadDataset();

test('calendar dates: today is day 0, Jan 20 is day 37, Jan 23 is day 40', () => {
  assert.equal(dayOffset('2026-12-14', dataset.today), 0);
  assert.equal(dayOffset('2027-01-20', dataset.today), 37);
  assert.equal(dayOffset('2027-01-23', dataset.today), 40);
});

test('calendar dates: an impossible day is rejected, never rolled into the next month', () => {
  // Date.UTC would turn Feb 30 into Mar 2 and Apr 31 into May 1, quietly moving
  // a deadline later.
  assert.throws(() => parseCalendarDate('2027-02-29'), /invalid calendar date/);
  assert.throws(() => parseCalendarDate('2027-02-30'), /invalid calendar date/);
  assert.throws(() => parseCalendarDate('2027-04-31'), /invalid calendar date/);
  assert.equal(parseCalendarDate('2028-02-29'), Date.UTC(2028, 1, 29), 'a real leap day stays valid');
});

test('export shape: 31 items across 3 teams and 4 claims', () => {
  assert.equal(dataset.items.length, 31);
  assert.deepEqual([...new Set(dataset.items.map((item) => item.team))].sort(), ['Mobile', 'Payments', 'Platform']);
  assert.equal(dataset.claims.length, 4);
  assert.ok(dataset.items.every((item) => item.id.startsWith('LUM-')));
});

test('every claim text appears in the raw status report', () => {
  const report = readFileSync(join(DATA_DIR, 'status-report.md'), 'utf8');
  for (const claim of dataset.claims) {
    assert.ok(report.includes(claim.text), `status report must contain: ${claim.text}`);
  }
});

test('every blocked item carries an unblock date and only done items may carry a stale one', () => {
  for (const item of dataset.items) {
    if (item.status === 'blocked') {
      assert.ok(item.blockedUntil, `${item.id} is blocked without blocked_until_earliest`);
      assert.equal(Number.isInteger(item.blockedDay), true);
    } else if (item.status !== 'done') {
      assert.equal(item.blockedUntil, null, `${item.id} is not blocked but has an unblock date`);
    } else {
      // A done item may still hold a stale block date; the extension reports it as a signal.
      assert.equal(item.blockedUntil === null || Number.isInteger(item.blockedDay), true, `${item.id} has an unusable unblock date`);
    }
  }
});

test('the config supplies typed freeze and handoff rules', () => {
  assert.ok(dataset.rules.some(r => r.template === 'freeze_before' && r.params.days === 5));
  assert.ok(dataset.rules.some(r => r.template === 'handoff_buffer' && r.params.days === 3));
});

test('generated QA text and rule coverage match every edge', () => {
  const { rules } = analyze(dataset);
  const qa = rules.find(r => r.id === 'R-QA');
  assert.match(qa.plain_english, /3-day handoff buffer.*non-milestone/);
  assert.deepEqual(edgeOffset(dataset, 'LUM-118', 'LUM-112'), { days: 0, ruleId: null });
  for (const item of dataset.items) {
    for (const dep of item.deps) {
      const expected = item.id === 'LUM-130' ? 5 : item.isMilestone ? 0 : 3;
      assert.equal(edgeOffset(dataset, item.id, dep).days, expected);
      assert.equal(qa.affected_edges.some(([a, b]) => a === dep && b === item.id), expected === 3);
    }
  }
});

test('the dependency graph is acyclic and the launch milestone has inputs from all three teams', () => {
  const schedule = earliestSchedule(dataset, { phase: 'min' });
  assert.equal(schedule.schedule.length, dataset.items.length);
  const launch = dataset.byId.get('LUM-130');
  const teams = new Set(launch.deps.map((dep) => dataset.byId.get(dep).team));
  assert.deepEqual([...teams].sort(), ['Mobile', 'Payments', 'Platform']);
});

test('certificate chains and earliest schedules agree', () => {
  for (const phase of ['min', 'max']) {
    const schedule = earliestSchedule(dataset, { phase });
    for (const id of ['LUM-130', 'LUM-118', 'LUM-120']) {
      assert.equal(schedule.chainToEnd(id).total, schedule.endOf(id), `${phase} chain for ${id}`);
    }
  }
});

test('missing claim data produces UNKNOWN with the missing item named', async () => {
  const fake = {
    ...dataset,
    claims: [
      ...dataset.claims,
      {
        id: 'C-UNKNOWN',
        kind: 'finish_by',
        item: 'LUM-999',
        by: '2027-01-20',
        byDay: 37,
        text: 'An item that is not in the export',
      },
    ],
  };
  const analysis = await analyze(fake);
  const unknown = analysis.findings.find((claim) => claim.id === 'C-UNKNOWN');
  assert.equal(unknown.status, 'unknown');
  assert.ok(unknown.unknowns.some(g => g.item === 'LUM-999'));
});
