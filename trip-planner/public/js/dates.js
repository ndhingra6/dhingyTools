// Dates as 'YYYY-MM-DD' strings in local time. No DOM, so unit-tested.

export const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

const pad = n => String(n).padStart(2, '0');
export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Day arithmetic in UTC so daylight-saving changes never shift a date.
const toUTC = iso => Date.parse(`${iso}T00:00:00Z`);
const fromUTC = ms => new Date(ms).toISOString().slice(0, 10);

export function addDays(iso, n) { return fromUTC(toUTC(iso) + n * 86400000); }

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) { return Math.round((toUTC(b) - toUTC(a)) / 86400000); }

/** Every date from start to end, inclusive (at most 60). */
export function eachDay(start, end) {
  if (!isISO(start)) return [];
  const last = isISO(end) && end >= start ? end : start;
  const out = [];
  for (let d = start; d <= last && out.length < 60; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Nights away; null when the dates aren't set. */
export function nightsOf(trip) {
  if (!isISO(trip?.start) || !isISO(trip?.end) || trip.end < trip.start) return null;
  return daysBetween(trip.start, trip.end);
}

/** 'upcoming' | 'now' | 'past' | 'undated', relative to today. */
export function tripPhase(trip, today = todayISO()) {
  if (!isISO(trip?.start)) return 'undated';
  const end = isISO(trip.end) && trip.end >= trip.start ? trip.end : trip.start;
  if (today < trip.start) return 'upcoming';
  if (today > end) return 'past';
  return 'now';
}

const fmt = (iso, opts) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, opts);

/** "Fri, Mar 6" */
export const dayLabel = iso => fmt(iso, { weekday: 'short', month: 'short', day: 'numeric' });

/** "Mar 6 – 10, 2027" style range, or '' with no start. */
export function rangeLabel(start, end) {
  if (!isISO(start)) return '';
  if (!isISO(end) || end === start) return fmt(start, { month: 'short', day: 'numeric', year: 'numeric' });
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${fmt(start, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })} – ${fmt(end, { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

/** "7:30 PM" from "19:30". */
export function timeLabel(hhmm) {
  if (!/^\d{2}:\d{2}$/.test(hhmm || '')) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
