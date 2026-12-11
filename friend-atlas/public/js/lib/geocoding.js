// Request builders and response parsers for the two free geocoders used:
//   - U.S. Census Bureau geocoder: precise for US street addresses; no CORS,
//     so it is only called from the server.
//   - OpenStreetMap Nominatim: handles partial addresses (city only, ZIP only)
//     and allows browser calls. Usage policy: max 1 request/second, identify
//     your app. https://operations.osmfoundation.org/policies/nominatim/
import { normalizeStateCode } from './us.js';

export const CENSUS_URL = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';
export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org';

const s = (v) => (v == null ? '' : String(v).trim());

export function addressKey(a) {
  return [a.street, a.city, a.state, a.zip].map((v) => s(v).toLowerCase().replace(/\s+/g, ' ')).join('|');
}

export function hasAnyAddress(a) {
  return Boolean(s(a.street) || s(a.city) || s(a.zip));
}

export function censusUrl(a) {
  const line = [s(a.street), s(a.city), [s(a.state), s(a.zip)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const p = new URLSearchParams({ address: line, benchmark: 'Public_AR_Current', format: 'json' });
  return `${CENSUS_URL}?${p}`;
}

export function parseCensus(json) {
  const m = json?.result?.addressMatches?.[0];
  if (!m || !m.coordinates) return null;
  const c = m.addressComponents || {};
  return {
    lat: Number(m.coordinates.y),
    lng: Number(m.coordinates.x),
    label: m.matchedAddress || '',
    state: normalizeStateCode(c.state),
    city: c.city ? titleCase(c.city) : '',
    zip: c.zip || '',
    source: 'census',
  };
}

/** Structured search URL. Pass { includeStreet: false } for a city-level fallback. */
export function nominatimUrl(a, { base = NOMINATIM_URL, includeStreet = true, email = '' } = {}) {
  const p = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', limit: '1', countrycodes: 'us' });
  if (includeStreet && s(a.street)) p.set('street', s(a.street));
  if (s(a.city)) p.set('city', s(a.city));
  if (s(a.state)) p.set('state', s(a.state));
  if (s(a.zip)) p.set('postalcode', s(a.zip));
  if (email) p.set('email', email);
  return `${base.replace(/\/$/, '')}/search?${p}`;
}

export function parseNominatim(json) {
  const r = Array.isArray(json) ? json[0] : null;
  if (!r) return null;
  const ad = r.address || {};
  const iso = ad['ISO3166-2-lvl4'] || '';
  return {
    lat: Number(r.lat),
    lng: Number(r.lon),
    label: r.display_name || '',
    state: normalizeStateCode(iso.startsWith('US-') ? iso.slice(3) : ad.state),
    city: ad.city || ad.town || ad.village || ad.hamlet || '',
    zip: ad.postcode || '',
    source: 'nominatim',
  };
}

function titleCase(str) {
  return str.toLowerCase().replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}
