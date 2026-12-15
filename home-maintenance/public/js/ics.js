// Calendar export: one .ics file with a repeating all-day event for every
// task, for Google Calendar, Apple Calendar or Outlook. Each event keeps a
// stable UID, so apps that support it update events on a re-import instead
// of adding copies. No DOM here, so it is unit-tested.
import { addDays, todayISO, describeEvery, describeMinutes } from './schedule.js';

export const REFRESH = 'PT12H';
const PRODID = '-//dhingyTools//Home Maintenance Calendar//EN';
export const CALENDAR_NAME = 'Home maintenance';

/** Escapes text for an iCalendar TEXT value (RFC 5545 §3.3.11). */
export function icsText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds a content line to 75 octets, continuing with a leading space. */
export function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const ymd = iso => iso.replace(/-/g, '');
const stamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** The RRULE for a task's repeat ("FREQ=MONTHLY;INTERVAL=3;BYMONTH=5,6,7"). */
export function rrule({ every, unit, season }, start) {
  const freq = { week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[unit] || 'MONTHLY';
  // A monthly event on the 29th–31st would skip short months, so those repeat on the 28th.
  const late = unit === 'month' && start && Number(start.slice(8, 10)) > 28;
  return [`FREQ=${freq}`, every > 1 ? `INTERVAL=${every}` : null, season?.length && unit !== 'year' ? `BYMONTH=${season.join(',')}` : null,
    late ? 'BYMONTHDAY=28' : null]
    .filter(Boolean).join(';');
}

/** The alarm trigger for an all-day event (relative to midnight at its start). */
export function alarmTrigger(alarm, hour = 9) {
  if (alarm === 'day') return `PT${hour}H`;
  if (alarm === 'before') return `-PT${24 - hour}H`;
  if (alarm === 'week') return `-P6DT${24 - hour}H`;
  return null;
}

/** The events to export: every task that isn't paused, starting at its next due date (today if it's late). */
export function calendarEvents(state, now = new Date()) {
  const today = todayISO(now);
  return state.tasks.filter(t => !t.paused).map(t => {
    const date = t.nextDue < today ? today : t.nextDue;
    const bits = [
      t.notes || null,
      [describeEvery(t), t.minutes ? `about ${describeMinutes(t.minutes)}` : null, t.pro ? 'usually a job for a pro' : null].filter(Boolean).join(' · '),
      'From Home Maintenance Calendar.',
    ];
    return { uid: `task-${t.id}`, date, summary: `🏠 ${t.title}`, description: bits.filter(Boolean).join('\n'), rrule: rrule(t, date) };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.summary.localeCompare(b.summary));
}

/** One-off events for appliance warranties that haven't ended yet. */
export function warrantyEvents(state, now = new Date()) {
  const today = todayISO(now);
  return (state.appliances || []).filter(a => a.warrantyUntil && a.warrantyUntil >= today).map(a => ({
    uid: `warranty-${a.id}`, date: a.warrantyUntil,
    summary: `🧾 ${a.name} warranty ends`,
    description: [[a.brand, a.model].filter(Boolean).join(' ') || null, a.serial ? `Serial ${a.serial}` : null,
      'Get anything that isn’t working right looked at before this date.', 'From Home Maintenance Calendar.'].filter(Boolean).join('\n'),
    alarm: '-P30D',
  }));
}

/** The whole .ics file, with CRLF line endings. */
export function buildICS(state, now = new Date()) {
  const { alarm, alarmHour } = state.settings;
  const trigger = alarmTrigger(alarm, alarmHour);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${PRODID}`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${CALENDAR_NAME}`, `REFRESH-INTERVAL;VALUE=DURATION:${REFRESH}`, `X-PUBLISHED-TTL:${REFRESH}`];
  for (const e of calendarEvents(state, now)) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@home-maintenance.dhingytools`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${ymd(e.date)}`,
      `DTEND;VALUE=DATE:${ymd(addDays(e.date, 1))}`,
      `RRULE:${e.rrule}`,
      `SUMMARY:${icsText(e.summary)}`,
      `DESCRIPTION:${icsText(e.description)}`,
      'TRANSP:TRANSPARENT',
    );
    if (trigger) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.summary)}`, `TRIGGER:${trigger}`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  for (const e of warrantyEvents(state, now)) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@home-maintenance.dhingytools`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${ymd(e.date)}`,
      `DTEND;VALUE=DATE:${ymd(addDays(e.date, 1))}`,
      `SUMMARY:${icsText(e.summary)}`,
      `DESCRIPTION:${icsText(e.description)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.summary)} in a month`, `TRIGGER:${e.alarm}`, 'END:VALARM',
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}
