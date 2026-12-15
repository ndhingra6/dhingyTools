// One calendar file for every tool. Each tool already makes its own .ics
// file; this asks each one for it (using that tool's own code and settings,
// so reminders and repeats are exactly the same) and puts all their events
// into one file. No DOM here, so it is unit-tested.
import { normalizeState as normalizeGifts } from '../../gift-planner/public/js/store.js';
import { buildICS as giftICS } from '../../gift-planner/public/js/calendar.js';
import { normalizeState as normalizeSubs } from '../../subscription-tracker/public/js/store.js';
import { renewalsICS } from '../../subscription-tracker/public/js/files.js';
import { normalizeState as normalizeHome } from '../../home-maintenance/public/js/store.js';
import { buildICS as homeICS } from '../../home-maintenance/public/js/ics.js';
import { normalizeState as normalizeCars } from '../../vehicle-log/public/js/store.js';
import { buildICS as carICS } from '../../vehicle-log/public/js/files.js';
import { normalizeState as normalizeExpiry } from '../../expiry-tracker/public/js/store.js';
import { buildICS as expiryICS } from '../../expiry-tracker/public/js/ics.js';
import { todayISO } from './upnext.js';

export const SOURCES = [
  {
    id: 'gift-planner', name: 'Gift Planner', key: 'gift-planner:v1', normalize: normalizeGifts,
    what: 'Occasions, birthdays and order-by dates',
    ics: (s, now) => giftICS(s, now),
  },
  {
    id: 'subscription-tracker', name: 'Subscription Tracker', key: 'subscription-tracker:v1', normalize: raw => normalizeSubs(raw),
    what: 'Renewals and free trials ending',
    ics: (s, now) => renewalsICS(s.subs, { currency: s.settings.currency, today: todayISO(now), methods: s.methods, now }),
  },
  {
    id: 'home-maint', name: 'Home Maintenance Calendar', key: 'home-maint:v1', normalize: normalizeHome,
    what: 'Every home job, repeating, and warranties ending',
    ics: (s, now) => homeICS(s, now),
  },
  {
    id: 'vehicle-log', name: 'Vehicle Log', key: 'vehicle-log:v1', normalize: normalizeCars,
    what: 'Car services and registration due',
    ics: (s, now) => carICS(s, now),
  },
  {
    id: 'expiry-tracker', name: 'Document & ID Expiry Tracker', key: 'expiry-tracker:v1', normalize: normalizeExpiry,
    what: 'Expiry dates and when to start renewing',
    ics: (s, now) => expiryICS(s, now),
  },
];

/** The VEVENT blocks in an .ics file, each as its lines (folded lines kept as they are). */
export function eventBlocks(text) {
  const blocks = [];
  let cur = null;
  for (const line of String(text).split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') cur = [];
    if (cur) cur.push(line);
    if (line === 'END:VEVENT' && cur) { blocks.push(cur); cur = null; }
  }
  return blocks;
}

/** Each tool with saved data: { source, events } (events: VEVENT blocks). */
export function calendarSources(storage = globalThis.localStorage, now = new Date()) {
  const out = [];
  for (const src of SOURCES) {
    let data = null;
    try { const text = storage?.getItem(src.key); data = text ? src.normalize(JSON.parse(text)) : null; } catch { data = null; }
    if (!data) continue;
    let events = [];
    try { events = eventBlocks(src.ics(data, now)); } catch { events = []; }
    out.push({ source: src, events });
  }
  return out;
}

/** One .ics file with the events of the chosen tools (ids), CRLF line endings. */
export function combinedICS(sources, ids) {
  const chosen = new Set(ids);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dhingyTools//All my tools//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:dhingyTools'];
  for (const { source, events } of sources) {
    if (!chosen.has(source.id)) continue;
    for (const block of events) lines.push(...block);
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
