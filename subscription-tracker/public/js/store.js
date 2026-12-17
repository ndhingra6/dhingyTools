// The subscription list and payment methods, saved in this browser's
// localStorage. normalize* clean every save and every imported file; the
// store has no DOM, so it is unit-tested with an in-memory storage.
import { isISODate, todayISO, addDays, addMonths } from './dates.js';
import { UNITS } from './billing.js';
import { CURRENCIES } from './money.js';

export const STORAGE_KEY = 'subscription-tracker:v1';
export const STATUSES = ['active', 'trial', 'paused', 'cancelled'];
export const STATUS_LABEL = { active: 'Active', trial: 'Free trial', paused: 'Paused', cancelled: 'Cancelled' };

export const CATEGORIES = {
  streaming: 'Streaming & TV',
  music: 'Music & audio',
  software: 'Software & apps',
  cloud: 'Cloud & storage',
  news: 'News & reading',
  gaming: 'Gaming',
  fitness: 'Fitness & health',
  food: 'Food & delivery',
  shopping: 'Shopping & memberships',
  phone: 'Phone & internet',
  home: 'Home & utilities',
  insurance: 'Insurance',
  finance: 'Finance',
  education: 'Learning',
  other: 'Other',
};

/** Tile colours: each takes white text at 4.5:1 or better. */
export const COLORS = ['#4f46c8', '#0f766e', '#b45309', '#be123c', '#7c3aed', '#15803d', '#c2410c', '#0369a1', '#a21caf', '#475569'];

export const ALERT_WINDOWS = [1, 2, 3, 5, 7, 10, 14];
export const UPCOMING_WINDOWS = [7, 14, 30, 60, 90];
export const CARD_ALERT_WINDOWS = [30, 60, 90];

export const METHOD_TYPES = { card: 'Card', bank: 'Bank account', other: 'Other' };

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export function amount(v) {
  if (v === '' || v == null) return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n * 100) / 100 : null;
}
/** Only http(s) links are kept; a bare domain gets https:// added. */
export function cleanUrl(v) {
  let s = str(v, 2000);
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch { return ''; }
}
/** A stable colour from the name, so a new subscription gets one straight away. */
export function colorFor(name) {
  let h = 0;
  for (const ch of String(name).toLowerCase()) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function defaultSettings() {
  return { currency: 'USD', alertDays: 7, upcomingDays: 30, weekStart: 0, cardAlertDays: 60, budget: null };
}
export function emptyState() {
  return { version: 1, subs: [], methods: [], settings: defaultSettings() };
}

// ---------- Validation ----------

/** A payment method: a card (with an optional 'YYYY-MM' expiry), a bank account or anything else. */
export function normalizeMethod(m) {
  const type = METHOD_TYPES[m?.type] ? m.type : 'card';
  return {
    id: str(m?.id, 80) || uid(),
    name: str(m?.name, 60) || 'Card',
    type,
    expires: type === 'card' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m?.expires || '') ? m.expires : '',
    createdAt: str(m?.createdAt, 40) || new Date().toISOString(),
  };
}

/** Guesses the type of a payment method from its name ("Visa ending 4242" is a card). */
export function guessMethodType(name) {
  if (/bank|checking|chequing|savings|account|autopay|direct debit|\bach\b|iban/i.test(name)) return 'bank';
  if (/visa|master\s?card|amex|american express|discover|card|ending|\d{4}/i.test(name)) return 'card';
  return 'other';
}

/**
 * A shared plan: split between `people` (you included), where your part is a
 * fixed `mine` or else an equal split. iPay: you pay the whole bill and the
 * others pay you back.
 */
export function normalizeShare(sh) {
  if (!sh || typeof sh !== 'object') return null;
  const people = Math.min(50, Math.max(2, Math.round(Number(sh.people)) || 2));
  return { people, mine: amount(sh.mine), iPay: sh.iPay !== false };
}

/** Recorded price changes: { date, from, to }, oldest first, no duplicates. */
export function normalizePriceChanges(list) {
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    const from = amount(c?.from);
    const to = amount(c?.to);
    if (!isISODate(c?.date) || from == null || to == null || from === to) continue;
    if (out.some(x => x.date === c.date)) continue;
    out.push({ date: c.date, from, to });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(-60);
}

/**
 * When you used a plan: days (sorted, one entry per day), since (the day you
 * started marking use) and skip (true: never check it; false: always check
 * it; null: go by its category).
 */
export function normalizeUsage(u) {
  if (!u || typeof u !== 'object') return null;
  const days = [...new Set((Array.isArray(u.days) ? u.days : []).filter(isISODate))].sort().slice(-400);
  let since = isISODate(u.since) ? u.since : '';
  if (days.length && (!since || days[0] < since)) since = days[0];
  const skip = u.skip === true ? true : u.skip === false ? false : null;
  if (!since && skip == null) return null;
  return { since, days, skip };
}

