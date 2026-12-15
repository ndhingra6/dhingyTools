// Printers, filaments, saved prints and the calculator's current inputs,
// saved in this browser's localStorage. normalize* clean every save and every
// restored file; the store has no DOM, so it is unit-tested with an in-memory
// storage.
import { CURRENCIES } from './money.js';
import { costOf } from './cost.js';

export const STORAGE_KEY = '3dp-cost:v1';
export const MATERIALS = ['PLA', 'PLA+', 'PETG', 'ABS', 'ASA', 'TPU', 'Nylon', 'PC', 'CF blend', 'Resin', 'Other'];

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/**
 * A number of 0 or more as people type it ("$1,234.50", "12,5", "0.157"),
 * kept to `digits` decimals; null when empty or unreadable.
 */
export function quantity(v, { max = 1e9, digits = 4 } = {}) {
  if (v === '' || v == null) return null;
  let s = typeof v === 'number' ? String(v) : String(v).trim();
  // "12,5" and "0,157" are decimal commas; "5,000" is thousands.
  if (/^\d+,\d+$/.test(s) && !/^[1-9]\d{0,2},\d{3}$/.test(s)) s = s.replace(',', '.');
  const n = Number(s.replace(/[^\d.]/g, ''));
  if (s.replace(/[^\d]/g, '') === '' || !Number.isFinite(n) || n < 0 || n > max) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
const or = (v, d) => (v == null ? d : v);
const hex = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '');
const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function defaultSettings() {
  return { currency: 'USD', kwhPrice: 0.17, labourRate: 20, failRate: 10, markup: 30, shop: defaultShop(), nextQuote: 1 };
}

/** Your details for customer quotes. */
export function defaultShop() {
  return { name: '', contact: '', terms: '', validDays: 30, taxRate: 0, taxLabel: 'Tax' };
}

/** What a new calculator starts with: edit these to match your own. */
export const STARTER_PRINTERS = [
  { id: 'printer-1', name: 'My printer', watts: 120, price: 400, lifeHours: 5000, maintPerHour: 0.03 },
];
export const STARTER_FILAMENTS = [
  { id: 'pla-black', name: 'Black', material: 'PLA', colour: '#2b2b2b', spoolPrice: 20, spoolGrams: 1000 },
  { id: 'petg-white', name: 'White', material: 'PETG', colour: '#f2f2f2', spoolPrice: 22, spoolGrams: 1000 },
];

// ---------- Validation ----------

/** A printer: power draw while printing, what it cost, how long it should last, and upkeep per hour. */
export function normalizePrinter(p) {
  return {
    id: str(p?.id, 80) || uid(),
    name: str(p?.name, 60) || 'Printer',
    watts: or(quantity(p?.watts, { max: 10000, digits: 1 }), 0),
    price: or(quantity(p?.price, { digits: 2 }), 0),
    lifeHours: or(quantity(p?.lifeHours, { max: 1e6, digits: 0 }), 0),
    maintPerHour: or(quantity(p?.maintPerHour, { max: 1e4 }), 0),
  };
}

/** A filament (or resin): a spool's price and weight. */
export function normalizeFilament(f) {
  return {
    id: str(f?.id, 80) || uid(),
    name: str(f?.name, 60) || 'Filament',
    material: MATERIALS.includes(f?.material) ? f.material : 'PLA',
    colour: hex(f?.colour) || '#8a8a8a',
    spoolPrice: or(quantity(f?.spoolPrice, { digits: 2 }), 0),
    spoolGrams: or(quantity(f?.spoolGrams, { max: 1e6, digits: 1 }), 1000) || 1000,
  };
}

function normalizeItems(items, filamentIds) {
  const list = (Array.isArray(items) ? items : []).slice(0, 16).map(i => ({
    filamentId: str(i?.filamentId, 80),
    grams: quantity(i?.grams, { max: 1e6, digits: 2 }),
  })).map(i => (filamentIds && !filamentIds.has(i.filamentId) ? { ...i, filamentId: '' } : i));
  return list;
}

