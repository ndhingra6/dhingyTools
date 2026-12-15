// Recipes, the meal plan, shopping-list ticks and settings, saved in this
// browser's localStorage. normalize* clean every save and every restored
// file; the store has no DOM, so it's unit-tested with an in-memory storage.
import { DEFAULT_AISLES, parseLine } from './ingredients.js';
import { isISO, addDays, weekDays } from './dates.js';
import { STARTER_RECIPES, STARTER_PRICES } from './starter.js';
import { normalizePrice } from './cost.js';
import { CURRENCIES } from './money.js';

export const STORAGE_KEY = 'meal-planner:v1';
export const SLOTS = [
  { id: 'breakfast', name: 'Breakfast' },
  { id: 'lunch', name: 'Lunch' },
  { id: 'dinner', name: 'Dinner' },
  { id: 'snack', name: 'Snacks' },
];
export const EMOJIS = ['🍲', '🍝', '🌮', '🥗', '🍛', '🍜', '🥘', '🍕', '🍔', '🥙', '🌯', '🍣', '🍗', '🥩', '🐟', '🍤', '🥚', '🥞', '🥣', '🥪', '🍳', '🌶️', '🥦', '🫘', '🍚', '🥧', '🍰', '🍪'];
const MAX_EXTRAS = 200;

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const text = (v, max = 8000) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '');
/** A whole number from 1 to max (servings, minutes), or `d`. */
const count = (v, max, d) => {
  const n = Math.round(Number(String(v ?? '').replace(/[^\d.]/g, '')));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : d;
};
const safeUrl = v => {
  const s = str(v, 500);
  if (!s) return '';
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
};
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function defaultSettings() {
  return {
    weekStart: 1, // Monday
    slots: ['breakfast', 'lunch', 'dinner'],
    people: 2,
    aisleOrder: DEFAULT_AISLES.map(a => a.id),
    aisleFor: {}, // ingredient -> aisle, when you've moved one
    staples: ['salt', 'black pepper', 'water'],
    currency: 'USD',
    showOccasions: true, // birthdays and occasions from Gift Planner on the week
    usePantry: true, // leave what's in Pantry & Freezer off the shopping list
  };
}

/** Prices by ingredient key: { onion: { price: 0.99, qty: 1, unit: '' } }. */
export function normalizePrices(raw) {
  const out = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw).slice(0, 3000)) {
      const key = str(k, 120), p = normalizePrice(v);
      if (key && p) out[key] = p;
    }
  }
  return out;
}

// ---------- Validation ----------

export function normalizeRecipe(r) {
  const tags = (Array.isArray(r?.tags) ? r.tags : String(r?.tags || '').split(','))
    .map(t => str(t, 30)).filter(Boolean);
  return {
    id: str(r?.id, 80) || uid(),
    name: str(r?.name, 80) || 'Untitled recipe',
    emoji: str(r?.emoji, 8) || '🍲',
    servings: count(r?.servings, 100, 4),
    minutes: count(r?.minutes, 2000, null),
    tags: [...new Set(tags)].slice(0, 8),
    ingredients: text(r?.ingredients),
    steps: text(r?.steps, 20000),
    url: safeUrl(r?.url),
    favorite: !!r?.favorite,
    createdAt: str(r?.createdAt, 40) || new Date().toISOString(),
  };
}

/** One meal on the plan: a recipe (scaled to `servings`) or a note like "Leftovers". */
export function normalizeMeal(m, slots = SLOTS.map(s => s.id)) {
  const recipeId = str(m?.recipeId, 80);
  return {
    id: str(m?.id, 80) || uid(),
    slot: slots.includes(m?.slot) ? m.slot : 'dinner',
    recipeId,
    note: recipeId ? '' : str(m?.note, 80) || 'Meal',
    servings: count(m?.servings, 100, null),
  };
}

export function normalizeSettings(raw) {
  const d = defaultSettings();
  const known = new Set(d.aisleOrder);
  const order = (Array.isArray(raw?.aisleOrder) ? raw.aisleOrder : []).filter(id => known.has(id));
  const aisleFor = {};
  if (raw?.aisleFor && typeof raw.aisleFor === 'object') {
    for (const [k, v] of Object.entries(raw.aisleFor).slice(0, 2000)) if (known.has(v) && str(k, 120)) aisleFor[str(k, 120)] = v;
  }
  return {
    weekStart: [0, 1, 6].includes(raw?.weekStart) ? raw.weekStart : d.weekStart,
    slots: Array.isArray(raw?.slots) ? SLOTS.map(s => s.id).filter(id => raw.slots.includes(id)) : d.slots,
    people: count(raw?.people, 30, d.people),
    aisleOrder: [...new Set([...order, ...d.aisleOrder])],
    aisleFor,
    currency: CURRENCIES[raw?.currency] ? raw.currency : d.currency,
    showOccasions: typeof raw?.showOccasions === 'boolean' ? raw.showOccasions : d.showOccasions,
    usePantry: typeof raw?.usePantry === 'boolean' ? raw.usePantry : d.usePantry,
    staples: Array.isArray(raw?.staples) ? [...new Set(raw.staples.map(s => str(s, 60).toLowerCase()).filter(Boolean))].slice(0, 60) : d.staples,
  };
}

