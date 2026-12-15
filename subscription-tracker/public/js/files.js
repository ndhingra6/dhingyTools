// Files to download: calendar reminders (.ics) and a spreadsheet (.csv).
// Pure string builders, unit-tested.
import { addDays, parse } from './dates.js';
import { phase, nextCharge, monthlyCost, yearlyCost, cycleLabel, myShare } from './billing.js';
import { CATEGORIES, STATUS_LABEL } from './store.js';
import { money } from './money.js';

// ---------- iCalendar ----------

const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDate = iso => iso.replace(/-/g, '');
const stamp = now => now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Folds a content line at 75 bytes (RFC 5545), without splitting a character. */
export function foldLine(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length ? 74 : 75; // continuation lines start with a space
    if (bytes + n > limit) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

function calendar(events, now) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dhingyTools//Subscription Tracker//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const e of events) lines.push(...event(e, now));
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

function event({ uid, date, title, description, url, rrule, alarms = [] }, now) {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${icsDate(date)}`,
    `DTEND;VALUE=DATE:${icsDate(addDays(date, 1))}`,
    `SUMMARY:${icsText(title)}`,
  ];
  if (rrule) lines.push(`RRULE:${rrule}`);
  if (description) lines.push(`DESCRIPTION:${icsText(description)}`);
  if (url) lines.push(`URL:${url}`);
  lines.push('TRANSP:TRANSPARENT');
  for (const a of alarms) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, `TRIGGER:${a}`, 'END:VALARM');
  lines.push('END:VEVENT');
  return lines;
}

/**
 * The repeat rule for a subscription's charges. Months and years count from
 * the anchor's day, falling back to the month's last day when it is short
 * (BYMONTHDAY with BYSETPOS=-1), so the calendar matches the app.
 */
export function rruleFor({ anchor, every, unit }) {
  const freq = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[unit];
  let rule = `FREQ=${freq}`;
  if (every > 1) rule += `;INTERVAL=${every}`;
  const { m, d } = parse(anchor);
  const lastDays = from => Array.from({ length: d - from + 1 }, (_, i) => from + i).join(',');
  if (unit === 'month' && d > 28) rule += `;BYMONTHDAY=${lastDays(28)};BYSETPOS=-1`;
  if (unit === 'year' && m === 2 && d === 29) rule += ';BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1';
  return rule;
}

const price = (s, currency) => `${money(s.amount, currency)} ${cycleLabel(s.every, s.unit).toLowerCase()}${s.share ? ` (your share ${money(myShare(s), currency)})` : ''}`;
const methodName = (s, methods = []) => methods.find(m => m.id === s.methodId)?.name || '';

/**
 * A reminder to cancel before a free trial ends: an all-day event the day
 * before it ends (or today, if that's sooner), with alerts at 9am the day
 * before that and 9am on the day.
 */
export function trialReminderEvent(s, { currency, today, methods }) {
  const paidWith = methodName(s, methods);
  const day = addDays(s.trialEnd, -1) < today ? today : addDays(s.trialEnd, -1);
  return {
    uid: `trial-${s.id}@subscription-tracker`,
    date: day,
    title: `Cancel ${s.name} before the free trial ends`,
    description: `The free trial ends on ${s.trialEnd}. If you keep it, it costs ${price(s, currency)}.${s.url ? `\nManage or cancel: ${s.url}` : ''}${paidWith ? `\nPaid with: ${paidWith}` : ''}`,
    url: s.url,
    alarms: ['-PT15H', 'PT9H'],
  };
}

export function trialReminderICS(s, { currency, today, methods, now = new Date() }) {
  return calendar([trialReminderEvent(s, { currency, today, methods })], now);
}

/**
 * Every subscription that is charging or in a free trial, as repeating
 * all-day events on its payment dates, plus a cancel reminder per trial.
 */
export function renewalsICS(subs, { currency, today, methods, now = new Date() }) {
  const events = [];
  for (const s of subs) {
    const p = phase(s, today);
    if (p === 'paused' || p === 'cancelled') continue;
    const paidWith = methodName(s, methods);
    events.push({
      uid: `renew-${s.id}@subscription-tracker`,
      date: s.anchor,
      title: `${s.name} · ${money(s.amount, currency)}`,
      description: `${s.name} renews: ${price(s, currency)}.${paidWith ? `\nPaid with: ${paidWith}` : ''}${s.url ? `\nManage: ${s.url}` : ''}`,
      url: s.url,
      rrule: rruleFor(s),
      alarms: ['-PT15H'],
    });
    if (p === 'trial') events.push(trialReminderEvent(s, { currency, today, methods }));
  }
  return calendar(events, now);
}

// ---------- CSV ----------

/** Quotes a cell, and defuses text a spreadsheet would run as a formula. */
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(subs, { currency, today, methods = [] }) {
  const head = ['Name', 'Status', 'Category', 'Price', 'Your share', 'Shared between', 'Currency', 'Billing', 'Per month (you)', 'Per year (you)',
    'Next payment', 'Trial ends', 'Cancelled on', 'Paid with', 'Price changes', 'Link', 'Notes'];
  const rows = subs.map(s => [
    s.name, STATUS_LABEL[s.status], CATEGORIES[s.category], s.amount.toFixed(2), myShare(s).toFixed(2), s.share ? s.share.people : '',
    currency, cycleLabel(s.every, s.unit), monthlyCost(s).toFixed(2), yearlyCost(s).toFixed(2),
    nextCharge(s, today) || '', s.trialEnd, s.cancelledOn, methodName(s, methods),
    s.priceChanges.map(c => `${c.date}: ${c.from.toFixed(2)} to ${c.to.toFixed(2)}`).join('; '), s.url, s.notes,
  ]);
  return [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
