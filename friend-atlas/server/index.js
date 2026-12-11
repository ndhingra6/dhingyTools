// Entry point: `npm start`. Configuration comes from environment variables,
// see README.md and .env.example.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Friendly message instead of a cryptic import error on old Node versions.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Friend Atlas needs Node.js 22.13 or newer, but this is ${process.version}.`);
  console.error('Install the current "LTS" version from https://nodejs.org and try again.');
  process.exit(1);
}

const { openDatabase } = await import('./db.js');
const { createGeocoder } = await import('./geocode.js');
const { createApp } = await import('./app.js');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const bool = (v, fallback) => (v === undefined || v === '' ? fallback : /^(1|true|yes|on)$/i.test(v));

const config = {
  port: Number(env.PORT || 3000),
  host: env.HOST || '0.0.0.0',
  databasePath: env.DATABASE_PATH || path.join(root, 'data', 'friend-atlas.db'),
  registration: env.REGISTRATION || 'first-user',
  cookieSecure: bool(env.COOKIE_SECURE, env.NODE_ENV === 'production'),
  // true/false, or the number of proxies in front of the app (e.g. 2 behind a CDN plus a load balancer).
  trustProxy: /^\d+$/.test(env.TRUST_PROXY || '') ? Number(env.TRUST_PROXY) : bool(env.TRUST_PROXY, false),
  sessionDays: Number(env.SESSION_DAYS || 30),
  geocoderContact: env.GEOCODER_CONTACT_EMAIL || '',
  nominatimUrl: env.NOMINATIM_URL || undefined,
  useCensus: bool(env.GEOCODER_USE_CENSUS, true),
  publicUrl: (env.PUBLIC_URL || '').replace(/\/+$/, ''),
  allowEmbedFrom: env.ALLOW_EMBED_FROM || '',
};

if (config.publicUrl && !/^https?:\/\/[^/]+/.test(config.publicUrl)) {
  console.error('PUBLIC_URL must look like https://friends.example.com');
  process.exit(1);
}

if (!['open', 'first-user', 'closed'].includes(config.registration)) {
  console.error('REGISTRATION must be one of: open, first-user, closed');
  process.exit(1);
}

const db = openDatabase(config.databasePath);
db.purgeExpiredSessions();
setInterval(() => db.purgeExpiredSessions(), 60 * 60 * 1000).unref();

const geocoder = createGeocoder({
  cache: { get: (k) => db.getCachedGeocode(k), put: (k, v) => db.putCachedGeocode(k, v) },
  userAgent: `FriendAtlas/1.0 (self-hosted${config.geocoderContact ? `; ${config.geocoderContact}` : ''})`,
  contactEmail: config.geocoderContact,
  nominatimBase: config.nominatimUrl,
  useCensus: config.useCensus,
});

const app = createApp({ db, geocoder, options: config });

const server = app.listen(config.port, config.host, () => {
  console.log(`Friend Atlas running at http://localhost:${config.port}`);
  console.log(`  database:     ${config.databasePath}`);
  console.log(`  registration: ${config.registration}${config.registration === 'first-user' ? ' (only until the first account exists)' : ''}`);
  if (!config.cookieSecure) console.log('  note: COOKIE_SECURE is off; turn it on when serving over HTTPS');
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
