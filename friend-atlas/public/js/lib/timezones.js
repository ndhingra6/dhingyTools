// US time zone groups and live time/offset helpers. Offsets are computed for
// the current date from the browser's time zone database, so daylight saving
// time (and Arizona/Hawaii not observing it) is always right.

export const ZONES = [
  { id: 'atlantic', name: 'Atlantic', tz: 'America/Puerto_Rico', note: 'Puerto Rico · no daylight saving', label: [18.1, -66.4] },
  { id: 'eastern', name: 'Eastern', tz: 'America/New_York', label: [38.6, -80.6] },
  { id: 'central', name: 'Central', tz: 'America/Chicago', label: [38.4, -98.4] },
  { id: 'mountain', name: 'Mountain', tz: 'America/Denver', label: [44.2, -108.0] },
  { id: 'arizona', name: 'Arizona', tz: 'America/Phoenix', note: 'Mountain Standard Time · no daylight saving', label: [32.6, -110.9] },
  { id: 'pacific', name: 'Pacific', tz: 'America/Los_Angeles', label: [39.2, -117.2] },
  { id: 'alaska', name: 'Alaska', tz: 'America/Anchorage', label: [64.2, -151.5] },
  { id: 'aleutian', name: 'Aleutian', tz: 'America/Adak', note: 'Hawaii–Aleutian Time with daylight saving', label: [52.6, -176.0] },
  { id: 'hawaii', name: 'Hawaii', tz: 'Pacific/Honolulu', note: 'Hawaii–Aleutian Standard Time · no daylight saving', label: [19.4, -158.6] },
];

export const zoneById = (id) => ZONES.find((z) => z.id === id) || null;

// IANA zones inside the US, grouped by the clock time people actually keep.
export const ZONE_OF_TZID = {
  'America/New_York': 'eastern',
  'America/Detroit': 'eastern',
  'America/Kentucky/Louisville': 'eastern',
  'America/Kentucky/Monticello': 'eastern',
  'America/Indiana/Indianapolis': 'eastern',
  'America/Indiana/Vincennes': 'eastern',
  'America/Indiana/Winamac': 'eastern',
  'America/Indiana/Marengo': 'eastern',
  'America/Indiana/Petersburg': 'eastern',
  'America/Indiana/Vevay': 'eastern',
  'America/Chicago': 'central',
  'America/Indiana/Tell_City': 'central',
  'America/Indiana/Knox': 'central',
  'America/Menominee': 'central',
  'America/North_Dakota/Center': 'central',
  'America/North_Dakota/New_Salem': 'central',
  'America/North_Dakota/Beulah': 'central',
  'America/Denver': 'mountain',
  'America/Boise': 'mountain',
  'America/Phoenix': 'arizona',
  'America/Los_Angeles': 'pacific',
  'America/Anchorage': 'alaska',
  'America/Juneau': 'alaska',
  'America/Sitka': 'alaska',
  'America/Metlakatla': 'alaska',
  'America/Yakutat': 'alaska',
  'America/Nome': 'alaska',
  'America/Adak': 'aleutian',
  'Pacific/Honolulu': 'hawaii',
  'America/Puerto_Rico': 'atlantic',
};

// Neighbouring zones whose shared border is drawn on the map.
export const BOUNDARY_PAIRS = [
  ['eastern', 'central'],
  ['central', 'mountain'],
  ['mountain', 'pacific'],
  ['mountain', 'arizona'],
  ['arizona', 'pacific'],
  ['alaska', 'aleutian'],
];

/** Minutes east of UTC for an IANA zone at a moment, e.g. -300 for New York in winter. */
export function utcOffsetMinutes(timeZone, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

export function formatUtcOffset(minutes) {
  const sign = minutes < 0 ? '−' : '+';
  const m = Math.abs(minutes);
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `UTC${sign}${hh}${mm ? `:${String(mm).padStart(2, '0')}` : ''}`;
}

export function formatClock(timeZone, date = new Date()) {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(date);
}

/** "same time", "1 hr ahead", "2 hr 30 min behind" for zone offset vs reference offset. */
export function describeDifference(minutes) {
  if (minutes === 0) return 'same time';
  const m = Math.abs(minutes);
  const h = Math.floor(m / 60);
  const rest = m % 60;
  const amount = [h ? `${h} hr` : '', rest ? `${rest} min` : ''].filter(Boolean).join(' ');
  return `${amount} ${minutes > 0 ? 'ahead' : 'behind'}`;
}

/** Absolute difference between two zones, e.g. "1 hr" or "same time". */
export function gapLabel(tzA, tzB, date = new Date()) {
  const d = Math.abs(utcOffsetMinutes(tzA, date) - utcOffsetMinutes(tzB, date));
  if (!d) return 'same time';
  const h = Math.floor(d / 60);
  const m = d % 60;
  return [h ? `${h} hr` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

/** The browser's own IANA time zone, e.g. "America/Chicago". */
export function localTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
