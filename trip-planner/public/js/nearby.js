// "Who's near where we're going", from Friend Atlas. Friend Atlas saves its
// friends in this same browser (same site), each with lat/lng once geocoded,
// so Trip Planner reads that list and Friend Atlas's own distance code, and
// never keeps a copy of friends' addresses. The destination search uses
// Friend Atlas's US city list, plus OpenStreetMap for places outside it.
// No DOM, so unit-tested.
import { distanceMiles, hasLocation } from '../../../friend-atlas/public/js/lib/geo.js';

export const FRIEND_ATLAS_KEY = 'friend-atlas:friends:v1';
export const FRIEND_ATLAS_URL = '../../friend-atlas/public/';
export const CITIES_URL = '../../friend-atlas/public/data/us-cities.json';
export const RADIUS_OPTIONS = [10, 25, 50, 100, 250];
export const DEFAULT_RADIUS = 50;

/** Friend Atlas's friends saved in this browser ([] if none or unreadable). */
export function readFriends(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(FRIEND_ATLAS_KEY) || '[]');
    return Array.isArray(list) ? list.filter(f => f && typeof f.name === 'string') : [];
  } catch {
    return [];
  }
}

/** Friends within `radius` miles of the destination, nearest first: [{ friend, miles }]. */
export function friendsNear(friends, dest, radius = DEFAULT_RADIUS) {
  if (!hasLocation(dest)) return [];
  return friends
    .filter(hasLocation)
    .map(friend => ({ friend, miles: distanceMiles(dest, friend) }))
    .filter(x => x.miles <= radius)
    .sort((a, b) => a.miles - b.miles);
}

/** The nearest friend with a location, wherever they are, or null. */
export function nearestFriend(friends, dest) {
  if (!hasLocation(dest)) return null;
  let best = null;
  for (const friend of friends) {
    if (!hasLocation(friend)) continue;
    const miles = distanceMiles(dest, friend);
    if (!best || miles < best.miles) best = { friend, miles };
  }
  return best;
}

/** "Austin, TX" */
export const friendPlace = f => [f.city, f.state].filter(Boolean).join(', ');

/** "12 mi" / "0.4 mi" */
export const milesLabel = m => (m < 1 ? `${m.toFixed(1)} mi` : `${Math.round(m).toLocaleString()} mi`);

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Matches in Friend Atlas's US city list ({ name, state, lat, lng, pop }),
 * biggest cities first. "port" finds Portland OR and ME; "portland, me" or
 * "portland me" finds the one in Maine.
 */
export function searchCities(cities, query, limit = 8) {
  const q = norm(query);
  if (q.length < 2) return [];
  const m = /^(.*?)[ ,]+([a-z]{2})$/.exec(String(query).trim().toLowerCase());
  const st = m ? m[2].toUpperCase() : '';
  const name = m ? norm(m[1]) : q;
  const hits = [];
  for (const c of cities) {
    const n = norm(c.name);
    const okName = n.startsWith(name) || (name.length >= 3 && n.includes(` ${name}`));
    if (st ? okName && c.state === st : n.startsWith(q) || okName) hits.push(c);
  }
  hits.sort((a, b) => (norm(b.name) === name) - (norm(a.name) === name) || (b.pop || 0) - (a.pop || 0));
  return hits.slice(0, limit).map(c => ({ label: `${c.name}, ${c.state}`, lat: c.lat, lng: c.lng }));
}

/** OpenStreetMap search for any place in the world (one request, used on a button press). */
export function placeSearchUrl(query) {
  const p = new URLSearchParams({ q: String(query).trim(), format: 'jsonv2', limit: '5', addressdetails: '0' });
  return `https://nominatim.openstreetmap.org/search?${p}`;
}

/** Shortens OpenStreetMap's long names ("Lisbon, Lisboa, Portugal"). */
export function parsePlaces(json) {
  if (!Array.isArray(json)) return [];
  return json.map(r => {
    const parts = String(r.display_name || '').split(',').map(s => s.trim()).filter(Boolean);
    const label = parts.length > 2 ? `${parts[0]}, ${parts[parts.length - 1]}` : parts.join(', ');
    return { label: label.slice(0, 120), lat: Number(r.lat), lng: Number(r.lon) };
  }).filter(p => p.label && Number.isFinite(p.lat) && Number.isFinite(p.lng));
}
