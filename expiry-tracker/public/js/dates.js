// Date maths and wording. Dates are 'YYYY-MM-DD' strings in local time; the
// arithmetic runs in UTC so daylight saving never shifts a day.
// No DOM here (unit-tested).

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = n => String(n).padStart(2, '0');
const utc = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = ms => new Date(ms).toISOString().slice(0, 10);

export const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(utc(v)) && fromUTC(utc(v)) === v;

/** Today (or `now`) as 'YYYY-MM-DD' in local time. */
export const todayISO = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const addDays = (iso, n) => fromUTC(utc(iso) + n * 86400000);
/** Days from a to b (negative when b is earlier). */
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Adds months, keeping the day of the month where it can (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12), nm = total - ny * 12 + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(d, daysInMonth(ny, nm)))}`;
}

export const addInterval = (iso, every, unit) => addMonths(iso, unit === 'year' ? 12 * every : every);

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "2 weeks", "3 months", "1 year" for a number of days. */
export function span(days) {
  const abs = Math.abs(days);
  if (abs < 14) return plural(abs, 'day');
  if (abs < 60) return plural(Math.round(abs / 7), 'week');
  if (abs < 730) return plural(Math.round(abs / 30.44), 'month');
  return plural(Math.round(abs / 365.25), 'year');
}

/** "today", "tomorrow", "in 3 months", "2 weeks ago". */
export function relative(iso, today) {
  const n = daysBetween(today, iso);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${span(n)}` : `${span(n)} ago`;
}

/** "Mar 12, 2027". */
export function longDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1].slice(0, 3)} ${d}, ${y}`;
}

/** "2 weeks", "3 months", "9 months" for a lead time in days. */
export function describeLead(days) {
  if (!days) return 'on the day';
  if (days % 365 === 0) return plural(days / 365, 'year');
  if (days % 30 === 0) return plural(days / 30, 'month');
  if (days % 7 === 0) return plural(days / 7, 'week');
  return plural(days, 'day');
}

/** "Every year", "Every 6 months", "Every 10 years". */
export function describeEvery({ every, unit }) {
  if (!every) return '';
  return every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;
}
