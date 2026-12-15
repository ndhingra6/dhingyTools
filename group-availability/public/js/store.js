// Where events live.
//
//   Server mode: the Group Availability server keeps each event and everyone's
//   answers, so a friend's answer shows up for everyone within seconds. The
//   organiser's browser keeps the event's admin key; each friend's browser
//   keeps the edit key for their own answer.
//
//   Link mode (no server, e.g. a plain GitHub Pages copy): the organiser's
//   browser keeps the event. The invite link carries the event, and each
//   friend sends their answer back as a reply link.
//
// Both kinds of session have the same methods, so the pages don't care which
// one they're showing.
import { CONFIG } from './config.js';
import { validateEvent, validatePerson, cleanFinal } from './lib/event.js';
import { pack, unpack, inviteData, readInvite, replyData, readReply, linkTo } from './lib/linkcode.js';

const KEY = 'group-avail:v1';

// ---------- This browser's list of events ----------

function readLocal() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (data && typeof data === 'object' && data.events && typeof data.events === 'object') return { name: '', ...data };
  } catch { /* damaged or blocked */ }
  return { events: {}, name: '' };
}
function writeLocal(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ }
}

export const local = {
  all() { return Object.values(readLocal().events); },
  get(id) { return readLocal().events[id] || null; },
  put(record) {
    const data = readLocal();
    data.events[record.id] = { ...data.events[record.id], ...record, savedAt: Date.now() };
    writeLocal(data);
    return data.events[record.id];
  },
  forget(id) {
    const data = readLocal();
    delete data.events[id];
    writeLocal(data);
  },
  get name() { return readLocal().name || ''; },
  set name(v) {
    const data = readLocal();
    data.name = String(v || '').slice(0, 60);
    writeLocal(data);
  },
};

const randomId = (n = 12) => {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, n);
};

/** The page's own address without the part after "#", for building links. */
export const pageBase = () => location.href.split('#')[0];
export const eventLink = (id) => `${pageBase()}#/e/${id}`;

// ---------- Server ----------

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || (status ? `Request failed (${status})` : "Couldn't reach the server. Check your connection and try again."));
    this.status = status;
    this.body = body || {};
  }
}

const serverBase = () => (CONFIG.SERVER_URL ? `${CONFIG.SERVER_URL.replace(/\/+$/, '')}/api/` : 'api/');

