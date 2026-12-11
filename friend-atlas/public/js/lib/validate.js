// Friend record validation, shared by the browser (local mode) and the server.
import { normalizeStateCode } from './us.js';

export const LIMITS = {
  name: 120,
  occupation: 120,
  university: 160,
  phone: 40,
  street: 200,
  city: 100,
  zip: 10,
  notes: 5000,
};

const TEXT_FIELDS = ['name', 'occupation', 'university', 'phone', 'street', 'city', 'zip', 'notes'];
const LOCATION_SOURCES = new Set(['geocoded', 'manual']);

const clean = (v) => (v == null ? '' : String(v)).replace(/\r\n/g, '\n').trim();

/**
 * Returns { value, errors }. `value` holds only known fields, trimmed and
 * normalised. `errors` maps field name to a message; empty when valid.
 */
export function validateFriend(input) {
  const errors = {};
  const value = {};
  const src = input && typeof input === 'object' ? input : {};

  for (const field of TEXT_FIELDS) {
    value[field] = clean(src[field]);
    if (value[field].length > LIMITS[field]) errors[field] = `Must be ${LIMITS[field]} characters or fewer`;
  }
  // Collapse whitespace in single-line fields.
  for (const field of TEXT_FIELDS) if (field !== 'notes') value[field] = value[field].replace(/\s+/g, ' ');

  if (!value.name) errors.name = 'Name is required';

  const rawState = clean(src.state);
  value.state = normalizeStateCode(rawState);
  if (rawState && !value.state) errors.state = 'Unknown state';

  if (value.zip && !/^\d{5}(-\d{4})?$/.test(value.zip)) errors.zip = 'Use a 5-digit ZIP code';

  const hasLat = src.lat !== null && src.lat !== undefined && src.lat !== '';
  const hasLng = src.lng !== null && src.lng !== undefined && src.lng !== '';
  if (hasLat || hasLng) {
    const lat = Number(src.lat);
    const lng = Number(src.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -200 || lng > 180) {
      errors.location = 'Invalid coordinates';
    }
    value.lat = Math.round(lat * 1e6) / 1e6;
    value.lng = Math.round(lng * 1e6) / 1e6;
    value.locationSource = LOCATION_SOURCES.has(src.locationSource) ? src.locationSource : 'manual';
  } else {
    value.lat = null;
    value.lng = null;
    value.locationSource = null;
  }

  return { value, errors };
}

export function formatAddress(f, { multiline = false } = {}) {
  const line2 = [f.city, [f.state, f.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const parts = [f.street, line2].filter(Boolean);
  return parts.join(multiline ? '\n' : ', ');
}