export function normalizeSub(s, today = todayISO(), methodIds) {
  const name = str(s?.name, 80) || 'Subscription';
  let status = STATUSES.includes(s?.status) ? s.status : 'active';
  const trialEnd = isISODate(s?.trialEnd) ? s.trialEnd : '';
  if (status === 'trial' && !trialEnd) status = 'active';
  const every = Math.min(999, Math.max(1, Math.round(Number(s?.every)) || 1));
  const unit = UNITS[s?.unit] ? s.unit : 'month';
  // A trial's first charge is the day it ends, so its schedule starts there.
  const anchor = status === 'trial' ? trialEnd : (isISODate(s?.anchor) ? s.anchor : today);
  const methodId = str(s?.methodId, 80);
  return {
    id: str(s?.id, 80) || uid(),
    name,
    amount: amount(s?.amount) ?? 0,
    every, unit, anchor, status,
    trialEnd, // kept after a trial ends, for the record
    category: CATEGORIES[s?.category] ? s.category : 'other',
    methodId: methodIds ? (methodIds.has(methodId) ? methodId : '') : methodId,
    share: normalizeShare(s?.share),
    started: isISODate(s?.started) ? s.started : '',
    usage: normalizeUsage(s?.usage),
    priceChanges: normalizePriceChanges(s?.priceChanges),
    url: cleanUrl(s?.url),
    notes: str(s?.notes, 2000),
    color: /^#[0-9a-f]{6}$/i.test(s?.color || '') ? s.color.toLowerCase() : colorFor(name),
    keptUntil: isISODate(s?.keptUntil) ? s.keptUntil : '', // the yearly renewal you chose to keep
    cancelledOn: status === 'cancelled' ? (isISODate(s?.cancelledOn) ? s.cancelledOn : today) : '',
    createdAt: str(s?.createdAt, 40) || new Date().toISOString(),
    updatedAt: str(s?.updatedAt, 40) || new Date().toISOString(),
  };
}

export function normalizeSettings(raw) {
  const d = defaultSettings();
  const pick = (list, v, def) => (list.includes(Number(v)) ? Number(v) : def);
  return {
    currency: CURRENCIES[raw?.currency] ? raw.currency : d.currency,
    alertDays: pick(ALERT_WINDOWS, raw?.alertDays, d.alertDays),
    upcomingDays: pick(UPCOMING_WINDOWS, raw?.upcomingDays, d.upcomingDays),
    weekStart: Number(raw?.weekStart) === 1 ? 1 : 0,
    cardAlertDays: pick(CARD_ALERT_WINDOWS, raw?.cardAlertDays, d.cardAlertDays),
    budget: amount(raw?.budget) || null,
  };
}

export function normalizeState(raw, today) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const seenM = new Set();
  const methods = (Array.isArray(raw.methods) ? raw.methods : [])
    .map(normalizeMethod)
    .filter(m => !seenM.has(m.id) && seenM.add(m.id));
  // Older lists kept "paid with" as free text: turn each one into a payment method.
  const byName = new Map(methods.map(m => [m.name.toLowerCase(), m]));
  const rawSubs = (Array.isArray(raw.subs) ? raw.subs : []).map(s => {
    const text = typeof s?.payment === 'string' ? s.payment.trim().slice(0, 60) : '';
    if (!text || s.methodId) return s;
    let m = byName.get(text.toLowerCase());
    if (!m) {
      m = normalizeMethod({ name: text, type: guessMethodType(text) });
      methods.push(m);
      byName.set(text.toLowerCase(), m);
    }
    return { ...s, methodId: m.id };
  });
  const ids = new Set(methods.map(m => m.id));
  const seen = new Set();
  const subs = rawSubs
    .map(s => normalizeSub(s, today, ids))
    .filter(s => !seen.has(s.id) && seen.add(s.id));
  return { version: 1, subs, methods, settings: normalizeSettings(raw.settings) };
}

// ---------- Sample list ----------

