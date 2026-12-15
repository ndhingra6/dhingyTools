// Group Availability: the event model, shared by the browser and the server.
//
// An event offers a set of days and, for a "times" event, a time range on each
// day cut into slots (every 15, 30 or 60 minutes). Slots are numbered day by
// day: slot i is day floor(i / slotsPerDay), slot i % slotsPerDay of that day.
// A "days" event has one slot per day. Times are wall-clock times in the
// event's time zone (the organiser's), so "7:00 PM" means 7 PM there.
//
// Everyone who answers is a "person": a name, the slots they're free, an
// optional note and, once the organiser picks a time, an RSVP.

export const LIMITS = {
  title: 100, host: 60, note: 1000, place: 200, name: 60, personNote: 200,
  maxDays: 42, maxSlots: 42 * 96, maxGuests: 20, maxPeople: 200,
};
export const STEPS = [15, 30, 60];
export const RSVP = {
  yes: { label: 'Going', short: 'Going' },
  maybe: { label: 'Maybe', short: 'Maybe' },
  no: { label: "Can't go", short: "Can't" },
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const clean = (v, max) => str(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
const isInt = (v) => Number.isInteger(v);

export function isValidDate(s) {
  if (!DATE_RE.test(str(s))) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTimeZone(tz) {
  if (!tz || typeof tz !== 'string' || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

/** The browser's (or server's) own time zone, falling back to UTC. */
export function localTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

/**
 * Cleans an event from a form, a link or a request.
 * Returns { value, errors } where errors maps a field to a message.
 */
export function validateEvent(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const errors = {};
  const value = {
    title: clean(r.title, LIMITS.title),
    host: clean(r.host, LIMITS.host),
    note: clean(r.note, LIMITS.note),
    place: clean(r.place, LIMITS.place),
    kind: r.kind === 'days' ? 'days' : 'times',
    dates: [],
    start: null,
    end: null,
    step: null,
    tz: isValidTimeZone(r.tz) ? r.tz : 'UTC',
    final: null,
    closed: r.closed === true,
  };
  if (!value.title) errors.title = 'Give the event a name';

  const dates = Array.isArray(r.dates) ? [...new Set(r.dates.map(str))].filter(isValidDate).sort() : [];
  if (!dates.length) errors.dates = 'Pick at least one day';
  else if (dates.length > LIMITS.maxDays) errors.dates = `Pick at most ${LIMITS.maxDays} days`;
  value.dates = dates.slice(0, LIMITS.maxDays);

  if (value.kind === 'times') {
    const step = STEPS.includes(r.step) ? r.step : 30;
    const start = isInt(r.start) ? r.start : 9 * 60;
    const end = isInt(r.end) ? r.end : 17 * 60;
    if (start < 0 || end > 24 * 60 || start >= end) errors.time = 'The end time must be after the start time';
    else if (start % step || end % step) errors.time = `Times must line up with ${step}-minute slots`;
    Object.assign(value, { start, end, step });
  }

  if (r.final && typeof r.final === 'object' && !errors.dates) {
    const f = cleanFinal(r.final, value);
    if (f) value.final = f; else errors.final = "That time isn't one of the event's days";
  }
  return { value, errors };
}

/** The organiser's chosen time: { date, start, end } (start/end null for a whole day). */
export function cleanFinal(f, event) {
  if (!f || !isValidDate(f.date) || !event.dates.includes(f.date)) return null;
  if (event.kind === 'days' || f.start == null) return { date: f.date, start: null, end: null };
  if (!isInt(f.start) || !isInt(f.end) || f.start < 0 || f.end > 24 * 60 || f.start >= f.end) return null;
  return { date: f.date, start: f.start, end: f.end };
}

export function slotsPerDay(event) {
  return event.kind === 'days' ? 1 : Math.max(0, (event.end - event.start) / event.step);
}

export function slotCount(event) {
  return event.dates.length * slotsPerDay(event);
}

/** Where slot i is: { day, date, start, end } (start/end in minutes after midnight, null for days). */
export function slotInfo(event, i) {
  const per = slotsPerDay(event);
  const day = Math.floor(i / per);
  const k = i % per;
  if (event.kind === 'days') return { day, date: event.dates[day], start: null, end: null };
  const start = event.start + k * event.step;
  return { day, date: event.dates[day], start, end: start + event.step };
}

/** Cleans one person's answer against the event. */
export function validatePerson(raw, event) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const errors = {};
  const total = slotCount(event);
  const value = {
    name: clean(r.name, LIMITS.name),
    note: clean(r.note, LIMITS.personNote),
    avail: Array.isArray(r.avail) ? [...new Set(r.avail.filter((i) => isInt(i) && i >= 0 && i < total))].sort((a, b) => a - b) : [],
    rsvp: null,
  };
  if (!value.name) errors.name = 'Add your name so everyone knows who is free';
  if (r.rsvp && typeof r.rsvp === 'object' && RSVP[r.rsvp.status]) {
    const g = Number(r.rsvp.guests);
    value.rsvp = { status: r.rsvp.status, guests: r.rsvp.status === 'no' ? 0 : Number.isInteger(g) ? Math.min(Math.max(g, 0), LIMITS.maxGuests) : 0 };
  }
  return { value, errors };
}

/** How many people are free in each slot. */
export function tally(event, people) {
  const counts = new Array(slotCount(event)).fill(0);
  for (const p of people) for (const i of p.avail || []) if (i < counts.length) counts[i]++;
  return counts;
}

/** Names of the people free in slot i. */
export function whoIsFree(people, i) {
  return people.filter((p) => (p.avail || []).includes(i)).map((p) => p.name);
}

/**
 * The best times to meet: stretches of back-to-back slots on one day where the
 * same people are free, most people first, then the longest stretch, then the
 * earliest. Returns up to `limit` of
 * { date, start, end, count, total, free: [names], missing: [names] }.
 */
export function bestTimes(event, people, limit = 5) {
  const answered = people.filter((p) => (p.avail || []).length);
  if (!answered.length) return [];
  const sets = answered.map((p) => new Set(p.avail));
  const per = slotsPerDay(event);
  const runs = [];
  for (let day = 0; day < event.dates.length; day++) {
    let run = null;
    for (let k = 0; k <= per; k++) {
      const i = day * per + k;
      const key = k < per ? sets.map((s) => (s.has(i) ? 1 : 0)).join('') : null;
      if (run && key === run.key) { run.last = i; continue; }
      if (run && run.key.includes('1')) runs.push(run);
      run = k < per ? { key, first: i, last: i } : null;
    }
  }
  const out = runs.map((r) => {
    const a = slotInfo(event, r.first);
    const b = slotInfo(event, r.last);
    const free = answered.filter((_, j) => r.key[j] === '1').map((p) => p.name);
    return {
      date: a.date, start: a.start, end: b.end, count: free.length, total: answered.length,
      length: r.last - r.first + 1, free, missing: answered.filter((_, j) => r.key[j] !== '1').map((p) => p.name), first: r.first,
    };
  });
  out.sort((x, y) => y.count - x.count || y.length - x.length || x.first - y.first);
  return out.slice(0, limit).map(({ length, first, ...rest }) => rest);
}

/** Going / maybe / can't counts and the expected headcount (going plus their guests). */
export function rsvpSummary(people) {
  const s = { yes: [], maybe: [], no: [], headcount: 0, maybeCount: 0 };
  for (const p of people) {
    if (!p.rsvp) continue;
    s[p.rsvp.status].push(p);
    if (p.rsvp.status === 'yes') s.headcount += 1 + (p.rsvp.guests || 0);
    if (p.rsvp.status === 'maybe') s.maybeCount += 1 + (p.rsvp.guests || 0);
  }
  return s;
}

// ---------- Dates, times and time zones ----------

const pad = (n) => String(n).padStart(2, '0');

export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function weekday(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "Sat, Dec 20" (adds the year when it isn't `thisYear`). */
export function fmtDate(date, { long = false, thisYear = new Date().getFullYear() } = {}) {
  const [y, m, d] = date.split('-').map(Number);
  const opts = { timeZone: 'UTC', weekday: long ? 'long' : 'short', month: long ? 'long' : 'short', day: 'numeric' };
  if (y !== thisYear) opts.year = 'numeric';
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', opts);
}

/** "7:30 PM", "Noon", "Midnight". */
export function fmtTime(min) {
  if (min === 12 * 60) return 'Noon';
  if (min === 0 || min === 24 * 60) return 'Midnight';
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "Sat, Dec 20, 2–5 PM" style label for a chosen or suggested time. */
export function fmtWhen(w, opts) {
  const day = fmtDate(w.date, opts);
  if (w.start == null) return `${day} (all day)`;
  return `${day}, ${fmtTime(w.start)} – ${fmtTime(w.end)}`;
}

/** Minutes ahead of UTC that `tz` is at instant `ms`. */
export function tzOffsetMinutes(ms, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(ms));
  const get = (t) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/** The instant (ms since 1970) of wall-clock `minutes` after midnight on `date` in `tz`. */
export function zonedToUtc(date, minutes, tz) {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d) + minutes * 60000;
  let utc = guess - tzOffsetMinutes(guess, tz) * 60000;
  utc = guess - tzOffsetMinutes(utc, tz) * 60000;
  return utc;
}

/** Short zone name such as "EST" or "GMT+1" for `tz` on `date`. */
export function tzAbbr(tz, date) {
  try {
    const ms = date ? zonedToUtc(date, 12 * 60, tz) : Date.now();
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value || tz;
  } catch { return tz; }
}

// ---------- Calendar ----------

const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s) => str(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ` ${rest.slice(74)}`; }
  out.push(rest);
  return out.join('\r\n');
}

/** Start and end of the chosen time: { allDay, start, end } (UTC ms, or YYYYMMDD for all-day). */
export function finalRange(event) {
  const f = event.final;
  if (!f) return null;
  if (f.start == null) return { allDay: true, start: f.date.replace(/-/g, ''), end: addDays(f.date, 1).replace(/-/g, '') };
  return { allDay: false, start: zonedToUtc(f.date, f.start, event.tz), end: zonedToUtc(f.date, f.end, event.tz) };
}

/** An .ics calendar file for the chosen time. */
export function eventIcs(event, { url = '', uid = event.id, now = Date.now() } = {}) {
  const r = finalRange(event);
  if (!r) return '';
  const desc = [event.note, url ? `RSVP: ${url}` : ''].filter(Boolean).join('\n\n');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dhingyTools//Group Availability//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@group-availability.dhingytools`,
    `DTSTAMP:${icsDate(now)}`,
    r.allDay ? `DTSTART;VALUE=DATE:${r.start}` : `DTSTART:${icsDate(r.start)}`,
    r.allDay ? `DTEND;VALUE=DATE:${r.end}` : `DTEND:${icsDate(r.end)}`,
    `SUMMARY:${icsText(event.title)}`,
    ...(event.place ? [`LOCATION:${icsText(event.place)}`] : []),
    ...(desc ? [`DESCRIPTION:${icsText(desc)}`] : []),
    ...(url ? [`URL:${url}`] : []),
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** A Google Calendar "add event" link for the chosen time. */
export function googleCalendarLink(event, url = '') {
  const r = finalRange(event);
  if (!r) return '';
  const dates = r.allDay ? `${r.start}/${r.end}` : `${icsDate(r.start)}/${icsDate(r.end)}`;
  const p = new URLSearchParams({ action: 'TEMPLATE', text: event.title, dates });
  const details = [event.note, url ? `RSVP: ${url}` : ''].filter(Boolean).join('\n\n');
  if (details) p.set('details', details);
  if (event.place) p.set('location', event.place);
  return `https://calendar.google.com/calendar/render?${p}`;
}
