import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeState, occasionSummary, sampleState } from '../public/js/store.js';
import { similarity, similarPastGifts, giftHistory, ageOn } from '../public/js/history.js';
import { suggestionsFor, forAge, ageBand } from '../public/js/ideas.js';
import { myCost, evenSplit, yearSpending, compareYears, ledger, ledgerTotals } from '../public/js/spending.js';
import { drawNames, checkDraw, previousPairs } from '../public/js/santa.js';
import { storeOf, shoppingList, toWrap, wrapChecklist, wrapCounts, thankYous, NO_STORE } from '../public/js/lists.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}
const now = new Date(2026, 11, 14, 10);

// A seeded random source, so draws are repeatable.
function rng(seed = 1) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

test('similar gift titles are caught, different ones are not', () => {
  assert.ok(similarity('Wool hiking socks', 'Merino wool hiking socks') >= 0.5);
  assert.ok(similarity('Running socks (3-pack)', 'Wool hiking socks') >= 0.5, 'same kind of thing');
  assert.ok(similarity('Burr coffee grinder', 'Coffee grinder') >= 0.5);
  assert.ok(similarity('Chef\'s knife', 'Pottery wheel class') < 0.5);
  assert.ok(similarity('Loose-leaf tea sampler', 'Board game') < 0.5);
  assert.equal(similarity('', 'x'), 0);
});

test('similarPastGifts looks only at gifts already given to that person', () => {
  const s = createStore(memory());
  const a = s.savePerson({ name: 'A' });
  const b = s.savePerson({ name: 'B' });
  const past = s.saveOccasion({ name: 'Xmas 2025', date: '2025-12-25', recipients: [{ personId: a.id }] });
  s.saveGift({ personId: a.id, occasionId: past.id, title: 'Wool hiking socks', price: 20, status: 'bought' }); // past occasion, paid: counts
  s.saveGift({ personId: a.id, title: 'Scented candle', status: 'idea' }); // just an idea: doesn't
  s.saveGift({ personId: b.id, title: 'Running socks', status: 'given', givenOn: '2024-05-01' });
  const hits = similarPastGifts(s.state, a.id, 'Merino hiking socks', { now });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].date, '2025-12-25');
  assert.equal(similarPastGifts(s.state, a.id, 'Candle holder', { now }).length, 0);
  const hist = giftHistory(s.state, b.id, now);
  assert.deepEqual(hist.map(y => y.year), [2024]);
});

test('a gift marked given with no occasion gets today as its date', () => {
  const s = createStore(memory());
  const a = s.savePerson({ name: 'A' });
  const g = s.saveGift({ personId: a.id, title: 'Book', status: 'given' });
  assert.match(g.givenOn, /^\d{4}-\d{2}-\d{2}$/);
});

test('ages come from the birth year and birthday', () => {
  assert.equal(ageOn(2017, '06-10', '2026-12-25'), 9);
  assert.equal(ageOn(2017, '12-30', '2026-12-25'), 8);
  assert.equal(ageOn(2017, '', '2026-01-02'), 9);
  assert.equal(ageOn(null, '', '2026-01-02'), null);
  assert.equal(ageBand(9).label, 'Ages 9 to 12');
  assert.equal(ageBand(30), null);
  assert.equal(forAge('fossil dig kit', 9), 'fossil dig kit for 9 year old');
  assert.equal(forAge('lego ages 6+', 9), 'lego ages 6+');
  assert.equal(forAge('earbuds', 15), 'earbuds for teens');
  assert.equal(forAge('earbuds', 30), 'earbuds');
});

test('suggestions for a child put age ideas first and skip adult categories', () => {
  const groups = suggestionsFor(['Dinosaurs', 'Wine'], { age: 9 });
  assert.equal(groups[0].interest, 'Right for age 9');
  assert.ok(groups.some(g => g.interest === 'Dinosaurs'));
  assert.ok(!groups.some(g => g.interest === 'Wine'));
  const dino = groups.find(g => g.interest === 'Dinosaurs');
  assert.ok(dino.ideas.every(i => /year old|kids?|ages?/.test(i.query)));
  const adult = suggestionsFor(['Wine'], {});
  assert.equal(adult[0].interest, 'Wine');
});

test('"not for them" hides ideas, and a much-dismissed group sinks', () => {
  const all = suggestionsFor(['Coffee', 'Tea'], {});
  assert.equal(all[0].interest, 'Coffee');
  const coffee = all[0].ideas.map(i => i.title);
  const half = coffee.slice(0, Math.ceil(coffee.length / 2));
  const groups = suggestionsFor(['Coffee', 'Tea'], { dismissed: half });
  assert.equal(groups[0].interest, 'Tea');
  const c = groups.find(g => g.interest === 'Coffee');
  assert.equal(c.hidden, half.length);
  assert.ok(c.ideas.every(i => !half.includes(i.title)));
});

