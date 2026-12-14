// `truth run`: analyse, detect direct edits, write report + history, add report.changes.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { loadDataset } from '../data.js';
import { analyze } from '../engine.js';
import { renderMarkdown } from '../report.js';
import { appendEntries, lastHash, makeEntry, readLog } from './changelog.js';
import { buildChanges } from './changes.js';
import { files, readConfig } from './config-io.js';
import { applyChange, diffPaths } from './paths.js';
import { snapshotFileName, sortSnapshots } from './snapshots.js';

export const KEEP_SNAPSHOTS = 20;

function latestSnapshot(dir, root) {
  if (!existsSync(dir)) return { previous: null, file: null };
  const names = sortSnapshots(readdirSync(dir).filter(n => n.endsWith('.json')));
  for (const name of names.reverse()) {
    try {
      const previous = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (previous?.meta?.generated_at && Array.isArray(previous.findings)) return { previous, file: `out/history/${name}` };
    } catch { /* skip an unreadable snapshot */ }
  }
  return { previous: null, file: null };
}

/** Log the first baseline, or any edit that bypassed the CLI. Returns the entries it appended. */
function recordEdits({ root, log, previous, current, now }) {
  const f = files(root);
  const base = { ts: now, config_sha256: current.sha };
  if (!lastHash(log)) {
    const entry = makeEntry({ ...base, actor: 'truth', source: 'init', command: 'init', reason: 'Baseline recorded on the first run' });
    appendEntries(f.changelog, [entry]);
    return [entry];
  }
  if (lastHash(log) === current.sha) return [];
  let paths;
  if (previous?.meta?.config) {
    // Expected config: the previous snapshot plus every logged change since that run.
    const expected = structuredClone(previous.meta.config);
    const since = Date.parse(previous.meta.generated_at);
    for (const entry of log) if (Date.parse(entry.ts) > since && entry.path) applyChange(expected, entry);
    paths = diffPaths(expected, current.config);
  } else {
    paths = [{ path: null, before: null, after: null }];
  }
  const entries = paths.map(p => makeEntry({ ...base, actor: 'unknown', source: 'direct-edit', command: 'edit', ...p, reason: null }));
  appendEntries(f.changelog, entries);
  return entries;
}

/** @returns {{ok: true, report, directEdits, paths}|{ok: false, errors}} */
export function runAnalysis(root, { now = new Date().toISOString() } = {}) {
  const f = files(root);
  let dataset;
  let current;
  try {
    current = readConfig(root);
    dataset = loadDataset({ dataDir: f.data, configPath: f.config });
  } catch (error) {
    return { ok: false, errors: [error.message] };
  }
  const { previous, file: previousFile } = latestSnapshot(f.history, root);
  const log = readLog(f.changelog);
  const entries = recordEdits({ root, log, previous, current, now });
  const report = analyze(dataset);
  report.meta.config = current.config;
  report.meta.config_sha256 = current.sha;
  report.changes = buildChanges({ previous, previousFile, current: report, log: readLog(f.changelog) });

  mkdirSync(f.history, { recursive: true });
  const snapshot = `out/history/${snapshotFileName(report.meta.generated_at, readdirSync(f.history))}`;
  const json = `${JSON.stringify(report, null, 2)}\n`;
  writeFileSync(f.report, json);
  writeFileSync(f.markdown, renderMarkdown(report));
  writeFileSync(join(root, snapshot), json);
  const names = sortSnapshots(readdirSync(f.history).filter(n => n.endsWith('.json')));
  for (const name of names.slice(0, Math.max(0, names.length - KEEP_SNAPSHOTS))) rmSync(join(f.history, name));
  return { ok: true, report, snapshot, directEdits: entries.filter(e => e.source === 'direct-edit').length };
}
