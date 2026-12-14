import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeState, occasionSummary, upcoming, sampleState, STORAGE_KEY, nextOccasionFor } from '../public/js/store.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}
const now = new Date(2026, 11, 14, 10);

test('saving people, occasions and gifts persists to storage', () => {
  const mem = memory();
  const s = createStore(mem);
  const p = s.savePerson({ name: '  Ana ', interests: 'Tea, tea, Pottery', budget: '50' });
  assert.equal(p.name, 'Ana');
  assert.deepEqual(p.interests, ['Tea', 'Pottery']);
  assert.equal(p.budget, 50);
  const o = s.saveOccasion({ name: 'Christmas', type: 'christmas', date: '2026-12-25', recipients: [{ personId: p.id, budget: 80 }, { personId: 'ghost' }] });
  assert.equal(o.recipients.length, 1);
  const g = s.saveGift({ personId: p.id, occasionId: o.id, title: 'Teapot', price: 35, status: 'bought' });
  assert.ok(g);
  const again = createStore(mem);
  assert.equal(again.state.people.length, 1);
  assert.equal(again.state.gifts[0].title, 'Teapot');
  assert.ok(mem.map.has(STORAGE_KEY));
});

test('a gift must belong to a person', () => {
  const s = createStore(memory());
  assert.equal(s.saveGift({ title: 'Orphan' }), null);
  assert.equal(s.state.gifts.length, 0);
});

test('removing a person removes their gifts and their place in occasions', () => {
  const s = createStore(memory());
  const a = s.savePerson({ name: 'A' });
  const b = s.savePerson({ name: 'B' });
  const o = s.saveOccasion({ name: 'X', date: '2026-12-25', recipients: [{ personId: a.id }, { personId: b.id }] });
  s.saveGift({ personId: a.id, title: 'g1' });
  s.saveGift({ personId: b.id, title: 'g2', occasionId: o.id });
  s.removePerson(a.id);
  assert.deepEqual(s.state.gifts.map(g => g.title), ['g2']);
  assert.deepEqual(s.occasion(o.id).recipients.map(r => r.personId), [b.id]);
  s.removeOccasion(o.id);
  assert.equal(s.state.gifts[0].occasionId, null);
});

test('occasion summary: budget falls back to the person, spent counts only paid gifts', () => {
  const s = createStore(memory());
  const a = s.savePerson({ name: 'A', budget: 100 });
  const b = s.savePerson({ name: 'B' });
  const o = s.saveOccasion({ name: 'X', date: '2026-12-25', recipients: [{ personId: a.id }, { personId: b.id, budget: 40 }] });
  s.saveGift({ personId: a.id, occasionId: o.id, title: 'paid', price: 60, status: 'wrapped' });
  s.saveGift({ personId: a.id, occasionId: o.id, title: 'idea', estimate: [20, 40], status: 'idea' });
  s.saveGift({ personId: b.id, occasionId: o.id, title: 'bought', price: 30, status: 'bought' });
  const sum = occasionSummary(s.state, s.occasion(o.id));
  assert.equal(sum.budget, 140);
  assert.equal(sum.spent, 90);
  assert.equal(sum.planned, 30);
  assert.equal(sum.covered, 2);
  assert.equal(sum.wrapped, 1);
  assert.equal(sum.rows[0].budget, 100);
});

test('repeatOccasion copies it a year on and bumps the year in the name', () => {
  const s = createStore(memory());
  const p = s.savePerson({ name: 'A' });
  const o = s.saveOccasion({ name: 'Christmas 2026', date: '2026-12-25', recipients: [{ personId: p.id, budget: 50 }] });
  const n = s.repeatOccasion(o.id);
  assert.equal(n.name, 'Christmas 2027');
  assert.equal(n.date, '2027-12-25');
  assert.equal(n.recipients[0].budget, 50);
  assert.notEqual(n.id, o.id);
});

test('upcoming lists occasions and unplanned birthdays, soonest first', () => {
  const s = createStore(memory());
  const a = s.savePerson({ name: 'A', birthday: '12-20' });
  const b = s.savePerson({ name: 'B', birthday: '01-05' });
  s.saveOccasion({ name: 'Christmas', date: '2026-12-25', recipients: [{ personId: a.id }] });
  s.saveOccasion({ name: "B's birthday", type: 'birthday', date: '2027-01-05', recipients: [{ personId: b.id }] });
  s.saveOccasion({ name: 'Past', date: '2026-01-01' });
  const items = upcoming(s.state, { now });
  assert.deepEqual(items.map(i => i.kind === 'birthday' ? `bday:${i.person.name}` : i.occasion.name),
    ['bday:A', 'Christmas', "B's birthday"]);
  assert.equal(nextOccasionFor(s.state, a.id, now).name, 'Christmas');
});

test('import validates and cleans the file; export round-trips', () => {
  const s = createStore(memory());
  s.loadSample(now);
  const text = s.exportJSON();
  const t = createStore(memory());
  const counts = t.importJSON(text);
  assert.equal(counts.people, 4);
  assert.equal(t.state.gifts.length, s.state.gifts.length);
  assert.throws(() => t.importJSON('{"hello":1}'));
  const cleaned = normalizeState({ people: [{ name: 'X', birthday: '02-30', color: 'red' }], gifts: [{ title: 'no person' }], occasions: [{ date: 'bad' }] });
  assert.equal(cleaned.people[0].birthday, '');
  assert.match(cleaned.people[0].color, /^#/);
  assert.equal(cleaned.gifts.length, 0);
});

test('sample list is internally consistent', () => {
  const st = sampleState(now);
  const ids = new Set(st.people.map(p => p.id));
  assert.ok(st.gifts.every(g => ids.has(g.personId)));
  assert.ok(st.gifts.some(g => g.status === 'given' && g.occasionId));
});
