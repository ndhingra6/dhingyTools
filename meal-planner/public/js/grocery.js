// Turns a week of planned meals into one shopping list: every recipe's
// ingredients scaled to the servings you planned, the same ingredient added
// up across recipes, and each item put in a store aisle.
import { parseLine, parseLines, sumAmounts, formatAmount, guessAisle, capitalize, unitInfo } from './ingredients.js';

/** How much to scale a recipe: planned servings ÷ the servings it makes. */
export function scaleOf(entry, recipe) {
  const makes = recipe?.servings || 0;
  const want = entry?.servings || makes;
  return makes > 0 && want > 0 ? want / makes : 1;
}

/** "2 cans + 1½ cups", "to taste" when nothing was measured. */
export function amountText(amounts, unmeasured) {
  const parts = amounts.map(a => formatAmount(a.qty, a.unit)).filter(Boolean);
  if (!parts.length) return '';
  return parts.join(' + ') + (unmeasured ? ' + some' : '');
}

// Things you can only buy whole: ½ onion or 2½ cloves of garlic means buying 1 or 3.
const PARTIAL_OK = new Set(['pinch', 'dash', 'handful', 'slice', 'sprig', 'stick', 'piece']);
/** Rounds counted amounts up to what you'd buy. Returns { amounts, needed } with `needed` the exact text when it changed. */
export function toBuy(amounts) {
  let changed = false;
  const out = amounts.map(a => {
    const counted = !unitInfo(a.unit) && !PARTIAL_OK.has(a.unit);
    if (!counted || Math.abs(a.qty - Math.round(a.qty)) < 0.02) return a;
    changed = true;
    return { qty: Math.ceil(a.qty), unit: a.unit };
  });
  return { amounts: out, needed: changed ? amountText(amounts, false) : '' };
}

/**
 * Takes what you have on hand off what the list needs.
 *   amounts: what the recipes need, added up ([{ qty, unit }]);
 *   have: { amounts: [{ qty, unit }], some } from Pantry & Freezer (some: an amount you don't count).
 * Cups and spoons count against each other, as do grams and pounds; counted
 * things (cans, bags, plain numbers) only against the same unit. When nothing
 * can be compared ("2 cups rice" and "1 bag of rice") there's no telling if
 * it's enough, so it stays on the list in full with `unsure` set, for the
 * list to say "you have some: check". Returns { covered, unsure, left } with
 * `left` what's still to buy.
 */
export function takeOffHave(amounts, have) {
  if (!have || have.some || !amounts.length) return { covered: !!have, unsure: false, left: have ? [] : amounts };
  const pool = have.amounts.map(a => ({ ...a }));
  let comparable = false;
  const left = [];
  for (const a of amounts) {
    const fam = unitInfo(a.unit)?.family;
    let q = a.qty;
    for (const p of pool) {
      if (q <= 0 || p.qty <= 0) continue;
      const pf = unitInfo(p.unit)?.family;
      if (fam ? pf !== fam : p.unit !== a.unit) continue;
      comparable = true;
      const rate = fam ? unitInfo(p.unit).base / unitInfo(a.unit).base : 1; // one of p in a's unit
      const take = Math.min(p.qty * rate, q);
      q -= take;
      p.qty -= take / rate;
    }
    if (q > a.qty * 0.02 + 1e-9) left.push({ qty: q, unit: a.unit });
  }
  if (!comparable) return { covered: false, unsure: true, left: amounts };
  return { covered: !left.length, unsure: false, left };
}

/**
 * Builds the shopping list.
 *   recipes: the recipe book; meals: [{ date, slot, recipeId, servings }];
 *   extras: [{ id, text }] typed in by hand; settings: { aisleFor, staples };
 *   marks: { checked: { key: true }, have: { key: true }, need: { key: true } } for this list;
 *   onHand: optional key -> { amounts, some, text } of what's in Pantry & Freezer (see pantry.js).
 * Returns items: { key, name, amounts, amount, aisle, uses, notes, extraIds, checked, have, staple,
 *   inPantry (what you have, as text), fromPantry (all of it is on hand), pantryShort (some is),
 *   pantryCheck (you have some, in amounts that can't be compared: check it's enough) }.
 * Something with marks.need is bought in full even when it's on hand.
 */
