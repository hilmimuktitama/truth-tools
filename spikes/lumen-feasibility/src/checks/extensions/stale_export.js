export const manifest = {
  id: 'stale_export',
  title: 'Stale tracker export',
  question: 'Is the tracker export older than the allowed number of days?',
  how_it_decides: 'Compares the export file modification date with today. Old data can hide changes, so this is a signal only: it proves nothing about any commitment.',
  reads: ['tracker export (CSV)'],
  emits: 'signal',
  config_key: 'checks.extensions.stale_export',
  params: {
    type: 'object',
    additionalProperties: false,
    properties: {
      max_age_days: { type: 'integer', minimum: 0, maximum: 3650, default: 7 },
    },
  },
  added_by: 'extension',
  tests: ['test/extensions/stale_export.test.js'],
};

export function run(context) {
  const { exportFile, today, params, helpers } = context;
  if (!exportFile?.modifiedAt) return { signals: [] };
  const maxAge = params?.max_age_days ?? 7;
  const age = helpers.daysBetween(exportFile.modifiedAt, today);
  if (age <= maxAge) return { signals: [] };
  return {
    signals: [{
      id: `signal:${manifest.id}:export`,
      severity: 'warn',
      subject: { file: exportFile.path },
      headline: `The tracker export is ${age} days old (limit ${maxAge})`,
      evidence: [
        { source: exportFile.path, locator: 'file modified time', field: 'modified_at', value: exportFile.modifiedAt },
      ],
    }],
  };
}
