// Validated, atomic, logged writes to truth.config.json.
import { readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { compileConfig } from '../config.js';
import { appendEntries, makeEntry, sha256 } from './changelog.js';

export const files = root => ({
  config: join(root, 'truth.config.json'), data: join(root, 'data'), changelog: join(root, 'truth.changelog.jsonl'),
  out: join(root, 'out'), history: join(root, 'out', 'history'), report: join(root, 'out', 'report.json'), markdown: join(root, 'out', 'report.md'),
});

export function readConfig(root) {
  const text = readFileSync(files(root).config, 'utf8');
  return { text, sha: sha256(text), config: JSON.parse(text) };
}

/** Schema plus compileConfig. Returns { ok, errors, compiled }. Never throws. */
export function validateConfig(config) {
  try {
    return { ok: true, errors: [], compiled: compileConfig(structuredClone(config)) };
  } catch (error) {
    return { ok: false, errors: [error.message], compiled: null };
  }
}

/**
 * Write `config` after validating all of it. A rejected write changes nothing.
 * `edits` is a list of { path, before, after } to log (one changelog line each).
 */
export function writeConfig(root, config, { edits, command, actor, reason }) {
  const validation = validateConfig(config);
  if (!validation.ok) return { ok: false, errors: validation.errors };
  const target = files(root).config;
  const text = `${JSON.stringify(config, null, 2)}\n`;
  const temp = `${target}.tmp-${process.pid}`;
  try {
    writeFileSync(temp, text);
    renameSync(temp, target);
  } catch (error) {
    rmSync(temp, { force: true });
    return { ok: false, errors: [`could not write the config: ${error.message}`] };
  }
  const sha = sha256(text);
  const entries = edits.map(e => makeEntry({ actor, source: 'cli', command, path: e.path, before: e.before ?? null, after: e.after ?? null, reason, config_sha256: sha }));
  appendEntries(files(root).changelog, entries);
  return { ok: true, config_sha256: sha, entries };
}
