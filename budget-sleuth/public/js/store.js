// Categories (with their monthly budgets), transactions and recurring items,
// saved in this browser's localStorage. normalize* clean every save and every
// restored file; the store has no DOM, so it is unit-tested with an in-memory
// storage.
import { isISODate, todayISO, addDays, addMonths, monthKey } from './dates.js';
import { CURRENCIES } from './money.js';
import { dueRecurring } from './budget.js';

export const STORAGE_KEY = 'budget-sleuth:v1';
/** Where the app kept its data when it was called Budget Tracker; read once if there's nothing newer. */
export const OLD_STORAGE_KEY = 'budget-tracker:v1';
export const KINDS = { expense: 'Spending', income: 'Income' };
export const WARN_LEVELS = [70, 80, 90];

/** The categories a new budget starts with. Ids are fixed so the statement import can match words to them. */
export const STARTER_CATEGORIES = [
  { id: 'rent', name: 'Rent & housing', emoji: '🏠', kind: 'expense' },
  { id: 'groceries', name: 'Groceries', emoji: '🛒', kind: 'expense' },
  { id: 'eating-out', name: 'Eating out', emoji: '🍽️', kind: 'expense' },
  { id: 'transport', name: 'Transport', emoji: '🚗', kind: 'expense' },
  { id: 'bills', name: 'Bills & utilities', emoji: '💡', kind: 'expense' },
  { id: 'subscriptions', name: 'Subscriptions', emoji: '🔁', kind: 'expense' },
  { id: 'shopping', name: 'Shopping', emoji: '🛍️', kind: 'expense' },
  { id: 'health', name: 'Health', emoji: '🩺', kind: 'expense' },
  { id: 'entertainment', name: 'Fun & going out', emoji: '🎟️', kind: 'expense' },
  { id: 'travel', name: 'Travel', emoji: '✈️', kind: 'expense' },
  { id: 'gifts', name: 'Gifts & giving', emoji: '🎁', kind: 'expense' },
  { id: 'other', name: 'Other', emoji: '📦', kind: 'expense' },
  { id: 'salary', name: 'Salary', emoji: '💼', kind: 'income' },
  { id: 'other-income', name: 'Other income', emoji: '💵', kind: 'income' },
];

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** A money amount: 0 or more, to the cent, else null. "$1,234.50" and "12,5" both read. */
export function amount(v) {
  if (v === '' || v == null) return null;
  let s = typeof v === 'number' ? String(v) : String(v).trim();
  if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  const n = Number(s.replace(/[^\d.]/g, ''));
  return s.replace(/[^\d]/g, '') !== '' && Number.isFinite(n) && n >= 0 && n < 1e10 ? Math.round(n * 100) / 100 : null;
}
const ym = v => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : '');
const kindOf = k => (KINDS[k] ? k : 'expense');

export function defaultSettings() {
  return { currency: 'USD', warnAt: 80 };
}
export function emptyState() {
  return { version: 1, categories: STARTER_CATEGORIES.map(c => normalizeCategory(c)), txns: [], recurring: [], goals: [], subLink: normalizeSubLink(null), links: normalizeLinks(null), settings: defaultSettings() };
}

// ---------- Validation ----------

/**
 * A category. budget: the monthly limit (null for none; income categories
 * have none). rollover: unspent money (or overspending) carries into the next
 * month, counted from rolloverFrom ('YYYY-MM', the month it was turned on).
 */
export function normalizeCategory(c, today = todayISO()) {
  const kind = kindOf(c?.kind);
  const budget = kind === 'expense' ? amount(c?.budget) : null;
  const rollover = kind === 'expense' && budget != null && !!c?.rollover;
  return {
    id: str(c?.id, 80) || uid(),
    name: str(c?.name, 40) || 'Category',
    emoji: str(c?.emoji, 16) || (kind === 'income' ? '💵' : '📦'),
    kind,
    budget,
    rollover,
    rolloverFrom: rollover ? (ym(c?.rolloverFrom) || monthKey(today)) : '',
    archived: !!c?.archived,
  };
}

