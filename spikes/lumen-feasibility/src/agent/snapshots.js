// out/history snapshot file names.
// New names are Windows-safe: 20261214T001537.236Z.json (no ':' anywhere).
// Old names (2026-12-14T00:15:37.236Z.json) still sort and read, so existing
// folders keep working. Both forms carry the run time in UTC, so a time sort
// is a run sort.

const NEW_NAME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})\.(\d{3})Z(-\d+)?\.json$/;

const pad = (value, width = 2) => String(value).padStart(width, '0');

/** Collision counter in a name (`…Z-2.json` is 2); 0 when there is none. */
function collisionSuffix(name) {
  const match = /-(\d+)\.json$/.exec(name);
  return match ? Number(match[1]) : 0;
}

/** Milliseconds since the epoch for a snapshot name, or null when it has no timestamp. */
export function snapshotTime(name) {
  const match = NEW_NAME.exec(name);
  if (match) {
    const [year, month, day, hour, minute, second, ms] = match.slice(1, 8).map(Number);
    return Date.UTC(year, month - 1, day, hour, minute, second, ms);
  }
  const time = Date.parse(String(name).replace(/\.json$/, ''));
  return Number.isNaN(time) ? null : time;
}

/** Ascending time order. Names without a timestamp sort first; equal times tie-break by collision suffix, then name. */
export function sortSnapshots(names) {
  return [...names].sort((a, b) => {
    const [ta, tb] = [snapshotTime(a) ?? -Infinity, snapshotTime(b) ?? -Infinity];
    if (ta !== tb) return ta < tb ? -1 : 1;
    const [sa, sb] = [collisionSuffix(a), collisionSuffix(b)];
    if (sa !== sb) return sa - sb;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

/**
 * A new snapshot file name for `generatedAt` (an ISO timestamp).
 * `taken` lists names already in out/history: a second run in the same
 * millisecond gets `-1`, then `-2`, and so on.
 */
export function snapshotFileName(generatedAt, taken = []) {
  const date = new Date(generatedAt);
  if (Number.isNaN(date.getTime())) throw new Error(`cannot name a snapshot for ${JSON.stringify(generatedAt)}`);
  const base = `${pad(date.getUTCFullYear(), 4)}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`
    + `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
    + `.${pad(date.getUTCMilliseconds(), 3)}Z`;
  const names = new Set(taken);
  let name = `${base}.json`;
  for (let suffix = 1; names.has(name); suffix += 1) name = `${base}-${suffix}.json`;
  return name;
}