/** The inputs of one print, shared by the calculator's draft and saved prints. */
function normalizeInputs(d, settings, { printerIds, filamentIds } = {}) {
  const printerId = str(d?.printerId, 80);
  return {
    name: str(d?.name, 80),
    note: str(d?.note, 300),
    printerId: printerIds && !printerIds.has(printerId) ? '' : printerId,
    items: normalizeItems(d?.items, filamentIds),
    minutes: or(quantity(d?.minutes, { max: 60 * 24 * 60, digits: 0 }), null),
    pieces: Math.max(1, Math.min(10000, Math.round(quantity(d?.pieces, { digits: 0 }) || 1))),
    labourMinutes: or(quantity(d?.labourMinutes, { max: 60 * 24 * 30, digits: 0 }), 0),
    extras: or(quantity(d?.extras, { digits: 2 }), 0),
    failRate: Math.min(100, or(quantity(d?.failRate, { max: 100, digits: 1 }), settings.failRate)),
    markup: or(quantity(d?.markup, { max: 10000, digits: 1 }), settings.markup),
  };
}

/** The calculator's current inputs. editingId: the saved print it was opened from, if any. */
export function normalizeDraft(d, settings = defaultSettings(), ids) {
  return { ...normalizeInputs(d, settings, ids), editingId: str(d?.editingId, 80) };
}

/**
 * A saved print. snapshot holds the printer's and filaments' numbers (and the
 * electricity and labour rates) as they were when it was saved, so its cost
 * doesn't move when a spool price changes later.
 */
export function normalizePrint(p, settings = defaultSettings()) {
  const s = p?.snapshot || {};
  const inputs = normalizeInputs(p, settings);
  const snapFils = (Array.isArray(s.filaments) ? s.filaments : []).slice(0, 16).map(f => ({
    ...normalizeFilament(f), grams: or(quantity(f?.grams, { max: 1e6, digits: 2 }), 0),
  }));
  return {
    id: str(p?.id, 80) || uid(),
    ...inputs,
    name: inputs.name || 'Untitled print',
    date: isISO(p?.date) ? p.date : new Date().toISOString().slice(0, 10),
    snapshot: {
      printer: s.printer ? normalizePrinter(s.printer) : null,
      filaments: snapFils,
      kwhPrice: or(quantity(s.kwhPrice, { max: 100 }), settings.kwhPrice),
      labourRate: or(quantity(s.labourRate, { digits: 2 }), settings.labourRate),
    },
    createdAt: str(p?.createdAt, 40) || new Date().toISOString(),
  };
}

export function normalizeSettings(raw) {
  const d = defaultSettings();
  return {
    currency: CURRENCIES[raw?.currency] ? raw.currency : d.currency,
    kwhPrice: or(quantity(raw?.kwhPrice, { max: 100 }), d.kwhPrice),
    labourRate: or(quantity(raw?.labourRate, { digits: 2 }), d.labourRate),
    failRate: Math.min(100, or(quantity(raw?.failRate, { max: 100, digits: 1 }), d.failRate)),
    markup: or(quantity(raw?.markup, { max: 10000, digits: 1 }), d.markup),
    shop: normalizeShop(raw?.shop),
    nextQuote: Math.max(1, Math.round(quantity(raw?.nextQuote, { digits: 0 }) || 1)),
  };
}

export function normalizeShop(raw) {
  const d = defaultShop();
  return {
    name: str(raw?.name, 80),
    contact: str(raw?.contact, 400),
    terms: str(raw?.terms, 1000),
    validDays: Math.min(365, or(quantity(raw?.validDays, { digits: 0 }), d.validDays)),
    taxRate: Math.min(100, or(quantity(raw?.taxRate, { max: 100, digits: 3 }), 0)),
    taxLabel: str(raw?.taxLabel, 30) || d.taxLabel,
  };
}

/** A line on a quote. Amounts may be typed in part ("12."), so qty and unit keep what was typed until it reads as a number. */
export function normalizeQuoteLine(l) {
  return {
    id: str(l?.id, 80) || uid(),
    desc: str(l?.desc, 120),
    detail: str(l?.detail, 200),
    qty: or(quantity(l?.qty, { max: 1e6, digits: 2 }), 1),
    unit: or(quantity(l?.unit, { digits: 2 }), 0),
  };
}

/** The quote being written: one at a time, numbered from settings.nextQuote. */
export function normalizeQuote(q) {
  if (!q || typeof q !== 'object') return null;
  return {
    number: Math.max(1, Math.round(quantity(q.number, { digits: 0 }) || 1)),
    date: isISO(q.date) ? q.date : new Date().toISOString().slice(0, 10),
    customer: str(q.customer, 300),
    lines: (Array.isArray(q.lines) ? q.lines : []).slice(0, 50).map(normalizeQuoteLine),
    shipping: or(quantity(q.shipping, { digits: 2 }), 0),
    discount: or(quantity(q.discount, { digits: 2 }), 0),
    note: str(q.note, 1000),
  };
}

