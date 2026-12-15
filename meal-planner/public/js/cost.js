// What meals cost, from the prices you enter for ingredients ("$3.49 per
// 1 lb"). A recipe costs what its ingredients use: 2 tbsp from a $9 bottle of
// oil counts as the oil it uses, not the whole bottle. No DOM here, so it's
// unit-tested. Budget Sleuth imports this file to show planned meal costs.
import { parseLines, unitInfo } from './ingredients.js';

/** Units you can price by, in the order the price box lists them. */
export const PRICE_UNITS = ['', 'lb', 'oz', 'kg', 'g', 'l', 'ml', 'gallon', 'quart', 'pint', 'cup', 'fl oz', 'tbsp', 'tsp',
  'can', 'jar', 'bottle', 'package', 'bag', 'box', 'bunch', 'head', 'clove', 'loaf', 'dozen'];
export const priceUnitLabel = u => (u === '' ? 'each' : u);

/** A price you've entered: { price, qty, unit } means `price` buys `qty` `unit`. */
export function normalizePrice(p) {
  const price = Number(p?.price), qty = Number(p?.qty);
  if (!Number.isFinite(price) || price < 0 || price > 1e6) return null;
  const unit = PRICE_UNITS.includes(p?.unit) ? p.unit : '';
  return { price: Math.round(price * 100) / 100, qty: Number.isFinite(qty) && qty > 0 && qty < 1e6 ? qty : 1, unit };
}

/**
 * What `qty` `unit` costs at `price`, or null when the units can't be
 * compared (priced by the pound but the recipe says "2 cups").
 * A dozen is 12 of "each".
 */
export function costOf(qty, unit, price) {
  if (!price || qty == null) return null;
  let have = { qty, unit: unit || '' }, per = { qty: price.qty, unit: price.unit };
  if (per.unit === 'dozen') per = { qty: per.qty * 12, unit: '' };
  if (have.unit === 'dozen') have = { qty: have.qty * 12, unit: '' };
  const a = unitInfo(have.unit), b = unitInfo(per.unit);
  let ratio;
  if (a && b) {
    if (a.family !== b.family) return null;
    ratio = (have.qty * a.base) / (per.qty * b.base);
  } else if (!a && !b && have.unit === per.unit) {
    ratio = have.qty / per.qty;
  } else return null;
  return ratio * price.price;
}

/**
 * A recipe's cost for `servings` (default: what it makes).
 * Returns { total, perServing, priced, missing } where `missing` lists the
 * measured ingredients that have no usable price. Unmeasured ones ("salt to
 * taste") are left out of both.
 */
export function recipeCost(recipe, prices = {}, servings) {
  const makes = recipe?.servings || 1;
  const want = servings || makes;
  const k = want / makes;
  let total = 0, priced = 0;
  const missing = [];
  for (const p of parseLines(recipe?.ingredients)) {
    if (p.qty == null) continue;
    const c = costOf(p.qty * k, p.unit, prices[p.key]);
    if (c == null) missing.push({ key: p.key, name: p.name, unit: p.unit, reason: prices[p.key] ? 'unit' : 'price' });
    else { total += c; priced++; }
  }
  return { total, perServing: total / want, priced, missing };
}

/**
 * The cost of planned meals: [{ recipeId, servings, date }] -> { total,
 * meals (with a recipe), costed (all of whose ingredients are priced), byDate }.
 */
export function mealsCost(meals, recipes, prices = {}) {
  const byId = new Map(recipes.map(r => [r.id, r]));
  let total = 0, count = 0, costed = 0;
  const byDate = {};
  for (const m of meals) {
    const r = byId.get(m.recipeId);
    if (!r) continue;
    const c = recipeCost(r, prices, m.servings || r.servings);
    count++;
    if (!c.missing.length) costed++;
    total += c.total;
    if (m.date) byDate[m.date] = (byDate[m.date] || 0) + c.total;
  }
  return { total, meals: count, costed, byDate };
}

/** A shopping-list item's cost from its added-up amounts, or null if any part can't be priced. */
export function itemCost(item, prices = {}) {
  const price = prices[item.key];
  if (!price || !item.amounts?.length) return null;
  let total = 0;
  for (const a of item.amounts) {
    const c = costOf(a.qty, a.unit, price);
    if (c == null) return null;
    total += c;
  }
  return total;
}

/** Reads the Meal Planner data saved in a browser (for Budget Sleuth). */
export const MEAL_PLANNER_KEY = 'meal-planner:v1';