/** A transaction: money out (expense) or in (income) on a day. */
export function normalizeTxn(t, today = todayISO(), catIds) {
  const kind = kindOf(t?.kind);
  const categoryId = str(t?.categoryId, 80);
  return {
    id: str(t?.id, 80) || uid(),
    date: isISODate(t?.date) ? t.date : today,
    amount: amount(t?.amount) ?? 0,
    kind,
    categoryId: catIds && !catIds.has(categoryId) ? '' : categoryId,
    note: str(t?.note, 120),
    desc: str(t?.desc, 200),
    recurringId: str(t?.recurringId, 80),
    subId: str(t?.subId, 80),
    linkSrc: LINK_SOURCES.includes(t?.linkSrc) ? t.linkSrc : '',
    linkId: LINK_SOURCES.includes(t?.linkSrc) ? str(t?.linkId, 200) : '',
    createdAt: str(t?.createdAt, 40) || new Date().toISOString(),
  };
}

/**
 * Something that happens every month on the same day (rent, pay, a bill).
 * It adds itself as a transaction once its day comes; posted is the date of
 * the last one added.
 */
export function normalizeRecurring(r, today = todayISO(), catIds) {
  const kind = kindOf(r?.kind);
  const start = isISODate(r?.start) ? r.start : today;
  const day = Math.min(31, Math.max(1, Math.round(Number(r?.day)) || Number(start.slice(8)) || 1));
  const categoryId = str(r?.categoryId, 80);
  const end = isISODate(r?.end) && r.end >= start ? r.end : '';
  return {
    id: str(r?.id, 80) || uid(),
    name: str(r?.name, 80) || (kind === 'income' ? 'Income' : 'Bill'),
    amount: amount(r?.amount) ?? 0,
    kind,
    categoryId: catIds && !catIds.has(categoryId) ? '' : categoryId,
    day,
    start,
    end,
    posted: isISODate(r?.posted) ? r.posted : '',
  };
}

/**
 * A savings goal: a target, an optional month to reach it by ('YYYY-MM'),
 * and the money moved in (positive) or taken out (negative), by date.
 */
export function normalizeGoal(g, today = todayISO()) {
  const moves = [];
  for (const m of Array.isArray(g?.moves) ? g.moves : []) {
    const a = Number(m?.amount);
    if (!isISODate(m?.date) || !Number.isFinite(a) || !a || Math.abs(a) >= 1e10) continue;
    moves.push({ id: str(m?.id, 80) || uid(), date: m.date, amount: Math.round(a * 100) / 100, note: str(m?.note, 80) });
  }
  return {
    id: str(g?.id, 80) || uid(),
    name: str(g?.name, 60) || 'Savings goal',
    emoji: str(g?.emoji, 16) || '🎯',
    target: amount(g?.target) || 0,
    by: ym(g?.by),
    moves: moves.sort((a, b) => a.date.localeCompare(b.date)).slice(-500),
    createdAt: str(g?.createdAt, 40) || new Date().toISOString(),
  };
}

/**
 * The link with Subscription Tracker: when on, its subscriptions' charges
 * are added as spending from `since`, in categoryId. posted: the date of
 * the last charge added for each subscription.
 */
export function normalizeSubLink(l, today = todayISO()) {
  const on = !!l?.on;
  const posted = {};
  for (const [k, v] of Object.entries(l?.posted && typeof l.posted === 'object' ? l.posted : {})) if (isISODate(v)) posted[str(k, 80)] = v;
  return {
    on,
    since: on ? (isISODate(l?.since) ? l.since : `${monthKey(today)}-01`) : '',
    categoryId: str(l?.categoryId, 80) || 'subscriptions',
    posted: on ? posted : {},
  };
}

/** The tools that can add their costs or sales here (see links.js). */
export const LINK_SOURCES = ['vehicle-log', 'home-maint', 'gift-planner', 'mkt-pricer', 'bill-splitter'];
export const LINK_DEFAULT_CATEGORY = { 'vehicle-log': 'transport', 'home-maint': 'rent', 'gift-planner': 'gifts', 'mkt-pricer': 'other-income', 'bill-splitter': 'eating-out' };

/**
 * The links with the other tools, one per tool: when on, its items from
 * `since` on are kept in step as transactions in categoryId. skip: the ids
 * of items whose transaction you deleted here, so they don't come back.
 */
