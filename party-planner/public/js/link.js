// What guests see, and what they send back, packed small.
//
// With no server, the whole guest page travels inside the link, after the "#"
// (browsers never send that part to the website): guest.html#p=…  A guest
// picks what they'll bring and gets a reply link to send back to the host:
// index.html#reply=…  Opening it adds their RSVP and claims to the party.
//
// With the optional server (see server/ and config.js), the same two shapes
// are what's stored there: the host uploads publicParty(), guests upload a reply.
// No DOM here, so it is unit-tested directly. The server imports it too.
import { normalizeParty, normalizeGuest, KINDS, RSVP, str, int } from './store.js';

const clip = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const okId = v => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v) ? v : '');

/**
 * The party as guests see it: details, items, who's coming and who's bringing
 * what. Guests' private notes and the host's sharing keys are left out.
 */
export function publicParty(party, at = new Date().toISOString()) {
  const coming = new Set(party.guests.filter(g => g.rsvp !== 'no').map(g => g.id));
  return {
    v: 1, id: party.id, n: party.name, d: party.date, t: party.time, p: party.place, o: party.note, h: party.host, hn: party.hostCount, at,
    it: party.items.map(i => [i.id, i.name, i.kind, i.qty, i.per || 0, i.unit, i.note, i.hostBrings ? 1 : 0, i.addedBy]),
    g: party.guests.map(g => [g.id, g.name, g.rsvp, g.adults, g.kids, g.updatedAt]),
    cl: party.claims.filter(c => coming.has(c.guestId)).map(c => [c.itemId, c.guestId, c.qty]),
  };
}

/** Cleans what came from a link or the server, so a hand-edited one can't break the page. */
export function cleanPublic(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []).filter(Array.isArray);
  return {
    v: 1,
    id: okId(r.id),
    n: clip(r.n, 80), d: clip(r.d, 10), t: clip(r.t, 5), p: clip(r.p, 120), o: clip(r.o, 600), h: clip(r.h, 60),
    hn: int(r.hn, 0, 50, 1),
    at: typeof r.at === 'string' && !Number.isNaN(Date.parse(r.at)) ? new Date(r.at).toISOString() : '',
    it: arr(r.it, 150).map(x => [okId(x[0]), clip(x[1], 80), KINDS[x[2]] ? x[2] : 'dish', int(x[3], 1, 999, 1), int(x[4], 0, 100, 0), clip(x[5], 20), clip(x[6], 200), x[7] ? 1 : 0, okId(x[8])]).filter(x => x[0]),
    g: arr(r.g, 300).map(x => [okId(x[0]), clip(x[1], 60), RSVP[x[2]] ? x[2] : 'yes', int(x[3], 0, 50, 1), int(x[4], 0, 50, 0), clip(x[5], 40)]).filter(x => x[0]),
    cl: arr(r.cl, 1000).map(x => [okId(x[0]), okId(x[1]), int(x[2], 1, 999, 1)]).filter(x => x[0] && x[1]),
  };
}

/** Turns the guest view back into a party, so the planner's own sums work on it. */
export function fromPublic(pub) {
  const p = cleanPublic(pub);
  return normalizeParty({
    id: p.id, name: p.n, date: p.d, time: p.t, place: p.p, note: p.o, host: p.h, hostCount: p.hn,
    items: p.it.map(([id, name, kind, qty, per, unit, note, hb, addedBy]) => ({ id, name, kind, qty, per: per || null, unit, note, hostBrings: !!hb, addedBy })),
    guests: p.g.map(([id, name, rsvp, adults, kids, updatedAt]) => ({ id, name, rsvp, adults, kids, updatedAt: updatedAt || '1970-01-01T00:00:00.000Z', source: 'link' })),
    claims: p.cl.map(([itemId, guestId, qty]) => ({ itemId, guestId, qty })),
  });
}

/**
 * A guest's answer: RSVP, how many people, what they'll bring ([itemId, qty])
 * and anything extra they'll bring that wasn't on the list ([name, kind]).
 */
export function makeReply({ partyId, guestId, name, rsvp, adults, kids, note, claims = [], extras = [] }, at = new Date().toISOString()) {
  return {
    v: 1, p: partyId, g: guestId, n: str(name, 60), r: RSVP[rsvp] ? rsvp : 'yes', a: int(adults, 0, 50, 1), k: int(kids, 0, 50, 0), o: clip(note, 300),
    c: claims.filter(c => c.qty > 0).map(c => [c.itemId, int(c.qty, 1, 999, 1)]),
    x: extras.map(x => [str(x.name, 80), KINDS[x.kind] ? x.kind : 'dish']).filter(x => x[0]).slice(0, 10),
    t: at,
  };
}

/** Cleans a reply and turns it into the shape store.applyReply() takes. Null when it isn't a reply. */
export function readReply(raw, source = 'link') {
  if (!raw || typeof raw !== 'object' || !okId(raw.p) || !okId(raw.g)) return null;
  const g = normalizeGuest({ id: raw.g, name: raw.n, rsvp: raw.r, adults: raw.a, kids: raw.k, note: raw.o });
  return {
    partyId: raw.p, guestId: raw.g, name: g.name, rsvp: g.rsvp, adults: g.adults, kids: g.kids, note: g.note, source,
    claims: (Array.isArray(raw.c) ? raw.c : []).slice(0, 150).filter(Array.isArray).map(c => ({ itemId: okId(c[0]), qty: int(c[1], 1, 999, 1) })).filter(c => c.itemId),
    extras: (Array.isArray(raw.x) ? raw.x : []).slice(0, 10).filter(Array.isArray).map(x => ({ name: str(x[0], 80), kind: KINDS[x[1]] ? x[1] : 'dish' })).filter(x => x.name),
    at: typeof raw.t === 'string' && !Number.isNaN(Date.parse(raw.t)) ? new Date(raw.t).toISOString() : '',
  };
}

// ---------- Packing data into a link ----------

const toB64url = bytes => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/** JSON packed into link-safe text. "1." = compressed, "0." = plain (older browsers). */
export async function pack(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream === 'function') {
    try { return `1.${toB64url(await pipe(bytes, new CompressionStream('deflate-raw')))}`; } catch { /* fall through */ }
  }
  return `0.${toB64url(bytes)}`;
}
/** Reads it back. Throws when the text is damaged (for example a link cut short). */
export async function unpack(code) {
  const m = /^([01])\.([A-Za-z0-9_-]+)$/.exec(String(code || '').trim());
  if (!m) throw new Error('This link isn’t complete.');
  let bytes = fromB64url(m[2]);
  if (m[1] === '1') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  if (bytes.length > 500000) throw new Error('This link is too big.');
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** The guest link: guest.html#p=… (no server) or guest.html#s=… (party on the server). */
export async function guestLink(party, base = globalThis.location?.href) {
  const url = new URL('guest.html', base);
  url.hash = party.share.serverId ? `s=${party.share.serverId}` : `p=${await pack(publicParty(party))}`;
  return url.href;
}
/** The reply link a guest sends back, which opens the host's planner. */
export async function replyLink(reply, base = globalThis.location?.href) {
  const url = new URL('index.html', base);
  url.hash = `reply=${await pack(reply)}`;
  return url.href;
}

/** Finds a reply in a pasted link, a pasted message with the link in it, or the bare code. */
export async function readReplyText(textIn) {
  const t = String(textIn || '');
  const m = /reply=([01]\.[A-Za-z0-9_-]+)/.exec(t) || /^\s*([01]\.[A-Za-z0-9_-]+)\s*$/.exec(t);
  if (!m) return null;
  return readReply(await unpack(m[1]));
}
