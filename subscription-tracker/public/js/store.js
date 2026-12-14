// The subscription list, saved in this browser's localStorage. normalize*
// clean every save and every imported file; the store has no DOM, so it is
// unit-tested with an in-memory storage.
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
  return { currency: 'USD', alertDays: 7, upcomingDays: 30, weekStart: 0 };
}
export function emptyState() {
  return { version: 1, subs: [], settings: defaultSettings() };
}

// ---------- Validation ----------

export function normalizeSub(s, today = todayISO()) {
  const name = str(s?.name, 80) || 'Subscription';
  let status = STATUSES.includes(s?.status) ? s.status : 'active';
  const trialEnd = isISODate(s?.trialEnd) ? s.trialEnd : '';
  if (status === 'trial' && !trialEnd) status = 'active';
  const every = Math.min(999, Math.max(1, Math.round(Number(s?.every)) || 1));
  const unit = UNITS[s?.unit] ? s.unit : 'month';
  // A trial's first charge is the day it ends, so its schedule starts there.
  const anchor = status === 'trial' ? trialEnd : (isISODate(s?.anchor) ? s.anchor : today);
  return {
    id: str(s?.id, 80) || uid(),
    name,
    amount: amount(s?.amount) ?? 0,
    every, unit, anchor, status,
    trialEnd, // kept after a trial ends, for the record
    category: CATEGORIES[s?.category] ? s.category : 'other',
    payment: str(s?.payment, 60),
    url: cleanUrl(s?.url),
    notes: str(s?.notes, 2000),
    color: /^#[0-9a-f]{6}$/i.test(s?.color || '') ? s.color.toLowerCase() : colorFor(name),
    cancelledOn: status === 'cancelled' ? (isISODate(s?.cancelledOn) ? s.cancelledOn : today) : '',
    createdAt: str(s?.createdAt, 40) || new Date().toISOString(),
    updatedAt: str(s?.updatedAt, 40) || new Date().toISOString(),
  };
}

export function normalizeSettings(raw) {
  const d = defaultSettings();
  return {
    currency: CURRENCIES[raw?.currency] ? raw.currency : d.currency,
    alertDays: ALERT_WINDOWS.includes(Number(raw?.alertDays)) ? Number(raw.alertDays) : d.alertDays,
    upcomingDays: UPCOMING_WINDOWS.includes(Number(raw?.upcomingDays)) ? Number(raw.upcomingDays) : d.upcomingDays,
    weekStart: Number(raw?.weekStart) === 1 ? 1 : 0,
  };
}

export function normalizeState(raw, today) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const seen = new Set();
  const subs = (Array.isArray(raw.subs) ? raw.subs : [])
    .map(s => normalizeSub(s, today))
    .filter(s => !seen.has(s.id) && seen.add(s.id));
  return { version: 1, subs, settings: normalizeSettings(raw.settings) };
}

// ---------- Sample list ----------

export function sampleState(today = todayISO()) {
  const d = n => addDays(today, n);
  const raw = [
    { name: 'Streamly Premium', amount: 17.99, unit: 'month', anchor: d(5), category: 'streaming', payment: 'Visa ending 4242', url: 'https://example.com/account' },
    { name: 'Tunebox Family', amount: 16.99, unit: 'month', anchor: d(12), category: 'music', payment: 'Visa ending 4242' },
    { name: 'CloudVault 2 TB', amount: 9.99, unit: 'month', anchor: d(2), category: 'cloud', payment: 'Apple ID' },
    { name: 'The Daily Ledger', amount: 4, unit: 'week', anchor: d(3), category: 'news', payment: 'Mastercard ending 0019', notes: 'Digital only. Ask about the student rate.' },
    { name: 'Phone plan', amount: 35, unit: 'month', anchor: d(20), category: 'phone', payment: 'Autopay from checking' },
    { name: 'Arcade Club', amount: 9.99, unit: 'month', anchor: d(25), category: 'gaming', payment: 'PayPal' },
    { name: 'Domain renewal', amount: 18, unit: 'year', anchor: d(9), category: 'software', notes: 'Personal website.' },
    { name: 'Car insurance', amount: 540, every: 6, unit: 'month', anchor: d(41), category: 'insurance', payment: 'Autopay from checking' },
    { name: 'Password manager', amount: 35.88, unit: 'year', anchor: d(150), category: 'software', payment: 'Visa ending 4242' },
    { name: 'PixelPro Photo Suite', amount: 22.99, unit: 'month', status: 'trial', trialEnd: d(1), category: 'software', payment: 'Visa ending 4242', url: 'https://example.com/billing', notes: 'Only needed it for the holiday cards.' },
    { name: 'MealCrate', amount: 49.99, every: 2, unit: 'week', status: 'trial', trialEnd: d(6), category: 'food', payment: 'Mastercard ending 0019' },
    { name: 'FitLoop Coach', amount: 14.99, unit: 'month', status: 'trial', trialEnd: d(-2), category: 'fitness', payment: 'Apple ID' },
    { name: 'Gym membership', amount: 45, unit: 'month', anchor: addMonths(today, -3), status: 'paused', category: 'fitness', notes: 'Frozen until the knee heals.' },
    { name: 'Language app', amount: 12.99, unit: 'month', anchor: addMonths(today, -8), status: 'cancelled', cancelledOn: d(-60), category: 'education' },
  ];
  return normalizeState({ subs: raw, settings: defaultSettings() }, today);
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

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    isEmpty: () => !state.subs.length,
    sub: id => state.subs.find(s => s.id === id) || null,

    /** Adds or updates. A cancelled one without a cancelledOn date gets today's. */
    saveSub(data, today = todayISO()) {
      return commit(s => {
        const i = s.subs.findIndex(x => x.id === data.id);
        const prev = i >= 0 ? s.subs[i] : null;
        const sub = normalizeSub({ ...(prev || {}), ...data, updatedAt: new Date().toISOString() }, today);
        if (i >= 0) s.subs[i] = sub; else s.subs.push(sub);
        return sub;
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
    loadSample(today) { commit(s => Object.assign(s, sampleState(today), { settings: s.settings })); },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings })); },
  };
}
