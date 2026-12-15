import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billLink, readPrefill } from '../public/js/prefill.js';

test('a bill from another tool round-trips', () => {
  const link = billLink('../../subscription-tracker/public/', { name: 'Civic registration', every: 12, unit: 'month', next: '2027-03-01', category: 'other', notes: 'Plate ABC 123', from: 'Vehicle Log', amount: null });
  assert.ok(link.startsWith('../../subscription-tracker/public/#/new?'));
  assert.deepEqual(readPrefill(link.slice(link.indexOf('#'))), {
    name: 'Civic registration', amount: null, every: 12, unit: 'month', next: '2027-03-01', category: 'other', notes: 'Plate ABC 123', from: 'Vehicle Log',
  });
});

test('bad details are cleaned', () => {
  assert.equal(readPrefill('#/overview'), null);
  assert.equal(readPrefill('#/new?amount=5'), null);
  const got = readPrefill('#/new?name=Lawn&amount=abc&every=0&unit=fortnight&next=2027-02-30x&category=lawns');
  assert.deepEqual([got.amount, got.every, got.unit, got.next, got.category], [null, 1, 'month', '', 'other']);
  assert.equal(readPrefill('#/new?name=Gym&amount=19.999').amount, 20);
});
