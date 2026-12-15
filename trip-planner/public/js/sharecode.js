// Sharing a trip with no server: the trip is packed into the link itself,
// after the "#". Browsers never send the part after "#" to the website, so
// the trip only travels in the link (the same way Marketplace Pricer's sale
// page works). Whoever opens it sees the trip and can save it to their own
// browser. Links to Friend Atlas entries are left out: friends' details
// never go in a link.
import { normalizeTrip } from './store.js';

/** What goes in the link: the trip, minus links to Friend Atlas. */
export function shareData(trip) {
  return { v: 1, trip: { ...trip, travellers: trip.travellers.map(t => ({ id: t.id, name: t.name })) } };
}

const toB64url = bytes => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = s => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, ch => ch.charCodeAt(0));
};
async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Packs a trip into the text after "#/import/". "1." = compressed, "0." = plain (older browsers). */
export async function encodeTrip(trip) {
  const bytes = new TextEncoder().encode(JSON.stringify(shareData(trip)));
  if (typeof CompressionStream === 'function') {
    try { return `1.${toB64url(await pipe(bytes, new CompressionStream('deflate-raw')))}`; } catch { /* fall through */ }
  }
  return `0.${toB64url(bytes)}`;
}

/** Reads it back, cleaned like any saved trip. Throws when the link is damaged (for example cut short). */
export async function decodeTrip(code) {
  const m = /^([01])\.([A-Za-z0-9_-]+)$/.exec(String(code || '').trim());
  if (!m) throw new Error('This link has no trip in it.');
  let bytes;
  try {
    bytes = fromB64url(m[2]);
    if (m[1] === '1') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    const raw = JSON.parse(new TextDecoder().decode(bytes));
    if (!raw || typeof raw.trip !== 'object') throw new Error('empty');
    return normalizeTrip(raw.trip);
  } catch {
    throw new Error('This link looks damaged or cut short. Ask for it to be sent again.');
  }
}
