import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFriend } from '../public/js/lib/validate.js';
import {
  COOKIE_NAME, USERNAME_RE, PASSWORD_MIN, PASSWORD_MAX, AttemptLimiter,
  hashPassword, verifyPassword, burnPasswordCheck, hashToken, newToken, parseCookies, sessionCookie,
} from './auth.js';
import { GeocodeUnavailableError } from './geocode.js';
import {
  OWNTRACKS_PATH, newDeviceCredentials, hashSecret, secretMatches, parseBasicAuth, parseLocation, buildSetup,
} from './live.js';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MAX_IMPORT = 5000;

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/**
 * @param db        repository from openDatabase()
 * @param geocoder  object with geocode(address) from createGeocoder()
 * @param options.registration  'open' | 'first-user' | 'closed'
 * @param options.cookieSecure  set the Secure flag on the session cookie (use behind HTTPS)
 * @param options.trustProxy    trust X-Forwarded-* headers (behind nginx, Caddy, Render, etc.):
 *                              true for one proxy, or the number of proxies
 * @param options.sessionDays   session lifetime
 * @param options.publicUrl     this site's public address, e.g. https://friends.example.com
 *                              (used in OwnTracks setup links; worked out from the request if empty)
 * @param options.allowEmbedFrom  space-separated origins allowed to show the site in an iframe
 */
