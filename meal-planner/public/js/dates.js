// Dates as 'YYYY-MM-DD' strings in local time, and weeks that start on the
// day you choose (Monday by default).

const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(fromISO(v).getTime());

/** Local midnight for a 'YYYY-MM-DD' (noon, so daylight-saving changes don't move the day). */
export function fromISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
export const todayISO = () => iso(new Date());

export function addDays(s, n) {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}

/** The first day of the week holding `s`. startDay: 0 = Sunday, 1 = Monday, 6 = Saturday. */
export function weekStartOf(s, startDay = 1) {
  const d = fromISO(s);
  const back = (d.getDay() - startDay + 7) % 7;
  return addDays(s, -back);
}

/** The seven dates of the week starting on `start`. */
export const weekDays = start => Array.from({ length: 7 }, (_, i) => addDays(start, i));

const fmt = (s, opts) => new Intl.DateTimeFormat(undefined, opts).format(fromISO(s));
export const dayName = s => fmt(s, { weekday: 'long' });
export const dayShort = s => fmt(s, { weekday: 'short' });
export const dayNum = s => fmt(s, { day: 'numeric' });
export const shortDate = s => fmt(s, { month: 'short', day: 'numeric' });

/** "Dec 14 – 20" or "Dec 28 – Jan 3". */
export function weekLabel(start) {
  const end = addDays(start, 6);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${shortDate(start)} – ${sameMonth ? dayNum(end) : shortDate(end)}`;
}
