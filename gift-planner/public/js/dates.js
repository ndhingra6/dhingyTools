// Date helpers. Everything works on local calendar days written as
// 'YYYY-MM-DD' (occasions) or 'MM-DD' (birthdays), so time zones and
// daylight saving never shift a date. No DOM here, so it is unit-tested.

const pad = n => String(n).padStart(2, '0');

/** Local calendar date -> 'YYYY-MM-DD'. */
export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DD' -> Date at local midnight, or null if it isn't a real date. */
export function parseISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
}

export const isISODate = s => parseISO(s) !== null;

/** 'MM-DD' is valid when it names a real day in a leap year (so 02-29 is allowed). */
export function isMonthDay(s) {
  const m = /^(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return false;
  const d = new Date(2024, +m[1] - 1, +m[2]);
  return d.getMonth() === +m[1] - 1 && d.getDate() === +m[2];
}

export const todayISO = (now = new Date()) => toISO(now);

/** Whole days from today to the date (negative when it has passed). */
export function daysUntil(iso, now = new Date()) {
  const d = parseISO(iso);
  if (!d) return NaN;
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Round, because a day across a DST change is 23 or 25 hours long.
  return Math.round((d - t) / 86400000);
}

/** "Today", "Tomorrow", "in 12 days", "in 3 weeks", "in 5 months", "2 days ago"… */
export function relativeDays(days) {
  if (!Number.isFinite(days)) return '';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  const a = Math.abs(days);
  let text;
  if (a < 21) text = `${a} days`;
  else if (a < 60) text = `${Math.round(a / 7)} weeks`;
  else if (a < 365) text = `${Math.round(a / 30.44)} months`;
  else { const y = Math.round(a / 365.25); text = y === 1 ? 'a year' : `${y} years`; }
  return days > 0 ? `in ${text}` : `${text} ago`;
}

/** Date in the given year, moving Feb 29 to Feb 28 outside leap years. */
function dateInYear(year, month, day) {
  const d = new Date(year, month - 1, day);
  return d.getMonth() === month - 1 ? d : new Date(year, month, 0);
}

/** The next time a 'MM-DD' birthday comes round, today included. */
export function nextBirthday(mmdd, now = new Date()) {
  if (!isMonthDay(mmdd)) return null;
  const [m, d] = mmdd.split('-').map(Number);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = dateInYear(now.getFullYear(), m, d);
  if (next < today) next = dateInYear(now.getFullYear() + 1, m, d);
  return toISO(next);
}

/** The same calendar day n years later (Feb 29 becomes Feb 28 when needed). */
export function addYears(iso, n = 1) {
  const d = parseISO(iso);
  if (!d) return null;
  return toISO(dateInYear(d.getFullYear() + n, d.getMonth() + 1, d.getDate()));
}

/** The calendar day n days later (or earlier, for negative n). */
export function addDays(iso, n) {
  const d = parseISO(iso);
  if (!d) return null;
  return toISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

/** The nth weekday (0 = Sunday) of a month, e.g. 2nd Sunday of May. */
export function nthWeekday(year, month, weekday, n) {
  const first = new Date(year, month - 1, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  return new Date(year, month - 1, 1 + offset + (n - 1) * 7);
}

/**
 * Kinds of occasion. `date(year)` gives the fixed date where there is one;
 * occasions that move with lunar calendars (Diwali, Eid, Hanukkah, Lunar New
 * Year) and personal ones (birthdays, weddings) are picked by hand.
 */
export const OCCASION_TYPES = [
  { id: 'christmas', label: 'Christmas', icon: 'tree', date: y => `${y}-12-25` },
  { id: 'hanukkah', label: 'Hanukkah', icon: 'candles' },
  { id: 'diwali', label: 'Diwali', icon: 'lamp' },
  { id: 'eid', label: 'Eid', icon: 'moon' },
  { id: 'lunar-new-year', label: 'Lunar New Year', icon: 'lantern' },
  { id: 'new-year', label: "New Year's", icon: 'star', date: y => `${y}-01-01` },
  { id: 'valentines', label: "Valentine's Day", icon: 'heart', date: y => `${y}-02-14` },
  { id: 'mothers-day', label: "Mother's Day", icon: 'flower', date: y => toISO(nthWeekday(y, 5, 0, 2)) },
  { id: 'fathers-day', label: "Father's Day", icon: 'tie', date: y => toISO(nthWeekday(y, 6, 0, 3)) },
  { id: 'birthday', label: 'Birthday', icon: 'cake' },
  { id: 'anniversary', label: 'Anniversary', icon: 'rings' },
  { id: 'wedding', label: 'Wedding', icon: 'rings' },
  { id: 'graduation', label: 'Graduation', icon: 'cap' },
  { id: 'baby', label: 'New baby', icon: 'star' },
  { id: 'housewarming', label: 'Housewarming', icon: 'house' },
  { id: 'other', label: 'Other', icon: 'gift' },
];

export const occasionType = id => OCCASION_TYPES.find(t => t.id === id) || OCCASION_TYPES.at(-1);

/** Next date of a fixed-date occasion type (today counts), or null. */
export function nextOccasionDate(typeId, now = new Date()) {
  const t = occasionType(typeId);
  if (!t.date) return null;
  const today = toISO(now);
  const thisYear = t.date(now.getFullYear());
  return thisYear >= today ? thisYear : t.date(now.getFullYear() + 1);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
export const monthName = m => MONTHS[m - 1];

/** "Fri, Dec 25" (adds the year when it isn't this year, or when asked). */
export function formatDate(iso, { now = new Date(), year, weekday = true } = {}) {
  const d = parseISO(iso);
  if (!d) return '';
  const showYear = year ?? d.getFullYear() !== now.getFullYear();
  return d.toLocaleDateString(undefined, {
    weekday: weekday ? 'short' : undefined, month: 'short', day: 'numeric',
    year: showYear ? 'numeric' : undefined,
  });
}

/** "March 14" for a 'MM-DD' birthday. */
export function formatMonthDay(mmdd) {
  if (!isMonthDay(mmdd)) return '';
  const [m, d] = mmdd.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}
