export const manifest = {
  id: 'done_with_open_blocker',
  title: 'Done item still blocked',
  question: 'Is any finished item still marked as blocked until a future date?',
  how_it_decides: 'Lists items whose status is done but whose blocked-until date is after today. The tracker data is probably stale. This is a signal only: it proves nothing about any commitment.',
  reads: ['tracker export (CSV)'],
  emits: 'signal',
  config_key: 'checks.extensions.done_with_open_blocker',
  params: null,
  added_by: 'extension',
  tests: ['test/extensions/done_with_open_blocker.test.js'],
};

export function run(context) {
  const { items, today, exportFile, helpers } = context;
  const signals = [];
  for (const item of items) {
    if (item.status !== 'done' || !item.blockedUntil) continue;
    let future;
    try {
      future = helpers.daysBetween(today, item.blockedUntil) > 0;
    } catch {
      future = false;
    }
    if (!future) continue;
    signals.push({
      id: `signal:${manifest.id}:${item.id}`,
      severity: 'warn',
      subject: { item: item.id },
      headline: `${item.id} is done but still marked blocked until ${item.blockedUntil}`,
      evidence: [
        { source: exportFile.path, locator: `row ${item.id}`, field: 'status', value: item.status },
        { source: exportFile.path, locator: `row ${item.id}`, field: 'blocked_until_earliest', value: item.blockedUntil },
      ],
    });
  }
  return { signals };
}