export function sampleState(today = todayISO()) {
  const d = n => addDays(today, n);
  const m = n => addMonths(today, n);
  const ym = iso => iso.slice(0, 7);
  const methods = [
    { id: 'visa', name: 'Visa ending 4242', type: 'card', expires: ym(m(1)) },
    { id: 'mc', name: 'Mastercard ending 0019', type: 'card', expires: ym(m(20)) },
    { id: 'bank', name: 'Checking account', type: 'bank' },
    { id: 'apple', name: 'Apple ID', type: 'other' },
    { id: 'paypal', name: 'PayPal', type: 'other' },
  ];
  const raw = [
    { name: 'Streamly Premium', amount: 17.99, unit: 'month', anchor: d(5), category: 'streaming', methodId: 'visa', url: 'https://example.com/account',
      priceChanges: [{ date: m(-9), from: 15.49, to: 17.99 }], usage: { days: [d(-1), d(-3), d(-4), d(-8), d(-12), d(-15), d(-20), d(-26), d(-33), d(-41)] } },
    { name: 'Tunebox Family', amount: 16.99, unit: 'month', anchor: d(12), category: 'music', methodId: 'visa',
      share: { people: 4, iPay: true }, notes: 'Shared with Sam, Priya and Jo. They pay me back each month.',
      priceChanges: [{ date: m(-3), from: 14.99, to: 16.99 }], usage: { since: d(-80), days: [d(0), d(-1), d(-2), d(-5), d(-6), d(-9), d(-13)] } },
    { name: 'CloudVault 2 TB', amount: 9.99, unit: 'month', anchor: d(2), category: 'cloud', methodId: 'apple', started: m(-4) },
    { name: 'The Daily Ledger', amount: 4, unit: 'week', anchor: d(3), category: 'news', methodId: 'mc', notes: 'Digital only. Ask about the student rate.', usage: { since: d(-120), days: [d(-75), d(-96)] } },
    { name: 'Family phone plan', amount: 70, unit: 'month', anchor: d(20), category: 'phone', methodId: 'bank', share: { people: 2, iPay: true } },
    { name: 'Arcade Club', amount: 9.99, unit: 'month', anchor: d(25), category: 'gaming', methodId: 'paypal', share: { people: 2, mine: 5, iPay: false }, notes: 'Alex pays; I send $5.', usage: { since: d(-90), days: [d(-40), d(-52), d(-70)] } },
    { name: 'Domain renewal', amount: 18, unit: 'year', anchor: d(9), category: 'software', methodId: 'visa', notes: 'Personal website.', usage: { skip: true } },
    { name: 'Car insurance', amount: 540, every: 6, unit: 'month', anchor: d(41), category: 'insurance', methodId: 'bank',
      priceChanges: [{ date: m(-5), from: 486, to: 540 }] },
    { name: 'Password manager', amount: 35.88, unit: 'year', anchor: d(150), category: 'software', methodId: 'visa',
      priceChanges: [{ date: m(-14), from: 29.88, to: 35.88 }] },
    { name: 'PixelPro Photo Suite', amount: 22.99, unit: 'month', status: 'trial', trialEnd: d(1), category: 'software', methodId: 'visa', url: 'https://example.com/billing', notes: 'Only needed it for the holiday cards.' },
    { name: 'MealCrate', amount: 49.99, every: 2, unit: 'week', status: 'trial', trialEnd: d(6), category: 'food', methodId: 'mc' },
    { name: 'FitLoop Coach', amount: 14.99, unit: 'month', status: 'trial', trialEnd: d(-2), category: 'fitness', methodId: 'apple' },
    { name: 'Gym membership', amount: 45, unit: 'month', anchor: m(-3), status: 'paused', category: 'fitness', methodId: 'bank', notes: 'Frozen until the knee heals.' },
    { name: 'Language app', amount: 12.99, unit: 'month', anchor: m(-8), status: 'cancelled', cancelledOn: d(-60), category: 'education', methodId: 'visa' },
  ];
  // Fresh ids, so loading the sample twice never clashes.
  const idMap = Object.fromEntries(methods.map(x => [x.id, uid()]));
  return normalizeState({
    methods: methods.map(x => ({ ...x, id: idMap[x.id] })),
    subs: raw.map(x => ({ ...x, methodId: idMap[x.methodId] || '' })),
    settings: defaultSettings(),
  }, today);
}

// ---------- The store ----------

