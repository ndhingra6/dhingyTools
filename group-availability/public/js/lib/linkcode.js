// Link mode, for when there's no server: the event travels inside the link
// itself, after the "#" (browsers never send that part to any website), and
// each friend sends their answer back as a reply link the organiser opens.
// Packing works the same way as Marketplace Pricer's sale page links.
import { validateEvent, validatePerson, LIMITS } from './event.js';

const toB64url = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
};
async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Packs any JSON value. "1." = compressed, "0." = plain (very old browsers). */
export async function pack(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream === 'function') {
    try { return `1.${toB64url(await pipe(bytes, new CompressionStream('deflate-raw')))}`; } catch { /* fall through */ }
  }
  return `0.${toB64url(bytes)}`;
}

/** Unpacks. Throws when the link is damaged, for example cut short when it was copied. */
export async function unpack(code) {
  const m = /^([01])\.([A-Za-z0-9_-]+)$/.exec(String(code || '').trim());
  if (!m) throw new Error("This link doesn't have an event in it.");
  let bytes = fromB64url(m[2]);
  if (m[1] === '1') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  if (bytes.length > 512 * 1024) throw new Error('This link is too long.');
  return JSON.parse(new TextDecoder().decode(bytes));
}

const ID_RE = /^[A-Za-z0-9_-]{6,32}$/;
const EVENT_FIELDS = ['title', 'host', 'note', 'place', 'kind', 'dates', 'start', 'end', 'step', 'tz', 'final', 'closed'];

/** The invite: the event and, so friends can see who's free, everyone's answers so far. */
export function inviteData(event, people = []) {
  const e = {};
  for (const k of EVENT_FIELDS) e[k] = event[k];
  return {
    v: 1, t: 'i', id: event.id, e,
    p: people.slice(0, LIMITS.maxPeople).map((p) => ({ n: p.name, a: p.avail, ...(p.rsvp ? { r: p.rsvp } : {}) })),
  };
}

/** Reads an invite back: { id, event, people }. */
export function readInvite(raw) {
  if (!raw || raw.t !== 'i' || !ID_RE.test(raw.id)) throw new Error("This link doesn't have an event in it.");
  const { value: event, errors } = validateEvent(raw.e);
  if (Object.keys(errors).length) throw new Error("The event in this link couldn't be read.");
  event.id = raw.id;
  const people = (Array.isArray(raw.p) ? raw.p : []).slice(0, LIMITS.maxPeople)
    .map((p) => validatePerson({ name: p?.n, avail: p?.a, rsvp: p?.r }, event).value)
    .filter((p) => p.name);
  return { id: raw.id, event, people };
}

/** A friend's answer, to send back to the organiser. */
export function replyData(eventId, person) {
  return {
    v: 1, t: 'r', id: eventId, n: person.name, a: person.avail,
    ...(person.note ? { m: person.note } : {}),
    ...(person.rsvp ? { r: person.rsvp } : {}),
    at: Date.now(),
  };
}

/** Reads a reply back against the organiser's copy of the event: { id, person, at }. */
export function readReply(raw, event) {
  if (!raw || raw.t !== 'r' || !ID_RE.test(raw.id)) throw new Error("This link doesn't have an answer in it.");
  if (event && raw.id !== event.id) throw new Error('This answer is for a different event.');
  const { value, errors } = event ? validatePerson({ name: raw.n, avail: raw.a, note: raw.m, rsvp: raw.r }, event) : { value: null, errors: {} };
  if (errors.name) throw new Error("This answer has no name in it, so it can't be added.");
  return { id: raw.id, person: value, at: Number.isFinite(raw.at) ? raw.at : Date.now() };
}

/** Builds a link to the app with `#key=code` after it. */
export function linkTo(base, key, code) {
  const url = new URL(base);
  url.search = '';
  url.hash = `${key}=${code}`;
  return url.href;
}
