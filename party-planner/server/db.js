// SQLite storage using Node's built-in node:sqlite module (Node 22.13+), the
// same way Friend Atlas's server does it, so there is nothing to compile.
// Parties and replies are stored as the same small JSON shapes the links use
// (public/js/link.js). Keys are stored only as SHA-256 hashes.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS parties (
  id          TEXT PRIMARY KEY,
  host_hash   TEXT NOT NULL,
  data        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS replies (
  party_id    TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  guest_id    TEXT NOT NULL,
  edit_hash   TEXT NOT NULL,
  data        TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (party_id, guest_id)
);
CREATE INDEX IF NOT EXISTS parties_expiry ON parties(expires_at);
`;

export function openDatabase(file = ':memory:') {
  if (file !== ':memory:') mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  const q = {
    insertParty: db.prepare('INSERT INTO parties (id, host_hash, data, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)'),
    getParty: db.prepare('SELECT id, host_hash, data, updated_at FROM parties WHERE id = ? AND expires_at > ?'),
    updateParty: db.prepare('UPDATE parties SET data = ?, updated_at = ?, expires_at = ? WHERE id = ?'),
    deleteParty: db.prepare('DELETE FROM parties WHERE id = ?'),
    replies: db.prepare('SELECT guest_id, data FROM replies WHERE party_id = ? ORDER BY updated_at'),
    getReply: db.prepare('SELECT edit_hash FROM replies WHERE party_id = ? AND guest_id = ?'),
    countReplies: db.prepare('SELECT COUNT(*) AS n FROM replies WHERE party_id = ?'),
    putReply: db.prepare(`INSERT INTO replies (party_id, guest_id, edit_hash, data, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(party_id, guest_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`),
    deleteReply: db.prepare('DELETE FROM replies WHERE party_id = ? AND guest_id = ?'),
    purge: db.prepare('DELETE FROM parties WHERE expires_at <= ?'),
  };
  return {
    createParty: (id, hostHash, data, now, expiresAt) => q.insertParty.run(id, hostHash, JSON.stringify(data), now, now, expiresAt),
    getParty(id, nowMs = Date.now()) {
      const row = q.getParty.get(id, nowMs);
      return row ? { id: row.id, hostHash: row.host_hash, data: JSON.parse(row.data), updatedAt: row.updated_at } : null;
    },
    updateParty: (id, data, now, expiresAt) => q.updateParty.run(JSON.stringify(data), now, expiresAt, id),
    deleteParty: id => q.deleteParty.run(id),
    replies: id => q.replies.all(id).map(r => JSON.parse(r.data)),
    replyHash: (id, guestId) => q.getReply.get(id, guestId)?.edit_hash || null,
    countReplies: id => Number(q.countReplies.get(id).n),
    putReply: (id, guestId, editHash, data, now) => q.putReply.run(id, guestId, editHash, JSON.stringify(data), now),
    deleteReply: (id, guestId) => q.deleteReply.run(id, guestId),
    /** Removes parties past their keep-until date (and their replies). */
    purge: (nowMs = Date.now()) => Number(q.purge.run(nowMs).changes),
    close: () => db.close(),
  };
}