async function api(path, { method = 'GET', body, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(serverBase() + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, null);
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty or not JSON */ }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

let backendInfo = null;
/** Finds out whether a server is there: { mode: 'server' | 'link', configured }. */
export async function detectBackend() {
  if (backendInfo) return backendInfo;
  const configured = !!CONFIG.SERVER_URL;
  try {
    const info = await api('info');
    if (info?.mode === 'server' && info.app === 'group-availability') return (backendInfo = { mode: 'server', configured });
  } catch { /* no server */ }
  return (backendInfo = { mode: 'link', configured });
}

const keyHeaders = (record) => ({
  ...(record?.adminKey ? { 'X-Admin-Key': record.adminKey } : {}),
  ...(record?.me?.editKey ? { 'X-Edit-Key': record.me.editKey } : {}),
});

class ServerSession {
  mode = 'server';
  constructor(id) { this.id = id; }
  get record() { return local.get(this.id); }

  async load() {
    const r = await api(`events/${encodeURIComponent(this.id)}`, { headers: keyHeaders(this.record) });
    this.event = r.event;
    this.people = r.people;
    this.admin = r.admin;
    const rec = this.record;
    // Remember the event on this browser so it shows on the home page.
    if (rec || this.admin) local.put({ id: this.id, mode: 'server', title: r.event.title, summary: summarise(r.event) });
    else local.put({ id: this.id, mode: 'server', role: 'guest', title: r.event.title, summary: summarise(r.event) });
    if (rec?.me && !this.people.some((p) => p.id === rec.me.pid)) local.put({ id: this.id, me: null });
    return this;
  }

  get me() {
    const pid = this.record?.me?.pid;
    return pid ? this.people.find((p) => p.id === pid) || null : null;
  }

  async saveMine(person) {
    const rec = this.record;
    const mine = this.me;
    if (mine) {
      const r = await api(`events/${this.id}/people/${mine.id}`, { method: 'PUT', body: { person }, headers: keyHeaders(rec) });
      this.people = this.people.map((p) => (p.id === mine.id ? r.person : p));
    } else {
      const r = await api(`events/${this.id}/people`, { method: 'POST', body: { person }, headers: keyHeaders(rec) });
      local.put({ id: this.id, me: { pid: r.person.id, editKey: r.editKey } });
      this.people = [...this.people, r.person];
    }
    local.name = person.name;
    return { reply: null };
  }

  async updateEvent(changes) {
    const r = await api(`events/${this.id}`, { method: 'PUT', body: { event: changes }, headers: keyHeaders(this.record) });
    this.event = r.event;
    this.people = r.people;
    local.put({ id: this.id, title: r.event.title, summary: summarise(r.event) });
  }

  async removePerson(pid) {
    await api(`events/${this.id}/people/${pid}`, { method: 'DELETE', headers: keyHeaders(this.record) });
    this.people = this.people.filter((p) => p.id !== pid);
  }

  async deleteEvent() {
    await api(`events/${this.id}`, { method: 'DELETE', headers: keyHeaders(this.record) });
    local.forget(this.id);
  }

  async shareLink() { return eventLink(this.id); }
}

export async function createServerEvent(event) {
  const r = await api('events', { method: 'POST', body: { event } });
  local.put({ id: r.event.id, mode: 'server', role: 'organiser', adminKey: r.adminKey, title: r.event.title, summary: summarise(r.event) });
  return r.event.id;
}

// ---------- Link mode ----------

class LinkSession {
  mode = 'link';
  constructor(id) { this.id = id; }
  get record() { return local.get(this.id); }

  async load() {
    const rec = this.record;
    if (!rec?.data) throw new ApiError(404, { error: "This event isn't saved in this browser. Open the invite link you were sent, or ask the organiser to send it again." });
    this.event = rec.data.event;
    this.admin = rec.role === 'organiser';
    const people = rec.data.people || [];
    // A guest sees the organiser's snapshot with their own latest answer on top.
    const mine = rec.me?.answer;
    this.people = mine ? [...people.filter((p) => p.name.toLowerCase() !== mine.name.toLowerCase()), mine] : people;
    return this;
  }

  get me() {
    const rec = this.record;
    if (rec?.role === 'organiser') return rec.me?.pid ? this.people.find((p) => p.id === rec.me.pid) || null : null;
    return rec?.me?.answer || null;
  }

  #saveData() {
    local.put({ id: this.id, title: this.event.title, summary: summarise(this.event), data: { event: this.event, people: this.people } });
  }

  async saveMine(person) {
    const { value, errors } = validatePerson(person, this.event);
    if (Object.keys(errors).length) throw new ApiError(400, { error: Object.values(errors)[0] });
    local.name = value.name;
    if (this.admin) {
      const rec = this.record;
      const pid = rec.me?.pid || randomId(8);
      const saved = { ...value, id: pid, updatedAt: Date.now() };
      this.people = [...this.people.filter((p) => p.id !== pid && p.name.toLowerCase() !== value.name.toLowerCase()), saved];
      local.put({ id: this.id, me: { pid } });
      this.#saveData();
      return { reply: null };
    }
    const answer = { ...value, id: 'me', updatedAt: Date.now() };
    local.put({ id: this.id, me: { answer } });
    await this.load();
    const code = await pack(replyData(this.id, answer));
    return { reply: linkTo(pageBase(), 'r', code) };
  }

  /** The organiser adds a friend's reply link. Returns { person, replaced }. */
  async addReply(text) {
    const code = String(text).trim().replace(/^.*#r=/, '');
    const { person } = readReply(await unpack(code), this.event);
    const old = this.people.find((p) => p.name.toLowerCase() === person.name.toLowerCase());
    if (!this.event.final) person.rsvp = old?.rsvp || null;
    const saved = { ...person, id: old?.id || randomId(8), updatedAt: Date.now() };
    this.people = old ? this.people.map((p) => (p === old ? saved : p)) : [...this.people, saved];
    this.#saveData();
    return { person: saved, replaced: !!old };
  }

  async updateEvent(changes) {
    const merged = { ...this.event, ...changes };
    const { value, errors } = validateEvent(merged);
    if (Object.keys(errors).length) throw new ApiError(400, { error: Object.values(errors)[0] });
    const gridChanged = ['kind', 'dates', 'start', 'end', 'step'].some((k) => JSON.stringify(value[k]) !== JSON.stringify(this.event[k]));
    if (gridChanged && this.people.some((p) => p.avail.length)) {
      throw new ApiError(409, { error: "People have already marked when they're free, so the days and times can't change now. Make a new event instead." });
    }
    if ('final' in changes) value.final = changes.final ? cleanFinal(changes.final, value) : null;
    this.event = { ...value, id: this.id };
    this.#saveData();
  }

  async removePerson(pid) {
    this.people = this.people.filter((p) => p.id !== pid);
    this.#saveData();
  }

  async deleteEvent() { local.forget(this.id); }

  /** The invite: a snapshot of the event and everyone's answers so far. */
  async shareLink() {
    return linkTo(pageBase(), 'i', await pack(inviteData(this.event, this.people)));
  }
}

export function createLinkEvent(event) {
  const id = randomId(12);
  const saved = { ...event, id };
  local.put({ id, mode: 'link', role: 'organiser', title: event.title, summary: summarise(event), data: { event: saved, people: [] } });
  return id;
}

/** Opens an invite link (#i=...) and saves it in this browser. Returns the event id. */
export async function openInvite(code) {
  const { id, event, people } = readInvite(await unpack(code));
  const rec = local.get(id);
  if (rec?.role === 'organiser') return id; // the organiser's own copy is the real one
  local.put({ id, mode: 'link', role: 'guest', title: event.title, summary: summarise(event), data: { event, people } });
  return id;
}

/** Reads a reply link (#r=...) far enough to find its event. */
export async function peekReply(code) {
  return readReply(await unpack(code), null);
}

/** The right kind of session for an event id. */
export async function sessionFor(id) {
  const rec = local.get(id);
  if (rec?.mode === 'link') return new LinkSession(id).load();
  const backend = await detectBackend();
  if (backend.mode !== 'server' && !rec) throw new ApiError(404, { error: "This event isn't saved in this browser, and there's no server to look it up on. Open the invite link you were sent." });
  return new ServerSession(id).load();
}

/** A short line for the home page: the chosen time, or the span of days. */
export function summarise(event) {
  return { dates: [event.dates[0], event.dates[event.dates.length - 1]], final: event.final || null, kind: event.kind, tz: event.tz };
}
