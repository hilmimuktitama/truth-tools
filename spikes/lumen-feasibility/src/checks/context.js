// Builds the context object handed to every finder. The engine reads the file
// timestamp here, so a finder never touches the file system.
import { statSync } from 'node:fs';
import { join } from 'node:path';

import { dateFromDay, dayOffset, parseCalendarDate } from '../dates.js';
import { earliestSchedule, scopeOf } from '../schedule.js';
import { buildCertificate, buildWitness, commitments, evaluateClaim, targetOf } from './commitments.js';

const DAY_MS = 86_400_000;
/** Whole calendar days from date `a` to date `b` (ISO dates or timestamps). */
const daysBetween = (a, b) => (parseCalendarDate(String(b).slice(0, 10)) - parseCalendarDate(String(a).slice(0, 10))) / DAY_MS;

export function exportFileOf(dataset) {
  const input = dataset.inputs.find(i => i.path.endsWith('lumen-export.csv'));
  try {
    const modifiedAt = statSync(join(dataset.dataDir, 'lumen-export.csv')).mtime.toISOString();
    return { path: input?.path ?? 'data/lumen-export.csv', modifiedAt };
  } catch {
    return { path: input?.path ?? 'data/lumen-export.csv', modifiedAt: null };
  }
}

export function makeContext(dataset, { schedule = earliestSchedule(dataset), exportFile = exportFileOf(dataset) } = {}) {
  return {
    dataset, config: dataset.config, calendar: dataset.calendar, today: dataset.today, schedule,
    items: dataset.items, byId: dataset.byId, claims: dataset.claims,
    commitments: commitments(dataset), exportFile, params: null,
    helpers: {
      dayOffset: (date, boundary) => dayOffset(date, dataset.today, dataset.calendar, boundary),
      dateFromDay: day => dateFromDay(day, dataset.today, dataset.calendar),
      daysBetween, scopeOf: id => scopeOf(dataset, id), targetOf,
      buildCertificate: (claim, phase = 'min') => buildCertificate(dataset, claim, phase, schedule),
      buildWitness: (claim, phase = 'min') => buildWitness(dataset, claim, phase, schedule),
      evaluate: claim => evaluateClaim(dataset, claim, schedule),
    },
  };
}
