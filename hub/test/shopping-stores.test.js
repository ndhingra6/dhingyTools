import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { shoppingSections, asText, loadMine, saveMine, setStore, addStore, removeStore, storeCounts, forStore, itemKey, DEFAULT_STORES, NO_STORE } from '../js/shopping.js';
import { addLowToList, quickAddShopping } from '../js/tool-widgets.js';

const T = '2026-12-15';
const json = o => JSON.stringify(o);
const storage = () => fakeStorage({
  'meal-planner:v1': json({ recipes: [{ id: 'soup', name: 'Soup', servings: 2, ingredients: '1 onion\n1 carrot' }], plan: { '2026-12-15': [{ recipeId: 'soup', slot: 'dinner' }] } }),
  'gift-planner:v1': json({
    people: [{ id: 'sam', name: 'Sam' }],
    occasions: [{ id: 'x', name: 'Christmas', date: '2026-12-25', recipients: [{ personId: 'sam' }] }],
    gifts: [
      { id: 'g1', personId: 'sam', occasionId: 'x', title: 'SSD', status: 'idea', store: 'micro center' },
      { id: 'g2', personId: 'sam', occasionId: 'x', title: 'Lego set', status: 'idea', store: 'Target' },
    ],
  }),
  'pantry:v1': json({ items: [{ id: 'm', name: 'Milk', place: 'fridge', qty: 0, unit: 'gal', low: 1 }] }),
});
const items = sections => sections.flatMap(s => s.groups.flatMap(g => g.items));
const find = (sections, name) => items(sections).find(i => itemKey(i.name) === itemKey(name));

test('starts with the usual stores and no store set, except Gift Planner stores you have', () => {
  const st = storage();
  assert.deepEqual(loadMine(st).stores, DEFAULT_STORES);
  const s = shoppingSections(st, T);
  assert.equal(find(s, 'Onion').store, '');
  assert.equal(find(s, 'SSD').store, 'Micro Center'); // matched without case
  assert.equal(find(s, 'Lego set').store, ''); // Target isn't one of your stores
});

test('a store is remembered by item name, across tools and weeks', () => {
  const st = storage();
  const mine = loadMine(st);
  setStore(mine, '🥛 Milk', 'kroger');
  setStore(mine, 'Onion', 'Kroger');
  setStore(mine, 'SSD', ''); // took the suggested store off
  mine.extras.push({ id: '1', text: 'milk' });
  saveMine(mine, st);
  const s = shoppingSections(st, T);
  assert.equal(find(s, 'Onion').store, 'Kroger');
  assert.equal(find(s, 'SSD').store, '');
  assert.ok(items(s).filter(i => itemKey(i.name) === 'milk').every(i => i.store === 'Kroger'));
});

test('one store at a time: counts, the filtered list and its text', () => {
  const st = storage();
  const mine = loadMine(st);
  setStore(mine, 'Onion', 'Kroger');
  setStore(mine, 'Carrot', 'Costco');
  saveMine(mine, st);
  const all = shoppingSections(st, T);
  const counts = Object.fromEntries(storeCounts(all, mine.stores).map(c => [c.store, c.left]));
  assert.equal(counts.Kroger, 1);
  assert.equal(counts.Costco, 1);
  assert.equal(counts['Micro Center'], 1);
  assert.equal(counts['Home Depot'], 0);
  assert.equal(counts[NO_STORE], 2); // Lego set, Milk
  const kroger = forStore(all, 'Kroger');
  assert.deepEqual(items(kroger).map(i => i.name), ['Onion']);
  assert.ok(kroger.some(s => s.id === 'mine')); // you can still add to it
  assert.deepEqual(items(forStore(all, NO_STORE)).map(i => itemKey(i.name)).sort(), ['lego set', 'milk']);
  assert.equal(forStore(all, ''), all);
  const text = asText(kroger, 'Kroger');
  assert.match(text, /^Shopping list: Kroger/);
  assert.match(text, /- Onion/);
  assert.doesNotMatch(text, /Carrot|SSD/);
});

test('adding and removing stores', () => {
  const st = storage();
  const mine = loadMine(st);
  assert.equal(addStore(mine, '  Target '), 'Target');
  assert.equal(addStore(mine, 'target'), '');
  assert.equal(addStore(mine, ' '), '');
  mine.shop = 'Target';
  saveMine(mine, st);
  assert.equal(find(shoppingSections(st, T), 'Lego set').store, 'Target'); // Gift Planner's store now matches
  const m2 = loadMine(st);
  setStore(m2, 'Onion', 'Target');
  removeStore(m2, 'Target');
  assert.equal(m2.shop, '');
  saveMine(m2, st);
  const s = shoppingSections(st, T);
  assert.equal(find(s, 'Onion').store, '');
  assert.equal(find(s, 'Lego set').store, '');
});

test('bad saved data falls back safely; a store that no longer exists shows everything', () => {
  const st = fakeStorage({ 'dt-shopping': json({ stores: ['Kroger', 'kroger', '', 5, NO_STORE], storeOf: { milk: 'Kroger', x: 7 }, shop: 'Aldi' }) });
  const mine = loadMine(st);
  assert.deepEqual(mine.stores, ['Kroger']);
  assert.deepEqual(mine.storeOf, { milk: 'Kroger' });
  assert.equal(mine.shop, '');
  assert.deepEqual(loadMine(fakeStorage({ 'dt-shopping': '{oops' })).stores, DEFAULT_STORES);
});

test('the home page adding to the list keeps your stores', () => {
  const st = storage();
  const mine = loadMine(st);
  addStore(mine, 'Aldi');
  setStore(mine, 'Milk', 'Aldi');
  mine.shop = 'Aldi';
  saveMine(mine, st);
  assert.equal(addLowToList(st, 'm'), true);
  assert.equal(quickAddShopping(st, 'paper towels'), 1);
  const after = loadMine(st);
  assert.ok(after.stores.includes('Aldi'));
  assert.equal(after.storeOf.milk, 'Aldi');
  assert.equal(after.shop, 'Aldi');
  const added = shoppingSections(st, T).find(s => s.id === 'mine').groups[0].items;
  assert.equal(added.find(i => i.name === 'Milk').store, 'Aldi');
});
