// What's in the pantry, fridge and freezer, saved in this browser's
// localStorage. normalize* clean every save and every restored file; the
// store has no DOM, so it's unit-tested with an in-memory storage.
// Meal Planner, the Shopping List and Coming up read this data (with this
// file's normalizeState) but never change it.
import { isISO, todayISO } from './dates.js';

export const STORAGE_KEY = 'pantry:v1';

export const PLACES = [
  { id: 'pantry', name: 'Pantry', emoji: '🥫', blurb: 'Cupboards and shelves' },
  { id: 'fridge', name: 'Fridge', emoji: '🥛', blurb: 'In the fridge' },
  { id: 'freezer', name: 'Freezer', emoji: '🧊', blurb: 'In the freezer' },
];
export const placeOf = id => PLACES.find(p => p.id === id) || PLACES[0];

/** Units you can pick: [id, one, many]. '' counts things ("3 onions"). Meal Planner reads the same words. */
export const UNITS = [
  ['', 'item', 'items'], ['can', 'can', 'cans'], ['jar', 'jar', 'jars'], ['bottle', 'bottle', 'bottles'],
  ['bag', 'bag', 'bags'], ['box', 'box', 'boxes'], ['package', 'package', 'packages'], ['carton', 'carton', 'cartons'],
  ['container', 'container', 'containers'], ['loaf', 'loaf', 'loaves'], ['bunch', 'bunch', 'bunches'], ['head', 'head', 'heads'],
  ['serving', 'serving', 'servings'], ['lb', 'lb', 'lb'], ['oz', 'oz', 'oz'], ['g', 'g', 'g'], ['kg', 'kg', 'kg'],
  ['gallon', 'gallon', 'gallons'], ['quart', 'quart', 'quarts'], ['l', 'liter', 'liters'], ['ml', 'ml', 'ml'], ['cup', 'cup', 'cups'],
];
const UNIT_IDS = new Set(UNITS.map(u => u[0]));
export const MAX_ITEMS = 1000;

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const str = (v, max = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** An amount from 0 up (2 decimals), or null when blank or unreadable ("some"). */
export function amount(v) {
  if (v == null) return null;
  const clean = String(v).replace(',', '.').replace(/[^\d.]/g, '');
  if (!/\d/.test(clean)) return null;
  const n = Number(clean);
  if (!Number.isFinite(n)) return null;
  return Math.min(Math.round(n * 100) / 100, 99999);
}

export function defaultSettings() {
  return {
    soonDays: 3, // "Use soon" means a use-by date within this many days
  };
}

export function normalizeSettings(raw) {
  const d = defaultSettings();
  const n = Math.round(Number(raw?.soonDays));
  return { soonDays: Number.isFinite(n) && n >= 0 ? Math.min(n, 30) : d.soonDays };
}

export function normalizeItem(raw, today = todayISO()) {
  const place = PLACES.some(p => p.id === raw?.place) ? raw.place : 'pantry';
  const unit = UNIT_IDS.has(raw?.unit) ? raw.unit : '';
  return {
    id: str(raw?.id, 80) || uid(),
    name: str(raw?.name, 80) || 'Something',
    emoji: str(raw?.emoji, 8),
    place,
    qty: amount(raw?.qty),
    unit,
    useBy: isISO(raw?.useBy) ? raw.useBy : '',
    lowAt: amount(raw?.lowAt),
    notes: str(raw?.notes, 300),
    addedOn: isISO(raw?.addedOn) ? raw.addedOn : today,
  };
}

export function emptyState() {
  return { version: 1, items: [], settings: defaultSettings() };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const seen = new Set();
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .filter(x => x && typeof x === 'object')
    .map(x => normalizeItem(x))
    .filter(x => !seen.has(x.id) && seen.add(x.id))
    .slice(0, MAX_ITEMS);
  return { version: 1, items, settings: normalizeSettings(raw.settings) };
}

// ---------- The store ----------

export function createStore(storage = globalThis.localStorage) {
  let state = emptyState();
  let saveError = null;
  try {
    const saved = storage?.getItem(STORAGE_KEY);
    if (saved) state = normalizeState(JSON.parse(saved));
  } catch { /* unreadable: start fresh, keep the old text untouched */ }
  const listeners = new Set();

  function save() {
    try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); saveError = null; } catch (e) { saveError = e; }
  }
  function commit(fn, { quiet = false } = {}) {
    const result = fn(state);
    save();
    if (!quiet) listeners.forEach(l => l(state));
    return result;
  }
  const find = id => state.items.find(x => x.id === id) || null;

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
    item: find,

    /** Adds a new item, or changes one when `data.id` is already there. Returns the saved item. */
    saveItem(data) {
      return commit(s => {
        const prev = s.items.find(x => x.id === data.id);
        const it = normalizeItem({ ...(prev || {}), ...data });
        if (prev) s.items[s.items.indexOf(prev)] = it;
        else if (s.items.length < MAX_ITEMS) s.items.unshift(it);
        else return null;
        return it;
      });
    },
    /**
     * Uses some up (or adds some back with a negative `by`). Things with no
     * amount ("some rice") can't be counted down. Returns { item, out }.
     */
    use(id, by = 1) {
      return commit(s => {
        const it = s.items.find(x => x.id === id);
        if (!it || it.qty == null) return { item: it || null, out: false };
        it.qty = Math.max(0, Math.round((it.qty - by) * 100) / 100);
        return { item: it, out: it.qty === 0 };
      });
    },
    /** Removes an item. Returns what undoRemove needs. */
    remove(id) {
      return commit(s => {
        const index = s.items.findIndex(x => x.id === id);
        if (index < 0) return null;
        return { item: s.items.splice(index, 1)[0], index };
      });
    },
    undoRemove(undo) {
      if (!undo) return;
      commit(s => { if (!s.items.some(x => x.id === undo.item.id)) s.items.splice(Math.min(undo.index, s.items.length), 0, undo.item); });
    },
    /** Removes several (for example everything past its date). Returns what undoRemoveMany needs. */
    removeMany(ids) {
      return commit(s => {
        const gone = [];
        s.items = s.items.filter((x, index) => (ids.includes(x.id) ? (gone.push({ item: x, index }), false) : true));
        return gone;
      });
    },
    undoRemoveMany(gone) {
      if (!gone?.length) return;
      commit(s => { for (const g of gone) if (!s.items.some(x => x.id === g.item.id)) s.items.splice(Math.min(g.index, s.items.length), 0, g.item); });
    },

    setSettings(patch) { commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); }); },

    exportJSON() { return JSON.stringify({ app: 'pantry', exportedAt: new Date().toISOString(), ...state }, null, 2); },
    /** Replaces everything with a backup file's contents. Returns the number of items. */
    importJSON(json) {
      const data = JSON.parse(json);
      if (!data || typeof data !== 'object' || !Array.isArray(data.items) || (data.app && data.app !== 'pantry')) throw new Error('This file is not a Pantry & Freezer backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.items.length;
    },
    clear() { commit(s => Object.assign(s, emptyState())); },
  };
}