export function freshDraft(state) {
  return normalizeDraft({
    printerId: state.printers[0]?.id || '',
    items: [{ filamentId: state.filaments[0]?.id || '', grams: null }],
  }, state.settings);
}

export function emptyState() {
  const settings = defaultSettings();
  const state = {
    version: 1,
    printers: STARTER_PRINTERS.map(normalizePrinter),
    filaments: STARTER_FILAMENTS.map(normalizeFilament),
    prints: [],
    settings,
    quote: null,
  };
  state.draft = freshDraft(state);
  return state;
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const uniq = (list, fn) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map(fn).filter(x => !seen.has(x.id) && seen.add(x.id));
  };
  const settings = normalizeSettings(raw.settings);
  const printers = Array.isArray(raw.printers) ? uniq(raw.printers, normalizePrinter) : STARTER_PRINTERS.map(normalizePrinter);
  const filaments = Array.isArray(raw.filaments) ? uniq(raw.filaments, normalizeFilament) : STARTER_FILAMENTS.map(normalizeFilament);
  const ids = { printerIds: new Set(printers.map(p => p.id)), filamentIds: new Set(filaments.map(f => f.id)) };
  const state = { version: 1, printers, filaments, prints: uniq(raw.prints, p => normalizePrint(p, settings)), settings, quote: normalizeQuote(raw.quote) };
  state.draft = raw.draft ? normalizeDraft(raw.draft, settings, ids) : freshDraft(state);
  if (state.draft.editingId && !state.prints.some(p => p.id === state.draft.editingId)) state.draft.editingId = '';
  return state;
}

// ---------- Resolving inputs into a costed job ----------

/** Copies the printer's and filaments' current numbers into a job for costOf(). */
export function resolve(inputs, state) {
  const printer = state.printers.find(p => p.id === inputs.printerId) || null;
  const filaments = inputs.items.map(i => {
    const f = state.filaments.find(x => x.id === i.filamentId);
    return f ? { ...f, grams: i.grams || 0 } : { ...normalizeFilament({ name: 'No filament picked', spoolPrice: 0 }), id: '', grams: i.grams || 0 };
  });
  return {
    ...inputs,
    minutes: inputs.minutes || 0,
    printer, filaments,
    kwhPrice: state.settings.kwhPrice, labourRate: state.settings.labourRate,
  };
}

/** A saved print's job, from its snapshot. */
export const jobOfPrint = p => ({ ...p, minutes: p.minutes || 0, ...p.snapshot });

