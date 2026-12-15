// Trips (each with its travellers, packing list, itinerary and expenses), your
// own packing templates and settings, saved in this browser's localStorage.
// normalize* clean every save, every restored file and every shared link;
// the store has no DOM, so it is unit-tested with an in-memory storage.
import { CURRENCIES } from './money.js';
import { isISO } from './dates.js';
import { CATEGORIES } from './packing.js';
import { RADIUS_OPTIONS, DEFAULT_RADIUS } from './nearby.js';

export const STORAGE_KEY = 'trip-planner:v1';
export const KINDS = { beach: 'Beach', ski: 'Ski', work: 'Work trip', city: 'City break', other: 'Other' };
export const PLAN_KINDS = { travel: 'Travel', stay: 'Stay', activity: 'Activity', food: 'Food', other: 'Other' };
export const COST_CATS = ['Lodging', 'Travel', 'Food', 'Activities', 'Groceries', 'Other'];

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const date = v => (isISO(v) ? v : '');
const time = v => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');
const coord = (v, lim) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) && Math.abs(n) <= lim ? Math.round(n * 1e6) / 1e6 : null; };

/** Money as people type it ("$1,234.50", "12,5"); null when empty or unreadable. */
export function amount(v) {
  if (v === '' || v == null) return null;
  let s = typeof v === 'number' ? String(v) : String(v).trim();
  if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  const n = Number(s.replace(/[^\d.]/g, ''));
  if (s.replace(/[^\d]/g, '') === '' || !Number.isFinite(n) || n < 0 || n > 1e8) return null;
  return Math.round(n * 100) / 100;
}

/** Keeps the first of each id. */
function uniq(list, fn, max) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, max).map(fn).filter(x => !seen.has(x.id) && seen.add(x.id));
}

export function normalizeDestination(d) {
  const label = str(d?.label, 120);
  if (!label) return null;
  const lat = coord(d?.lat, 90);
  const lng = coord(d?.lng, 180);
  return lat != null && lng != null ? { label, lat, lng } : { label, lat: null, lng: null };
}

export function normalizeTraveller(t) {
  return { id: str(t?.id, 80) || uid(), name: str(t?.name, 60) || 'Traveller', friendId: str(t?.friendId, 80) };
}

export function normalizePacking(p) {
  const qty = Math.round(Number(p?.qty));
  return {
    id: str(p?.id, 80) || uid(),
    name: str(p?.name, 80) || 'Item',
    cat: CATEGORIES.includes(p?.cat) ? p.cat : 'Other',
    qty: Number.isFinite(qty) && qty >= 1 ? Math.min(99, qty) : 1,
    packed: !!p?.packed,
  };
}

export function normalizePlan(p) {
  return {
    id: str(p?.id, 80) || uid(),
    date: date(p?.date),
    time: time(p?.time),
    title: str(p?.title, 100) || 'Plan',
    kind: PLAN_KINDS[p?.kind] ? p.kind : 'activity',
    place: str(p?.place, 160),
    ref: str(p?.ref, 60),
    note: str(p?.note, 600),
  };
}

export function normalizeExpense(e) {
  return {
    id: str(e?.id, 80) || uid(),
    kind: e?.kind === 'payment' ? 'payment' : 'expense',
    title: str(e?.title, 80) || (e?.kind === 'payment' ? 'Payment' : 'Expense'),
    amount: amount(e?.amount) ?? 0,
    paidBy: str(e?.paidBy, 80),
    among: (Array.isArray(e?.among) ? e.among : []).slice(0, 30).map(x => str(x, 80)).filter(Boolean),
    cat: COST_CATS.includes(e?.cat) ? e.cat : 'Other',
    date: date(e?.date),
  };
}

export function normalizeTrip(t) {
  let travellers = uniq(t?.travellers, normalizeTraveller, 30);
  if (!travellers.length) travellers = [normalizeTraveller({ name: 'Me' })];
  const ids = new Set(travellers.map(x => x.id));
  const start = date(t?.start);
  let end = date(t?.end);
  if (start && end && end < start) end = start;
  const expenses = uniq(t?.expenses, normalizeExpense, 500).map(e => ({
    ...e,
    paidBy: ids.has(e.paidBy) ? e.paidBy : travellers[0].id,
    among: [...new Set(e.among.filter(id => ids.has(id)))],
  }));
  return {
    id: str(t?.id, 80) || uid(),
    name: str(t?.name, 80) || 'My trip',
    kind: KINDS[t?.kind] ? t.kind : 'other',
    start,
    end,
    destination: normalizeDestination(t?.destination),
    notes: str(t?.notes, 1000),
    travellers,
    packing: uniq(t?.packing, normalizePacking, 400),
    itinerary: uniq(t?.itinerary, normalizePlan, 300),
    expenses,
    createdAt: str(t?.createdAt, 40) || new Date().toISOString(),
    updatedAt: str(t?.updatedAt, 40) || str(t?.createdAt, 40) || new Date().toISOString(),
  };
}

/** A packing template of your own: { id, name, items: [{ n, c, q }] }. */
export function normalizeTemplate(t) {
  return {
    id: str(t?.id, 80) || uid(),
    name: str(t?.name, 50) || 'My template',
    items: (Array.isArray(t?.items) ? t.items : []).slice(0, 200)
      .map(i => ({ n: str(i?.n, 80), c: CATEGORIES.includes(i?.c) ? i.c : 'Other', q: Math.min(99, Math.max(1, Math.round(Number(i?.q)) || 1)) }))
      .filter(i => i.n),
  };
}

