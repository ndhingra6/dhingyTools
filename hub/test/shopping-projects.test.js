import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { shoppingSections } from '../js/shopping.js';

test('parts to buy for open Home Maintenance projects are on the list', () => {
  const storage = fakeStorage({ 'home-maint:v1': JSON.stringify({ home: { setUp: true }, tasks: [], projects: [
    { id: 'p1', title: 'Bedroom fan', status: 'doing', parts: [{ id: 'a', name: 'Ceiling fan', price: 129.99, store: 'Costco' }, { id: 'b', name: 'Wire nuts', qty: 2, bought: true, boughtOn: '2026-12-10' }] },
    { id: 'p2', title: 'Old job', status: 'done', parts: [{ id: 'c', name: 'Paint' }] },
    { id: 'p3', title: 'Kept off', toShopping: false, parts: [{ id: 'd', name: 'Screws' }] },
  ] }) });
  const home = shoppingSections(storage, '2026-12-15').find(s => s.id === 'home-maint');
  assert.equal(home.groups.length, 1);
  assert.equal(home.groups[0].title, '🛠️ Bedroom fan');
  assert.deepEqual(home.groups[0].items.map(i => [i.key, i.name]), [['home:proj:p1:a', 'Ceiling fan']]);
  assert.match(home.groups[0].items[0].note, /Costco · \$129\.99 each/);
});
