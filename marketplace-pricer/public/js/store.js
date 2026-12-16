// Items for sale and settings, saved in this browser's localStorage.
// normalize* clean every save and every restored file; the store has no DOM,
// so it is unit-tested with an in-memory storage.
import { CURRENCIES } from './money.js';
import { CONDITIONS, CATEGORIES, PLACES } from './pricing.js';
import { GARAGE, STICKER_SIZES, parseQuickList } from './garage.js';

export const STORAGE_KEY = 'mkt-pricer:v1';
export const STATUSES = { listed: 'For sale', pending: 'Pending', sold: 'Sold' };

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** A number of 0 or more as people type it ("$1,234.50", "12,5"); null when empty or unreadable. */
export function quantity(v, { max = 1e9, digits = 2 } = {}) {
  if (v === '' || v == null) return null;
  let s = typeof v === 'number' ? String(v) : String(v).trim();
  if (/^\d+,\d+$/.test(s) && !/^[1-9]\d{0,2},\d{3}$/.test(s)) s = s.replace(',', '.');
  const n = Number(s.replace(/[^\d.]/g, ''));
  if (s.replace(/[^\d]/g, '') === '' || !Number.isFinite(n) || n < 0 || n > max) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Photos are small JPEG/PNG/WebP data URLs made in the browser; anything else is dropped. */
export const MAX_PHOTO = 200000;
const photo = v => (typeof v === 'string' && v.length <= MAX_PHOTO && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '');

export function defaultSettings() {
  return {
    currency: 'USD',
    staleDays: 14,
    pageTitle: 'Things for sale',
    pageNote: 'Message me to ask about anything or to arrange pickup.',
    pageShowSold: false,
    stickerSize: 'medium',
    stickerNote: GARAGE,
  };
}

export function normalizeSettings(raw) {
  const d = defaultSettings();
  const days = quantity(raw?.staleDays, { max: 365, digits: 0 });
  return {
    currency: CURRENCIES[raw?.currency] ? raw.currency : d.currency,
    staleDays: days >= 1 ? days : d.staleDays,
    pageTitle: typeof raw?.pageTitle === 'string' ? str(raw.pageTitle, 80) : d.pageTitle,
    pageNote: typeof raw?.pageNote === 'string' ? str(raw.pageNote, 400) : d.pageNote,
    pageShowSold: !!raw?.pageShowSold,
    stickerSize: STICKER_SIZES[raw?.stickerSize] ? raw.stickerSize : d.stickerSize,
    stickerNote: typeof raw?.stickerNote === 'string' ? str(raw.stickerNote, 30) : d.stickerNote,
  };
}

/** One item. Sold items keep what they sold for, when, where and the fees. */
export function normalizeItem(raw) {
  const status = STATUSES[raw?.status] ? raw.status : 'listed';
  const listedDate = isISO(raw?.listedDate) ? raw.listedDate : isoToday();
  const history = (Array.isArray(raw?.history) ? raw.history : []).slice(-30)
    .map(x => ({ date: isISO(x?.date) ? x.date : listedDate, price: quantity(x?.price) ?? 0 }));
  const item = {
    id: str(raw?.id, 80) || uid(),
    name: str(raw?.name, 80) || 'Untitled item',
    category: CATEGORIES[raw?.category] ? raw.category : 'other',
    condition: CONDITIONS[raw?.condition] ? raw.condition : 'good',
    price: quantity(raw?.price) ?? 0,
    floor: quantity(raw?.floor),
    paid: quantity(raw?.paid),
    years: quantity(raw?.years, { max: 100, digits: 1 }),
    description: str(raw?.description, 1000),
    where: PLACES.includes(raw?.where) ? raw.where : '',
    listedDate,
    history,
    status,
    soldPrice: status === 'sold' ? (quantity(raw?.soldPrice) ?? quantity(raw?.price) ?? 0) : null,
    soldDate: status === 'sold' ? (isISO(raw?.soldDate) ? raw.soldDate : isoToday()) : null,
    fees: status === 'sold' ? (quantity(raw?.fees) ?? 0) : null,
    onPage: raw?.onPage !== false,
    /** In the garage sale (gets a price sticker and shows in the sale-day tally). */
    garage: !!raw?.garage,
    /** A garage sale of something with no item of its own (a quick sale). */
    quick: !!raw?.quick,
    /** Sticker number, so items with the same name can be told apart. */
    code: Number.isInteger(raw?.code) && raw.code > 0 && raw.code < 1e6 ? raw.code : null,
    photo: photo(raw?.photo),
    createdAt: str(raw?.createdAt, 40) || new Date().toISOString(),
  };
  return item;
}

export function emptyState() {
  return { version: 1, items: [], settings: defaultSettings(), nextCode: 1 };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const seen = new Set();
  const items = (Array.isArray(raw.items) ? raw.items : []).map(normalizeItem).filter(x => !seen.has(x.id) && seen.add(x.id));
  const codes = new Set();
  for (const it of items) if (it.code != null) { if (codes.has(it.code)) it.code = null; else codes.add(it.code); }
  // Sticker numbers count on from a saved counter, so one is never handed out twice.
  const saved = Number.isInteger(raw.nextCode) && raw.nextCode > 0 && raw.nextCode < 1e6 ? raw.nextCode : 1;
  const nextCode = Math.max(saved, ...items.map(i => (i.code || 0) + 1));
  return { version: 1, items, settings: normalizeSettings(raw.settings), nextCode };
}

/** Example items for "Try it with examples", dated relative to today. */
export function exampleItems(today = isoToday()) {
  const ago = n => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  return [
    { name: 'IKEA Poäng armchair', category: 'furniture', condition: 'good', paid: 129, years: 4, price: 45, floor: 35, listedDate: ago(20), where: 'Facebook Marketplace', description: 'Birch frame, beige cushion. Smoke-free home. Pickup only.' },
    { name: 'Kids’ bike, 16 inch', category: 'sports', condition: 'likenew', paid: 180, years: 1, price: 90, floor: 75, listedDate: ago(5), where: 'Facebook Marketplace', description: 'Training wheels included. Outgrown after one summer.' },
    { name: 'Nintendo Switch Lite', category: 'electronics', condition: 'good', paid: 199, years: 3, price: 110, floor: 95, listedDate: ago(9), status: 'pending', where: 'OfferUp', description: 'Turquoise, with charger and case. Small scratch on the back.' },
    { name: 'Stand mixer', category: 'home', condition: 'likenew', paid: 330, years: 2, price: 180, floor: 150, listedDate: ago(40), status: 'sold', soldPrice: 165, soldDate: ago(30), fees: 0, where: 'Craigslist' },
    { name: 'Winter jacket (M)', category: 'clothing', condition: 'good', paid: 120, years: 2, price: 40, floor: 30, listedDate: ago(50), status: 'sold', soldPrice: 38, soldDate: ago(44), fees: 4.94, where: 'Poshmark' },
    { name: 'Board game bundle', category: 'media', condition: 'good', price: 35, floor: 25, listedDate: ago(16), status: 'sold', soldPrice: 30, soldDate: ago(2), fees: 0, where: 'Garage sale' },
  ].map(normalizeItem);
}

export function createStore(storage = globalThis.localStorage, { today = isoToday } = {}) {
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
  const find = id => state.items.find(i => i.id === id) || null;
  /** Gives sticker numbers to garage sale items that have none, from the saved counter. */
  function number(s) {
    for (const it of s.items) if (it.garage && it.code == null && !it.quick) it.code = s.nextCode++;
  }

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    item: find,

    /** Adds or updates an item. A change to the asking price is recorded so price drops show. */
    saveItem(data) {
      return commit(s => {
        const prev = s.items.find(i => i.id === data.id);
        const next = normalizeItem({ ...(prev || {}), ...data, id: prev?.id || data.id });
        if (prev && prev.price !== next.price && next.status !== 'sold') {
          next.history = [...prev.history, { date: today(), price: prev.price }].slice(-30);
        }
        if (prev) s.items[s.items.indexOf(prev)] = next; else s.items.unshift(next);
        return next;
      });
    },
    markSold(id, { soldPrice, soldDate, fees, where }) {
      const it = find(id);
      if (!it) return null;
      return this.saveItem({ id, status: 'sold', soldPrice, soldDate: soldDate || today(), fees, where: where ?? it.where });
    },
    setStatus(id, status) {
      const it = find(id);
      if (!it) return null;
      return this.saveItem({ id, status, ...(status === 'sold' ? { soldPrice: it.price, soldDate: today() } : { soldPrice: null, soldDate: null, fees: null }) });
    },
    /** Lowers (or raises) the asking price, keeping the old one in the history. */
    reprice(id, price) { return this.saveItem({ id, price }); },
    toggleOnPage(id, on) { return this.saveItem({ id, onPage: on }); },
    removeItem(id) {
      return commit(s => {
        const index = s.items.findIndex(x => x.id === id);
        return index < 0 ? null : { item: s.items.splice(index, 1)[0], index };
      });
    },
    restoreItem({ item, index }) {
      commit(s => { if (!s.items.some(x => x.id === item.id)) s.items.splice(Math.min(index, s.items.length), 0, item); });
    },
    // ---------- Garage sale ----------
    /** Puts items in (or takes them out of) the garage sale. */
    setGarage(ids, on) {
      const set = new Set(ids);
      commit(s => { for (const it of s.items) if (set.has(it.id)) it.garage = !!on; if (on) number(s); });
    },
    /** Adds many items from a quick list ("Lamp 5" per line). Returns how many. */
    addGarageItems(text) {
      const rows = parseQuickList(text);
      if (!rows.length) return 0;
      return commit(s => {
        const added = rows.map(r => normalizeItem({ name: r.name, price: r.price, garage: true, where: GARAGE, onPage: false, listedDate: today() }));
        s.items.unshift(...added);
        number(s);
        return added.length;
      });
    },
    /**
     * Sells an item at the garage sale for its sticker price (or what was agreed).
     * Returns the item as it was, for undoGarage.
     */
    sellGarage(id, price) {
      const it = find(id);
      if (!it || it.status === 'sold') return null;
      const before = { ...it, history: [...it.history] };
      this.saveItem({ id, status: 'sold', soldPrice: price ?? it.price, soldDate: today(), fees: 0, where: GARAGE });
      return before;
    },
    /** Records a sale of something with no item, like a box of odds and ends. Returns it, for undoGarage. */
    quickSale(amount, note = '') {
      const price = quantity(amount);
      if (!(price > 0)) return null;
      return commit(s => {
        const it = normalizeItem({ name: str(note, 80) || 'Garage sale item', price, status: 'sold', soldPrice: price, soldDate: today(), fees: 0, where: GARAGE, garage: true, quick: true, onPage: false, listedDate: today() });
        s.items.unshift(it);
        return { quick: it.id };
      });
    },
    /** Undoes sellGarage (puts the item back as it was) or quickSale (removes it). */
    undoGarage(before) {
      if (!before) return;
      if (before.quick) { this.removeItem(before.quick); return; }
      commit(s => { const i = s.items.findIndex(x => x.id === before.id); if (i >= 0) s.items[i] = normalizeItem(before); });
    },
    addExamples() {
      return commit(s => { const ex = exampleItems(today()); s.items.push(...ex); return ex.length; });
    },
    setSettings(patch) {
      commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); });
    },

    exportJSON() {
      return JSON.stringify({ app: 'marketplace-pricer', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces everything with a backup file's contents. Returns the number of items. */
    importJSON(text) {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.items)) throw new Error('This file is not a Marketplace Pricer backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.items.length;
    },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings })); },
  };
}
