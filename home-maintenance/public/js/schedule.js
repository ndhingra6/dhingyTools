// Date maths for recurring tasks. Dates are 'YYYY-MM-DD' strings in local
// time; the arithmetic runs in UTC so daylight saving never shifts a day.
// No DOM here (unit-tested).

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const UNITS = ['week', 'month', 'year'];

const pad = n => String(n).padStart(2, '0');
const utc = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = ms => new Date(ms).toISOString().slice(0, 10);

export const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(utc(v)) && fromUTC(utc(v)) === v;

/** Today (or `now`) as 'YYYY-MM-DD' in local time. */
export const todayISO = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const addDays = (iso, n) => fromUTC(utc(iso) + n * 86400000);
/** Days from a to b (negative when b is earlier). */
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
/** 0 = Sunday … 6 = Saturday. */
export const weekday = iso => new Date(utc(iso)).getUTCDay();
export const monthOf = iso => Number(iso.slice(5, 7));
export const firstOfMonth = (y, m) => `${y}-${pad(m)}-01`;
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Adds months, keeping the day of the month where it can (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12), nm = total - ny * 12 + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(d, daysInMonth(ny, nm)))}`;
}

export function addInterval(iso, every, unit) {
  if (unit === 'week') return addDays(iso, 7 * every);
  if (unit === 'year') return addMonths(iso, 12 * every);
  return addMonths(iso, every);
}

/** Roughly how many days one repeat takes. */
export const intervalDays = (every, unit) => every * (unit === 'week' ? 7 : unit === 'year' ? 365 : 30);

export const inSeason = (iso, season) => !season?.length || season.includes(monthOf(iso));

/** The next date after `iso` for a task's repeat, skipping months outside its season. */
export function nextDate(iso, { every, unit, season }) {
  let d = addInterval(iso, every, unit);
  for (let i = 0; i < 80 && !inSeason(d, season); i++) d = addInterval(d, every, unit);
  return d;
}

/** Moves a date forward to the chosen chore day (0–6); null leaves it. */
export function toChoreDay(iso, choreDay) {
  if (choreDay == null || choreDay < 0 || choreDay > 6) return iso;
  return addDays(iso, (choreDay - weekday(iso) + 7) % 7);
}

/**
 * The first due date for a new task. Tasks with a best month land in its
 * next occurrence; tasks with a season wait for it; the rest are spread
 * over the coming weeks (by `index`) so they don't all fall on one day.
 */
export function firstDue(task, today, { choreDay = null, index = 0 } = {}) {
  const snapInMonth = iso => { const s = toChoreDay(iso, choreDay); return monthOf(s) === monthOf(iso) ? s : iso; };
  const [y, m] = today.split('-').map(Number);
  if (task.month) {
    if (task.month === m) {
      const s = toChoreDay(today, choreDay);
      if (monthOf(s) === m) return s;
    }
    const year = task.month > m ? y : y + 1;
    return snapInMonth(firstOfMonth(year, task.month));
  }
  if (task.season?.length && !inSeason(today, task.season)) {
    let d = firstOfMonth(y, m);
    for (let i = 0; i < 12 && !inSeason(d, task.season); i++) d = addMonths(d, 1);
    return snapInMonth(d);
  }
  const span = Math.max(0, Math.min(6, Math.floor(intervalDays(task.every, task.unit) / 7) - 1));
  const weeks = span ? index % (span + 1) : 0;
  return toChoreDay(addDays(today, weeks * 7), choreDay);
}

/** Every date the task falls on from its next due date up to `to` (inclusive). */
export function occurrences(task, to, { limit = 400 } = {}) {
  const out = [];
  let d = task.nextDue;
  while (d && d <= to && out.length < limit) {
    out.push(d);
    d = nextDate(d, task);
  }
  return out;
}

// ---------- Words ----------

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Every 3 months", "Every week, May to September". */
export function describeEvery({ every, unit, season }) {
  const base = every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;
  if (!season?.length) return base;
  const sorted = [...season].sort((a, b) => a - b);
  const run = sorted.every((v, i) => i === 0 || v === sorted[i - 1] + 1);
  const names = run && sorted.length > 2
    ? `${MONTHS[sorted[0] - 1]} to ${MONTHS[sorted.at(-1) - 1]}`
    : sorted.map(v => MONTHS[v - 1].slice(0, 3)).join(', ');
  return `${base}, ${names}`;
}

/** "today", "tomorrow", "in 5 days", "3 weeks late". */
export function describeDue(due, today) {
  const n = daysBetween(today, due);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return '1 day late';
  const abs = Math.abs(n);
  const span = abs < 14 ? plural(abs, 'day') : abs < 60 ? plural(Math.round(abs / 7), 'week') : abs < 730 ? plural(Math.round(abs / 30.44), 'month') : plural(Math.round(abs / 365.25), 'year');
  return n > 0 ? `in ${span}` : `${span} late`;
}

/** "Sat 3 Jan" (adds the year when it isn't this year). */
export function shortDate(iso, today) {
  const [y, m, d] = iso.split('-').map(Number);
  const day = DAYS[weekday(iso)].slice(0, 3);
  return `${day} ${d} ${MONTHS[m - 1].slice(0, 3)}${today && Number(today.slice(0, 4)) !== y ? ` ${y}` : ''}`;
}

/** "15 min", "1 hr", "2 hr 30 min". */
export function describeMinutes(min) {
  if (!min) return '';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
