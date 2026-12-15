// Calendar-date maths on 'YYYY-MM-DD' strings. Dates are plain calendar days
// (no time, no time zone), so the sums go through UTC to stay clear of DST.

const pad = n => String(n).padStart(2, '0');

export function toISO(y, m, d) {
  return `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
}

/** { y, m (1-12), d } */
export function parse(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parse(s);
  return y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

/** Today's date where the browser is, as 'YYYY-MM-DD'. */
export function todayISO(now = new Date()) {
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

const utc = iso => { const { y, m, d } = parse(iso); return Date.UTC(y, m - 1, d); };
const fromUTC = ms => { const t = new Date(ms); return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };

export function addDays(iso, n) {
  return fromUTC(utc(iso) + n * 86400000);
}

/** b minus a, in whole days. */
export function daysBetween(a, b) {
  return Math.round((utc(b) - utc(a)) / 86400000);
}

/**
 * Adds months. `day` is the day of the month to aim for (default: the
 * date's own); it is clamped to the month's length, so Jan 31 + 1 month is
 * Feb 28 (or 29), and + 2 months is Mar 31 again when day is 31.
 */
export function addMonths(iso, n, day) {
  const { y, m, d } = parse(iso);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toISO(ny, nm, Math.min(day ?? d, daysInMonth(ny, nm)));
}

export function monthKey(iso) { return iso.slice(0, 7); }

export function weekday(iso) { return new Date(utc(iso)).getUTCDay(); }

/**
 * The weeks of a month for a calendar grid: an array of 7-day rows of ISO
 * dates, starting on weekStart (0 = Sunday, 1 = Monday) and padded with days
 * from the months either side.
 */
export function monthGrid(y, m, weekStart = 0) {
  const first = toISO(y, m, 1);
  const lead = (weekday(first) - weekStart + 7) % 7;
  let day = addDays(first, -lead);
  const last = toISO(y, m, daysInMonth(y, m));
  const weeks = [];
  while (weeks.length < 6) {
    const row = [];
    for (let i = 0; i < 7; i++) { row.push(day); day = addDays(day, 1); }
    weeks.push(row);
    if (row[6] >= last) break;
  }
  return weeks;
}

// ---------- Words ----------

const fmtCache = new Map();
function fmt(opts) {
  const key = JSON.stringify(opts);
  if (!fmtCache.has(key)) fmtCache.set(key, new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...opts }));
  return fmtCache.get(key);
}

/** "Thu, Dec 17", with the year added when it isn't this year. */
export function fmtDate(iso, today, { weekday: wd = true, year } = {}) {
  const showYear = year ?? (today ? iso.slice(0, 4) !== today.slice(0, 4) : false);
  return fmt({ ...(wd ? { weekday: 'short' } : {}), month: 'short', day: 'numeric', ...(showYear ? { year: 'numeric' } : {}) }).format(utc(iso));
}

export function fmtMonth(y, m) {
  return fmt({ month: 'long', year: 'numeric' }).format(Date.UTC(y, m - 1, 1));
}

export function weekdayNames(weekStart = 0) {
  const f = fmt({ weekday: 'short' });
  // 2023-01-01 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => f.format(Date.UTC(2023, 0, 1 + ((i + weekStart) % 7))));
}

/** "today", "tomorrow", "in 3 days", "yesterday", "5 days ago". */
/** "March", or "March 2025" when it isn't this year (for "since March", "expires in May"). */
export function fmtMonthOf(iso, today) {
  const showYear = !today || iso.slice(0, 4) !== today.slice(0, 4);
  return fmt({ month: 'long', ...(showYear ? { year: 'numeric' } : {}) }).format(utc(iso));
}
export function relDays(n) {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}
/** "Mar", for chart labels. */
export function fmtMonthShort(iso) {
  return fmt({ month: 'short' }).format(utc(iso));
}
