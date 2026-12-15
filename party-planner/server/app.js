// The optional Party Planner server: a tiny JSON API so guests' answers reach
// the host without sending a reply link, and every guest sees what the others
// are bringing. Plain node:http, no dependencies.
//
//   POST   /api/parties                         { party, hostKey }   -> { id }
//   GET    /api/parties/:id                     what guests see: { party, replies } (notes only with the host key)
//   PUT    /api/parties/:id                     host key; { party }
//   DELETE /api/parties/:id                     host key
//   PUT    /api/parties/:id/replies/:guestId    { reply, editKey } (the first answer sets the edit key)
//   DELETE /api/parties/:id/replies/:guestId    host key
//   GET    /api/health
//
// There are no accounts. A party's id is random and only reachable by its
// link; the host proves it's theirs with a random key that only the host's
// browser has (the server keeps a SHA-256 of it). Parties are deleted 30 days
// after their date (180 days after the last change when they have none).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cleanPublic, readReply, makeReply } from '../public/js/link.js';

const MAX_BODY = 256 * 1024;
const MAX_REPLIES = 300;
const DAY = 86400000;
const KEY_RE = /^[A-Za-z0-9_-]{16,100}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

export const sha256 = s => createHash('sha256').update(String(s)).digest('hex');
function sameHash(a, b) {
  const x = Buffer.from(String(a), 'hex');
  const y = Buffer.from(String(b), 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** Counts attempts per key in a sliding window (in memory). */
export class Limiter {
  constructor({ max, windowMs }) { this.max = max; this.windowMs = windowMs; this.hits = new Map(); }
  hit(key, now = Date.now()) {
    const list = (this.hits.get(key) || []).filter(t => now - t < this.windowMs);
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 10000) for (const [k, v] of this.hits) if (!v.some(t => now - t < this.windowMs)) this.hits.delete(k);
    return list.length <= this.max;
  }
}

/**
 * The visitor's address, for rate limits. Behind `hops` proxies (Render is 1)
 * it's read from X-Forwarded-For counting from the right: each proxy adds the
 * address it saw to the end, so the entries before that are whatever the
 * visitor sent and could be made up. With no proxy, the connection's address.
 */
export function clientIp(req, hops = 0) {
  const socket = req.socket?.remoteAddress || '?';
  if (!hops) return socket;
  const list = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!list.length) return socket;
  return list.length >= hops ? list[list.length - hops] : list[0];
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** When a party may be deleted: 30 days after its date, or 180 days from now with no date. */
export function keepUntil(pub, nowMs) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(pub.d) ? Date.parse(`${pub.d}T12:00:00Z`) : NaN;
  return Number.isFinite(d) ? Math.max(d + 30 * DAY, nowMs + DAY) : nowMs + 180 * DAY;
}

/**
 * @param db  from openDatabase()
 * @param options.allowedOrigins  space-separated origins allowed to call the API
 *        from a browser (e.g. https://ndhingra6.github.io), or '*' for any
 * @param options.trustProxy  how many proxies sit in front (true = 1, as on Render), so the
 *        client IP is read from the right end of X-Forwarded-For; false/0 = none
 * @param options.now  clock, for tests
 */