/** A saved print's cost (as saved). */
export const printCost = p => costOf(jobOfPrint(p));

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
  function commit(fn, { quiet = false } = {}) {
    const result = fn(state);
    save();
    if (!quiet) listeners.forEach(l => l(state));
    return result;
  }
  const ids = () => ({ printerIds: new Set(state.printers.map(p => p.id)), filamentIds: new Set(state.filaments.map(f => f.id)) });
  const upsert = (list, item) => {
    const i = list.findIndex(x => x.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    return item;
  };
  const removeAt = (key, id) => commit(s => {
    const index = s[key].findIndex(x => x.id === id);
    return index < 0 ? null : { item: s[key].splice(index, 1)[0], index };
  });
  const restoreAt = (key, { item, index }) => commit(s => {
    if (!s[key].some(x => x.id === item.id)) s[key].splice(Math.min(index, s[key].length), 0, item);
  });

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    printer: id => state.printers.find(p => p.id === id) || null,
    filament: id => state.filaments.find(f => f.id === id) || null,
    print: id => state.prints.find(p => p.id === id) || null,

    // The calculator
    /** Updates the calculator's inputs. quiet: save without redrawing (while typing). */
    setDraft(patch, { quiet = false } = {}) {
      return commit(s => { s.draft = normalizeDraft({ ...s.draft, ...patch }, s.settings, ids()); return s.draft; }, { quiet });
    },
    resetDraft() { commit(s => { s.draft = freshDraft(s); }); },
    /** The calculator's job, resolved against today's printers, filaments and rates. */
    draftJob: () => resolve(state.draft, state),

    /** Saves the calculator as a print (updating the one it was opened from, unless asNew). */
    saveDraftAsPrint({ asNew = false, date } = {}) {
      return commit(s => {
        const job = resolve(s.draft, s);
        const prev = !asNew && s.draft.editingId ? s.prints.find(p => p.id === s.draft.editingId) : null;
        const print = normalizePrint({
          ...(prev || {}),
          ...s.draft,
          id: prev?.id,
          date: prev?.date || date,
          createdAt: prev?.createdAt,
          snapshot: {
            printer: job.printer,
            filaments: job.filaments.map(f => ({ ...f, grams: f.grams })),
            kwhPrice: s.settings.kwhPrice,
            labourRate: s.settings.labourRate,
          },
        }, s.settings);
        upsert(s.prints, print);
        s.draft.editingId = print.id;
        s.draft.name = print.name;
        return print;
      });
    },
    /** Loads a saved print into the calculator. copy: as a new print. */
    openPrint(id, { copy = false } = {}) {
      return commit(s => {
        const p = s.prints.find(x => x.id === id);
        if (!p) return null;
        s.draft = normalizeDraft({ ...p, name: copy ? `${p.name} (copy)` : p.name, editingId: copy ? '' : p.id }, s.settings, ids());
        return s.draft;
      });
    },
    removePrint(id) {
      return commit(s => {
        const index = s.prints.findIndex(x => x.id === id);
        if (index < 0) return null;
        const item = s.prints.splice(index, 1)[0];
        if (s.draft.editingId === id) s.draft.editingId = '';
        return { item, index };
      });
    },
    restorePrint(undo) { restoreAt('prints', undo); },

    // Printers and filaments
    savePrinter(data) {
      return commit(s => {
        const p = upsert(s.printers, normalizePrinter({ ...(s.printers.find(x => x.id === data.id) || {}), ...data }));
        if (!s.draft.printerId) s.draft.printerId = p.id;
        return p;
      });
    },
    removePrinter(id) {
      const undo = removeAt('printers', id);
      if (undo && state.draft.printerId === id) commit(s => { s.draft.printerId = s.printers[0]?.id || ''; });
      return undo;
    },
    restorePrinter(undo) { restoreAt('printers', undo); },
    saveFilament(data) {
      return commit(s => upsert(s.filaments, normalizeFilament({ ...(s.filaments.find(x => x.id === data.id) || {}), ...data })));
    },
    removeFilament(id) {
      const undo = removeAt('filaments', id);
      if (undo) commit(s => { s.draft.items.forEach(i => { if (i.filamentId === id) i.filamentId = ''; }); });
      return undo;
    },
    restoreFilament(undo) { restoreAt('filaments', undo); },
    /** Printers and filaments are listed in this order in the pickers. */
    move(key, id, by) {
      commit(s => {
        const list = s[key];
        const i = list.findIndex(x => x.id === id), j = i + by;
        if (i < 0 || j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
      });
    },

    setSettings(patch) {
      commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); });
    },
    setShop(patch, { quiet = false } = {}) {
      commit(s => { s.settings.shop = normalizeShop({ ...s.settings.shop, ...patch }); }, { quiet });
    },

    // Quotes
    /** Starts a new quote with these lines, taking the next quote number. */
    startQuote(lines, today) {
      return commit(s => {
        s.quote = normalizeQuote({ number: s.settings.nextQuote, date: today, lines });
        s.settings.nextQuote += 1;
        return s.quote;
      });
    },
    addQuoteLines(lines) {
      return commit(s => {
        if (!s.quote) return null;
        s.quote.lines.push(...lines.map(l => normalizeQuoteLine({ ...l, id: undefined })));
        return s.quote;
      });
    },
    /** Updates the quote. quiet: save without redrawing (while typing). */
    setQuote(patch, { quiet = false } = {}) {
      return commit(s => { if (s.quote) s.quote = normalizeQuote({ ...s.quote, ...patch }); return s.quote; }, { quiet });
    },
    setQuoteLine(id, patch, { quiet = false } = {}) {
      return commit(s => {
        const i = s.quote?.lines.findIndex(l => l.id === id) ?? -1;
        if (i >= 0) s.quote.lines[i] = normalizeQuoteLine({ ...s.quote.lines[i], ...patch });
      }, { quiet });
    },
    removeQuoteLine(id) {
      commit(s => { if (s.quote) s.quote.lines = s.quote.lines.filter(l => l.id !== id); });
    },
    clearQuote() { commit(s => { s.quote = null; }); },

    exportJSON() {
      return JSON.stringify({ app: '3dp-cost-calculator', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces everything with a backup file's contents. Returns the number of saved prints. */
    importJSON(text) {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.printers) || !Array.isArray(data.filaments)) throw new Error('This file is not a 3DP Cost Calculator backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.prints.length;
    },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings, quote: null })); },
  };
}
