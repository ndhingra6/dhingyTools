import { test } from 'node:test';
import assert from 'node:assert/strict';
import { occasionsByDate, readGifts, GIFT_KEY } from '../public/js/occasions.js';

const fake = data => ({ getItem: k => (k === GIFT_KEY && data ? JSON.stringify(data) : null) });

const gifts = {
  people: [
    { id: 'maya', name: 'Maya', birthday: '06-12' },
    { id: 'dev', name: 'Dev', birthday: '06-14' },
    { id: 'leo', name: 'Leo', birthday: '09-01' },
  ],
  occasions: [
    { id: 'o1', name: 'Maya turns 30', type: 'birthday', date: '2026-06-12', recipients: [{ personId: 'maya', budget: 50 }] },
    { id: 'o2', name: 'Anniversary', type: 'anniversary', date: '2026-06-20', recipients: [] },
  ],
  gifts: [],
};

test('shows occasions and birthdays in the week, without doubling a planned birthday', () => {
  const byDate = occasionsByDate(readGifts(fake(gifts)), '2026-06-08');
  assert.deepEqual(Object.keys(byDate).sort(), ['2026-06-12', '2026-06-14']);
  const [maya] = byDate['2026-06-12'];
  assert.equal(maya.kind, 'occasion');
  assert.equal(maya.label, 'Maya turns 30');
  assert.equal(maya.emoji, '🎂');
  assert.match(maya.title, /with Maya/);
  assert.equal(maya.href, '../../gift-planner/public/#/occasion/o1');
  const [dev] = byDate['2026-06-14'];
  assert.equal(dev.kind, 'birthday');
  assert.equal(dev.label, 'Dev’s birthday');
  assert.equal(dev.href, '../../gift-planner/public/#/person/dev');
});

test('no Gift Planner data, or unreadable data, shows nothing', () => {
  assert.equal(readGifts(fake(null)), null);
  assert.equal(readGifts({ getItem: () => '{not json' }), null);
  assert.deepEqual(occasionsByDate(null, '2026-06-08'), {});
});
