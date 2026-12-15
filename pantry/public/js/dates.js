// Dates as 'YYYY-MM-DD' strings in local time. No DOM here.

const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Local noon for a 'YYYY-MM-DD', so daylight-saving changes don't move the day. */
export function fromISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
export const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && iso(fromISO(v)) === v;
export const todayISO = (now = new Date()) => iso(now);

export function addDays(s, n) {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
/** The same day n months on, or the month's last day when it has no such day (Jan 31 + 1 month = Feb 28). */
export function addMonths(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  const last = new Date(y, m - 1 + n + 1, 0, 12).getDate();
  return iso(new Date(y, m - 1 + n, Math.min(d, last), 12));
}
/** Whole days from a to b (negative when b is earlier). */
export const daysBetween = (a, b) => Math.round((fromISO(b) - fromISO(a)) / 864e5);

const fmt = (s, opts) => new Intl.DateTimeFormat(undefined, opts).format(fromISO(s));
export const shortDate = s => fmt(s, { month: 'short', day: 'numeric' });
/** "Dec 20", or "Dec 20, 2027" when it isn't this year. */
export const dateText = (s, today = todayISO()) => (s.slice(0, 4) === today.slice(0, 4) ? shortDate(s) : fmt(s, { month: 'short', day: 'numeric', year: 'numeric' }));
