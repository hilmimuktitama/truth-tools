const DAY_MS = 86_400_000;

export function parseCalendarDate(value) {
  const text = String(value ?? '').trim();
  const stamp = Date.parse(text + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(stamp)
      || new Date(stamp).toISOString().slice(0, 10) !== text) {
    throw new Error(`invalid calendar date: ${JSON.stringify(value)}`);
  }
  return stamp;
}

function included(stamp, calendar) {
  const date = new Date(stamp);
  return !calendar.weekend.includes(date.getUTCDay())
    && !calendar.holidays.includes(date.toISOString().slice(0, 10));
}

// Day zero is today. A weekend deadline permits the preceding working day,
// whereas work blocked until that weekend must wait for the next working day.
export function dayOffset(date, today, calendar, boundary = 'deadline') {
  const base = parseCalendarDate(today);
  const end = parseCalendarDate(date);
  if (calendar?.mode !== 'working_days') return (end - base) / DAY_MS;
  if (end === base) return 0;
  const direction = Math.sign(end - base);
  let count = 0;
  for (let stamp = base + direction * DAY_MS; stamp * direction <= end * direction; stamp += direction * DAY_MS) {
    if (included(stamp, calendar)) count += direction;
  }
  if (!included(end, calendar) && (direction > 0) === (boundary === 'block')) count += direction;
  return count;
}

export function dateFromDay(day, today, calendar) {
  let stamp = parseCalendarDate(today);
  if (calendar?.mode === 'working_days') {
    for (let left = Math.abs(day); left > 0;) {
      stamp += Math.sign(day) * DAY_MS;
      if (included(stamp, calendar)) left--;
    }
  } else stamp += day * DAY_MS;
  return new Date(stamp).toISOString().slice(0, 10);
}