export function normalizeLinks(raw) {
  const out = {};
  for (const id of LINK_SOURCES) {
    const l = raw?.[id];
    const on = !!l?.on;
    out[id] = {
      on,
      since: isISODate(l?.since) ? l.since : '',
      categoryId: str(l?.categoryId, 80) || LINK_DEFAULT_CATEGORY[id],
      skip: on && Array.isArray(l?.skip) ? [...new Set(l.skip.map(x => str(x, 200)).filter(Boolean))].slice(-500) : [],
    };
  }
  return out;
}

export function normalizeSettings(raw) {
  const d = defaultSettings();
  return {
    currency: CURRENCIES[raw?.currency] ? raw.currency : d.currency,
    warnAt: WARN_LEVELS.includes(Number(raw?.warnAt)) ? Number(raw.warnAt) : d.warnAt,
  };
}

export function normalizeState(raw, today) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const uniq = (list, fn) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map(fn).filter(x => !seen.has(x.id) && seen.add(x.id));
  };
  const categories = Array.isArray(raw.categories) ? uniq(raw.categories, c => normalizeCategory(c, today)) : emptyState().categories;
  const ids = new Set(categories.map(c => c.id));
  return {
    version: 1,
    categories,
    txns: uniq(raw.txns, t => normalizeTxn(t, today, ids)),
    recurring: uniq(raw.recurring, r => normalizeRecurring(r, today, ids)),
    goals: uniq(raw.goals, g => normalizeGoal(g, today)),
    subLink: normalizeSubLink(raw.subLink, today),
    links: normalizeLinks(raw.links),
    settings: normalizeSettings(raw.settings),
  };
}

// ---------- Sample budget ----------

/** Three months of made-up spending, for trying the app. */
export function sampleState(today = todayISO()) {
  const thisMonth = monthKey(today);
  const budgets = { rent: 1450, groceries: 450, 'eating-out': 180, transport: 150, bills: 220, subscriptions: 45, shopping: 150, health: 60, entertainment: 100, travel: 100, gifts: 50 };
  const categories = STARTER_CATEGORIES.map(c => ({
    ...c, budget: budgets[c.id] ?? null,
    rollover: c.id === 'travel' || c.id === 'gifts',
    rolloverFrom: monthKey(addMonths(`${thisMonth}-01`, -2)),
  }));
  const recurring = [
    { id: 'r-pay', name: 'Paycheck', amount: 3150, kind: 'income', categoryId: 'salary', day: 1 },
    { id: 'r-pay2', name: 'Paycheck', amount: 3150, kind: 'income', categoryId: 'salary', day: 15 },
    { id: 'r-rent', name: 'Rent', amount: 1450, kind: 'expense', categoryId: 'rent', day: 1 },
    { id: 'r-phone', name: 'Phone plan', amount: 45, kind: 'expense', categoryId: 'bills', day: 8 },
    { id: 'r-power', name: 'Electricity', amount: 85, kind: 'expense', categoryId: 'bills', day: 20 },
    { id: 'r-internet', name: 'Internet', amount: 60, kind: 'expense', categoryId: 'bills', day: 24 },
    { id: 'r-stream', name: 'Streaming', amount: 15.49, kind: 'expense', categoryId: 'subscriptions', day: 12 },
    { id: 'r-music', name: 'Music', amount: 11.99, kind: 'expense', categoryId: 'subscriptions', day: 27 },
  ].map(r => ({ ...r, start: addMonths(`${thisMonth}-01`, -5, r.day) }));

  // Everyday spending on fixed days, a little different each month.
  const everyday = [
    [2, 'Fresh Market', 'groceries', 92.4], [9, 'Fresh Market', 'groceries', 104.15], [16, 'Corner grocer', 'groceries', 38.6],
    [23, 'Fresh Market', 'groceries', 118.9], [29, 'Fresh Market', 'groceries', 76.25],
    [4, 'Noodle bar', 'eating-out', 24.5], [11, 'Coffee', 'eating-out', 5.75], [18, 'Birthday dinner', 'eating-out', 68], [26, 'Pizza night', 'eating-out', 31.2],
    [3, 'Gas', 'transport', 44.1], [17, 'Gas', 'transport', 41.8], [21, 'Train tickets', 'transport', 23],
    [6, 'Running shoes', 'shopping', 89.99], [19, 'Home bits', 'shopping', 27.4],
    [13, 'Pharmacy', 'health', 18.3],
    [14, 'Cinema', 'entertainment', 32], [27, 'Concert tickets', 'entertainment', 75],
    [22, 'Weekend away deposit', 'travel', 120],
    [10, 'Present for Sam', 'gifts', 35],
    [25, 'Sold old bike', 'other-income', 140, 'income'],
  ];
  const txns = [];
  for (let back = 5; back >= 0; back--) {
    const first = addMonths(`${thisMonth}-01`, -back);
    everyday.forEach(([day, note, categoryId, amt, kind], i) => {
      if ((i + back) % 7 === 3 && back) return; // a gap now and then
      if (kind === 'income' && back !== 1) return;
      const date = addDays(first, day - 1);
      if (date > today || monthKey(date) !== monthKey(first)) return;
      const wobble = 1 + (((i * 7 + back * 3) % 9) - 4) / 25;
      txns.push({ date, note, categoryId, kind: kind || 'expense', amount: Math.round(amt * wobble * 100) / 100 });
    });
  }
  const goals = [
    { name: 'Holiday', emoji: '🏖️', target: 2000, by: monthKey(addMonths(today, 6)),
      moves: [0, 1, 2, 3, 4, 5].map(back => ({ date: addMonths(`${thisMonth}-02`, -back), amount: back === 5 ? 100 : 200 })).filter(m => m.date <= today) },
    { name: 'Emergency fund', emoji: '🛟', target: 5000, by: '',
      moves: [{ date: addMonths(today, -4), amount: 1500 }, { date: addMonths(today, -1), amount: 250 }] },
    { name: 'New laptop', emoji: '💻', target: 1400, by: monthKey(addMonths(today, 2)),
      moves: [{ date: addMonths(today, -2), amount: 150 }, { date: addMonths(today, -1), amount: 150 }] },
  ];
  const state = normalizeState({ categories, txns, recurring, goals, settings: defaultSettings() }, today);
  const { txns: posted, recurring: rec } = dueRecurring(state.recurring, today);
  state.recurring = rec;
  state.txns.push(...posted.map(t => normalizeTxn(t, today)));
  return state;
}

