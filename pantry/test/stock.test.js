import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeItem } from '../public/js/store.js';
import { useByLevel, whenText, useSoon, isLow, runningLow, qtyText, parseQuick, guessPlace, guessEmoji, sortItems, asText, stepOf } from '../public/js/stock.js';
import { PLACES } from '../public/js/store.js';
import { addMonths } from '../public/js/dates.js';

const T = '2026-12-15';
const item = o => normalizeItem({ name: 'Thing', ...o }, T);

test('use-by levels', () => {
  assert.equal(useByLevel(item({}), T), 'none');
  assert.equal(useByLevel(item({ useBy: '2026-12-14' }), T), 'expired');
  assert.equal(useByLevel(item({ useBy: T }), T), 'today');
  assert.equal(useByLevel(item({ useBy: '2026-12-18' }), T, 3), 'soon');
  assert.equal(useByLevel(item({ useBy: '2026-12-19' }), T, 3), 'later');
  assert.equal(useByLevel(item({ useBy: '2026-12-19' }), T, 5), 'soon');
});

test('use-by words', () => {
  assert.equal(whenText(item({ useBy: '2026-12-12' }), T), 'Use-by date was 3 days ago');
  assert.equal(whenText(item({ useBy: '2026-12-14' }), T), 'Use-by date was yesterday');
  assert.equal(whenText(item({ useBy: T }), T), 'Use by today');
  assert.equal(whenText(item({ useBy: '2026-12-16' }), T), 'Use by tomorrow');
  assert.equal(whenText(item({ useBy: '2026-12-19' }), T), '4 days left');
  assert.match(whenText(item({ useBy: '2027-01-30' }), T), /^Use by Jan 30, 2027$/);
});

test('use soon: past its date first, then by date; used-up things left out', () => {
  const list = useSoon([
    item({ name: 'Yogurt', useBy: '2026-12-17' }),
    item({ name: 'Old milk', useBy: '2026-12-10' }),
    item({ name: 'Bread', useBy: '2026-12-15' }),
    item({ name: 'Peas', useBy: '2027-03-01' }),
    item({ name: 'Gone', useBy: '2026-12-16', qty: 0 }),
    item({ name: 'Rice' }),
  ], T, 3);
  assert.deepEqual(list.map(x => x.name), ['Old milk', 'Bread', 'Yogurt']);
});

test('running low: out, or at the amount you set', () => {
  assert.equal(isLow(item({ qty: 0 })), true);
  assert.equal(isLow(item({ qty: 2, lowAt: 2 })), true);
  assert.equal(isLow(item({ qty: 3, lowAt: 2 })), false);
  assert.equal(isLow(item({ qty: 1 })), false);
  assert.equal(isLow(item({})), false); // "some"
  assert.deepEqual(runningLow([item({ name: 'B', qty: 1, lowAt: 1 }), item({ name: 'A', qty: 0 }), item({ name: 'C', qty: 9 })]).map(x => x.name), ['A', 'B']);
});

test('amounts read nicely', () => {
  assert.equal(qtyText(item({ qty: 2, unit: 'can' })), '2 cans');
  assert.equal(qtyText(item({ qty: 1, unit: 'can' })), '1 can');
  assert.equal(qtyText(item({ qty: 1.5, unit: 'lb' })), '1½ lb');
  assert.equal(qtyText(item({ qty: 3 })), '3');
  assert.equal(qtyText(item({ qty: 0, unit: 'bag' })), 'None left');
  assert.equal(qtyText(item({})), 'Some');
  assert.equal(stepOf(item({ unit: 'lb' })), 0.25);
  assert.equal(stepOf(item({ unit: 'can' })), 1);
});

test('reading a quick line', () => {
  assert.deepEqual(parseQuick('2 lb chicken thighs'), { qty: 2, unit: 'lb', name: 'Chicken thighs' });
  assert.deepEqual(parseQuick('3 cans of black beans'), { qty: 3, unit: 'can', name: 'Black beans' });
  assert.deepEqual(parseQuick('1½ pounds ground beef'), { qty: 1.5, unit: 'lb', name: 'Ground beef' });
  assert.deepEqual(parseQuick('milk'), { qty: null, unit: '', name: 'Milk' });
  assert.deepEqual(parseQuick('12 eggs'), { qty: 12, unit: '', name: 'Eggs' });
  assert.deepEqual(parseQuick('2 bags'), { qty: 2, unit: '', name: 'Bags' }); // a unit alone is the name
});

test('where things probably go, and a picture', () => {
  assert.equal(guessPlace('Frozen peas'), 'freezer');
  assert.equal(guessPlace('Ice cream'), 'freezer');
  assert.equal(guessPlace('Milk'), 'fridge');
  assert.equal(guessPlace('Chicken broth'), 'pantry');
  assert.equal(guessPlace('Peanut butter'), 'pantry');
  assert.equal(guessPlace('Rice'), 'pantry');
  assert.equal(guessPlace('Mystery jar', 'fridge'), 'fridge');
  assert.equal(guessEmoji('Whole milk'), '🥛');
  assert.equal(guessEmoji('Zzz'), '');
});

test('sorting and the text copy', () => {
  const list = [item({ name: 'B', useBy: '2026-12-20', addedOn: '2026-12-01' }), item({ name: 'A', addedOn: '2026-12-10' }), item({ name: 'C', useBy: '2026-12-16', addedOn: '2026-12-05' })];
  assert.deepEqual(sortItems(list).map(x => x.name), ['C', 'B', 'A']);
  assert.deepEqual(sortItems(list, 'name').map(x => x.name), ['A', 'B', 'C']);
  assert.deepEqual(sortItems(list, 'new').map(x => x.name), ['A', 'C', 'B']);
  const t = asText([item({ name: 'Milk', place: 'fridge', qty: 1, unit: 'gallon', useBy: '2026-12-18' }), item({ name: 'Gone', qty: 0 })], PLACES);
  assert.match(t, /FRIDGE\n- Milk \(1 gallon\), use by 2026-12-18/);
  assert.doesNotMatch(t, /Gone/);
});

test('months that are shorter', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2026-12-15', 3), '2027-03-15');
});
