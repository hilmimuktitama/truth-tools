// Datasets that check:validate runs every finder against: the demo data, the
// same data with today shifted by -30 and +30 days, and one mutated duration.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadDataset } from '../src/data.js';
import { ROOT } from './check-new.js';

const DAY_MS = 86_400_000;
const shift = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Add `days` to the minimum and maximum estimate of one tracker row. */
const addDuration = (id, days) => csv => csv.replace(new RegExp(`^${id},.*$`, 'm'), line => {
  const cells = line.split(',');
  cells[5] = String(Number(cells[5]) + days);
  cells[6] = String(Number(cells[6]) + days);
  return cells.join(',');
});

function variant({ editClaims = file => file, editCsv = csv => csv } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'lumen-scenario-'));
  const dir = join(root, 'data');
  mkdirSync(dir);
  cpSync(join(ROOT, 'truth.config.json'), join(root, 'truth.config.json'));
  const claims = JSON.parse(readFileSync(join(ROOT, 'data', 'claims.json'), 'utf8'));
  writeFileSync(join(dir, 'claims.json'), JSON.stringify(editClaims(claims)));
  writeFileSync(join(dir, 'lumen-export.csv'), editCsv(readFileSync(join(ROOT, 'data', 'lumen-export.csv'), 'utf8')));
  return { dataset: loadDataset({ dataDir: dir }), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

export function scenarios() {
  const demo = loadDataset();
  return [
    { name: 'demo data', dataset: demo, cleanup() {} },
    { name: 'today -30 days', ...variant({ editClaims: c => ({ ...c, today: shift(c.today, -30) }) }) },
    { name: 'today +30 days', ...variant({ editClaims: c => ({ ...c, today: shift(c.today, 30) }) }) },
    { name: 'LUM-141 duration +5 days', ...variant({ editCsv: addDuration('LUM-141', 5) }) },
  ];
}