export function buildList({ recipes, meals, extras = [], settings = {}, marks = {}, onHand = null }) {
  const byId = new Map(recipes.map(r => [r.id, r]));
  const items = new Map();
  const add = (p, use, extraId) => {
    if (!p.key) return;
    let it = items.get(p.key);
    if (!it) {
      it = { key: p.key, name: capitalize(p.name), raw: [], aisleGuess: guessAisle(p.name, p.unit), uses: [], notes: new Set(), extraIds: [] };
      items.set(p.key, it);
    }
    it.raw.push({ qty: p.qty, unit: p.unit });
    if (use && !it.uses.some(u => u.label === use.label && u.date === use.date)) it.uses.push(use);
    if (p.note && it.notes.size < 4) it.notes.add(p.note);
    if (extraId) it.extraIds.push(extraId);
  };

  for (const m of meals) {
    const r = byId.get(m.recipeId);
    if (!r) continue;
    const k = scaleOf(m, r);
    for (const p of parseLines(r.ingredients)) {
      add({ ...p, qty: p.qty == null ? null : p.qty * k }, { label: r.name, date: m.date, recipeId: r.id });
    }
  }
  for (const x of extras) add(parseLine(x.text), { label: 'Added by you' }, x.id);

  const staples = new Set((settings.staples || []).map(s => parseLine(s).key));
  const aisleFor = settings.aisleFor || {};
  return [...items.values()].map(it => {
    const sum = sumAmounts(it.raw);
    const stock = onHand ? onHand(it.key) : null;
    const want = !!marks.need?.[it.key];
    const off = stock ? takeOffHave(sum.amounts, stock) : null;
    const fromPantry = !!off?.covered && !want;
    const pantryCheck = !!off?.unsure && !want;
    const pantryShort = !!off && !off.covered && !off.unsure && !want && off.left.length > 0;
    const { amounts, needed } = toBuy(pantryShort ? off.left : sum.amounts);
    return {
      key: it.key, name: it.name, amounts, amount: amountText(amounts, sum.unmeasured && amounts.length > 0 && !pantryShort), needed: pantryShort ? '' : needed,
      aisle: aisleFor[it.key] || it.aisleGuess, uses: it.uses, notes: [...it.notes], extraIds: it.extraIds,
      checked: !!marks.checked?.[it.key], have: !!marks.have?.[it.key] || fromPantry, staple: staples.has(it.key) && !it.extraIds.length,
      inPantry: stock?.text || '', fromPantry, pantryShort, pantryCheck, need: want,
    };
  });
}

/**
 * Groups items by aisle in your store's order. Items you already have (or
 * staples like salt) go to a separate `pantry` list; ticked items sink to
 * the bottom of their aisle.
 */
export function groupByAisle(items, aisles) {
  const order = new Map(aisles.map((a, i) => [a.id, i]));
  const groups = new Map();
  const pantry = [];
  for (const it of items) {
    if (it.have || (it.staple && !it.checked)) { pantry.push(it); continue; }
    const id = order.has(it.aisle) ? it.aisle : 'other';
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(it);
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  const out = [...groups.entries()]
    .sort((a, b) => (order.get(a[0]) ?? 999) - (order.get(b[0]) ?? 999))
    .map(([id, list]) => ({
      aisle: aisles.find(a => a.id === id) || { id: 'other', name: 'Other', emoji: '🛒' },
      items: list.sort((a, b) => (a.checked - b.checked) || byName(a, b)),
    }));
  return { groups: out, pantry: pantry.sort(byName) };
}

/** The list as plain text, for pasting into a message or notes app. */
export function listAsText({ groups }, title = 'Shopping list', { includeChecked = false } = {}) {
  const lines = [title];
  for (const g of groups) {
    const list = g.items.filter(i => includeChecked || !i.checked);
    if (!list.length) continue;
    lines.push('', g.aisle.name.toUpperCase());
    for (const i of list) lines.push(`☐ ${i.name}${i.amount ? ` – ${i.amount}` : ''}`);
  }
  return lines.join('\n');
}
