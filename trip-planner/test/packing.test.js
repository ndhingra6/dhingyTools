import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, quantityFor, itemsFromTemplates, templatesForKind, groupByCategory, progress, packingText, CATEGORIES } from '../public/js/packing.js';

test('quantities follow the length of the trip, within reason', () => {
  assert.equal(quantityFor({ per: 'night', q: 1 }, 4), 5);
  assert.equal(quantityFor({ per: 'day' }, 4), 5);
  assert.equal(quantityFor({ per: 'half' }, 4), 3);
  assert.equal(quantityFor({ q: 2 }, 4), 2);
  assert.equal(quantityFor({}, 4), 1);
  assert.equal(quantityFor({ per: 'night', q: 1 }, 30), 10);
  assert.equal(quantityFor({ per: 'day' }, null), 4); // no dates: a 3-night trip
});

test('templates combine without doubling an item', () => {
  const items = itemsFromTemplates([TEMPLATES.basics, TEMPLATES.beach, TEMPLATES.ski], 2);
  const names = items.map(i => i.name.toLowerCase());
  assert.equal(names.length, new Set(names).size);
  assert.equal(names.filter(n => n === 'sunscreen').length, 1);
  assert.ok(items.every(i => CATEGORIES.includes(i.cat) && i.qty >= 1 && i.packed === false));
  const again = itemsFromTemplates([TEMPLATES.beach], 2, [{ name: 'SUNSCREEN' }]);
  assert.ok(!again.some(i => i.name === 'Sunscreen'));
});

test('every built-in template item has a known category', () => {
  for (const t of Object.values(TEMPLATES)) for (const i of t.items) assert.ok(CATEGORIES.includes(i.c), i.n);
  assert.deepEqual(templatesForKind('ski'), ['basics', 'ski']);
  assert.deepEqual(templatesForKind('city'), ['basics']);
});

test('grouping, progress and the text copy', () => {
  const list = [
    { name: 'Laptop', cat: 'Tech', qty: 1, packed: true },
    { name: 'Socks', cat: 'Clothes', qty: 4, packed: false },
    { name: 'Odd', cat: 'Nope', qty: 1, packed: false },
  ];
  assert.deepEqual(groupByCategory(list).map(([c]) => c), ['Clothes', 'Tech', 'Other']);
  assert.deepEqual(progress(list), { packed: 1, total: 3 });
  const text = packingText({ name: 'Denver', packing: list });
  assert.match(text, /\[ \] Socks ×4/);
  assert.match(text, /\[x\] Laptop/);
});