function normalizeMarks(raw) {
  const flags = o => {
    const out = {};
    if (o && typeof o === 'object') for (const [k, v] of Object.entries(o).slice(0, 1000)) if (v === true && str(k, 120)) out[str(k, 120)] = true;
    return out;
  };
  return {
    checked: flags(raw?.checked),
    have: flags(raw?.have),
    need: flags(raw?.need), // buy it even though Pantry & Freezer says you have it
    extras: (Array.isArray(raw?.extras) ? raw.extras : []).map(x => ({ id: str(x?.id, 80) || uid(), text: str(x?.text, 120) })).filter(x => x.text).slice(0, MAX_EXTRAS),
  };
}

export function emptyState() {
  return { version: 1, recipes: STARTER_RECIPES.map(normalizeRecipe), plan: {}, lists: {}, prices: normalizePrices(STARTER_PRICES), settings: defaultSettings() };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const seen = new Set();
  const recipes = Array.isArray(raw.recipes)
    ? raw.recipes.map(normalizeRecipe).filter(r => !seen.has(r.id) && seen.add(r.id))
    : STARTER_RECIPES.map(normalizeRecipe);
  const ids = new Set(recipes.map(r => r.id));
  const plan = {};
  if (raw.plan && typeof raw.plan === 'object') {
    for (const [date, meals] of Object.entries(raw.plan)) {
      if (!isISO(date) || !Array.isArray(meals)) continue;
      const list = meals.map(m => normalizeMeal(m)).filter(m => !m.recipeId || ids.has(m.recipeId)).slice(0, 30);
      if (list.length) plan[date] = list;
    }
  }
  const lists = {};
  if (raw.lists && typeof raw.lists === 'object') {
    // Keep the most recent 26 weeks of ticks and added items.
    for (const date of Object.keys(raw.lists).filter(isISO).sort().slice(-26)) lists[date] = normalizeMarks(raw.lists[date]);
  }
  // Backups from before prices existed get the sample prices.
  const prices = raw.prices && typeof raw.prices === 'object' ? normalizePrices(raw.prices) : normalizePrices(STARTER_PRICES);
  return { version: 1, recipes, plan, lists, prices, settings: normalizeSettings(raw.settings) };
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
  const marks = (s, week) => (s.lists[week] ||= normalizeMarks());
  const findMeal = (s, id) => {
    for (const [date, list] of Object.entries(s.plan)) {
      const i = list.findIndex(m => m.id === id);
      if (i >= 0) return { date, list, i, meal: list[i] };
    }
    return null;
  };
  const tidyDay = (s, date) => { if (s.plan[date] && !s.plan[date].length) delete s.plan[date]; };

  const api = {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    recipe: id => state.recipes.find(r => r.id === id) || null,

    // Recipes
    saveRecipe(data) {
      return commit(s => {
        const prev = s.recipes.find(r => r.id === data.id);
        const r = normalizeRecipe({ ...(prev || {}), ...data });
        if (prev) s.recipes[s.recipes.indexOf(prev)] = r; else s.recipes.unshift(r);
        return r;
      });
    },
    toggleFavorite(id) { commit(s => { const r = s.recipes.find(x => x.id === id); if (r) r.favorite = !r.favorite; }); },
    /** Removes a recipe and its meals on the plan. Returns what undoRemoveRecipe needs. */
    removeRecipe(id) {
      return commit(s => {
        const index = s.recipes.findIndex(r => r.id === id);
        if (index < 0) return null;
        const recipe = s.recipes.splice(index, 1)[0];
        const meals = [];
        for (const [date, list] of Object.entries(s.plan)) {
          for (const m of list.filter(x => x.recipeId === id)) meals.push({ date, meal: m });
          s.plan[date] = list.filter(x => x.recipeId !== id);
          tidyDay(s, date);
        }
        return { recipe, index, meals };
      });
    },
    undoRemoveRecipe(undo) {
      if (!undo) return;
      commit(s => {
        if (!s.recipes.some(r => r.id === undo.recipe.id)) s.recipes.splice(Math.min(undo.index, s.recipes.length), 0, undo.recipe);
        for (const { date, meal } of undo.meals) (s.plan[date] ||= []).push(meal);
      });
    },

    // The plan
    mealsOn: date => state.plan[date] || [],
    /** Every meal in the seven days from `start`, with its date. */
    mealsInWeek: start => weekDays(start).flatMap(date => (state.plan[date] || []).map(m => ({ ...m, date }))),
    addMeal(date, meal) {
      if (!isISO(date)) return null;
      return commit(s => { const m = normalizeMeal(meal); (s.plan[date] ||= []).push(m); return m; });
    },
    /** Changes a meal; a new `date` moves it to that day. */
    updateMeal(id, patch) {
      return commit(s => {
        const hit = findMeal(s, id);
        if (!hit) return null;
        const m = normalizeMeal({ ...hit.meal, ...patch, id });
        const date = patch.date && isISO(patch.date) ? patch.date : hit.date;
        if (date === hit.date) hit.list[hit.i] = m;
        else { hit.list.splice(hit.i, 1); tidyDay(s, hit.date); (s.plan[date] ||= []).push(m); }
        return m;
      });
    },
    removeMeal(id) {
      return commit(s => {
        const hit = findMeal(s, id);
        if (!hit) return null;
        hit.list.splice(hit.i, 1);
        tidyDay(s, hit.date);
        return { date: hit.date, meal: hit.meal, index: hit.i };
      });
    },
    undoRemoveMeal(undo) {
      if (!undo) return;
      commit(s => { const list = (s.plan[undo.date] ||= []); if (!list.some(m => m.id === undo.meal.id)) list.splice(Math.min(undo.index, list.length), 0, undo.meal); });
    },
    /** Copies one week's meals onto another, keeping what's already there. Returns how many were copied. */
    copyWeek(from, to) {
      return commit(s => {
        let n = 0;
        for (let i = 0; i < 7; i++) {
          for (const m of s.plan[addDays(from, i)] || []) {
            (s.plan[addDays(to, i)] ||= []).push({ ...m, id: uid() });
            n++;
          }
        }
        return n;
      });
    },
    /** Clears a week's meals. Returns what undoClearWeek needs. */
    clearWeek(start) {
      return commit(s => {
        const before = {};
        for (const d of weekDays(start)) if (s.plan[d]) { before[d] = s.plan[d]; delete s.plan[d]; }
        return before;
      });
    },
    undoClearWeek(before) { commit(s => { for (const [d, list] of Object.entries(before || {})) s.plan[d] = [...list, ...(s.plan[d] || [])]; }); },

    // The shopping list for a week
    marks: week => state.lists[week] || normalizeMarks(),
    toggleChecked(week, key) { commit(s => { const m = marks(s, week); if (m.checked[key]) delete m.checked[key]; else m.checked[key] = true; }); },
    /** "I already have this": moves it out of the list (or back). */
    setHave(week, key, have) { commit(s => { const m = marks(s, week); if (have) { m.have[key] = true; delete m.need[key]; } else delete m.have[key]; delete m.checked[key]; }); },
    /** "Buy it anyway": puts something Pantry & Freezer says you have back on the list (or takes it off again). */
    setNeed(week, key, need) { commit(s => { const m = marks(s, week); if (need) { m.need[key] = true; delete m.have[key]; } else delete m.need[key]; }); },
    addExtra(week, line) {
      const t = str(line, 120);
      if (!t) return null;
      return commit(s => {
        const m = marks(s, week);
        if (m.extras.length >= MAX_EXTRAS) return null;
        const x = { id: uid(), text: t };
        m.extras.push(x);
        delete m.have[parseLine(t).key];
        return x;
      });
    },
    removeExtras(week, ids) { commit(s => { const m = marks(s, week); m.extras = m.extras.filter(x => !ids.includes(x.id)); }); },
    /** Unticks everything (for a fresh trip). Returns the old ticks for undo. */
    clearChecked(week) { return commit(s => { const m = marks(s, week); const old = m.checked; m.checked = {}; return old; }); },
    restoreChecked(week, old) { commit(s => { marks(s, week).checked = { ...old }; }); },
    /** Remembers which aisle an ingredient is in, for every list from now on. */
    setAisle(key, aisle) { commit(s => { s.settings = normalizeSettings({ ...s.settings, aisleFor: { ...s.settings.aisleFor, [key]: aisle } }); }); },
    moveAisle(id, by) {
      commit(s => {
        const list = s.settings.aisleOrder;
        const i = list.indexOf(id), j = i + by;
        if (i < 0 || j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
      });
    },
    toggleStaple(key, on) {
      commit(s => {
        const set = new Set(s.settings.staples);
        if (on) set.add(key); else for (const x of set) if (parseLine(x).key === key) set.delete(x);
        s.settings = normalizeSettings({ ...s.settings, staples: [...set] });
      });
    },

    // Prices
    /** Sets the price for an ingredient, or clears it with null. */
    setPrice(key, price) {
      const k = str(key, 120);
      if (!k) return null;
      return commit(s => {
        const p = price == null ? null : normalizePrice(price);
        if (p) s.prices[k] = p; else delete s.prices[k];
        return p;
      });
    },

    setSettings(patch) { commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); }); },

    exportJSON() { return JSON.stringify({ app: 'meal-planner', exportedAt: new Date().toISOString(), ...state }, null, 2); },
    /** Replaces everything with a backup file's contents. Returns the number of recipes. */
    importJSON(json) {
      const data = JSON.parse(json);
      if (!data || typeof data !== 'object' || !Array.isArray(data.recipes) || !own(data, 'plan')) throw new Error('This file is not a Meal Planner backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.recipes.length;
    },
    clear() { commit(s => Object.assign(s, emptyState())); },
  };
  return api;
}