export function createStore(storage = globalThis.localStorage) {
  let state = emptyState();
  let saveError = null;
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (text) state = normalizeState(JSON.parse(text));
  } catch { /* unreadable: start empty, keep the old text untouched */ }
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
  const methodIds = () => new Set(state.methods.map(m => m.id));

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    isEmpty: () => !state.subs.length,
    sub: id => state.subs.find(s => s.id === id) || null,
    method: id => state.methods.find(m => m.id === id) || null,

    /** Adds or updates. A cancelled one without a cancelledOn date gets today's. */
    saveSub(data, today = todayISO()) {
      return commit(s => {
        const i = s.subs.findIndex(x => x.id === data.id);
        const prev = i >= 0 ? s.subs[i] : null;
        const sub = normalizeSub({ ...(prev || {}), ...data, updatedAt: new Date().toISOString() }, today, methodIds());
        if (i >= 0) s.subs[i] = sub; else s.subs.push(sub);
        return sub;
      });
    },
    /** Adds several at once (from a statement import). Returns them. */
    addSubs(list, today = todayISO()) {
      return commit(s => {
        const ids = methodIds();
        const added = list.map(x => normalizeSub({ ...x, id: undefined }, today, ids));
        s.subs.push(...added);
        return added;
      });
    },
    setStatus(id, status, today = todayISO()) {
      const sub = state.subs.find(x => x.id === id);
      if (!sub || !STATUSES.includes(status)) return null;
      return this.saveSub({ ...sub, status, cancelledOn: status === 'cancelled' ? today : '' }, today);
    },
    /** A trial the user wants: it becomes a paid plan from the day the trial ended. */
    keepTrial(id, today) { return this.setStatus(id, 'active', today); },
    cancel(id, today) { return this.setStatus(id, 'cancelled', today); },
    /** Keeping a yearly plan through the renewal on `date`: no more nudges until the next one. */
    keepRenewal(id, date) {
      const sub = state.subs.find(x => x.id === id);
      return sub ? this.saveSub({ ...sub, keptUntil: date }) : null;
    },
    /** Records a new price from `date` on, keeping the old one in the history. */
    changePrice(id, to, date = todayISO()) {
      const sub = state.subs.find(x => x.id === id);
      const next = amount(to);
      if (!sub || next == null || next === sub.amount) return sub;
      const changes = sub.priceChanges.filter(c => c.date !== date);
      return this.saveSub({ ...sub, amount: next, priceChanges: [...changes, { date, from: sub.amount, to: next }] });
    },
    /** Marks a day you used it (today by default). Returns the usage before, for undo. */
    markUsed(id, date = todayISO()) {
      const sub = state.subs.find(x => x.id === id);
      if (!sub || !isISODate(date)) return undefined;
      const before = sub.usage;
      const u = sub.usage || { since: '', days: [], skip: null };
      this.saveSub({ ...sub, usage: { ...u, days: [...u.days, date], skip: u.skip === true ? false : u.skip } });
      return before;
    },
    /** Replaces the usage record (undo, or choosing whether to check it). */
    setUsage(id, usage) {
      const sub = state.subs.find(x => x.id === id);
      return sub ? this.saveSub({ ...sub, usage }) : null;
    },
    /** Removes one; returns what undo needs. */
    removeSub(id) {
      return commit(s => {
        const index = s.subs.findIndex(x => x.id === id);
        if (index < 0) return null;
        const [sub] = s.subs.splice(index, 1);
        return { sub, index };
      });
    },
    restoreSub({ sub, index }) {
      commit(s => { if (!s.subs.some(x => x.id === sub.id)) s.subs.splice(Math.min(index, s.subs.length), 0, sub); });
    },

    saveMethod(data) {
      return commit(s => {
        const i = s.methods.findIndex(m => m.id === data.id);
        const m = normalizeMethod({ ...(i >= 0 ? s.methods[i] : {}), ...data });
        if (i >= 0) s.methods[i] = m; else s.methods.push(m);
        return m;
      });
    },
    /** Removes a payment method; its subscriptions keep going with none set. Returns what undo needs. */
    removeMethod(id) {
      return commit(s => {
        const index = s.methods.findIndex(m => m.id === id);
        if (index < 0) return null;
        const [method] = s.methods.splice(index, 1);
        const subIds = s.subs.filter(x => x.methodId === id).map(x => x.id);
        s.subs.forEach(x => { if (x.methodId === id) x.methodId = ''; });
        return { method, index, subIds };
      });
    },
    restoreMethod({ method, index, subIds }) {
      commit(s => {
        if (!s.methods.some(m => m.id === method.id)) s.methods.splice(Math.min(index, s.methods.length), 0, method);
        s.subs.forEach(x => { if (subIds.includes(x.id)) x.methodId = method.id; });
      });
    },
    /** Moves subscriptions to another payment method ('' for none). Returns how many moved. */
    moveSubs(ids, toId) {
      const to = toId && state.methods.some(m => m.id === toId) ? toId : '';
      return commit(s => {
        let n = 0;
        s.subs.forEach(x => { if (ids.includes(x.id) && x.methodId !== to) { x.methodId = to; x.updatedAt = new Date().toISOString(); n++; } });
        return n;
      });
    },

    setSettings(patch) {
      commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); });
    },

    exportJSON() {
      return JSON.stringify({ app: 'subscription-tracker', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces the list with an exported file's contents. Returns the count. */
    importJSON(text) {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.subs)) throw new Error('This file is not a Subscription Tracker backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.subs.length;
    },
    /** Loads the sample list, with a sample budget if none is set. */
    loadSample(today) { commit(s => Object.assign(s, sampleState(today), { settings: s.settings.budget ? s.settings : { ...s.settings, budget: 225 } })); },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings })); },
  };
}
