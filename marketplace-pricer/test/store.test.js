import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeItem, normalizeState, quantity, STORAGE_KEY } from '../public/js/store.js';
import { toCSV, csvCell } from '../public/js/files.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}

test('numbers read the way people type them', () => {
  assert.equal(quantity('$1,234.50'), 1234.5);
  assert.equal(quantity('12,5'), 12.5);
  assert.equal(quantity('5,000'), 5000);
  assert.equal(quantity(''), null);
  assert.equal(quantity('abc'), null);
});

test('normalizing: bad values fall back to safe ones', () => {
  const it = normalizeItem({ name: '  ', category: 'Cheese', condition: 'mint', price: '$45', status: 'gone', photo: 'javascript:alert(1)', where: 'Mars' });
  assert.equal(it.name, 'Untitled item');
  assert.equal(it.category, 'other');
  assert.equal(it.condition, 'good');
  assert.equal(it.price, 45);
  assert.equal(it.status, 'listed');
  assert.equal(it.photo, '');
  assert.equal(it.where, '');
  assert.equal(it.soldPrice, null);
  assert.equal(it.onPage, true);
  // A sold item with no sale price takes the asking price.
  const s = normalizeItem({ name: 'x', price: 20, status: 'sold', soldDate: '2026-01-02' });
  assert.equal(s.soldPrice, 20);
  assert.equal(s.fees, 0);
  assert.equal(normalizeState({ items: [{ id: 'a' }, { id: 'a' }] }).items.length, 1);
});

test('saving, price drops, selling, undo and restoring from a backup', () => {
  const mem = memory();
  const s = createStore(mem, { today: () => '2026-12-10' });
  const a = s.saveItem({ name: 'Lamp', price: '30', listedDate: '2026-12-01' });
  assert.equal(s.state.items.length, 1);
  assert.ok(mem.map.get(STORAGE_KEY).includes('Lamp'));

  s.reprice(a.id, 25);
  assert.deepEqual(s.item(a.id).history, [{ date: '2026-12-10', price: 30 }]);
  // Editing without a price change keeps the history as is.
  s.saveItem({ id: a.id, description: 'Brass' });
  assert.equal(s.item(a.id).history.length, 1);

  s.markSold(a.id, { soldPrice: '22', fees: '2', where: 'Nextdoor' });
  const sold = s.item(a.id);
  assert.equal(sold.status, 'sold');
  assert.equal(sold.soldPrice, 22);
  assert.equal(sold.soldDate, '2026-12-10');
  assert.equal(sold.where, 'Nextdoor');

  s.setStatus(a.id, 'listed');
  assert.equal(s.item(a.id).soldPrice, null);

  const undo = s.removeItem(a.id);
  assert.equal(s.state.items.length, 0);
  s.restoreItem(undo);
  assert.equal(s.state.items.length, 1);

  const backup = s.exportJSON();
  const s2 = createStore(memory());
  assert.equal(s2.importJSON(backup), 1);
  assert.equal(s2.state.items[0].name, 'Lamp');
  assert.throws(() => s2.importJSON('{"printers": []}'), /not a Marketplace Pricer backup/);

  // A fresh store reads what was saved.
  assert.equal(createStore(mem).state.items[0].description, 'Brass');
});

test('examples load and the spreadsheet has a row each, with formulas defused', () => {
  const s = createStore(memory(), { today: () => '2026-12-10' });
  assert.equal(s.addExamples(), 6);
  const csv = toCSV(s.state.items, { currency: 'USD' });
  assert.equal(csv.trim().split('\r\n').length, 7);
  assert.ok(csv.startsWith('Item,Status,Category'));
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell('a,b'), '"a,b"');
});
