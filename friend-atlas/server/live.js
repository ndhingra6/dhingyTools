// Live location sharing with OwnTracks (https://owntracks.org), a free,
// open-source location app for iPhone and Android.
//
// How it fits together:
//   1. You turn on live sharing for a friend. The server makes a random
//      device login (username + secret) that is tied to that one friend.
//   2. Your friend installs OwnTracks and opens the setup link you send them.
//      Their phone then POSTs its position to /api/owntracks (OwnTracks'
//      "HTTP mode"), signing in with that device login.
//   3. Only the latest position is stored, and only the account that created
//      the share can read it. Revoking the share (or deleting the friend)
//      makes the device login stop working immediately.
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';

export const OWNTRACKS_PATH = '/api/owntracks';

const sha256 = (s) => createHash('sha256').update(s).digest();

export function newDeviceCredentials() {
  return {
    deviceUser: `fa-${randomBytes(6).toString('hex')}`,
    secret: randomBytes(18).toString('base64url'),
  };
}

export const hashSecret = (secret) => sha256(secret).toString('hex');

/** Compares a presented secret with a stored hash in constant time. */
export function secretMatches(secret, storedHash) {
  const a = sha256(String(secret));
  const b = Buffer.from(String(storedHash), 'hex');
  return b.length === a.length && timingSafeEqual(a, b);
}

/** Parses an `Authorization: Basic ...` header into { user, password }. */
export function parseBasicAuth(header) {
  const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header || '');
  if (!m) return null;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const i = decoded.indexOf(':');
  if (i < 0) return null;
  return { user: decoded.slice(0, i), password: decoded.slice(i + 1) };
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * Turns one OwnTracks message into a position, or null if it is not a
 * usable location report. See the OwnTracks JSON docs for the fields.
 */
export function parseLocation(msg, now = Date.now()) {
  if (!msg || typeof msg !== 'object' || msg._type !== 'location') return null;
  const lat = num(msg.lat);
  const lng = num(msg.lon);
  const tst = num(msg.tst);
  if (lat === null || lng === null || tst === null) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || tst <= 0) return null;
  // Phones can queue reports while offline; never trust a clock that is ahead of ours.
  const reportedAt = Math.min(Math.round(tst * 1000), now);
  const acc = num(msg.acc);
  const batt = num(msg.batt);
  const vel = num(msg.vel);
  return {
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    accuracy: acc !== null && acc >= 0 ? Math.round(acc) : null,
    battery: batt !== null && batt >= 0 && batt <= 100 ? Math.round(batt) : null,
    velocity: vel !== null && vel >= 0 ? Math.round(vel) : null,
    reportedAt,
    receivedAt: now,
  };
}

/** Two-letter "tracker ID" that OwnTracks shows on its own map. */
export function trackerId(name) {
  const letters = String(name || '').trim().split(/\s+/).map((w) => w[0] || '').join('').replace(/[^A-Za-z0-9]/g, '');
  return (letters.slice(0, 2) || 'FA').toUpperCase();
}

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?|0\.0\.0\.0)/i;

/**
 * Everything the friend's phone needs, plus warnings for setups that can't
 * work (a phone can't reach "localhost", and plain http would send the
 * position unencrypted).
 */
export function buildSetup({ baseUrl, deviceUser, secret, friendName }) {
  const url = new URL(OWNTRACKS_PATH, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).href;
  const config = {
    _type: 'configuration',
    mode: 3, // HTTP
    url,
    auth: true,
    usePassword: true,
    username: deviceUser,
    password: secret,
    deviceId: 'phone',
    tid: trackerId(friendName),
    monitoring: 1, // "significant changes": good battery life, updates when they move a few hundred meters
    cmd: false,
    allowRemoteLocation: false,
  };
  const json = JSON.stringify(config, null, 2);
  const inline = Buffer.from(json, 'utf8').toString('base64');
  const warnings = [];
  const { protocol, hostname } = new URL(url);
  if (PRIVATE_HOST.test(hostname)) {
    warnings.push(`This site's address (${hostname}) only works on this computer or network, so a phone out in the world can't reach it. Put Friend Atlas online first (see docs/GETTING-STARTED.md), or set PUBLIC_URL.`);
  } else if (protocol !== 'https:') {
    warnings.push('This site is not using HTTPS, so positions would travel unencrypted and iPhones may refuse to send them. Serve the site over HTTPS before sharing this.');
  }
  return {
    url,
    username: deviceUser,
    password: secret,
    deviceId: config.deviceId,
    tid: config.tid,
    // Percent-encode so "+" and "/" in the base64 survive every URL parser.
    link: `owntracks:///config?inline=${encodeURIComponent(inline)}`,
    config: json,
    warnings,
  };
}
