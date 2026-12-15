import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMealPlan, mealPlanMonth } from '../public/js/meals.js';

function memory(obj) {
  const m = new Map(obj ? [['meal-planner:v1', JSON.stringify(obj)]] : []);
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

test('reads the meal plan from Meal Planner and costs this month', () => {
  assert.equal(readMealPlan(memory()), null);
  const plan = readMealPlan(memory({
    recipes: [{ id: 'soup', name: 'Soup', servings: 2, ingredients: '1 onion\n1 can beans' }],
    plan: { '2026-12-03': [{ recipeId: 'soup', servings: 4 }], '2026-12-20': [{ recipeId: 'soup' }], '2027-01-02': [{ recipeId: 'soup' }] },
    prices: { onion: { price: 1, qty: 1, unit: '' }, 'canned beans': { price: 1.5, qty: 1, unit: 'can' } },
    settings: { currency: 'EUR' },
  }));
  const m = mealPlanMonth(plan, '2026-12', '2026-12-15');
  assert.equal(m.meals, 2);
  assert.equal(m.total, 7.5); // 2 × 2.50 for 4 servings, then 2.50
  assert.equal(m.toCome, 2.5);
  assert.equal(m.costed, 2);
  assert.equal(m.currency, 'EUR');
  assert.equal(readMealPlan({ getItem: () => '{not json' }), null);
});
