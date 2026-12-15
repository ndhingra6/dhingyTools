// SQLite storage using Node's built-in node:sqlite module (Node 22.13+), the
// same as Friend Atlas, so there is nothing to compile.
//
// There are no accounts. Whoever has an event's link can see it and add an
// answer. Changing the event needs its admin key (the organiser's browser
// keeps it), and changing an answer needs that answer's edit key (the
// friend's browser keeps it). Only SHA-256 hashes of the keys are stored.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  id          TEXT PRIMARY KEY,
  admin_hash  TEXT NOT NULL,
  data        TEXT NOT NULL,
  last_date   TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_last_date ON events(last_date);

CREATE TABLE IF NOT EXISTS people (
  id          TEXT PRIMARY KEY,
  event_id    TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  edit_hash   TEXT NOT NULL,
  name        TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  avail       TEXT NOT NULL DEFAULT '[]',
  rsvp_status TEXT,
  rsvp_guests INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS people_event ON people(event_id);
`;

export const newId = (bytes = 9) => randomBytes(bytes).toString('base64url');
export const newKey = () => randomBytes(18).toString('base64url');
export const hashKey = (key) => createHash('sha256').update(String(key)).digest('hex');

/** Compares a presented key with a stored hash in constant time. */
export function keyMatches(key, storedHash) {
  if (!key || !storedHash) return false;
  const a = createHash('sha256').update(String(key)).digest();
  const b = Buffer.from(String(storedHash), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The last day that matters for an event: its last offered day or the chosen day, whichever is later. */
const lastDate = (event) => [event.dates[event.dates.length - 1], event.final?.date].filter(Boolean).sort().pop();

function rowToPerson(row) {
  return {
    id: row.id,
    name: row.name,
    note: row.note,
    avail: JSON.parse(row.avail),
    rsvp: row.rsvp_status ? { status: row.rsvp_status, guests: row.rsvp_guests } : null,
    updatedAt: row.updated_at,
  };
}

export function openDatabase(file) {
  if (file !== ':memory:') mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  db.exec(SCHEMA);

  const q = {
    insertEvent: db.prepare('INSERT INTO events (id, admin_hash, data, last_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'),
    getEvent: db.prepare('SELECT * FROM events WHERE id = ?'),
    updateEvent: db.prepare('UPDATE events SET data = ?, last_date = ?, updated_at = ? WHERE id = ?'),
    deleteEvent: db.prepare('DELETE FROM events WHERE id = ?'),
    listPeople: db.prepare('SELECT * FROM people WHERE event_id = ? ORDER BY created_at, id'),
    countPeople: db.prepare('SELECT COUNT(*) AS n FROM people WHERE event_id = ?'),
    countAvail: db.prepare("SELECT COUNT(*) AS n FROM people WHERE event_id = ? AND avail <> '[]'"),
    getPerson: db.prepare('SELECT * FROM people WHERE id = ? AND event_id = ?'),
    findByName: db.prepare('SELECT id FROM people WHERE event_id = ? AND lower(name) = lower(?)'),
    insertPerson: db.prepare('INSERT INTO people (id, event_id, edit_hash, name, note, avail, rsvp_status, rsvp_guests, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    updatePerson: db.prepare('UPDATE people SET name = ?, note = ?, avail = ?, rsvp_status = ?, rsvp_guests = ?, updated_at = ? WHERE id = ? AND event_id = ?'),
    deletePerson: db.prepare('DELETE FROM people WHERE id = ? AND event_id = ?'),
    touchEvent: db.prepare('UPDATE events SET updated_at = ? WHERE id = ?'),
    purge: db.prepare('DELETE FROM events WHERE last_date < ?'),
  };

  return {
    /** Saves a new event and returns { event, adminKey }. The key is never stored, only its hash. */
    createEvent(event, now = Date.now()) {
      const id = newId();
      const adminKey = newKey();
      const saved = { ...event, id };
      q.insertEvent.run(id, hashKey(adminKey), JSON.stringify(saved), lastDate(saved), now, now);
      return { event: { ...saved, updatedAt: now }, adminKey };
    },

    getEventRow(id) {
      const row = q.getEvent.get(id);
      return row ? { event: { ...JSON.parse(row.data), id: row.id, updatedAt: row.updated_at }, adminHash: row.admin_hash } : null;
    },

    updateEvent(id, event, now = Date.now()) {
      const saved = { ...event, id };
      delete saved.updatedAt;
      q.updateEvent.run(JSON.stringify(saved), lastDate(saved), now, id);
      return { ...saved, updatedAt: now };
    },

    deleteEvent(id) { return q.deleteEvent.run(id).changes > 0; },

    listPeople(eventId) { return q.listPeople.all(eventId).map(rowToPerson); },
    countPeople(eventId) { return q.countPeople.get(eventId).n; },
    countWithAvailability(eventId) { return q.countAvail.get(eventId).n; },
    nameTaken(eventId, name, exceptId = null) {
      const row = q.findByName.get(eventId, name);
      return !!row && row.id !== exceptId;
    },

    getPersonRow(eventId, id) {
      const row = q.getPerson.get(id, eventId);
      return row ? { person: rowToPerson(row), editHash: row.edit_hash } : null;
    },

    /** Saves a new answer and returns { person, editKey }. */
    addPerson(eventId, p, now = Date.now()) {
      const id = newId(6);
      const editKey = newKey();
      q.insertPerson.run(id, eventId, hashKey(editKey), p.name, p.note, JSON.stringify(p.avail), p.rsvp?.status ?? null, p.rsvp?.guests ?? 0, now, now);
      q.touchEvent.run(now, eventId);
      return { person: rowToPerson(q.getPerson.get(id, eventId)), editKey };
    },

    updatePerson(eventId, id, p, now = Date.now()) {
      q.updatePerson.run(p.name, p.note, JSON.stringify(p.avail), p.rsvp?.status ?? null, p.rsvp?.guests ?? 0, now, id, eventId);
      q.touchEvent.run(now, eventId);
      return rowToPerson(q.getPerson.get(id, eventId));
    },

    deletePerson(eventId, id, now = Date.now()) {
      const ok = q.deletePerson.run(id, eventId).changes > 0;
      if (ok) q.touchEvent.run(now, eventId);
      return ok;
    },

    /** Deletes events (and their answers) whose last day was before `beforeDate` (YYYY-MM-DD). */
    purgeBefore(beforeDate) { return q.purge.run(beforeDate).changes; },

    close() { db.close(); },
  };
}
