// The link with Meal Planner. Both apps live on the same site, so Budget
// Sleuth can read the meal plan Meal Planner saves in this browser and use its
// own cost maths (from the prices entered there) to show what the planned
// meals should cost this month. It only reads; nothing is added as spending,
// since the food is bought (and counted) when you shop.
import { normalizeState as normalizeMealState } from '../../../meal-planner/public/js/store.js';
import { mealsCost, MEAL_PLANNER_KEY } from '../../../meal-planner/public/js/cost.js';

/** Where Meal Planner is, from this app's page (budget-sleuth/public/). */
export const MEALS_URL = '../../meal-planner/public/';

/** Meal Planner's data in this browser, or null if it has never been opened. */
export function readMealPlan(storage = globalThis.localStorage) {
  try {
    const text = storage?.getItem(MEAL_PLANNER_KEY);
    return text ? normalizeMealState(JSON.parse(text)) : null;
  } catch { return null; }
}

/**
 * The planned meals in month `ym` ('YYYY-MM'): their estimated cost, and the
 * part still to come after `today`.
 */
export function mealPlanMonth(plan, ym, today) {
  const meals = Object.entries(plan.plan)
    .filter(([date]) => date.startsWith(ym))
    .flatMap(([date, list]) => list.map(m => ({ ...m, date })));
  const all = mealsCost(meals, plan.recipes, plan.prices);
  const ahead = mealsCost(meals.filter(m => m.date > today), plan.recipes, plan.prices);
  const r2 = n => Math.round(n * 100) / 100;
  return { total: r2(all.total), toCome: r2(ahead.total), meals: all.meals, costed: all.costed, currency: plan.settings.currency };
}