test('dismissed ideas are saved per person and can be restored', () => {
  const s = createStore(memory());
  const p = s.savePerson({ name: 'A' });
  s.dismissIdea(p.id, 'Burr coffee grinder');
  s.dismissIdea(p.id, 'Burr Coffee Grinder');
  assert.deepEqual(s.person(p.id).dismissed, ['burr coffee grinder']);
  s.restoreIdea(p.id, 'Burr coffee grinder');
  assert.deepEqual(s.person(p.id).dismissed, []);
});

test('shared gifts: your share, even splits and budgets count only your share', () => {
  assert.equal(myCost({ price: 90, shares: [{ amount: 30 }, { amount: 30 }] }), 30);
  assert.equal(myCost({ price: 50, shares: [{ amount: 80 }] }), 0);
  assert.equal(myCost({ price: null, shares: [] }), 0);
  assert.deepEqual(evenSplit(100, 2), { each: 33.33, mine: 33.34 });
  const s = createStore(memory());
  const p = s.savePerson({ name: 'Nana' });
  const o = s.saveOccasion({ name: 'X', date: '2026-12-25', recipients: [{ personId: p.id, budget: 50 }] });
  s.saveGift({ personId: p.id, occasionId: o.id, title: 'Frame', price: 120, status: 'bought', shares: [{ name: 'Dev', amount: 60 }] });
  assert.equal(occasionSummary(s.state, s.occasion(o.id)).spent, 60);
});

test('who owes what: shares owed to you, and your share when someone else paid', () => {
  const s = createStore(memory());
  const p = s.savePerson({ name: 'Nana' });
  const g1 = s.saveGift({ personId: p.id, title: 'Wrap', price: 90, status: 'bought', shares: [{ name: 'Dev', amount: 30 }, { name: 'Priya', amount: 30 }] });
  s.saveGift({ personId: p.id, title: 'Lego', price: 60, status: 'bought', paidBy: 'dev', shares: [{ name: 'Dev', amount: 30 }] });
  s.saveGift({ personId: p.id, title: 'Idea only', price: 60, status: 'idea', shares: [{ name: 'Dev', amount: 30 }] });
  let l = ledger(s.state);
  const dev = l.find(e => e.name === 'Dev');
  assert.equal(dev.owesYou, 30);
  assert.equal(dev.youOwe, 30);
  assert.equal(dev.net, 0);
  assert.equal(l.find(e => e.name === 'Priya').owesYou, 30);
  s.settleShare(g1.id, 'Priya');
  l = ledger(s.state);
  assert.equal(l.find(e => e.name === 'Priya').owesYou, 0);
  assert.deepEqual(ledgerTotals(s.state), { owesYou: 30, youOwe: 30, people: 1 });
});

test('paidBy must name someone chipping in', () => {
  const st = normalizeState({ people: [{ id: 'p', name: 'A' }], gifts: [{ personId: 'p', title: 'x', price: 10, paidBy: 'Stranger', shares: [{ name: 'Dev', amount: 5 }] }] });
  assert.equal(st.gifts[0].paidBy, '');
});

test('yearly spending by month and person, compared with last year', () => {
  const st = normalizeState({
    people: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    occasions: [{ id: 'x25', name: 'Xmas 25', date: '2025-12-25', recipients: [] }, { id: 'x26', name: 'Xmas 26', date: '2026-12-25', recipients: [] }],
    gifts: [
      { personId: 'a', occasionId: 'x25', title: 'g1', price: 100, status: 'given' },
      { personId: 'a', occasionId: 'x26', title: 'g2', price: 50, status: 'bought' },
      { personId: 'b', occasionId: 'x26', title: 'g3', price: 90, status: 'ordered', shares: [{ name: 'Dev', amount: 30 }] },
      { personId: 'b', title: 'g4', price: 20, status: 'given', givenOn: '2026-03-02' },
      { personId: 'b', title: 'idea', price: 999, status: 'idea' },
    ],
  });
  const y = yearSpending(st, 2026);
  assert.equal(y.total, 130);
  assert.equal(y.months[11], 110);
  assert.equal(y.months[2], 20);
  assert.deepEqual(y.people, { a: 50, b: 80 });
  const c = compareYears(st, 2026);
  assert.equal(c.last.total, 100);
  assert.equal(c.change, 0.3);
  assert.deepEqual(c.people.map(r => r.personId), ['b', 'a']);
});

test('Secret Santa: everyone gives and gets once, couples never draw each other', () => {
  const ids = ['me', 'maya', 'dev', 'priya', 'nana'];
  const couples = [['me', 'maya'], ['dev', 'priya']];
  for (let seed = 1; seed < 200; seed++) {
    const res = drawNames(ids, { couples }, rng(seed));
    assert.ok(res.ok);
    assert.ok(checkDraw(ids, res.pairs, { couples }));
    assert.notEqual(res.pairs.me, 'maya');
    assert.notEqual(res.pairs.priya, 'dev');
  }
});

