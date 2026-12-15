// What expires and when, saved in this browser's localStorage. Only labels
// and dates are kept: there is no field for an ID, licence, plate, policy or
// member number, and anything that looks like one is stripped out of the
// text fields. normalize* clean every save and every restored file; the
// store has no DOM, so it is unit-tested with an in-memory storage.
import { KINDS, kindOf } from './kinds.js';
import { isISO, todayISO, addDays, addInterval, daysBetween, longDate } from './dates.js';

export const STORAGE_KEY = 'expiry-tracker:v1';
export const ALARMS = ['day', 'before', 'week', 'none'];
const KIND_KEYS = new Set(KINDS.map(k => k.key));

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

/** A run of six or more digits (spaces, dots and dashes between them allowed): an ID, policy or member number. */
const NUMBER_RUN = /\d(?:[\s.\-/]?\d){5,}/g;
/** True when text has something that looks like an ID or account number. */
export const hasNumber = text => typeof text === 'string' && new RegExp(NUMBER_RUN.source).test(text);
/** Takes anything that looks like an ID or account number out of text. */
export const scrubNumbers = text => String(text ?? '').replace(NUMBER_RUN, '').replace(/\s{2,}/g, ' ').trim();

const str = (v, max = 120) => (typeof v === 'string' ? scrubNumbers(v).slice(0, max).trim() : '');
const int = (v, min, max, d) => {
  if (v == null || v === '') return d;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  return Number.isInteger(n) && n >= min && n <= max ? n : d;
};
/** A renewal web page: http(s) only, no other schemes. */
function link(v) {
  if (typeof v !== 'string' || !v.trim()) return '';
  try {
    const u = new URL(v.trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') && v.trim().length <= 400 ? u.href : '';
  } catch { return ''; }
}

export function defaultSettings() {
  return { alarm: 'day', alarmHour: 9 };
}
export function normalizeSettings(raw) {
  const d = defaultSettings();
  return {
    alarm: ALARMS.includes(raw?.alarm) ? raw.alarm : d.alarm,
    alarmHour: int(raw?.alarmHour, 0, 23, d.alarmHour),
  };
}

/** One thing that expires. */
export function normalizeItem(x) {
  const kind = KIND_KEYS.has(x?.kind) ? x.kind : 'other';
  const k = kindOf(kind);
  const unit = x?.unit === 'month' ? 'month' : x?.unit === 'year' ? 'year' : k.unit;
  const history = (Array.isArray(x?.history) ? x.history : [])
    .filter(h => isISO(h?.on))
    .map(h => ({ on: h.on, from: isISO(h.from) ? h.from : '', to: isISO(h.to) ? h.to : '' }))
    .sort((a, b) => b.on.localeCompare(a.on))
    .slice(0, 50);
  return {
    id: (typeof x?.id === 'string' && x.id.trim().slice(0, 80)) || uid(),
    kind,
    label: str(x?.label, 80) || k.label,
    person: str(x?.person, 40),
    expires: isISO(x?.expires) ? x.expires : '',
    lead: int(x?.lead, 0, 730, k.lead),
    every: int(x?.every, 0, unit === 'month' ? 120 : 20, k.every),
    unit,
    link: link(x?.link),
    renewing: x?.renewing === true,
    archived: x?.archived === true,
    history,
  };
}

export function emptyState() {
  return { version: 1, items: [], settings: defaultSettings() };
}

export function normalizeState(raw) {
  const ids = new Set();
  const items = [];
  for (const x of Array.isArray(raw?.items) ? raw.items.slice(0, 500) : []) {
    const item = normalizeItem(x);
    if (ids.has(item.id)) item.id = uid();
    ids.add(item.id);
    items.push(item);
  }
  return { version: 1, items, settings: normalizeSettings(raw?.settings) };
}

// ---------- Working out what's due ----------

/** "Passport (Nikhil)". */
export const nameOf = i => (i.person ? `${i.label} (${i.person})` : i.label);

/** The day to start renewing. */
export const renewFrom = i => (i.expires ? addDays(i.expires, -i.lead) : '');

/**
 * 'nodate', 'expired', 'renewing' (applied, waiting for the new one),
 * 'due' (time to renew) or 'ok'.
 */
export function status(i, today = todayISO()) {
  if (!i.expires) return 'nodate';
  if (i.expires < today) return 'expired';
  if (i.renewing) return 'renewing';
  if (renewFrom(i) <= today) return 'due';
  return 'ok';
}

/** The suggested new expiry date after renewing: one cycle on from the old date (or from today if it had already run out). */
export function suggestNext(i, today = todayISO()) {
  if (!i.every) return '';
  const base = i.expires && i.expires >= today ? i.expires : today;
  return addInterval(base, i.every, i.unit);
}

/** Everything sorted the way the overview lists it: soonest expiry first, no date last. */
export const byExpiry = (a, b) => (a.expires || '9999').localeCompare(b.expires || '9999') || nameOf(a).localeCompare(nameOf(b));

/** Everyone named on an item, in order of first appearance. */
export const people = state => [...new Set(state.items.filter(i => !i.archived && i.person).map(i => i.person))];

/**
 * What the home page's "Coming up" shows for the next `window` days:
 * [{ date, level?, title, detail }]. Expired things are late; things that
 * expire this week, and renewal windows that open this week, are soon; a
 * renewal window that's already open stays listed (with no date) until the
 * thing is marked renewed or "renewal sent".
 */
export function comingUp(state, today = todayISO(), window = 7) {
  const end = addDays(today, window);
  const out = [];
  for (const i of state.items) {
    if (i.archived || !i.expires) continue;
    const name = nameOf(i);
    const from = renewFrom(i);
    if (i.expires < today) {
      out.push({ date: i.expires, level: 'late', title: `${name} expired`, detail: i.renewing ? 'Renewal sent' : 'Renew it as soon as you can' });
    } else if (i.expires <= end) {
      out.push({ date: i.expires, level: i.expires === today ? 'today' : 'soon', title: `${name} expires`, detail: i.renewing ? 'Renewal sent' : 'Renew it now' });
    } else if (i.renewing) {
      continue;
    } else if (from >= today && from <= end) {
      out.push({ date: from, level: from === today ? 'today' : 'soon', title: `Time to renew ${name}`, detail: `Expires ${longDate(i.expires)}` });
    } else if (from < today) {
      out.push({ date: null, level: 'soon', title: `Renew ${name}`, detail: `Expires ${longDate(i.expires)}` });
    }
  }
  return out;
}

/** Counts for the overview: expired, time to renew, renewal sent, fine. */
export function counts(state, today = todayISO()) {
  const c = { expired: 0, due: 0, renewing: 0, ok: 0, nodate: 0 };
  for (const i of state.items) if (!i.archived) c[status(i, today)]++;
  return c;
}

/** The next thing to expire (not archived, not already expired). */
export function nextToExpire(state, today = todayISO()) {
  return state.items.filter(i => !i.archived && i.expires && i.expires >= today).sort(byExpiry)[0] || null;
}

export const daysLeft = (i, today = todayISO()) => (i.expires ? daysBetween(today, i.expires) : null);

// ---------- The store ----------

export function createStore(storage = globalThis.localStorage) {
  let state = emptyState();
  let saveError = null;
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (text) state = normalizeState(JSON.parse(text));
  } catch { /* unreadable: start fresh, keep the old text untouched */ }
  const listeners = new Set();

  function save() {
    try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); saveError = null; } catch (e) { saveError = e; }
  }
  function commit(fn) {
    const result = fn(state);
    save();
    listeners.forEach(l => l(state));
    return result;
  }
  const copy = x => JSON.parse(JSON.stringify(x));

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Re-reads storage (another tab, or the home page's Quick add, saved). */
    reload() {
      try {
        const t = storage?.getItem(STORAGE_KEY);
        state = t ? normalizeState(JSON.parse(t)) : emptyState();
        listeners.forEach(l => l(state));
      } catch { /* keep what we have */ }
    },
    item: id => state.items.find(i => i.id === id) || null,

    saveItem(data) {
      return commit(s => {
        const prev = s.items.find(i => i.id === data.id);
        const item = normalizeItem({ ...(prev || {}), ...data });
        if (prev) s.items[s.items.indexOf(prev)] = item; else s.items.push(item);
        return item;
      });
    },
    removeItem(id) {
      return commit(s => {
        const index = s.items.findIndex(i => i.id === id);
        return index < 0 ? null : { item: s.items.splice(index, 1)[0], index };
      });
    },
    restoreItem({ item, index }) {
      commit(s => { if (!s.items.some(i => i.id === item.id)) s.items.splice(Math.min(index, s.items.length), 0, item); });
    },

    /** Records a renewal: the new expiry date, and the old one in the history. Returns the item as it was, for undo. */
    markRenewed(id, newExpiry, on = todayISO()) {
      return commit(s => {
        const i = s.items.find(x => x.id === id);
        if (!i || !isISO(newExpiry) || !isISO(on)) return null;
        const before = copy(i);
        i.history = [{ on, from: i.expires, to: newExpiry }, ...i.history].slice(0, 50);
        i.expires = newExpiry;
        i.renewing = false;
        return before;
      });
    },
    /** "Renewal sent": stops the renew-now nudge until the new date is in. */
    setRenewing(id, on) {
      commit(s => { const i = s.items.find(x => x.id === id); if (i) i.renewing = !!on; });
    },
    /** Puts an item back the way it was (after markRenewed). */
    restoreItemState(before) {
      commit(s => { const i = s.items.findIndex(x => x.id === before.id); if (i >= 0) s.items[i] = normalizeItem(before); });
    },

    setSettings(patch) {
      commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); });
    },

    exportJSON() {
      return JSON.stringify({ app: 'expiry-tracker', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces everything with a backup file's contents. Returns the number of items. */
    importJSON(text) {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.items)) throw new Error('This file is not a Document & ID Expiry Tracker backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.items.length;
    },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings })); },
  };
}
