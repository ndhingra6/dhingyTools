// Entry point: `npm start`. Configuration comes from environment variables,
// see README.md and .env.example.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Friendly message instead of a cryptic import error on old Node versions.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Group Availability needs Node.js 22.13 or newer, but this is ${process.version}.`);
  console.error('Install the current "LTS" version from https://nodejs.org and try again.');
  process.exit(1);
}

const { openDatabase } = await import('./db.js');
const { createApp } = await import('./app.js');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const bool = (v, fallback) => (v === undefined || v === '' ? fallback : /^(1|true|yes|on)$/i.test(v));

const config = {
  port: Number(env.PORT || 3000),
  host: env.HOST || '0.0.0.0',
  databasePath: env.DATABASE_PATH || path.join(root, 'data', 'group-availability.db'),
  trustProxy: /^\d+$/.test(env.TRUST_PROXY || '') ? Number(env.TRUST_PROXY) : bool(env.TRUST_PROXY, false),
  allowOrigins: env.ALLOW_ORIGINS || '',
  hsts: bool(env.HSTS, env.NODE_ENV === 'production'),
  keepDays: Number(env.KEEP_DAYS || 60),
};

if (!Number.isFinite(config.keepDays) || config.keepDays < 1) {
  console.error('KEEP_DAYS must be a number of days, 1 or more');
  process.exit(1);
}

const db = openDatabase(config.databasePath);

// Events are deleted, with everyone's answers, KEEP_DAYS after their last day.
function purge() {
  const cutoff = new Date(Date.now() - config.keepDays * 86400000).toISOString().slice(0, 10);
  const n = db.purgeBefore(cutoff);
  if (n) console.log(`Deleted ${n} event(s) that ended before ${cutoff}`);
}
purge();
setInterval(purge, 6 * 60 * 60 * 1000).unref();

const app = createApp({ db, options: config });

const server = app.listen(config.port, config.host, () => {
  console.log(`Group Availability running at http://localhost:${config.port}`);
  console.log(`  database: ${config.databasePath}`);
  console.log(`  events are deleted ${config.keepDays} days after their last day`);
  if (config.allowOrigins) console.log(`  pages allowed to use the API: ${config.allowOrigins}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