export function defaultSettings() {
  return { currency: 'USD', radius: DEFAULT_RADIUS };
}
export function normalizeSettings(raw) {
  const r = Number(raw?.radius);
  return {
    currency: CURRENCIES[raw?.currency] ? raw.currency : 'USD',
    radius: RADIUS_OPTIONS.includes(r) ? r : DEFAULT_RADIUS,
  };
}

export function emptyState() {
  return { version: 1, trips: [], templates: [], settings: defaultSettings() };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  return {
    version: 1,
    trips: uniq(raw.trips, normalizeTrip, 200),
    templates: uniq(raw.templates, normalizeTemplate, 50),
    settings: normalizeSettings(raw.settings),
  };
}

const LISTS = { packing: normalizePacking, itinerary: normalizePlan, expenses: normalizeExpense, travellers: normalizeTraveller };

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
  /** Changes one trip with fn(trip) and cleans it again. Returns fn's result. */
  function change(tripId, fn) {
    return commit(s => {
      const i = s.trips.findIndex(t => t.id === tripId);
      if (i < 0) return null;
      const draft = structuredClone(s.trips[i]);
      const result = fn(draft);
      s.trips[i] = normalizeTrip({ ...draft, id: tripId, updatedAt: new Date().toISOString() });
      return result === undefined ? s.trips[i] : result;
    });
  }

  const api = {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    trip: id => state.trips.find(t => t.id === id) || null,

    /** Adds or updates a trip's details (name, kind, dates, destination, notes). */
    saveTrip(data) {
      return commit(s => {
        const i = s.trips.findIndex(t => t.id === data.id);
        const prev = i >= 0 ? s.trips[i] : null;
        const t = normalizeTrip({ ...(prev || {}), ...data, updatedAt: new Date().toISOString() });
        if (i >= 0) s.trips[i] = t; else s.trips.push(t);
        return t;
      });
    },
    /** Removes a trip. Returns what restoreTrip needs to undo it. */
    removeTrip(id) {
      return commit(s => {
        const index = s.trips.findIndex(t => t.id === id);
        return index < 0 ? null : { index, trip: s.trips.splice(index, 1)[0] };
      });
    },
    restoreTrip(undo) {
      if (!undo) return;
      commit(s => { if (!s.trips.some(t => t.id === undo.trip.id)) s.trips.splice(Math.min(undo.index, s.trips.length), 0, undo.trip); });
    },
    /** Saves a trip from a shared link, replacing your copy of the same trip. */
    importTrip(trip) {
      return commit(s => {
        const t = normalizeTrip(trip);
        const i = s.trips.findIndex(x => x.id === t.id);
        if (i >= 0) {
          // Keep your own links to Friend Atlas for travellers who are still on the trip.
          const mine = new Map(s.trips[i].travellers.map(x => [x.id, x.friendId]));
          t.travellers = t.travellers.map(x => ({ ...x, friendId: x.friendId || mine.get(x.id) || '' }));
          s.trips[i] = t;
        } else s.trips.push(t);
        return t;
      });
    },

    /** Adds or updates an item in one of a trip's lists (packing, itinerary, expenses, travellers). */
    saveItem(tripId, list, data) {
      const clean = LISTS[list];
      return change(tripId, t => {
        const item = clean({ ...(t[list].find(x => x.id === data.id) || {}), ...data });
        const i = t[list].findIndex(x => x.id === item.id);
        if (i >= 0) t[list][i] = item; else t[list].push(item);
        return item;
      });
    },
    /** Removes an item. Returns what restoreItem needs to undo it, or null. */
    removeItem(tripId, list, id) {
      return change(tripId, t => {
        const index = t[list].findIndex(x => x.id === id);
        return index < 0 ? null : { tripId, list, index, item: t[list].splice(index, 1)[0] };
      });
    },
    restoreItem(undo) {
      if (!undo) return;
      change(undo.tripId, t => { if (!t[undo.list].some(x => x.id === undo.item.id)) t[undo.list].splice(undo.index, 0, undo.item); });
    },
    /** A traveller who paid for something or shares an expense can't be removed. */
    travellerInUse(trip, id) {
      return trip.expenses.some(e => e.paidBy === id || e.among.includes(id));
    },

    addPacking(tripId, items) {
      return change(tripId, t => { t.packing.push(...items.map(normalizePacking)); return items.length; });
    },
    setPacked(tripId, itemId, packed) {
      change(tripId, t => { const i = t.packing.find(x => x.id === itemId); if (i) i.packed = !!packed; });
    },
    unpackAll(tripId) { change(tripId, t => { for (const i of t.packing) i.packed = false; }); },
    clearPacking(tripId) {
      return change(tripId, t => { const old = t.packing; t.packing = []; return old; });
    },
    restorePacking(tripId, items) { change(tripId, t => { t.packing = items; }); },

    saveTemplate(data) {
      return commit(s => {
        const t = normalizeTemplate(data);
        const i = s.templates.findIndex(x => x.id === t.id);
        if (i >= 0) s.templates[i] = t; else s.templates.push(t);
        return t;
      });
    },
    removeTemplate(id) { commit(s => { s.templates = s.templates.filter(t => t.id !== id); }); },

    setSettings(patch) { commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); }); },

    exportJSON() {
      return JSON.stringify({ app: 'trip-planner', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces everything with a backup file's contents. Returns the number of trips. */
    importJSON(text) {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.trips)) throw new Error('This file is not a Trip Planner backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.trips.length;
    },
  };
  return api;
}