export function createApp({ db, geocoder, options = {} }) {
  const {
    registration = 'first-user',
    cookieSecure = false,
    trustProxy = false,
    sessionDays = 30,
    publicUrl = '',
    allowEmbedFrom = '',
  } = options;

  const loginByIp = new AttemptLimiter({ max: 20, windowMs: 15 * 60 * 1000 });
  const loginByUser = new AttemptLimiter({ max: 10, windowMs: 15 * 60 * 1000 });
  const signupByIp = new AttemptLimiter({ max: 10, windowMs: 60 * 60 * 1000 });
  const geocodeByUser = new AttemptLimiter({ max: 500, windowMs: 60 * 60 * 1000 });
  const deviceAuthByIp = new AttemptLimiter({ max: 30, windowMs: 15 * 60 * 1000 });
  // Only plain origins such as https://www.example.com (no paths, quotes or spaces).
  const embedOrigins = String(allowEmbedFrom).split(/[\s,]+/).filter((o) => /^https?:\/\/[A-Za-z0-9.*-]+(:\d+)?$/.test(o));

  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', trustProxy === true ? 1 : trustProxy);

  // ---------- Security headers ----------
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:", // https: for map tiles
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        `frame-ancestors ${embedOrigins.length ? ["'self'", ...embedOrigins].join(' ') : "'none'"}`,
      ].join('; '),
      'X-Content-Type-Options': 'nosniff',
      ...(embedOrigins.length ? {} : { 'X-Frame-Options': 'DENY' }),
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (cookieSecure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  // ---------- API ----------
  const api = express.Router();
  api.use(express.json({ limit: '5mb' }));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // CSRF defence in depth (the cookie is also SameSite=Lax): reject
    // state-changing requests sent from another site.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin');
      if (origin) {
        let host;
        try { host = new URL(origin).host; } catch { host = null; }
        if (host !== req.get('host')) return next(new HttpError(403, 'Cross-site request blocked'));
      }
    }
    next();
  });

  // Attach the signed-in user, if any.
  api.use((req, res, next) => {
    const token = parseCookies(req.get('cookie'))[COOKIE_NAME];
    req.user = token ? db.findSessionUser(hashToken(token)) : null;
    req.sessionToken = req.user ? token : null;
    next();
  });

  const requireUser = (req, res, next) => (req.user ? next() : next(new HttpError(401, 'Please sign in')));

  const registrationOpen = () => registration === 'open' || (registration === 'first-user' && db.countUsers() === 0);

  function startSession(res, userId) {
    const token = newToken();
    const maxAgeSeconds = sessionDays * 24 * 3600;
    db.createSession(hashToken(token), userId, Date.now() + maxAgeSeconds * 1000);
    res.append('Set-Cookie', sessionCookie(token, { maxAgeSeconds, secure: cookieSecure }));
  }

  function readCredentials(body) {
    const username = String(body?.username ?? '').trim();
    const password = String(body?.password ?? '');
    return { username, password };
  }

  api.get('/session', (req, res) => {
    res.json({ mode: 'server', user: req.user, registrationOpen: registrationOpen() });
  });

  api.post('/auth/register', async (req, res) => {
    if (signupByIp.isBlocked(req.ip)) throw new HttpError(429, 'Too many attempts. Try again later.');
    signupByIp.fail(req.ip);
    if (!registrationOpen()) throw new HttpError(403, 'Registration is closed on this site');
    const { username, password } = readCredentials(req.body);
    if (!USERNAME_RE.test(username)) {
      throw new HttpError(400, 'Username must be 3–64 characters: letters, numbers and . _ @ + -', { field: 'username' });
    }
    if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
      throw new HttpError(400, `Password must be at least ${PASSWORD_MIN} characters`, { field: 'password' });
    }
    if (db.findUserByName(username)) throw new HttpError(409, 'That username is taken', { field: 'username' });
    const hash = await hashPassword(password);
    // Re-check after the async hash so two simultaneous sign-ups can't both slip through.
    if (!registrationOpen()) throw new HttpError(403, 'Registration is closed on this site');
    if (db.findUserByName(username)) throw new HttpError(409, 'That username is taken', { field: 'username' });
    const user = db.createUser(username, hash);
    startSession(res, user.id);
    res.status(201).json({ user });
  });

  api.post('/auth/login', async (req, res) => {
    const { username, password } = readCredentials(req.body);
    const userKey = username.toLowerCase();
    if (loginByIp.isBlocked(req.ip) || loginByUser.isBlocked(userKey)) {
      throw new HttpError(429, 'Too many failed sign-in attempts. Try again in 15 minutes.');
    }
    const row = username ? db.findUserByName(username) : null;
    let ok = false;
    if (row) ok = await verifyPassword(password, row.password_hash);
    else await burnPasswordCheck(password);
    if (!ok) {
      loginByIp.fail(req.ip);
      loginByUser.fail(userKey);
      throw new HttpError(401, 'Wrong username or password');
    }
    loginByUser.reset(userKey);
    startSession(res, row.id);
    res.json({ user: { id: row.id, username: row.username } });
  });

  api.post('/auth/logout', (req, res) => {
    if (req.sessionToken) db.deleteSession(hashToken(req.sessionToken));
    res.append('Set-Cookie', sessionCookie('', { maxAgeSeconds: 0, secure: cookieSecure }));
    res.json({ ok: true });
  });

  // ---------- Friends ----------
  function parseFriend(body) {
    const { value, errors } = validateFriend(body);
    if (Object.keys(errors).length) throw new HttpError(400, Object.values(errors)[0], { fields: errors });
    return value;
  }

  api.get('/friends', requireUser, (req, res) => {
    res.json({ friends: db.listFriends(req.user.id) });
  });

  api.post('/friends', requireUser, (req, res) => {
    res.status(201).json({ friend: db.createFriend(req.user.id, parseFriend(req.body)) });
  });

  api.put('/friends/:id', requireUser, (req, res) => {
    const friend = db.updateFriend(req.user.id, req.params.id, parseFriend(req.body));
    if (!friend) throw new HttpError(404, 'Friend not found');
    res.json({ friend });
  });

  api.delete('/friends/:id', requireUser, (req, res) => {
    if (!db.deleteFriend(req.user.id, req.params.id)) throw new HttpError(404, 'Friend not found');
    res.json({ ok: true });
  });

  api.post('/friends/import', requireUser, (req, res) => {
    const list = req.body?.friends;
    if (!Array.isArray(list)) throw new HttpError(400, 'Expected { "friends": [...] }');
    if (list.length > MAX_IMPORT) throw new HttpError(400, `At most ${MAX_IMPORT} friends per import`);
    const valid = [];
    let skipped = 0;
    for (const item of list) {
      const { value, errors } = validateFriend(item);
      if (Object.keys(errors).length) skipped++; else valid.push(value);
    }
    const imported = db.importFriends(req.user.id, valid, { replace: req.body.replace === true });
    res.json({ imported, skipped, friends: db.listFriends(req.user.id) });
  });

  // ---------- Geocoding ----------
  api.get('/geocode', requireUser, async (req, res) => {
    const key = String(req.user.id);
    if (geocodeByUser.isBlocked(key)) throw new HttpError(429, 'Too many address lookups. Try again later.');
    geocodeByUser.fail(key);
    const pick = (k) => String(req.query[k] ?? '').slice(0, 200).trim();
    const address = { street: pick('street'), city: pick('city'), state: pick('state'), zip: pick('zip') };
    try {
      res.json({ result: await geocoder.geocode(address) });
    } catch (err) {
      if (err instanceof GeocodeUnavailableError) throw new HttpError(502, 'The address lookup service is unavailable right now');
      throw err;
    }
  });

  // ---------- Live locations (OwnTracks) ----------
  const baseUrlFor = (req) => publicUrl || `${req.protocol}://${req.get('host')}`;

  api.get('/live', requireUser, (req, res) => {
    res.json({ shares: db.listShares(req.user.id), serverTime: Date.now() });
  });

  // Creates the share, or replaces it with new credentials (the old phone
  // login stops working). The secret is returned only here, once.
  api.post('/friends/:id/live-share', requireUser, (req, res) => {
    const friend = db.getFriend(req.user.id, req.params.id);
    if (!friend) throw new HttpError(404, 'Friend not found');
    const { deviceUser, secret } = newDeviceCredentials();
    const share = db.replaceShare(req.user.id, friend.id, deviceUser, hashSecret(secret));
    const setup = buildSetup({ baseUrl: baseUrlFor(req), deviceUser, secret, friendName: friend.name });
    res.status(201).json({ share, setup });
  });

  api.delete('/friends/:id/live-share', requireUser, (req, res) => {
    if (!db.deleteShare(req.user.id, req.params.id)) throw new HttpError(404, 'Live sharing is not on for this friend');
    res.json({ ok: true });
  });

  // The friend's phone posts here. OwnTracks expects a 2xx reply with a JSON
  // array; anything else makes it queue the report and try again later.
  api.post(OWNTRACKS_PATH.replace(/^\/api/, ''), (req, res) => {
    if (deviceAuthByIp.isBlocked(req.ip)) throw new HttpError(429, 'Too many failed attempts');
    const creds = parseBasicAuth(req.get('authorization'));
    const share = creds ? db.findShareByDevice(creds.user) : null;
    if (!share || !secretMatches(creds.password, share.secret_hash)) {
      deviceAuthByIp.fail(req.ip);
      res.set('WWW-Authenticate', 'Basic realm="Friend Atlas", charset="UTF-8"');
      throw new HttpError(401, 'Unknown device or wrong password');
    }
    const messages = Array.isArray(req.body) ? req.body.slice(0, 100) : [req.body];
    for (const msg of messages) {
      const position = parseLocation(msg);
      if (position) db.recordPosition(share.device_user, position);
    }
    res.json([]);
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
