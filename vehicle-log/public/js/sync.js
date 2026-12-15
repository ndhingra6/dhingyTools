// Sharing between family phones without a server. Each browser keeps its
// own copy; a share link or a sync file carries vehicles and their log to
// another browser, which merges them in: new things are added, the newer
// version of anything changed on both sides wins, and deletions travel too
// (so a deleted fill-up doesn't come back). Send one back the other way and
// both phones match. No DOM here, so it is unit-tested.
import { convertUnits } from './store.js';

const later = (a, b) => (a || '') > (b || '');

/**
 * Merges `incoming` into `local` (both normalized states). Settings stay
 * local; incoming distances and volumes are converted to the local units.
 * Returns { state, changes: { vehicles, entries, removed } }.
 */
export function mergeStates(local, incoming) {
  const inc = structuredClone(incoming);
  inc.settings = { ...inc.settings };
  convertUnits(inc, { distanceUnit: local.settings.distanceUnit, volumeUnit: local.settings.volumeUnit });

  const deleted = { ...local.deleted };
  for (const [id, at] of Object.entries(inc.deleted || {})) if (later(at, deleted[id])) deleted[id] = at;

  const changes = { vehicles: 0, entries: 0, removed: 0 };
  const mergeList = (mine, theirs, key) => {
    const byId = new Map(mine.map(x => [x.id, x]));
    const order = mine.map(x => x.id);
    for (const t of theirs) {
      const m = byId.get(t.id);
      if (!m) { byId.set(t.id, t); order.push(t.id); changes[key]++; } else if (later(t.updatedAt, m.updatedAt)) { byId.set(t.id, t); changes[key]++; }
    }
    // A deletion wins over anything not edited after it.
    const out = [];
    for (const id of order) {
      const x = byId.get(id);
      if (deleted[id] && !later(x.updatedAt, deleted[id])) { if (mine.some(m => m.id === id)) changes.removed++; continue; }
      out.push(x);
    }
    return out;
  };
  const vehicles = mergeList(local.vehicles, inc.vehicles, 'vehicles');
  const ids = new Set(vehicles.map(v => v.id));
  const entries = mergeList(local.entries, inc.entries, 'entries').filter(e => ids.has(e.vehicleId));
  // Something edited after it was deleted is back, so its deletion no longer counts.
  for (const x of [...vehicles, ...entries]) delete deleted[x.id];
  return { state: { ...local, vehicles, entries, deleted }, changes };
}

/** What a share link or sync file holds: the chosen vehicles (all by default) and their log. */
export function sharePayload(state, vehicleIds = null) {
  const pick = vehicleIds ? new Set(vehicleIds) : null;
  const vehicles = state.vehicles.filter(v => !pick || pick.has(v.id));
  const ids = new Set(vehicles.map(v => v.id));
  return {
    app: 'vehicle-log', kind: 'share', version: 1,
    vehicles,
    entries: state.entries.filter(e => ids.has(e.vehicleId)),
    deleted: state.deleted,
    settings: { distanceUnit: state.settings.distanceUnit, volumeUnit: state.settings.volumeUnit },
  };
}

// ---------- Share links: compressed JSON in the part after # ----------
// The part after # never leaves the browser when the link is opened, so the
// log isn't sent to any server (GitHub Pages included).

const b64url = bytes => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = s => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};
async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** Payload → the text for a link (deflated, base64url). */
export async function encodeShare(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return b64url(await pipe(bytes, new CompressionStream('deflate-raw')));
}

/** The text from a link → payload. Throws on a damaged link. */
export async function decodeShare(text) {
  const bytes = await pipe(unb64url(text.trim()), new DecompressionStream('deflate-raw'));
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (!data || data.app !== 'vehicle-log' || !Array.isArray(data.vehicles)) throw new Error('This link isn’t from Vehicle Log.');
  return data;
}
