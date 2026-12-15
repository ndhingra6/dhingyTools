// People, groups, the ledger of bills, IOUs and payments, and settings,
// saved in this browser's localStorage. normalize* clean every save and every
// restored file; the store has no DOM, so it is unit-tested with an
// in-memory storage. Money is stored as whole cents.
import { CURRENCIES } from './money.js';
import { ME, MODES } from './split.js';

export const STORAGE_KEY = 'bill-splitter:v1';
export const TYPES = { expense: 'Bill', iou: 'IOU', payment: 'Payment' };
export const METHODS = ['venmo', 'cash', 'zelle', 'paypal', 'apple', 'other'];
const MAX_CENTS = 1e9; // $10 million

export const uid = (prefix = '') => `${prefix}${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`}`;

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const text = (v, max = 1000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Whole cents within ±$10M (negatives only where allowed). */
const cents = (v, { neg = false } = {}) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || Math.abs(n) > MAX_CENTS) return 0;
  return neg ? n : Math.max(0, n);
};
/** A Venmo username without the @ (letters, digits, - and _). */
export const venmoHandle = v => str(v, 40).replace(/^@/, '').replace(/[^A-Za-z0-9_-]/g, '');

export function defaultSettings() {
  return { currency: 'USD', myName: '', myVenmo: '' };
}
export function normalizeSettings(raw) {
  const d = defaultSettings();
  return {
    currency: CURRENCIES[raw?.currency] ? raw.currency : d.currency,
    myName: str(raw?.myName, 40),
    myVenmo: venmoHandle(raw?.myVenmo),
  };
}

export function normalizePerson(p) {
  const id = str(p?.id, 80);
  return {
    id: id && id !== ME ? id : uid('p-'),
    name: str(p?.name, 80) || 'Friend',
    venmo: venmoHandle(p?.venmo),
    atlasId: str(p?.atlasId, 80),
    note: text(p?.note, 300),
    archived: !!p?.archived,
    createdAt: str(p?.createdAt, 40) || new Date().toISOString(),
  };
}

export function normalizeGroup(g, ids) {
  return {
    id: str(g?.id, 80) || uid('g-'),
    name: str(g?.name, 60) || 'Group',
    members: [...new Set((Array.isArray(g?.members) ? g.members : []).filter(m => m === ME || ids.has(m)))],
  };
}

/**
 * One ledger entry. Who can be ME or a person's id.
 *   expense: { title, payer, mode, totalCents, participants: [{ who, cents, weight }],
 *              items: [{ id, name, cents, who: [] }], taxCents, tipCents }
 *   payment: { from, to, cents, method }
 *   iou:     { person, direction: 'owesMe' | 'iOwe', cents, title }
 */
export function normalizeEntry(e, ids) {
  const ok = w => w === ME || ids.has(w);
  const type = TYPES[e?.type] ? e.type : 'expense';
  const base = {
    id: str(e?.id, 80) || uid('e-'),
    type,
    date: isISO(e?.date) ? e.date : todayISO(),
    title: str(e?.title, 80),
    note: text(e?.note, 500),
    createdAt: str(e?.createdAt, 40) || new Date().toISOString(),
    updatedAt: str(e?.updatedAt, 40) || '',
  };
  if (type === 'payment') {
    return { ...base, from: ok(e?.from) ? e.from : ME, to: ok(e?.to) ? e.to : ME, cents: cents(e?.cents), method: METHODS.includes(e?.method) ? e.method : 'venmo' };
  }
  if (type === 'iou') {
    return { ...base, person: ids.has(e?.person) ? e.person : '', direction: e?.direction === 'iOwe' ? 'iOwe' : 'owesMe', cents: cents(e?.cents) };
  }
  const mode = MODES[e?.mode] ? e.mode : 'equal';
  const seen = new Set();
  const participants = (Array.isArray(e?.participants) ? e.participants : [])
    .filter(p => ok(p?.who) && !seen.has(p.who) && seen.add(p.who))
    .map(p => ({ who: p.who, cents: cents(p.cents), weight: Math.min(1000, Math.max(0, Number(p.weight) || 0)) || (p.weight === 0 ? 0 : 1) }));
  const items = (Array.isArray(e?.items) ? e.items : []).slice(0, 500).map(it => ({
    id: str(it?.id, 80) || uid('i-'),
    name: str(it?.name, 80) || 'Item',
    cents: cents(it?.cents, { neg: true }),
    who: [...new Set((Array.isArray(it?.who) ? it.who : []).filter(w => seen.has(w)))],
  }));
  return {
    ...base,
    payer: ok(e?.payer) ? e.payer : ME,
    mode,
    totalCents: cents(e?.totalCents),
    participants,
    items,
    taxCents: cents(e?.taxCents),
    tipCents: cents(e?.tipCents),
  };
}

export function emptyState() {
  return { version: 1, people: [], groups: [], entries: [], settings: defaultSettings() };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const seen = new Set();
  const people = (Array.isArray(raw.people) ? raw.people : []).map(normalizePerson).filter(p => !seen.has(p.id) && seen.add(p.id));
  const ids = new Set(people.map(p => p.id));
  const gseen = new Set();
  const groups = (Array.isArray(raw.groups) ? raw.groups : []).map(g => normalizeGroup(g, ids)).filter(g => !gseen.has(g.id) && gseen.add(g.id));
  const eseen = new Set();
  const entries = (Array.isArray(raw.entries) ? raw.entries : []).map(e => normalizeEntry(e, ids)).filter(e => !eseen.has(e.id) && eseen.add(e.id));
  return { version: 1, people, groups, entries, settings: normalizeSettings(raw.settings) };
}

export function createStore(storage = globalThis.localStorage) {
  let state = emptyState();
  let saveError = null;
  try {
    const t = storage?.getItem(STORAGE_KEY);
    if (t) state = normalizeState(JSON.parse(t));
  } catch { /* unreadable: start fresh, keep the old text untouched */ }
  const listeners = new Set();
  const ids = () => new Set(state.people.map(p => p.id));

  function save() {
    try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); saveError = null; } catch (e) { saveError = e; }
  }
  function commit(fn) {
    const result = fn(state);
    save();
    listeners.forEach(l => l(state));
    return result;
  }
  const upsert = (list, item) => {
    const i = list.findIndex(x => x.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    return item;
  };

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    person: id => state.people.find(p => p.id === id) || null,
    entry: id => state.entries.find(e => e.id === id) || null,
    group: id => state.groups.find(g => g.id === id) || null,
    /** "You" for ME, otherwise the person's name. */
    nameOf(id, { me = 'You' } = {}) {
      if (id === ME) return me;
      return state.people.find(p => p.id === id)?.name || 'Someone removed';
    },

    // People
    savePerson(data) {
      return commit(s => upsert(s.people, normalizePerson({ ...(s.people.find(p => p.id === data.id) || {}), ...data })));
    },
    /** Adds Friend Atlas friends not already here (by link or same name). Returns how many were added. */
    addFromAtlas(friends) {
      return commit(s => {
        const linked = new Set(s.people.map(p => p.atlasId).filter(Boolean));
        const names = new Set(s.people.map(p => p.name.toLowerCase()));
        let added = 0;
        for (const f of friends) {
          if (!f?.id || linked.has(f.id)) continue;
          const same = s.people.find(p => !p.atlasId && p.name.toLowerCase() === String(f.name).toLowerCase());
          if (same) { same.atlasId = f.id; continue; }
          if (names.has(String(f.name).toLowerCase())) continue;
          s.people.push(normalizePerson({ name: f.name, atlasId: f.id }));
          added++;
        }
        return added;
      });
    },
    /** True when a person is in any entry (they can be archived, not removed). */
    isUsed(id) {
      return state.entries.some(e => e.payer === id || e.from === id || e.to === id || e.person === id || (e.participants || []).some(p => p.who === id));
    },
    removePerson(id) {
      return commit(s => {
        if (this.isUsed(id)) return false;
        s.people = s.people.filter(p => p.id !== id);
        for (const g of s.groups) g.members = g.members.filter(m => m !== id);
        return true;
      });
    },

    // Groups
    saveGroup(data) {
      return commit(s => upsert(s.groups, normalizeGroup({ ...(s.groups.find(g => g.id === data.id) || {}), ...data }, ids())));
    },
    removeGroup(id) { commit(s => { s.groups = s.groups.filter(g => g.id !== id); }); },

    // Entries
    saveEntry(data) {
      return commit(s => {
        const prev = s.entries.find(e => e.id === data.id);
        return upsert(s.entries, normalizeEntry({ ...(prev || {}), ...data, updatedAt: new Date().toISOString() }, ids()));
      });
    },
    /** Removes an entry. Returns what restoreEntry needs to undo it. */
    removeEntry(id) {
      return commit(s => {
        const index = s.entries.findIndex(e => e.id === id);
        if (index < 0) return null;
        return { item: s.entries.splice(index, 1)[0], index };
      });
    },
    restoreEntry(undo) {
      commit(s => { if (undo && !s.entries.some(e => e.id === undo.item.id)) s.entries.splice(Math.min(undo.index, s.entries.length), 0, undo.item); });
    },

    setSettings(patch) { commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); }); },

    exportJSON() {
      return JSON.stringify({ app: 'bill-splitter', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces everything with a backup file's contents. Returns the number of entries. */
    importJSON(t) {
      const data = JSON.parse(t);
      if (!data || typeof data !== 'object' || !Array.isArray(data.people) || !Array.isArray(data.entries)) throw new Error('This file is not a Bill Splitter backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.entries.length;
    },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings })); },
  };
}