test('Secret Santa: impossible rules are reported, and last year is avoided', () => {
  assert.equal(drawNames(['a', 'b'], {}).ok, false);
  const stuck = drawNames(['a', 'b', 'c'], { couples: [['a', 'b'], ['a', 'c']] });
  assert.equal(stuck.ok, false);
  assert.equal(stuck.who, 'a');
  // Three people with one couple: b and c must both draw a, which can't happen.
  assert.equal(drawNames(['a', 'b', 'c'], { couples: [['b', 'c']] }).reason, 'rules');
  const prev = { participants: [{ id: '1', name: 'Ann' }, { id: '2', name: 'Bo' }, { id: '3', name: 'Cy' }, { id: '4', name: 'Di' }], draw: { 1: '2', 2: '3', 3: '4', 4: '1' } };
  const cur = { participants: [{ id: 'a', name: 'ann' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }, { id: 'd', name: 'Di' }] };
  const avoid = previousPairs(cur, prev);
  assert.deepEqual(avoid, [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a']]);
  for (let seed = 1; seed < 50; seed++) {
    const res = drawNames(['a', 'b', 'c', 'd'], { avoid }, rng(seed));
    assert.ok(res.ok);
    assert.ok(checkDraw(['a', 'b', 'c', 'd'], res.pairs, { avoid }));
  }
});

test('an exchange keeps only valid participants, couples and draws', () => {
  const st = normalizeState({ people: [], exchanges: [{ name: 'Fam', participants: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: '' }], couples: [['a', 'b'], ['a', 'zz']], draw: { a: 'b' } }] });
  const x = st.exchanges[0];
  assert.equal(x.participants.length, 2);
  assert.deepEqual(x.couples, [['a', 'b']]);
  assert.equal(x.draw, null, 'a partial draw is dropped');
});

test('shopping list groups ideas by store, shops first', () => {
  const st = normalizeState({
    people: [{ id: 'a', name: 'A' }],
    occasions: [{ id: 'old', name: 'Old', date: '2025-12-25', recipients: [] }, { id: 'x', name: 'X', date: '2026-12-25', recipients: [] }],
    gifts: [
      { personId: 'a', occasionId: 'x', title: 'Book', store: 'Bookshop', status: 'idea' },
      { personId: 'a', occasionId: 'x', title: 'Mug', url: 'https://www.amazon.com/dp/1', status: 'idea' },
      { personId: 'a', occasionId: 'x', title: 'Scarf', status: 'idea' },
      { personId: 'a', occasionId: 'old', title: 'Past idea', status: 'idea' },
      { personId: 'a', occasionId: 'x', title: 'Bought already', status: 'bought' },
    ],
  });
  assert.equal(storeOf(st.gifts[1]), 'Amazon');
  const groups = shoppingList(st, 'upcoming', now);
  assert.deepEqual(groups.map(g => g.store), ['Bookshop', 'Amazon', NO_STORE]);
  assert.equal(groups.reduce((t, g) => t + g.gifts.length, 0), 3);
  assert.equal(toWrap(st, now).length, 1);
  assert.deepEqual(wrapCounts([{ personId: 'a' }, { personId: 'a' }, { personId: 'b' }]), { gifts: 3, tags: 3, cards: 2 });
  const list = wrapChecklist({ have: ['Cards'], extra: ['Batteries'] });
  assert.equal(list.find(x => x.name === 'Cards').have, true);
  assert.equal(list.at(-1).custom, true);
});

test('thank-yous: to do oldest first, done newest first', () => {
  const s = createStore(memory());
  s.saveReceived({ from: 'Rita', item: 'Book', date: '2026-12-01' });
  const r2 = s.saveReceived({ from: 'Dev', item: 'Tickets', date: '2026-11-01' });
  assert.deepEqual(thankYous(s.state).todo.map(r => r.from), ['Dev', 'Rita']);
  s.setThanked(r2.id, '2026-12-10', 'card');
  const t = thankYous(s.state);
  assert.equal(t.todo.length, 1);
  assert.equal(t.done[0].how, 'card');
});

test('the sample list includes the new features and survives a round trip', () => {
  const st = sampleState(now);
  assert.ok(st.exchanges.length === 1 && st.exchanges[0].couples.length === 2);
  assert.ok(st.received.length >= 2);
  assert.ok(st.gifts.some(g => g.shares.length));
  assert.equal(st.people.find(p => p.name === 'Leo').birthYear, 2017);
  assert.deepEqual(normalizeState(JSON.parse(JSON.stringify(st))), st);
});

test('old backups without the new fields still load', () => {
  const st = normalizeState({ people: [{ id: 'a', name: 'A' }], occasions: [], gifts: [{ personId: 'a', title: 'x' }] });
  assert.deepEqual(st.exchanges, []);
  assert.deepEqual(st.received, []);
  assert.deepEqual(st.wrap, { have: [], extra: [] });
  assert.deepEqual(st.gifts[0].shares, []);
  assert.equal(st.people[0].birthYear, null);
});
