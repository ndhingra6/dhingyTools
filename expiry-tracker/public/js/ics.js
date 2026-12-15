// Calendar export: one .ics file with an all-day event on each expiry date
// and one on the day to start renewing, for Google Calendar, Apple Calendar
// or Outlook. Events keep a stable UID, so apps that support it update them
// on a re-import instead of adding copies. Only names and dates go in the
// file. No DOM here, so it is unit-tested.
import { addDays, todayISO, longDate, describeLead } from './dates.js';
import { kindOf } from './kinds.js';
import { nameOf, renewFrom } from './store.js';

const PRODID = '-//dhingyTools//Document and ID Expiry Tracker//EN';
export const CALENDAR_NAME = 'Renewals';
const DOMAIN = 'expiry-tracker.dhingytools';

/** Escapes text for an iCalendar TEXT value (RFC 5545 §3.3.11). */
export function icsText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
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

/** The alarm trigger for an all-day event (relative to midnight at its start). */
export function alarmTrigger(alarm, hour = 9) {
  if (alarm === 'day') return `PT${hour}H`;
  if (alarm === 'before') return `-PT${24 - hour}H`;
  if (alarm === 'week') return `-P6DT${24 - hour}H`;
  return null;
}

/**
 * The events: for each item that hasn't expired, the expiry day, and the
 * day to start renewing (today if that's already passed, left out once
 * the renewal has been sent). Archived items are left out.
 */
export function calendarEvents(state, now = new Date()) {
  const today = todayISO(now);
  const out = [];
  for (const i of state.items) {
    if (i.archived || !i.expires || i.expires < today) continue;
    const name = nameOf(i);
    const tip = kindOf(i.kind).tip;
    out.push({
      uid: `expires-${i.id}`, date: i.expires, summary: `⏳ ${name} expires`,
      description: [i.renewing ? 'Renewal sent.' : `Start renewing ${describeLead(i.lead)} ahead.`, i.link ? `Renew at ${i.link}` : null, 'From Document & ID Expiry Tracker.'].filter(Boolean).join('\n'),
    });
    if (!i.renewing && i.lead > 0) {
      const from = renewFrom(i);
      out.push({
        uid: `renew-${i.id}`, date: from < today ? today : from, summary: `🔔 Time to renew ${name}`,
        description: [`It expires on ${longDate(i.expires)}.`, tip || null, i.link ? `Renew at ${i.link}` : null, 'From Document & ID Expiry Tracker.'].filter(Boolean).join('\n'),
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.summary.localeCompare(b.summary));
}

/** The whole .ics file, with CRLF line endings. */
export function buildICS(state, now = new Date()) {
  const { alarm, alarmHour } = state.settings;
  const trigger = alarmTrigger(alarm, alarmHour);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${PRODID}`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${CALENDAR_NAME}`];
  for (const e of calendarEvents(state, now)) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@${DOMAIN}`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${ymd(e.date)}`,
      `DTEND;VALUE=DATE:${ymd(addDays(e.date, 1))}`,
      `SUMMARY:${icsText(e.summary)}`,
      `DESCRIPTION:${icsText(e.description)}`,
      'TRANSP:TRANSPARENT',
    );
    if (trigger) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.summary)}`, `TRIGGER:${trigger}`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}
