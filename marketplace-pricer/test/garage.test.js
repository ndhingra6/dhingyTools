import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickList, parsePlain, stickerList, sheets, perSheet, garageOpen, matchGarage, saleDay, GARAGE } from '../public/js/garage.js';
import { createStore, normalizeState } from '../public/js/store.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

test('quick list: the price comes after a $, comma, dash or colon', () => {
  assert.deepEqual(parseQuickList('Lamp $5\nBox of books - $2.50\n\n Kids bike, 15 \nPicture frames\nTV stand: 1,5\n$3\nRake\t4'), [
    { name: 'Lamp', price: 5 },
    { name: 'Box of books', price: 2.5 },
    { name: 'Kids bike', price: 15 },
    { name: 'Picture frames', price: 0 },
    { name: 'TV stand', price: 1.5 },
    { name: 'Rake', price: 4 },
  ]);
  // A number that's part of the name stays in the name.
  assert.deepEqual(parseQuickList('iPhone 12\nNike shoes size 10\niPhone 12, $150\nT-shirt - 5'), [
    { name: 'iPhone 12', price: 0 },
    { name: 'Nike shoes size 10', price: 0 },
    { name: 'iPhone 12', price: 150 },
    { name: 'T-shirt', price: 5 },
  ]);
});

test('plain stickers and sheets', () => {
  assert.deepEqual(parsePlain('1 x 20, $5×3, 0.50*4, nonsense'), [{ price: 1, count: 20 }, { price: 5, count: 3 }, { price: 0.5, count: 4 }]);
  const list = stickerList([{ name: 'Lamp', price: 5, code: 1 }], [{ price: 1, count: 30 }]);
  assert.equal(list.length, 31);
  assert.deepEqual(list[0], { price: 5, name: 'Lamp', code: 1 });
  assert.equal(perSheet('medium'), 30);
  const pages = sheets(list, 'medium', 2);
  assert.equal(pages.length, 2);
  assert.equal(pages[0][0], null);
  assert.equal(pages[0][2].name, 'Lamp');
  assert.equal(pages[1].length, 3);
  assert.deepEqual(sheets([], 'large', 3), []);
  assert.equal(sheets(list, 'small', 999)[0].filter(x => x === null).length, 79);
});

test('garage sale: add fast, numbered stickers, sell, haggle, quick sales and undo', () => {
  const s = createStore(memory(), { today: () => '2026-12-19' });
  const online = s.saveItem({ name: 'Couch', price: 200, where: 'Facebook Marketplace' });
  assert.equal(s.addGarageItems('Lamp $5\nLamp $3\nBooks $1'), 3);
  s.setGarage([online.id], true);
  const open = garageOpen(s.state.items);
  assert.deepEqual(open.map(i => [i.name, i.code]), [['Lamp', 1], ['Lamp', 2], ['Books', 3], ['Couch', 4]]);
  assert.ok(open.slice(0, 3).every(i => i.where === GARAGE && !i.onPage));
  assert.equal(open.filter(i => matchGarage(i, '#2')).length, 1);
  assert.equal(open.filter(i => matchGarage(i, 'lamp')).length, 2);

  const lamp = open[0];
  const before = s.sellGarage(lamp.id);
  assert.equal(s.item(lamp.id).soldPrice, 5);
  assert.equal(s.sellGarage(lamp.id), null, 'can’t sell twice');
  s.sellGarage(online.id, 150);
  assert.equal(s.item(online.id).where, GARAGE);
  const q = s.quickSale('2', 'Box of odds and ends');
  assert.equal(s.quickSale('0'), null);

  let day = saleDay(s.state.items, '2026-12-19');
  assert.equal(day.count, 3);
  assert.equal(day.total, 157);
  assert.equal(saleDay(s.state.items, '2026-12-20').count, 0);

  s.undoGarage(before);
  s.undoGarage(q);
  const back = s.item(online.id);
  s.undoGarage({ ...back, ...{ id: 'missing' } });
  day = saleDay(s.state.items, '2026-12-19');
  assert.deepEqual(day.sales.map(i => i.name), ['Couch']);
  assert.equal(s.item(lamp.id).status, 'listed');
  assert.equal(s.item(lamp.id).code, 1);
  assert.equal(s.state.items.length, 4);

  // Sticker numbers are never reused, even after the highest one is deleted.
  s.removeItem(s.state.items.find(i => i.code === 4).id);
  s.addGarageItems('Rake $4');
  assert.equal(s.state.items.find(i => i.name === 'Rake').code, 5);

  // Settings and codes survive a save; duplicate codes are cleared.
  s.setSettings({ stickerSize: 'large', stickerNote: 'Cash only' });
  const again = createStore({ getItem: () => s.exportJSON(), setItem() {} });
  assert.equal(again.state.settings.stickerSize, 'large');
  assert.equal(again.state.settings.stickerNote, 'Cash only');
  assert.equal(normalizeState({ settings: { stickerSize: 'huge' } }).settings.stickerSize, 'medium');
  const dup = normalizeState({ items: [{ id: 'a', code: 1 }, { id: 'b', code: 1 }, { id: 'c', code: -2 }] }).items;
  assert.deepEqual(dup.map(i => i.code), [1, null, null]);
  assert.equal(again.state.nextCode, 6);
  assert.equal(normalizeState({ nextCode: 2, items: [{ id: 'a', code: 9 }] }).nextCode, 10);
});
