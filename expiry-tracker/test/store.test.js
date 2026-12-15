import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeItem, normalizeState, scrubNumbers, hasNumber, status, comingUp, suggestNext, renewFrom, counts, people, STORAGE_KEY } from '../public/js/store.js';
import { KINDS, kindOf } from '../public/js/kinds.js';

const T = '2026-12-15';
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };

test('the kinds are consistent', () => {
  const keys = new Set();
  for (const k of KINDS) {
    assert.ok(!keys.has(k.key), `duplicate ${k.key}`);
    keys.add(k.key);
    assert.ok(k.lead >= 0 && k.lead <= 730);
    assert.ok(['month', 'year'].includes(k.unit));
  }
  assert.equal(kindOf('nope').key, 'other');
});

test('numbers that look like IDs are taken out; years and short numbers stay', () => {
  assert.equal(scrubNumbers('Passport 123456789'), 'Passport');
  assert.equal(scrubNumbers('Policy 12-345-678 car'), 'Policy car');
  assert.equal(scrubNumbers('Costco 2027'), 'Costco 2027');
  assert.equal(scrubNumbers('Car 2'), 'Car 2');
  assert.ok(hasNumber('DL A123 456 789'));
  assert.ok(!hasNumber('Honda CR-V 2019'));
  const i = normalizeItem({ kind: 'passport', label: 'Passport X12345678', person: 'Nikhil 4111111111111111', expires: '2030-01-01' });
  assert.equal(i.label, 'Passport X');
  assert.equal(i.person, 'Nikhil');
  assert.ok(!/\d{6}/.test(i.label + i.person));
});

test('items keep only known fields and fill sensible defaults from their kind', () => {
  const i = normalizeItem({ kind: 'passport', expires: '2030-02-30', number: 'X123', policyNumber: '999', link: 'javascript:alert(1)' });
  assert.equal(i.label, 'Passport');
  assert.equal(i.expires, '');
  assert.equal(i.lead, 270);
  assert.equal(i.every, 10);
  assert.equal(i.link, '');
  assert.ok(!('number' in i) && !('policyNumber' in i));
  assert.equal(normalizeItem({ kind: 'costco', link: 'https://example.com/renew' }).link, 'https://example.com/renew');
});

test('status: expired, time to renew, renewal sent, fine, no date', () => {
  const mk = x => normalizeItem({ kind: 'registration', lead: 30, ...x });
  assert.equal(status(mk({ expires: '2026-12-01' }), T), 'expired');
  assert.equal(status(mk({ expires: '2027-01-10' }), T), 'due');
  assert.equal(status(mk({ expires: '2027-01-10', renewing: true }), T), 'renewing');
  assert.equal(status(mk({ expires: '2027-06-01' }), T), 'ok');
  assert.equal(status(mk({}), T), 'nodate');
  assert.equal(renewFrom(mk({ expires: '2027-01-14' })), '2026-12-15');
});

test('Coming up: expired, expiring this week, renewal windows opening this week, and open ones', () => {
  const state = normalizeState({ items: [
    { id: 'a', kind: 'license', label: 'Driver’s license', person: 'Nikhil', expires: '2026-12-10' },
    { id: 'b', kind: 'costco', expires: '2026-12-18' },
    { id: 'c', kind: 'registration', label: 'CX-50 registration', expires: '2027-01-17', lead: 30 }, // window opens Dec 18
    { id: 'd', kind: 'passport', person: 'Tazire', expires: '2027-06-01' }, // window opened Sep 4
    { id: 'e', kind: 'passport', person: 'Nikhil', expires: '2027-06-01', renewing: true },
    { id: 'f', kind: 'car-insurance', expires: '2027-08-01' },
    { id: 'g', kind: 'sams', expires: '2026-12-01', archived: true },
    { id: 'h', kind: 'other', label: 'No date' },
  ] });
  const rows = comingUp(state, T, 7);
  const by = t => rows.find(r => r.title === t);
  assert.deepEqual(by('Driver’s license (Nikhil) expired'), { date: '2026-12-10', level: 'late', title: 'Driver’s license (Nikhil) expired', detail: 'Renew it as soon as you can' });
  assert.equal(by('Costco membership expires').level, 'soon');
  assert.equal(by('Time to renew CX-50 registration').date, '2026-12-18');
  assert.equal(by('Renew Passport (Tazire)').date, null);
  assert.equal(by('Renew Passport (Tazire)').detail, 'Expires Jun 1, 2027');
  assert.equal(rows.length, 4); // renewal sent, far off, archived and no date are left out
  assert.equal(comingUp(state, '2026-12-18', 7).find(r => r.title.includes('CX-50')).level, 'today');
});

test('suggested next date and counts', () => {
  assert.equal(suggestNext(normalizeItem({ kind: 'registration', expires: '2027-01-17' }), T), '2028-01-17');
  assert.equal(suggestNext(normalizeItem({ kind: 'car-insurance', expires: '2026-11-01' }), T), '2027-06-15');
  assert.equal(suggestNext(normalizeItem({ kind: 'license', expires: '2027-01-17' }), T), '');
  const s = normalizeState({ items: [{ kind: 'costco', expires: '2026-01-01', person: 'A' }, { kind: 'sams', expires: '2030-01-01', person: 'B' }, { kind: 'sams', person: 'A' }] });
  assert.deepEqual(counts(s, T), { expired: 1, due: 0, renewing: 0, ok: 1, nodate: 1 });
  assert.deepEqual(people(s), ['A', 'B']);
});

test('the store saves, renews with undo, and restores backups', () => {
  const m = memory();
  const store = createStore(m);
  const i = store.saveItem({ kind: 'registration', label: 'CX-50 registration', expires: '2027-01-17' });
  store.setRenewing(i.id, true);
  assert.equal(store.item(i.id).renewing, true);
  const before = store.markRenewed(i.id, '2028-01-17', T);
  assert.equal(store.item(i.id).expires, '2028-01-17');
  assert.equal(store.item(i.id).renewing, false);
  assert.deepEqual(store.item(i.id).history, [{ on: T, from: '2027-01-17', to: '2028-01-17' }]);
  store.restoreItemState(before);
  assert.equal(store.item(i.id).expires, '2027-01-17');
  assert.equal(JSON.parse(m.m.get(STORAGE_KEY)).items.length, 1);

  const json = store.exportJSON();
  const other = createStore(memory());
  assert.equal(other.importJSON(json), 1);
  assert.throws(() => other.importJSON('{"tasks":[]}'), /not a Document/);
  const undo = store.removeItem(i.id);
  assert.equal(store.state.items.length, 0);
  store.restoreItem(undo);
  assert.equal(store.state.items.length, 1);
});

test('reload picks up what another tab saved', () => {
  const mem = memory();
  const a = createStore(mem);
  const b = createStore(mem);
  b.saveItem({ kind: 'passport', expires: '2030-01-01' });
  let heard = 0;
  a.subscribe(() => heard++);
  a.reload();
  assert.deepEqual(a.state.items.map(x => x.label), ['Passport']);
  assert.equal(heard, 1);
  a.saveItem({ kind: 'costco', expires: '2027-03-01' });
  assert.equal(JSON.parse(mem.m.get(STORAGE_KEY)).items.length, 2);
});
