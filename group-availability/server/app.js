import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEvent, validatePerson, cleanFinal, LIMITS } from '../public/js/lib/event.js';
import { keyMatches } from './db.js';
import { AttemptLimiter } from './limiter.js';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const ID_RE = /^[A-Za-z0-9_-]{6,32}$/;
const GRID_FIELDS = ['kind', 'dates', 'start', 'end', 'step'];

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/**
 * @param db  repository from openDatabase()
 * @param options.trustProxy    trust X-Forwarded-* headers (behind Render, nginx, Caddy...):
 *                              true for one proxy, or the number of proxies
 * @param options.allowOrigins  space-separated origins whose pages may call the API,
 *                              e.g. https://ndhingra6.github.io (for the GitHub Pages copy)
 * @param options.hsts          send Strict-Transport-Security (when served over HTTPS)
 */
export function createApp({ db, options = {} }) {
  const { trustProxy = false, allowOrigins = '', hsts = false } = options;

  const createByIp = new AttemptLimiter({ max: 30, windowMs: 60 * 60 * 1000 });
  const answerByIp = new AttemptLimiter({ max: 120, windowMs: 60 * 60 * 1000 });
  const badKeyByIp = new AttemptLimiter({ max: 30, windowMs: 15 * 60 * 1000 });
  // Only plain origins such as https://name.github.io (no paths, quotes or spaces).
  const origins = new Set(String(allowOrigins).split(/[\s,]+/).filter((o) => /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(o)));

  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', trustProxy === true ? 1 : trustProxy);

  // ---------- Security headers ----------
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': [
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
        "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
      ].join('; '),
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (hsts) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  // ---------- API ----------
  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // The API uses keys in headers, not cookies, so another site's page can
    // only call it when its origin is listed in ALLOW_ORIGINS.
    const origin = req.get('origin');
    if (origin && origins.has(origin)) {
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
        'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key, X-Edit-Key',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      });
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });
  api.use(express.json({ limit: '200kb' }));

  const keyOf = (req, name) => String(req.get(name) || '').slice(0, 100);

  function loadEvent(req) {
    if (!ID_RE.test(req.params.id)) throw new HttpError(404, 'This event no longer exists. It may have been deleted.');
    const row = db.getEventRow(req.params.id);
    if (!row) throw new HttpError(404, 'This event no longer exists. It may have been deleted.');
    return row;
  }

  function checkKey(req, key, hash, message) {
    if (badKeyByIp.isBlocked(req.ip)) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
    if (!keyMatches(key, hash)) {
      badKeyByIp.hit(req.ip);
      throw new HttpError(403, message);
    }
  }

  const isAdmin = (req, row) => keyMatches(keyOf(req, 'x-admin-key'), row.adminHash);

  function eventResponse(row, req) {
    return { event: row.event, people: db.listPeople(row.event.id), admin: isAdmin(req, row) };
  }

  function parse(validated) {
    const { value, errors } = validated;
    if (Object.keys(errors).length) throw new HttpError(400, Object.values(errors)[0], { fields: errors });
    return value;
  }

  api.get('/info', (req, res) => {
    res.json({ mode: 'server', app: 'group-availability', limits: { people: LIMITS.maxPeople } });
  });

  api.post('/events', (req, res) => {
    if (createByIp.isBlocked(req.ip)) throw new HttpError(429, 'Too many new events from here. Try again in an hour.');
    const event = parse(validateEvent(req.body?.event));
    createByIp.hit(req.ip);
    const { event: saved, adminKey } = db.createEvent(event);
    res.status(201).json({ event: saved, people: [], admin: true, adminKey });
  });

  api.get('/events/:id', (req, res) => {
    res.json(eventResponse(loadEvent(req), req));
  });

  // The organiser changes the details, picks the final time or closes it.
  api.put('/events/:id', (req, res) => {
    const row = loadEvent(req);
    checkKey(req, keyOf(req, 'x-admin-key'), row.adminHash, 'Only the organiser can change this event');
    const next = parse(validateEvent({ ...row.event, ...req.body?.event }));
    const gridChanged = GRID_FIELDS.some((k) => JSON.stringify(next[k]) !== JSON.stringify(row.event[k]));
    if (gridChanged && db.countWithAvailability(row.event.id)) {
      throw new HttpError(409, "People have already marked when they're free, so the days and times can't change now. Make a new event instead.");
    }
    if (req.body?.event && 'final' in req.body.event) next.final = req.body.event.final ? cleanFinal(req.body.event.final, next) : null;
    const event = db.updateEvent(row.event.id, next);
    res.json({ event, people: db.listPeople(row.event.id), admin: true });
  });

  api.delete('/events/:id', (req, res) => {
    const row = loadEvent(req);
    checkKey(req, keyOf(req, 'x-admin-key'), row.adminHash, 'Only the organiser can delete this event');
    db.deleteEvent(row.event.id);
    res.json({ ok: true });
  });

  // ---------- Answers ----------
  api.post('/events/:id/people', (req, res) => {
    const row = loadEvent(req);
    if (answerByIp.isBlocked(req.ip)) throw new HttpError(429, 'Too many answers from here. Try again in an hour.');
    const p = parse(validatePerson(req.body?.person, row.event));
    if (row.event.closed && p.avail.length && !isAdmin(req, row)) throw new HttpError(409, 'The organiser has stopped taking new times for this event.');
    if (!row.event.final && p.rsvp) p.rsvp = null;
    if (db.countPeople(row.event.id) >= LIMITS.maxPeople) throw new HttpError(409, `This event already has ${LIMITS.maxPeople} answers, the most it can hold.`);
    if (db.nameTaken(row.event.id, p.name)) {
      throw new HttpError(409, `Someone called ${p.name} has already answered. If that's you, open the link on the phone or computer you used before, or add your last initial.`, { field: 'name' });
    }
    answerByIp.hit(req.ip);
    const { person, editKey } = db.addPerson(row.event.id, p);
    res.status(201).json({ person, editKey });
  });

  function loadPerson(req, row) {
    const found = ID_RE.test(req.params.pid) ? db.getPersonRow(row.event.id, req.params.pid) : null;
    if (!found) throw new HttpError(404, 'That answer has been removed.');
    if (!isAdmin(req, row)) checkKey(req, keyOf(req, 'x-edit-key'), found.editHash, 'Only the person who answered (or the organiser) can change this answer');
    return found;
  }

  api.put('/events/:id/people/:pid', (req, res) => {
    const row = loadEvent(req);
    const found = loadPerson(req, row);
    const p = parse(validatePerson({ ...found.person, ...req.body?.person }, row.event));
    if (row.event.closed && !isAdmin(req, row) && JSON.stringify(p.avail) !== JSON.stringify(found.person.avail)) {
      throw new HttpError(409, 'The organiser has stopped taking new times for this event.');
    }
    if (!row.event.final) p.rsvp = found.person.rsvp;
    if (db.nameTaken(row.event.id, p.name, found.person.id)) throw new HttpError(409, `Someone called ${p.name} has already answered.`, { field: 'name' });
    res.json({ person: db.updatePerson(row.event.id, found.person.id, p) });
  });

  api.delete('/events/:id/people/:pid', (req, res) => {
    const row = loadEvent(req);
    const found = loadPerson(req, row);
    db.deletePerson(row.event.id, found.person.id);
    res.json({ ok: true });
  });

  api.use((req, res, next) => next(new HttpError(404, 'Not found')));

  // eslint-disable-next-line no-unused-vars
  api.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') err = new HttpError(400, 'Invalid JSON');
    if (err.type === 'entity.too.large') err = new HttpError(413, 'Request too large');
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong' : err.message, ...(err.extra || {}) });
  });

  app.use('/api', api);

  // ---------- Static site ----------
  app.use(express.static(publicDir, { extensions: ['html'] }));

  return app;
}
