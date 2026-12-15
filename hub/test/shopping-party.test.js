import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { shoppingSections, asText } from '../js/shopping.js';

const T = '2026-12-15';
const party = (o) => ({ id: 'p1', name: 'Potluck', date: '2026-12-20', hostCount: 2, toShopping: true, items: [], guests: [], claims: [], ...o });

function storage(parties) {
  return fakeStorage({ 'party-planner:v1': JSON.stringify({ version: 1, parties }) });
}

test('lists what nobody has claimed for upcoming parties, host’s own items first', () => {
  const s = shoppingSections(storage([party({
    items: [
      { id: 'chips', name: 'Chips', kind: 'dish', qty: 2, unit: 'bags' },
      { id: 'ice', name: 'Ice', kind: 'drink', qty: 1, unit: 'bags', hostBrings: true },
      { id: 'cake', name: 'Cake', kind: 'dish', qty: 1 },
    ],
    guests: [{ id: 'g', name: 'Sam', rsvp: 'yes', adults: 1 }],
    claims: [{ itemId: 'cake', guestId: 'g', qty: 1 }, { itemId: 'chips', guestId: 'g', qty: 1 }],
  })]), T);
  const sec = s.find(x => x.id === 'party-planner');
  assert.equal(sec.name, 'For parties');
  assert.equal(sec.groups.length, 1);
  assert.match(sec.groups[0].title, /Potluck/);
  assert.deepEqual(sec.groups[0].items.map(i => [i.key, i.name, i.amount]), [
    ['party:p1:ice', 'Ice', '1 bag'],
    ['party:p1:chips', 'Chips', '1 bag'],
  ]);
  assert.match(asText(s), /FOR PARTIES[\s\S]*- Ice \(1 bag\)/);
});

test('leaves out past parties and ones the host kept off the list', () => {
  const item = [{ id: 'a', name: 'Plates', kind: 'supply', qty: 1 }];
  const s = shoppingSections(storage([
    party({ id: 'old', date: '2026-12-01', items: item }),
    party({ id: 'off', toShopping: false, items: item }),
  ]), T);
  const sec = s.find(x => x.id === 'party-planner');
  assert.equal(sec.groups.length, 0);
  assert.match(sec.note, /covered/);
});

test('no section when Party Planner was never used', () => {
  assert.equal(shoppingSections(fakeStorage({}), T).find(x => x.id === 'party-planner'), undefined);
});