export function createHandler({ db, options = {} }) {
  const { allowedOrigins = '*', trustProxy = false, now = () => Date.now() } = options;
  const origins = String(allowedOrigins).split(/[\s,]+/).filter(Boolean);
  const writes = new Limiter({ max: 120, windowMs: 10 * 60 * 1000 });
  const creates = new Limiter({ max: 30, windowMs: 60 * 60 * 1000 });
  const badKeys = new Limiter({ max: 30, windowMs: 15 * 60 * 1000 });
  let lastPurge = 0;

  const hops = trustProxy === true ? 1 : Math.max(0, Math.floor(Number(trustProxy) || 0));
  const ipOf = req => clientIp(req, hops);

  function cors(req, res) {
    const origin = req.headers.origin;
    if (!origin) return;
    if (origins.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
    else if (origins.includes(origin)) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
  }
  function send(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(body === undefined ? '' : JSON.stringify(body));
  }
  async function readJson(req) {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Send JSON.');
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) throw new HttpError(413, 'That’s too much for one party.');
      chunks.push(chunk);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'That wasn’t valid JSON.'); }
  }
  const bearer = req => /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '')?.[1] || '';
  function hostOnly(req, party, ip) {
    const key = bearer(req);
    if (!key || !sameHash(sha256(key), party.hostHash)) {
      if (!badKeys.hit(ip, now())) throw new HttpError(429, 'Too many tries. Wait a few minutes.');
      throw new HttpError(403, 'Only the host can do that.');
    }
  }
  function cleanParty(raw, id) {
    const pub = cleanPublic(raw);
    if (!pub.n) throw new HttpError(400, 'The party needs a name.');
    return { ...pub, id, at: new Date(now()).toISOString() };
  }
  function findParty(id) {
    if (!ID_RE.test(id)) throw new HttpError(404, 'This party isn’t on the server.');
    const p = db.getParty(id, now());
    if (!p) throw new HttpError(404, 'This party isn’t on the server. It may have ended a while ago.');
    return p;
  }

  async function route(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const ip = ipOf(req);
    const t = now();
    if (t - lastPurge > 60 * 60 * 1000) { lastPurge = t; db.purge(t); }

    if (parts[0] !== 'api') throw new HttpError(404, 'Not found.');
    if (parts[1] === 'health' && parts.length === 2 && req.method === 'GET') return send(res, 200, { ok: true });
    if (parts[1] !== 'parties') throw new HttpError(404, 'Not found.');
    if (req.method !== 'GET' && !writes.hit(ip, t)) throw new HttpError(429, 'Too many changes. Wait a few minutes.');

    // /api/parties
    if (parts.length === 2) {
      if (req.method !== 'POST') throw new HttpError(405, 'Not allowed.');
      if (!creates.hit(ip, t)) throw new HttpError(429, 'Too many new parties. Try again later.');
      const body = await readJson(req);
      if (!KEY_RE.test(body?.hostKey || '')) throw new HttpError(400, 'Missing the host key.');
      const id = randomBytes(9).toString('base64url');
      const pub = cleanParty(body.party, id);
      const iso = new Date(t).toISOString();
      db.createParty(id, sha256(body.hostKey), pub, iso, keepUntil(pub, t));
      return send(res, 201, { id });
    }

    const party = findParty(parts[2]);
    // /api/parties/:id
    if (parts.length === 3) {
      if (req.method === 'GET') {
        const isHost = bearer(req) && sameHash(sha256(bearer(req)), party.hostHash);
        const replies = db.replies(party.id).map(r => (isHost ? r : { ...r, o: '' }));
        return send(res, 200, { party: party.data, replies });
      }
      hostOnly(req, party, ip);
      if (req.method === 'PUT') {
        const body = await readJson(req);
        const pub = cleanParty(body?.party, party.id);
        db.updateParty(party.id, pub, new Date(t).toISOString(), keepUntil(pub, t));
        return send(res, 200, { ok: true, at: pub.at });
      }
      if (req.method === 'DELETE') { db.deleteParty(party.id); return send(res, 200, { ok: true }); }
      throw new HttpError(405, 'Not allowed.');
    }

    // /api/parties/:id/replies/:guestId
    if (parts.length === 5 && parts[3] === 'replies' && ID_RE.test(parts[4])) {
      const guestId = parts[4];
      if (req.method === 'DELETE') {
        hostOnly(req, party, ip);
        db.deleteReply(party.id, guestId);
        return send(res, 200, { ok: true });
      }
      if (req.method !== 'PUT') throw new HttpError(405, 'Not allowed.');
      const body = await readJson(req);
      if (!KEY_RE.test(body?.editKey || '')) throw new HttpError(400, 'Missing the edit key.');
      const prev = db.replyHash(party.id, guestId);
      if (prev && !sameHash(sha256(body.editKey), prev)) {
        if (!badKeys.hit(ip, t)) throw new HttpError(429, 'Too many tries. Wait a few minutes.');
        throw new HttpError(403, 'This answer was sent from another browser. Ask the host to change it for you.');
      }
      if (!prev && db.countReplies(party.id) >= MAX_REPLIES) throw new HttpError(409, 'This party has as many answers as it can take.');
      const r = readReply({ ...(body?.reply || {}), p: party.id, g: guestId });
      if (!r) throw new HttpError(400, 'That answer couldn’t be read.');
      const iso = new Date(t).toISOString();
      const clean = makeReply({ ...r, partyId: party.id, guestId }, iso);
      db.putReply(party.id, guestId, prev || sha256(body.editKey), clean, iso);
      return send(res, 200, { ok: true, reply: clean });
    }
    throw new HttpError(404, 'Not found.');
  }

  return async function handler(req, res) {
    cors(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '600',
      });
      return res.end();
    }
    try {
      await route(req, res);
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.message });
      console.error(err);
      send(res, 500, { error: 'The party server had a problem. Try again in a minute.' });
    }
  };
}
