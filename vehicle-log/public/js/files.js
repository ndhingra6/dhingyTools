// Exports: the log as a spreadsheet (CSV), and upcoming reminders as a
// calendar file (.ics) for Google Calendar, Apple Calendar or Outlook.
// No DOM here, so it is unit-tested.
import { KINDS } from './store.js';
import { distLabel, volLabel, reminderStatus, currentOdometer, distPerDay, addDays, todayISO } from './calc.js';

/** One CSV cell: quoted when it holds a comma, quote or line break; formulas defused. */
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Every log entry, newest first. */
export function toCSV(state) {
  const s = state.settings;
  const d = distLabel(s);
  const rows = [['Date', 'Vehicle', 'Type', `Odometer (${d})`, 'Fuel', 'Unit', 'Full tank', `Cost (${s.currency})`, 'Work done', 'Station or shop', 'Note']];
  const vehicle = id => state.vehicles.find(v => v.id === id);
  const sorted = [...state.entries].sort((a, b) => b.date.localeCompare(a.date) || (b.odometer ?? 0) - (a.odometer ?? 0));
  for (const e of sorted) {
    const v = vehicle(e.vehicleId);
    const work = e.kind === 'service'
      ? [...(e.reminderIds || []).map(id => v?.reminders.find(r => r.id === id)?.name).filter(Boolean), e.title].filter(Boolean).join('; ')
      : '';
    rows.push([e.date, v?.name || '', KINDS[e.kind], e.odometer ?? '',
      e.kind === 'fuel' ? e.volume : '', e.kind === 'fuel' ? volLabel(s, v) : '',
      e.kind === 'fuel' ? (e.full ? 'yes' : 'no') : '',
      e.kind === 'odometer' ? '' : (e.cost || 0).toFixed(2),
      work, e.station || e.shop || '', e.note]);
  }
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// ---------- Calendar ----------

/** Escapes text for an iCalendar TEXT value (RFC 5545 §3.3.11). */
export function icsText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
/** Folds a content line to 75 octets, continuing with a leading space. */
export function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '', len = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const ymd = iso => iso.replace(/-/g, '');
const fmtNum = n => Math.round(n).toLocaleString('en-US');

/**
 * One event per reminder that has a due date: the months limit, or the day
 * the distance limit should be reached at the current driving rate, whichever
 * is first. Overdue ones go on today. Each keeps a stable UID, so importing a
 * newer file moves events instead of adding copies.
 */
export function calendarEvents(state, now = new Date()) {
  const today = todayISO(now);
  const s = state.settings;
  const out = [];
  for (const v of state.vehicles) {
    if (v.archived) continue;
    const entries = state.entries.filter(e => e.vehicleId === v.id);
    const ctx = { today, odometer: currentOdometer(v, entries), rate: distPerDay(v, entries, today), soonDist: s.soonDist, soonDays: s.soonDays };
    for (const r of v.reminders) {
      const st = reminderStatus(r, entries, ctx);
      if (!st.dueOn) continue;
      const limits = [st.dueOdo != null ? `at ${fmtNum(st.dueOdo)} ${distLabel(s)}` : null, st.dueDate ? `on ${st.dueDate}` : null].filter(Boolean);
      const how = st.first === 'dist' && st.estDate ? ' The date is an estimate from how much you drive.' : '';
      out.push({
        uid: `${v.id}-${r.id}`,
        date: st.dueOn < today ? today : st.dueOn,
        summary: `${r.name} due: ${v.name}`,
        description: `${r.name} for ${v.name} is due ${limits.join(' or ')}, whichever comes first.${how}${r.note ? `\n${r.note}` : ''}`,
      });
    }
  }
  return out;
}

export function buildICS(state, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dhingyTools//Vehicle Log//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Vehicle Log'];
  for (const e of calendarEvents(state, now)) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@vehicle-log.dhingytools`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${ymd(addDays(e.date, 1))}`,
      `SUMMARY:${icsText(e.summary)}`, `DESCRIPTION:${icsText(e.description)}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.summary)}`, 'TRIGGER:-P7D', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
