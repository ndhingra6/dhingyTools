// SQLite storage using Node's built-in node:sqlite module (Node 22.13+), so
// there are no native dependencies to compile.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

const SCHEMA_VERSION = 2;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS friends (
  id              TEXT PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  occupation      TEXT NOT NULL DEFAULT '',
  university      TEXT NOT NULL DEFAULT '',
  phone           TEXT NOT NULL DEFAULT '',
  street          TEXT NOT NULL DEFAULT '',
  city            TEXT NOT NULL DEFAULT '',
  state           TEXT NOT NULL DEFAULT '',
  zip             TEXT NOT NULL DEFAULT '',
  notes           TEXT NOT NULL DEFAULT '',
  lat             REAL,
  lng             REAL,
  location_source TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS friends_user ON friends(user_id);

-- Live location sharing (OwnTracks). One row per friend who agreed to share.
-- The phone signs in with device_user and a random secret (only its SHA-256
-- is stored). Only the latest position is kept: there is no location history.
CREATE TABLE IF NOT EXISTS live_shares (
  device_user  TEXT PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id    TEXT NOT NULL UNIQUE REFERENCES friends(id) ON DELETE CASCADE,
  secret_hash  TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  lat          REAL,
  lng          REAL,
  accuracy     REAL,
  battery      INTEGER,
  velocity     REAL,
  reported_at  INTEGER,
  received_at  INTEGER
);
CREATE INDEX IF NOT EXISTS live_shares_user ON live_shares(user_id);

CREATE TABLE IF NOT EXISTS geocode_cache (
  query      TEXT PRIMARY KEY,
  result     TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`;

const FRIEND_COLUMNS = ['name', 'occupation', 'university', 'phone', 'street', 'city', 'state', 'zip', 'notes', 'lat', 'lng'];

function rowToFriend(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    occupation: row.occupation,
    university: row.university,
    phone: row.phone,
    street: row.street,
    city: row.city,
    state: row.state,
    zip: row.zip,
    notes: row.notes,
    lat: row.lat,
    lng: row.lng,
    locationSource: row.location_source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToShare(row) {
  if (!row) return null;
  return {
    friendId: row.friend_id,
    deviceUser: row.device_user,
    createdAt: row.created_at,
    position: row.lat == null ? null : {
      lat: row.lat,
      lng: row.lng,
      accuracy: row.accuracy,
      battery: row.battery,
      velocity: row.velocity,
      reportedAt: row.reported_at,
      receivedAt: row.received_at,
    },
  };
}

function friendParams(f) {
  const p = {};
  for (const c of FRIEND_COLUMNS) p[c] = f[c] ?? (c === 'lat' || c === 'lng' ? null : '');
  p.location_source = f.locationSource ?? null;
  return p;
}

export function openDatabase(file) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  return createRepository(db);
}

function createRepository(db) {
  const q = {
    countUsers: db.prepare('SELECT COUNT(*) AS n FROM users'),
    insertUser: db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (:username, :hash, :now)'),
    userByName: db.prepare('SELECT * FROM users WHERE username = :username'),
    userById: db.prepare('SELECT id, username, created_at FROM users WHERE id = :id'),

    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (:tokenHash, :userId, :expiresAt)'),
    sessionUser: db.prepare(`SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id
                             WHERE s.token_hash = :tokenHash AND s.expires_at > :now`),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = :tokenHash'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at <= :now'),

    listFriends: db.prepare('SELECT * FROM friends WHERE user_id = :userId ORDER BY name COLLATE NOCASE'),
    getFriend: db.prepare('SELECT * FROM friends WHERE user_id = :userId AND id = :id'),
    insertFriend: db.prepare(`INSERT INTO friends
      (id, user_id, name, occupation, university, phone, street, city, state, zip, notes, lat, lng, location_source, created_at, updated_at)
      VALUES (:id, :userId, :name, :occupation, :university, :phone, :street, :city, :state, :zip, :notes, :lat, :lng, :location_source, :now, :now)`),
    updateFriend: db.prepare(`UPDATE friends SET
      name = :name, occupation = :occupation, university = :university, phone = :phone, street = :street,
      city = :city, state = :state, zip = :zip, notes = :notes, lat = :lat, lng = :lng,
      location_source = :location_source, updated_at = :now
      WHERE user_id = :userId AND id = :id`),
    deleteFriend: db.prepare('DELETE FROM friends WHERE user_id = :userId AND id = :id'),
    deleteAllFriends: db.prepare('DELETE FROM friends WHERE user_id = :userId'),

    listShares: db.prepare('SELECT * FROM live_shares WHERE user_id = :userId'),
    shareByFriend: db.prepare('SELECT * FROM live_shares WHERE user_id = :userId AND friend_id = :friendId'),
    shareByDevice: db.prepare('SELECT * FROM live_shares WHERE device_user = :deviceUser'),
    deleteShare: db.prepare('DELETE FROM live_shares WHERE user_id = :userId AND friend_id = :friendId'),
    insertShare: db.prepare(`INSERT INTO live_shares (device_user, user_id, friend_id, secret_hash, created_at)
      VALUES (:deviceUser, :userId, :friendId, :secretHash, :now)`),
    updatePosition: db.prepare(`UPDATE live_shares SET
      lat = :lat, lng = :lng, accuracy = :accuracy, battery = :battery, velocity = :velocity,
      reported_at = :reportedAt, received_at = :receivedAt
      WHERE device_user = :deviceUser AND (reported_at IS NULL OR reported_at <= :reportedAt)`),

    getGeocode: db.prepare('SELECT result FROM geocode_cache WHERE query = :query'),
    putGeocode: db.prepare('INSERT OR REPLACE INTO geocode_cache (query, result, created_at) VALUES (:query, :result, :now)'),
  };

  const nowIso = () => new Date().toISOString();

  function transaction(fn) {
    db.exec('BEGIN');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  return {
    close: () => db.close(),

    countUsers: () => q.countUsers.get().n,
    createUser(username, hash) {
      const { lastInsertRowid } = q.insertUser.run({ username, hash, now: nowIso() });
      return { id: Number(lastInsertRowid), username };
    },
    findUserByName: (username) => q.userByName.get({ username }) || null,
    findUserById: (id) => q.userById.get({ id }) || null,

    createSession: (tokenHash, userId, expiresAt) => q.insertSession.run({ tokenHash, userId, expiresAt }),
    findSessionUser: (tokenHash) => q.sessionUser.get({ tokenHash, now: Date.now() }) || null,
    deleteSession: (tokenHash) => q.deleteSession.run({ tokenHash }),
    purgeExpiredSessions: () => q.purgeSessions.run({ now: Date.now() }),

    listFriends: (userId) => q.listFriends.all({ userId }).map(rowToFriend),
    getFriend: (userId, id) => rowToFriend(q.getFriend.get({ userId, id })),
    createFriend(userId, friend) {
      const id = randomUUID();
      q.insertFriend.run({ ...friendParams(friend), id, userId, now: nowIso() });
      return rowToFriend(q.getFriend.get({ userId, id }));
    },
    updateFriend(userId, id, friend) {
      const { changes } = q.updateFriend.run({ ...friendParams(friend), id, userId, now: nowIso() });
      return changes ? rowToFriend(q.getFriend.get({ userId, id })) : null;
    },
    deleteFriend: (userId, id) => q.deleteFriend.run({ userId, id }).changes > 0,
    importFriends(userId, friends, { replace = false } = {}) {
      return transaction(() => {
        if (replace) q.deleteAllFriends.run({ userId });
        const now = nowIso();
        for (const f of friends) q.insertFriend.run({ ...friendParams(f), id: randomUUID(), userId, now });
        return friends.length;
      });
    },

    listShares: (userId) => q.listShares.all({ userId }).map(rowToShare),
    getShare: (userId, friendId) => rowToShare(q.shareByFriend.get({ userId, friendId })),
    /** The raw row, including secret_hash, for authenticating a phone. */
    findShareByDevice: (deviceUser) => q.shareByDevice.get({ deviceUser }) || null,
    /** Creates the share, replacing (and so revoking) any earlier one for this friend. */
    replaceShare(userId, friendId, deviceUser, secretHash) {
      return transaction(() => {
        q.deleteShare.run({ userId, friendId });
        q.insertShare.run({ deviceUser, userId, friendId, secretHash, now: nowIso() });
        return rowToShare(q.shareByFriend.get({ userId, friendId }));
      });
    },
    deleteShare: (userId, friendId) => q.deleteShare.run({ userId, friendId }).changes > 0,
    /** Stores a position unless a newer one is already there. Returns true if stored. */
    recordPosition(deviceUser, p) {
      return q.updatePosition.run({
        deviceUser,
        lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? null, battery: p.battery ?? null,
        velocity: p.velocity ?? null, reportedAt: p.reportedAt, receivedAt: p.receivedAt,
      }).changes > 0;
    },

    getCachedGeocode(query) {
      const row = q.getGeocode.get({ query });
      return row ? JSON.parse(row.result) : undefined;
    },
    putCachedGeocode: (query, result) => q.putGeocode.run({ query, result: JSON.stringify(result), now: Date.now() }),
  };
}
