// Calendar export: one .ics file with your occasions, birthdays and order-by
// dates, for Google Calendar, Apple Calendar or Outlook. Each event keeps a
// stable UID, so importing a newer file updates events instead of adding
// copies. No DOM here, so it is unit-tested.
import { deliveryInfo } from './store.js';
import { daysUntil, addDays, nextBirthday, todayISO } from './dates.js';

const PRODID = '-//dhingyTools//Gift Planner//EN';

/** Escapes text for an iCalendar TEXT value (RFC 5545 §3.3.11). */
export function icsText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds a content line to 75 octets, continuing with a leading space. */
export function foldLine(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const ymd = iso => iso.replace(/-/g, '');
const stamp = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function event({ uid, date, summary, description, rrule, alarms = [] }, now) {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}@gift-planner.dhingytools`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${ymd(date)}`,
    `DTEND;VALUE=DATE:${ymd(addDays(date, 1))}`,
    `SUMMARY:${icsText(summary)}`,
    description ? `DESCRIPTION:${icsText(description)}` : null,
    rrule ? `RRULE:${rrule}` : null,
    'TRANSP:TRANSPARENT',
  ];
  for (const a of alarms) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(a.text)}`, `TRIGGER:${a.trigger}`, 'END:VALARM');
  }
  lines.push('END:VEVENT');
  return lines.filter(Boolean);
}

/**
 * The events to export: upcoming occasions (birthday occasions are covered
 * by the yearly birthday events), each person's birthday every year, and
 * an order-by reminder for every idea that is planned for an occasion.
 */
export function calendarEvents(state, now = new Date()) {
  const out = [];
  const name = id => state.people.find(p => p.id === id)?.name || 'someone';
  for (const o of state.occasions) {
    if (daysUntil(o.date, now) < 0 || o.type === 'birthday') continue;
    const who = o.recipients.map(r => name(r.personId));
    out.push({
      uid: `occasion-${o.id}`, date: o.date, kind: 'occasion',
      summary: `🎁 ${o.name}`,
      description: [who.length ? `Gifts for ${who.join(', ')}.` : null, o.notes || null, 'From Gift Planner.'].filter(Boolean).join('\n'),
      alarms: [{ trigger: '-P7D', text: `${o.name} is in a week` }],
    });
  }
  for (const p of state.people) {
    if (!p.birthday) continue;
    out.push({
      uid: `birthday-${p.id}`, date: nextBirthday(p.birthday, now), kind: 'birthday',
      summary: `🎂 ${p.name}’s birthday`, rrule: 'FREQ=YEARLY',
      description: 'From Gift Planner.',
      alarms: [{ trigger: '-P7D', text: `${p.name}’s birthday is in a week` }],
    });
  }
  const today = todayISO(now);
  for (const g of state.gifts) {
    const info = deliveryInfo(state, g, now);
    if (!info || !info.kind.startsWith('order')) continue;
    const date = info.date < today ? today : info.date;
    out.push({
      uid: `order-${g.id}`, date, kind: 'order',
      summary: `Order ${g.title} for ${name(g.personId)}`,
      description: `Order it today so it arrives before ${info.occasion.name}.${g.url ? `\n${g.url}` : ''}\nFrom Gift Planner.`,
      // 9 AM on the day.
      alarms: [{ trigger: 'PT9H', text: `Order ${g.title} today` }],
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The whole .ics file, with CRLF line endings. */
export function buildICS(state, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${PRODID}`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Gift Planner'];
  for (const e of calendarEvents(state, now)) lines.push(...event(e, now));
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}
