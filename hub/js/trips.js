// Trip Planner trips in "Coming up", with a check of the travellers' passports
// and IDs from the Document & ID Expiry Tracker. Both tools save in this
// browser, so the home page can read them side by side; it only reads.
// Only labels, names and dates are used (the tracker keeps no ID numbers).
// No DOM here, so it is unit-tested.
import { nameOf } from '../../expiry-tracker/public/js/store.js';
import { kindOf } from '../../expiry-tracker/public/js/kinds.js';

/** How far ahead a trip's ID check looks, in days. Passports take weeks to renew. */
export const ID_LOOKAHEAD = 180;
/** Many countries want a passport valid for 6 months after you leave. */
export const PASSPORT_MONTHS = 6;

const pad = n => String(n).padStart(2, '0');
const utc = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const addDays = (iso, n) => new Date(utc(iso) + n * 864e5).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
function addMonths(iso, n) {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, d = +iso.slice(8, 10);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const x = new Date(Date.UTC(y, m, Math.min(d, last)));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}
const short = iso => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(utc(iso));

const US_STATES = new Set(('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR VI GU').split(' '));

/** True when the destination reads as somewhere in the US ("Austin, TX", "..., United States"). */
export function isDomestic(destination) {
  const label = destination?.label || '';
  if (/\b(united states|usa|u\.s\.a?\.?)\s*$/i.test(label)) return true;
  const last = label.split(',').pop().trim();
  return US_STATES.has(last.toUpperCase()) && last.length === 2;
}

const SELF = new Set(['me', 'myself', 'i', 'self']);
const norm = s => String(s || '').trim().toLowerCase();

/**
 * Does this document belong to someone on the trip? A document with no name on
 * it counts as yours, so it goes with a traveller called "Me". A named one goes
 * with the traveller of that name (full name or first name).
 */
export function belongsTo(item, travellers) {
  const who = norm(item.person);
  return travellers.some(t => {
    const name = norm(t.name);
    if (!who) return SELF.has(name);
    return name === who || name.split(/\s+/)[0] === who.split(/\s+/)[0];
  });
}

/**
 * The trip's ID problems: [{ item, expires, why }] where why is 'expired',
 * 'during' (runs out before the trip ends) or 'passport' (under 6 months left
 * after a trip abroad).
 */
export function idProblems(trip, expiry, today) {
  if (!trip.start || !expiry?.items) return [];
  const end = trip.end || trip.start;
  // No destination yet: skip the passport check rather than guess.
  const abroad = !!trip.destination?.label && !isDomestic(trip.destination);
  const out = [];
  for (const item of expiry.items) {
    if (item.archived || !item.expires || kindOf(item.kind).group !== 'id') continue;
    if (item.kind === 'passport' && !abroad) continue;
    if (!belongsTo(item, trip.travellers || [])) continue;
    if (item.expires < today) out.push({ item, why: 'expired' });
    else if (item.expires <= end) out.push({ item, why: 'during' });
    else if (item.kind === 'passport' && item.expires < addMonths(end, PASSPORT_MONTHS)) out.push({ item, why: 'passport' });
  }
  return out.sort((a, b) => a.item.expires.localeCompare(b.item.expires));
}

const WHY = {
  expired: (i, trip) => `${nameOf(i)} expired ${short(i.expires)}, before ${trip.name}`,
  during: (i, trip) => `${nameOf(i)} expires ${short(i.expires)}, during ${trip.name}`,
  passport: (i, trip) => `${nameOf(i)} expires ${short(i.expires)}, under ${PASSPORT_MONTHS} months after ${trip.name}`,
};

/**
 * Coming-up rows for Trip Planner: trips starting within `window` days, a trip
 * you're on today, and an ID warning for any trip in the next ID_LOOKAHEAD days.
 * [{ date, level?, title, detail, url }]
 */
export function tripItems(state, expiry, today, window = 7) {
  const out = [];
  const startBy = addDays(today, window);
  const checkBy = addDays(today, ID_LOOKAHEAD);
  for (const trip of state.trips) {
    if (!trip.start) continue;
    const end = trip.end || trip.start;
    if (end < today) continue;
    const url = `trip-planner/public/#/trip/${encodeURIComponent(trip.id)}`;
    const where = trip.destination?.label || '';
    if (trip.start <= today) {
      out.push({ date: today, level: 'today', title: `On ${trip.name}`, detail: end > today ? `Back ${short(end)}` : 'Last day', url });
    } else if (trip.start <= startBy) {
      const nights = trip.end ? daysBetween(trip.start, trip.end) : 0;
      const detail = [where, nights ? `${nights} night${nights === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
      out.push({ date: trip.start, title: `${trip.name} starts`, detail, url });
    }
    if (trip.start > checkBy) continue;
    for (const p of idProblems(trip, expiry, today)) {
      const renew = p.item.renewing ? 'Renewal sent, check it arrives in time' : 'Renew it before you go';
      // Already expired: late (it badges the tile). Otherwise dated to the trip.
      const expired = p.why === 'expired';
      out.push({ date: expired ? p.item.expires : trip.start, level: expired ? 'late' : 'soon', title: WHY[p.why](p.item, trip), detail: renew, url });
    }
  }
  return out;
}
