// report.changes: what differs from the previous run.

/** Map a finding to the contract's verdict values. */
export function verdictOf(finding) {
  if (!finding) return 'absent';
  if (finding.status === 'check_failed') return 'check_failed';
  if (finding.status === 'unknown') return 'unknown';
  if (finding.status === 'below_threshold') return 'below_threshold';
  if (finding.kind === 'no_contradiction_found') return 'no_contradiction_found';
  return 'contradiction';
}

export function verdictChanges(previous, current) {
  const before = new Map(previous.findings.map(f => [f.id, f]));
  const after = new Map(current.findings.map(f => [f.id, f]));
  const ids = [...new Set([...current.findings.map(f => f.id), ...previous.findings.map(f => f.id)])];
  const changes = [];
  for (const id of ids) {
    const [a, b] = [before.get(id), after.get(id)];
    const [va, vb] = [verdictOf(a), verdictOf(b)];
    const [ma, mb] = [a?.misses_by_days ?? null, b?.misses_by_days ?? null];
    if (va !== vb || ma !== mb) changes.push({ finding_id: id, before: va, after: vb, misses_before: ma, misses_after: mb });
  }
  return changes;
}

const isConfigFile = path => path === 'truth.config.json';

export function inputChanges(previous, current) {
  const sums = report => new Map((report.meta.inputs ?? []).filter(i => !isConfigFile(i.path)).map(i => [i.path, i.sha256]));
  const [a, b] = [sums(previous), sums(current)];
  return [...new Set([...a.keys(), ...b.keys()])].sort()
    .filter(file => a.get(file) !== b.get(file))
    .map(file => ({ file, before_sha256: a.get(file) ?? null, after_sha256: b.get(file) ?? null }));
}

/** Changelog entries logged after the previous run, as report.changes.config items. */
export function configChanges(log, previousGeneratedAt) {
  const since = Date.parse(previousGeneratedAt);
  return log.filter(e => e.source !== 'init' && Date.parse(e.ts) > since)
    .map(({ path, before, after, reason, actor, ts, source }) => ({ path, before, after, reason: reason ?? null, actor, ts, source }));
}

export function buildChanges({ previous, previousFile, current, log }) {
  if (!previous) return { previous_run: null, config: [], inputs: [], verdicts: [] };
  return {
    previous_run: { generated_at: previous.meta.generated_at, snapshot: previousFile },
    config: configChanges(log, previous.meta.generated_at),
    inputs: inputChanges(previous, current),
    verdicts: verdictChanges(previous, current),
  };
}

