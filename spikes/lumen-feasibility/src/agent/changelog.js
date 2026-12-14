// truth.changelog.jsonl: append-only, one JSON object per line.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function readLog(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').filter(line => line.trim()).map((line, i) => {
    try {
      return JSON.parse(line);
    } catch {
      throw new Error(`${path} line ${i + 1} is not valid JSON`);
    }
  });
}

/** Entry fields, in a fixed order. `before`/`after` are null when absent (after null on a rule or key means removed). */
export function makeEntry({ ts = new Date().toISOString(), actor, source, command, path = null, before = null, after = null, reason = null, config_sha256 }) {
  return { ts, actor, source, command, path, before, after, reason, config_sha256 };
}

export function appendEntries(path, entries) {
  if (entries.length) appendFileSync(path, entries.map(e => `${JSON.stringify(e)}\n`).join(''));
}

export const lastHash = entries => [...entries].reverse().find(e => e.config_sha256)?.config_sha256 ?? null;
