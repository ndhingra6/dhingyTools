// "Cook from what I have": recipes that use food you already have in
// Pantry & Freezer, with the ones that use food you need to eat soon first.
// Pure: it gets what's on hand from pantry.js's stockFrom(), so it works
// (and is tested) without Pantry & Freezer next to it.
import { parseLine, parseLines } from './ingredients.js';

/** Canned and not-canned match both ways, like the shopping list: pantry "Black beans" counts for "1 can black beans". */
const find = (stock, key) => stock.get(key) || stock.get(key.replace(/^canned /, '')) || stock.get(`canned ${key}`) || null;

/**
 * Recipes that use something on hand, best first.
 * stock: Map of shopping-list key -> { name, text, soon, useBy } (see pantry.js stockFrom).
 * Staples (salt, pepper, water…) are left out of both what you have and what you need.
 * Returns [{ recipe, have: [{ key, name, stock }], need: [{ key, name }], soon: [...have that's use-soon], firstUse }].
 * Order: recipes using use-soon food first (more of it, then the earliest date),
 * then the fewest things to buy, then the most of the recipe you have, favourites, name.
 */
export function cookFromPantry(recipes, stock, { staples = [] } = {}) {
  if (!stock?.size) return [];
  const skip = new Set(staples.map(s => parseLine(s).key).filter(Boolean));
  const out = [];
  for (const recipe of recipes || []) {
    const have = [];
    const need = [];
    const seen = new Set();
    for (const p of parseLines(recipe.ingredients)) {
      if (!p.key || seen.has(p.key) || skip.has(p.key)) continue;
      seen.add(p.key);
      const s = find(stock, p.key);
      if (s) have.push({ key: p.key, name: p.name, stock: s });
      else need.push({ key: p.key, name: p.name });
    }
    if (!have.length) continue;
    const soon = have.filter(x => x.stock.soon);
    const firstUse = soon.map(x => x.stock.useBy).filter(Boolean).sort()[0] || null;
    out.push({ recipe, have, need, soon, firstUse });
  }
  const share = x => x.have.length / (x.have.length + x.need.length);
  return out.sort((a, b) => (b.soon.length - a.soon.length)
    || (a.firstUse && b.firstUse ? a.firstUse.localeCompare(b.firstUse) : 0)
    || (a.need.length - b.need.length)
    || (share(b) - share(a))
    || (!!b.recipe.favorite - !!a.recipe.favorite)
    || a.recipe.name.localeCompare(b.recipe.name));
}

/** Food to use soon that no recipe here uses, so you can think of something else for it. */
export function unusedSoon(stock, suggestions) {
  const used = new Set(suggestions.flatMap(s => s.soon.map(x => x.stock)));
  return [...(stock?.values() || [])].filter(s => s.soon && !used.has(s))
    .sort((a, b) => (a.useBy || '').localeCompare(b.useBy || '') || a.name.localeCompare(b.name));
}
