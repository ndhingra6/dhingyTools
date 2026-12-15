import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeRecipe, normalizeState, STORAGE_KEY } from '../public/js/store.js';
import { weekStartOf, addDays, weekLabel } from '../public/js/dates.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}

test('weeks start on the chosen day', () => {
  assert.equal(weekStartOf('2026-12-17', 1), '2026-12-14'); // Thursday -> Monday
  assert.equal(weekStartOf('2026-12-17', 0), '2026-12-13'); // -> Sunday
  assert.equal(weekStartOf('2026-12-14', 1), '2026-12-14');
  assert.equal(addDays('2026-12-28', 7), '2027-01-04');
  assert.match(weekLabel('2026-12-28'), /–/);
});

test('a new store has sample recipes and saves them', () => {
  const mem = memory();
  const s = createStore(mem);
  assert.ok(s.state.recipes.length >= 4);
  s.addMeal('2026-12-14', { slot: 'dinner', recipeId: s.state.recipes[0].id, servings: 2 });
  const again = createStore(mem);
  assert.equal(again.mealsOn('2026-12-14').length, 1);
  assert.ok(mem.map.has(STORAGE_KEY));
});

test('recipes are cleaned up', () => {
  const r = normalizeRecipe({ name: '  ', servings: '0', tags: 'Quick, quick , Quick', url: 'javascript:alert(1)', minutes: 'abc' });
  assert.equal(r.name, 'Untitled recipe');
  assert.equal(r.servings, 4);
  assert.deepEqual(r.tags, ['Quick', 'quick']);
  assert.equal(r.url, '');
  assert.equal(r.minutes, null);
  assert.equal(normalizeRecipe({ url: 'example.com/x' }).url, 'https://example.com/x');
});

test('planning: add, move, remove with undo, copy and clear a week', () => {
  const s = createStore(memory());
  const rid = s.state.recipes[0].id;
  const m = s.addMeal('2026-12-14', { slot: 'dinner', recipeId: rid });
  s.addMeal('2026-12-15', { note: 'Leftovers' });
  s.updateMeal(m.id, { date: '2026-12-16', servings: 6 });
  assert.equal(s.mealsOn('2026-12-14').length, 0);
  assert.equal(s.mealsOn('2026-12-16')[0].servings, 6);
  const undo = s.removeMeal(m.id);
  assert.equal(s.mealsInWeek('2026-12-14').length, 1);
  s.undoRemoveMeal(undo);
  assert.equal(s.mealsInWeek('2026-12-14').length, 2);
  assert.equal(s.copyWeek('2026-12-14', '2026-12-21'), 2);
  assert.equal(s.mealsOn('2026-12-23')[0].recipeId, rid);
  assert.notEqual(s.mealsOn('2026-12-23')[0].id, m.id);
  const cleared = s.clearWeek('2026-12-21');
  assert.equal(s.mealsInWeek('2026-12-21').length, 0);
  s.undoClearWeek(cleared);
  assert.equal(s.mealsInWeek('2026-12-21').length, 2);
});

test('deleting a recipe takes it off the plan, and undo puts both back', () => {
  const s = createStore(memory());
  const rid = s.state.recipes[0].id;
  s.addMeal('2026-12-14', { recipeId: rid });
  const undo = s.removeRecipe(rid);
  assert.equal(s.recipe(rid), null);
  assert.equal(s.mealsOn('2026-12-14').length, 0);
  s.undoRemoveRecipe(undo);
  assert.ok(s.recipe(rid));
  assert.equal(s.mealsOn('2026-12-14').length, 1);
});

test('shopping-list marks, extras, aisles and staples', () => {
  const s = createStore(memory());
  const w = '2026-12-14';
  s.toggleChecked(w, 'onion');
  assert.equal(s.marks(w).checked.onion, true);
  const old = s.clearChecked(w);
  assert.deepEqual(s.marks(w).checked, {});
  s.restoreChecked(w, old);
  assert.equal(s.marks(w).checked.onion, true);
  s.setHave(w, 'onion', true);
  assert.equal(s.marks(w).have.onion, true);
  assert.equal(s.marks(w).checked.onion, undefined);
  s.setNeed(w, 'onion', true); // buy it even though Pantry & Freezer has it
  assert.equal(s.marks(w).need.onion, true);
  assert.equal(s.marks(w).have.onion, undefined);
  s.setHave(w, 'onion', true);
  assert.equal(s.marks(w).need.onion, undefined);
  assert.equal(s.state.settings.usePantry, true);
  const x = s.addExtra(w, 'paper towels');
  assert.equal(s.marks(w).extras.length, 1);
  s.removeExtras(w, [x.id]);
  assert.equal(s.marks(w).extras.length, 0);
  s.setAisle('onion', 'international');
  assert.equal(s.state.settings.aisleFor.onion, 'international');
  s.setAisle('onion', 'nonsense');
  assert.equal(s.state.settings.aisleFor.onion, undefined);
  s.toggleStaple('olive oil', true);
  assert.ok(s.state.settings.staples.includes('olive oil'));
  s.toggleStaple('olive oil', false);
  assert.ok(!s.state.settings.staples.includes('olive oil'));
  s.moveAisle('bakery', -1);
  assert.equal(s.state.settings.aisleOrder[0], 'bakery');
});

test('backups round-trip, and bad files are refused', () => {
  const a = createStore(memory());
  a.saveRecipe({ name: 'Soup', ingredients: '1 onion' });
  a.addMeal('2026-12-14', { recipeId: a.state.recipes[0].id });
  const b = createStore(memory());
  const n = b.importJSON(a.exportJSON());
  assert.equal(n, a.state.recipes.length);
  assert.equal(b.mealsOn('2026-12-14').length, 1);
  assert.throws(() => b.importJSON('{"printers":[]}'), /not a Meal Planner backup/);
  const st = normalizeState({ recipes: [], plan: { '2026-12-14': [{ recipeId: 'gone' }, { note: 'Out' }], nope: [{}] }, settings: { weekStart: 3, slots: [] } });
  assert.equal(st.plan['2026-12-14'].length, 1);
  assert.equal(st.plan.nope, undefined);
  assert.equal(st.settings.weekStart, 1);
});
