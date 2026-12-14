import { mkdirSync, rmSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { after } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DATA_DIR, loadDataset } from '../src/data.js';

/** A mutable copy of the real dataset (items, byId and claims stay consistent). */
export function cloneDataset() {
  return loadDataset();
}

/** Replace the estimate cells of one CSV row with blanks. */
export function blankEstimateInCsv(id) {
  return (csv) => csv.replace(
    new RegExp(`^${id},.*$`, 'm'),
    (line) => {
      const cells = line.split(',');
      cells[5] = '';
      cells[6] = '';
      return cells.join(',');
    },
  );
}

/** Copy data/ into a temp dir, apply edits, and load it through data.js. */
export function fixtureDataset({ editCsv = csv => csv, editClaims = file => file, editConfig = file => file } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'lumen-fixture-'));
  const dir = join(root, 'data');
  mkdirSync(dir);
  after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(dir, 'lumen-export.csv'),
    editCsv(readFileSync(join(DATA_DIR, 'lumen-export.csv'), 'utf8')),
  );
  const config = JSON.parse(readFileSync(join(DATA_DIR, '..', 'truth.config.json'), 'utf8'));
  writeFileSync(join(root, 'truth.config.json'), JSON.stringify(editConfig(config)));
  const claims = JSON.parse(readFileSync(join(DATA_DIR, 'claims.json'), 'utf8'));
  writeFileSync(join(dir, 'claims.json'), `${JSON.stringify(editClaims(claims), null, 2)}\n`);
  return { dir, dataset: loadDataset({ dataDir: dir }) };
}

export function finding(report, id) {
  return report.findings.find(f => f.id === id);
}

export function verdictMap(report) {
  return Object.fromEntries(report.findings.filter(f => f.subject.source === 'status_report').map(f => [f.id, f.kind]));
}

export const HEADLINE_VERDICTS = {
  'C1-LAUNCH': 'deadline_claim',
  'C2-PAYMENTS-GA': 'no_contradiction_found',
  'C3-MOBILE-V3': 'no_contradiction_found',
  'C4-MOBILE-PAYMENTS': 'cross_team',
};
