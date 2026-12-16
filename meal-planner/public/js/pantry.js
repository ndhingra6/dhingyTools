// What's in Pantry & Freezer (saved in this same browser), so the shopping
// list leaves out what you already have. Read-only: this never changes
// Pantry & Freezer's data. app.js loads it with import(), so Meal Planner
// still works if Pantry & Freezer isn't next to it (for example when served
// on its own with npm run serve). The Shopping List on the home page uses
// it too, so both lists agree.
import { normalizeState, placeOf } from '../../../pantry/public/js/store.js';
import { useByLevel, qtyText, whenText } from '../../../pantry/public/js/stock.js';
import { parseLine, unitOf } from './ingredients.js';
import { todayISO } from './dates.js';

export const PANTRY_KEY = 'pantry:v1';
export const PANTRY_URL = '../../pantry/public/';

/** Pantry & Freezer's saved data, or null when there is none (or it can't be read). */
export function readPantry(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(PANTRY_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** The shopping-list key for a pantry item: "3 cans of Black beans" -> "canned black beans", like a recipe's "2 cans black beans". */
export function pantryKey(item) {
  let key = parseLine(item.name).key;
  if (item.unit === 'can' && !/^canned /.test(key)) key = `canned ${key}`;
  return key;
}

/**
 * What's on hand, by shopping-list key: { amounts: [{ qty, unit }], some, text }.
 * Things used up, or past their use-by date, don't count.
 */
export function onHandFrom(pantry, today = todayISO()) {
  const out = new Map();
  if (!pantry) return out;
  for (const it of pantry.items) {
    if (it.qty === 0 || useByLevel(it, today) === 'expired') continue;
    const key = pantryKey(it);
    if (!key) continue;
    const e = out.get(key) || { amounts: [], some: false, parts: [] };
    if (it.qty == null) e.some = true;
    else e.amounts.push({ qty: it.qty, unit: unitOf(it.unit) || it.unit });
    e.parts.push(`${it.qty == null ? 'some' : qtyText(it)} in the ${placeOf(it.place).name.toLowerCase()}`);
    out.set(key, e);
  }
  for (const e of out.values()) e.text = e.parts.join(', ');
  return out;
}

/**
 * A lookup for buildList's `onHand`. Canned and not-canned are tried both
 * ways, so pantry "Black beans" (in bags) still counts for "1 can black beans".
 */
export function lookup(map) {
  return key => map.get(key) || map.get(key.replace(/^canned /, '')) || map.get(`canned ${key}`) || null;
}

/** The onHand lookup for a list, or null when there's no Pantry & Freezer data or it's turned off. */
export function onHandFor(settings, storage = globalThis.localStorage, today = todayISO()) {
  if (settings?.usePantry === false) return null;
  const p = readPantry(storage);
  return p && p.items.length ? lookup(onHandFrom(p, today)) : null;
}

/**
 * What's on hand for "Cook from what I have", by shopping-list key:
 * { key, name, text, soon, useBy, when }. soon is true when something is to
 * be used today or in the next few days (useBy is the earliest such date).
 * Used-up and expired food doesn't count, as on the shopping list.
 */
export function stockFrom(pantry, today = todayISO()) {
  const out = new Map();
  if (!pantry) return out;
  for (const it of pantry.items) {
    const level = useByLevel(it, today);
    if (it.qty === 0 || level === 'expired') continue;
    const key = pantryKey(it);
    if (!key) continue;
    const e = out.get(key) || { key, name: it.name, parts: [], soon: false, useBy: null, when: '' };
    e.parts.push(`${it.qty == null ? 'some' : qtyText(it)} in the ${placeOf(it.place).name.toLowerCase()}`);
    if ((level === 'today' || level === 'soon') && (!e.useBy || it.useBy < e.useBy)) {
      e.soon = true;
      e.useBy = it.useBy;
      e.when = whenText(it, today);
    }
    out.set(key, e);
  }
  for (const e of out.values()) e.text = e.parts.join(', ');
  return out;
}
