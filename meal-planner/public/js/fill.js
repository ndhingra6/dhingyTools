// "Fill my empty dinners": picks recipes for the days that have nothing
// planned in a meal, from a pool (your favourites, say), avoiding recipes
// you've had this week or last week where it can, and never repeating one
// until the pool runs out. No DOM here, so it's unit-tested.

/** Fisher–Yates shuffle with a given random function, so tests can fix it. */
export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * The order to try recipes in: ones you haven't had recently first (shuffled),
 * then recent ones (shuffled), least recent first.
 *   pool: recipes to choose from; recent: Map recipeId -> last date it was planned.
 */
export function fillOrder(pool, recent = new Map(), rand = Math.random) {
  const fresh = shuffle(pool.filter(r => !recent.has(r.id)), rand);
  const used = shuffle(pool.filter(r => recent.has(r.id)), rand)
    .sort((a, b) => (recent.get(a.id) < recent.get(b.id) ? -1 : recent.get(a.id) > recent.get(b.id) ? 1 : 0));
  return [...fresh, ...used];
}

/**
 * Picks a recipe for each of `days`. Returns [{ date, recipeId }].
 * Only repeats once every recipe in the pool has been used.
 */
export function suggestFill({ days, pool, recent, rand = Math.random }) {
  if (!pool.length || !days.length) return [];
  const order = fillOrder(pool, recent, rand);
  return days.map((date, i) => ({ date, recipeId: order[i % order.length].id }));
}

/** The next recipe to swap in for one day: the first in `order` not already picked. */
export function nextChoice(order, picked, current) {
  const taken = new Set(picked);
  const start = order.findIndex(r => r.id === current);
  for (let i = 1; i <= order.length; i++) {
    const r = order[(start + i + order.length) % order.length];
    if (!taken.has(r.id)) return r.id;
  }
  return order.length ? order[(start + 1 + order.length) % order.length].id : current;
}
