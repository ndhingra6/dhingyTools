// Starts the optional Party Planner server:  npm start
// Settings come from environment variables (or a .env file, see .env.example).
import { createServer } from 'node:http';
import { openDatabase } from './db.js';
import { createHandler } from './app.js';

const env = process.env;
const flag = v => /^(1|true|yes)$/i.test(String(v || ''));
const port = Number(env.PORT) || 3100;
const db = openDatabase(env.DATABASE_PATH || './data/party-planner.db');
const handler = createHandler({
  db,
  options: {
    allowedOrigins: env.ALLOWED_ORIGINS || '*',
    trustProxy: /^\d+$/.test(String(env.TRUST_PROXY || '')) ? Number(env.TRUST_PROXY) : flag(env.TRUST_PROXY),
  },
});

const server = createServer(handler);
server.listen(port, () => console.log(`Party Planner server: http://localhost:${port}/api/health`));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => { db.close(); process.exit(0); }));