// ---------- The store ----------

export function createStore(storage = globalThis.localStorage) {
  let state = emptyState();
  let saveError = null;
  let fresh = true;
  try {
    const text = storage?.getItem(STORAGE_KEY) ?? storage?.getItem(OLD_STORAGE_KEY);
    if (text) { state = normalizeState(JSON.parse(text)); fresh = false; }
  } catch { /* unreadable: start empty, keep the old text untouched */ }
  const listeners = new Set();

  function save() {
    try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); saveError = null; } catch (e) { saveError = e; }
  }
  function commit(fn) {
    const result = fn(state);
    fresh = false;
    save();
    listeners.forEach(l => l(state));
    return result;
  }
  const catIds = () => new Set(state.categories.map(c => c.id));
  const upsert = (list, item) => {
    const i = list.findIndex(x => x.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    return item;
  };

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Nothing entered yet (the starter categories don't count). */
    isEmpty: () => !state.txns.length && !state.recurring.length && !state.goals.length && !state.categories.some(c => c.budget != null),
    get isFresh() { return fresh; },
    category: id => state.categories.find(c => c.id === id) || null,
    txn: id => state.txns.find(t => t.id === id) || null,
    recurringItem: id => state.recurring.find(r => r.id === id) || null,

    // Transactions
    saveTxn(data, today = todayISO()) {
      return commit(s => {
        const prev = s.txns.find(t => t.id === data.id) || {};
        return upsert(s.txns, normalizeTxn({ ...prev, ...data }, today, catIds()));
      });
    },
    addTxns(list, today = todayISO()) {
      return commit(s => {
        const ids = catIds();
        const added = list.map(t => normalizeTxn({ ...t, id: undefined }, today, ids));
        s.txns.push(...added);
        return added;
      });
    },
    removeTxn(id) {
      return commit(s => {
        const index = s.txns.findIndex(t => t.id === id);
        if (index < 0) return null;
        const txn = s.txns.splice(index, 1)[0];
        // From another tool: remember not to add it again.
        const link = txn.linkSrc && s.links[txn.linkSrc];
        if (link?.on && !link.skip.includes(txn.linkId)) link.skip.push(txn.linkId);
        return { txn, index };
      });
    },
    restoreTxn({ txn, index }) {
      commit(s => {
        if (!s.txns.some(t => t.id === txn.id)) s.txns.splice(Math.min(index, s.txns.length), 0, txn);
        const link = txn.linkSrc && s.links[txn.linkSrc];
        if (link) link.skip = link.skip.filter(x => x !== txn.linkId);
      });
    },

    // Categories
    saveCategory(data, today = todayISO()) {
      return commit(s => {
        const prev = s.categories.find(c => c.id === data.id);
        const next = { ...(prev || {}), ...data };
        // Turning rollover on starts counting from this month.
        if (next.rollover && !(prev?.rollover)) next.rolloverFrom = monthKey(today);
        return upsert(s.categories, normalizeCategory(next, today));
      });
    },
    /** Removes a category; its transactions and recurring items become uncategorised. Returns what undo needs. */
    removeCategory(id) {
      return commit(s => {
        const index = s.categories.findIndex(c => c.id === id);
        if (index < 0) return null;
        const [category] = s.categories.splice(index, 1);
        const txnIds = s.txns.filter(t => t.categoryId === id).map(t => t.id);
        const recIds = s.recurring.filter(r => r.categoryId === id).map(r => r.id);
        s.txns.forEach(t => { if (t.categoryId === id) t.categoryId = ''; });
        s.recurring.forEach(r => { if (r.categoryId === id) r.categoryId = ''; });
        return { category, index, txnIds, recIds };
      });
    },
    restoreCategory({ category, index, txnIds, recIds }) {
      commit(s => {
        if (!s.categories.some(c => c.id === category.id)) s.categories.splice(Math.min(index, s.categories.length), 0, category);
        s.txns.forEach(t => { if (txnIds.includes(t.id)) t.categoryId = category.id; });
        s.recurring.forEach(r => { if (recIds.includes(r.id)) r.categoryId = category.id; });
      });
    },
    /** Moves a category up or down the list. */
    moveCategory(id, by) {
      commit(s => {
        const i = s.categories.findIndex(c => c.id === id);
        const j = i + by;
        if (i < 0 || j < 0 || j >= s.categories.length) return;
        [s.categories[i], s.categories[j]] = [s.categories[j], s.categories[i]];
      });
    },

    // Recurring items
    /**
     * Adds or updates. A new one (or one whose day or start changed) is
     * posted from its start, so past months fill in.
     */
    saveRecurring(data, today = todayISO()) {
      return commit(s => {
        const prev = s.recurring.find(r => r.id === data.id);
        let r = normalizeRecurring({ ...(prev || {}), ...data }, today, catIds());
        if (prev && (prev.day !== r.day || prev.start !== r.start)) r.posted = prev.posted && prev.posted >= r.start ? prev.posted : '';
        upsert(s.recurring, r);
        return r;
      });
    },
    /** Removes it; the transactions it already added stay. */
    removeRecurring(id) {
      return commit(s => {
        const index = s.recurring.findIndex(r => r.id === id);
        return index < 0 ? null : { item: s.recurring.splice(index, 1)[0], index };
      });
    },
    restoreRecurring({ item, index }) {
      commit(s => { if (!s.recurring.some(r => r.id === item.id)) s.recurring.splice(Math.min(index, s.recurring.length), 0, item); });
    },
    /** Adds every recurring item whose day has come. Returns the transactions added. */
    postRecurring(today = todayISO()) {
      const { txns, recurring } = dueRecurring(state.recurring, today);
      if (!txns.length) return [];
      return commit(s => {
        const ids = catIds();
        const added = txns.map(t => normalizeTxn(t, today, ids));
        s.txns.push(...added);
        s.recurring = recurring;
        return added;
      });
    },

    // Savings goals
    goal: id => state.goals.find(g => g.id === id) || null,
    saveGoal(data, today = todayISO()) {
      return commit(s => {
        const prev = s.goals.find(g => g.id === data.id) || {};
        return upsert(s.goals, normalizeGoal({ ...prev, ...data }, today));
      });
    },
    /** Puts money into a goal (or takes it out, with a negative amount). */
    moveToGoal(id, value, date = todayISO(), note = '') {
      const g = state.goals.find(x => x.id === id);
      const n = Number(value);
      if (!g || !Number.isFinite(n) || !n) return null;
      return this.saveGoal({ ...g, moves: [...g.moves, { date, amount: n, note }] });
    },
    removeGoalMove(id, moveId) {
      const g = state.goals.find(x => x.id === id);
      if (!g) return null;
      return this.saveGoal({ ...g, moves: g.moves.filter(m => m.id !== moveId) });
    },
    removeGoal(id) {
      return commit(s => {
        const index = s.goals.findIndex(g => g.id === id);
        return index < 0 ? null : { goal: s.goals.splice(index, 1)[0], index };
      });
    },
    restoreGoal({ goal, index }) {
      commit(s => { if (!s.goals.some(g => g.id === goal.id)) s.goals.splice(Math.min(index, s.goals.length), 0, goal); });
    },

    // Subscription Tracker link
    /** Turns the link on or off, or changes its category. Turning it on counts this month's charges. */
    setSubLink(patch, today = todayISO()) {
      commit(s => {
        const next = { ...s.subLink, ...patch };
        if (patch.on && !s.subLink.on) { next.since = `${monthKey(today)}-01`; next.posted = {}; }
        s.subLink = normalizeSubLink(next, today);
        // Already-added charges follow the category.
        if (patch.categoryId) s.txns.forEach(t => { if (t.subId) t.categoryId = s.subLink.categoryId; });
      });
    },
    /** Adds subscription charges (from subscriptionCharges()) and records what's been added. */
    addSubCharges({ txns, posted }, today = todayISO()) {
      if (!txns.length) return [];
      return commit(s => {
        const ids = catIds();
        const added = txns.map(t => normalizeTxn(t, today, ids));
        s.txns.push(...added);
        s.subLink = normalizeSubLink({ ...s.subLink, posted }, today);
        return added;
      });
    },

    // Links with the other tools
    /**
     * Turns a link on or off, or changes its category or start date. Turning
     * it on starts it from `since` (this month unless given). Transactions it
     * already added follow a new category.
     */
    setLink(id, patch, today = todayISO()) {
      if (!LINK_SOURCES.includes(id)) return;
      commit(s => {
        const prev = s.links[id];
        const next = { ...prev, ...patch };
        if (patch.on && !prev.on) { next.since = patch.since || `${monthKey(today)}-01`; next.skip = []; }
        if (!next.on) next.since = '';
        s.links = normalizeLinks({ ...s.links, [id]: next });
        if (patch.categoryId) s.txns.forEach(t => { if (t.linkSrc === id) t.categoryId = s.links[id].categoryId; });
      });
    },
    /** Applies a plan from links.js ({ add, update, remove }). Returns how many were added. */
    applyLinkPlan({ add, update, remove }, today = todayISO()) {
      if (!add.length && !update.length && !remove.length) return 0;
      return commit(s => {
        const ids = catIds();
        const gone = new Set(remove);
        s.txns = s.txns.filter(t => !gone.has(t.id));
        for (const { id, patch } of update) {
          const i = s.txns.findIndex(t => t.id === id);
          if (i >= 0) s.txns[i] = normalizeTxn({ ...s.txns[i], ...patch }, today, ids);
        }
        s.txns.push(...add.map(t => normalizeTxn(t, today, ids)));
        return add.length;
      });
    },

    setSettings(patch) {
      commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); });
    },

    exportJSON() {
      return JSON.stringify({ app: 'budget-sleuth', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces everything with a backup file's contents. Returns the number of transactions. */
    importJSON(text) {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.txns) || !Array.isArray(data.categories)) throw new Error('This file is not a Budget Sleuth backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.txns.length;
    },
    loadSample(today) { commit(s => Object.assign(s, sampleState(today), { settings: s.settings })); },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings })); },
  };
}
