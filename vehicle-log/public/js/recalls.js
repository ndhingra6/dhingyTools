// Safety recalls from the US government's NHTSA recall database, looked up
// by model year, make and model, and warranty status. Only the year, make and
// model are sent to NHTSA. parseRecalls and warrantyStatus have no DOM, so
// they are unit-tested.
import { daysBetween } from './calc.js';

export const RECALL_API = 'https://api.nhtsa.gov/recalls/recallsByVehicle';

/** The lookup key for a vehicle, or '' when year, make or model is missing. */
export const recallKey = v => (v.year && v.make && v.model ? `${v.year}|${v.make.trim().toLowerCase()}|${v.model.trim().toLowerCase()}` : '');

/** "05/06/2021" or "2021-05-06" → '2021-05-06'. */
function isoDate(s) {
  if (typeof s !== 'string') return '';
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : '';
}

/** "FUEL SYSTEM, GASOLINE:DELIVERY:FUEL PUMP" → "Fuel pump" (several parts: "Air bags, seat belts"). */
export function niceComponent(c) {
  const parts = String(c || '').split('|').map(p => p.split(':').pop().trim().toLowerCase()).filter(Boolean);
  const text = [...new Set(parts)].join(', ');
  return text ? text[0].toUpperCase() + text.slice(1) : '';
}

/** NHTSA's JSON → our recall items, newest first. */
export function parseRecalls(json) {
  const list = Array.isArray(json?.results) ? json.results : Array.isArray(json?.Results) ? json.Results : [];
  const seen = new Set();
  return list.map(r => ({
    id: String(r.NHTSACampaignNumber || '').trim(),
    date: isoDate(r.ReportReceivedDate),
    component: String(r.Component || '').trim(),
    summary: String(r.Summary || '').trim(),
    consequence: String(r.Consequence || r.Conequence || '').trim(),
    remedy: String(r.Remedy || '').trim(),
    parkIt: !!(r.parkIt || r.parkOutSide),
  })).filter(r => r.id && !seen.has(r.id) && seen.add(r.id))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Asks NHTSA for a vehicle's recalls. Throws a readable error. */
export async function fetchRecalls(v, fetchFn = globalThis.fetch) {
  const url = `${RECALL_API}?${new URLSearchParams({ make: v.make.trim(), model: v.model.trim(), modelYear: String(v.year) })}`;
  let res;
  try { res = await fetchFn(url, { headers: { Accept: 'application/json' } }); } catch { throw new Error('Couldn’t reach the NHTSA recall database. Check your connection and try again.'); }
  if (!res.ok) throw new Error(`The NHTSA recall database answered with an error (${res.status}). Try again later.`);
  return parseRecalls(await res.json());
}

/** NHTSA's own page, which can also check a VIN (it covers unrepaired recalls for that exact car). */
export const nhtsaPage = vin => (vin && vin.length === 17 ? `https://www.nhtsa.gov/recalls?vin=${encodeURIComponent(vin)}` : 'https://www.nhtsa.gov/recalls');

/**
 * A warranty's status: 'active' | 'ending' | 'expired' | 'unknown', with what's
 * left. Ends at the date or the distance, whichever comes first.
 */
export function warrantyStatus(w, { today, odometer, soonDist, soonDays }) {
  const daysLeft = w.untilDate ? daysBetween(today, w.untilDate) : null;
  const distLeft = w.untilDist != null ? w.untilDist - odometer : null;
  if (daysLeft == null && distLeft == null) return { state: 'unknown', daysLeft, distLeft };
  if ((daysLeft != null && daysLeft < 0) || (distLeft != null && distLeft <= 0)) return { state: 'expired', daysLeft, distLeft };
  if ((daysLeft != null && daysLeft <= Math.max(soonDays, 60)) || (distLeft != null && distLeft <= Math.max(soonDist, 1000))) return { state: 'ending', daysLeft, distLeft };
  return { state: 'active', daysLeft, distLeft };
}
