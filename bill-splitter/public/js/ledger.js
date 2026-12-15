// Running balances. Every entry turns into "who owes whom how much":
//   expense: each person in it owes whoever paid their share
//   payment: paying someone back cancels that much of what you owe them
//   iou:     one person owes the other a set amount
// Balances are kept for every pair of people, so a dinner Tazire paid for
// also shows what Sam owes Tazire. No DOM here, so it is unit-tested.
import { ME, computeShares } from './split.js';

/** [{ from, to, cents }]: `from` now owes `to` that much more. */
export function effects(e) {
  if (e.type === 'expense') {
    const { shares } = computeShares(e);
    const out = [];
    for (const [who, cents] of shares) if (who !== e.payer && cents) out.push({ from: who, to: e.payer, cents });
    return out;
  }
  if (e.type === 'payment') return e.from !== e.to && e.cents ? [{ from: e.to, to: e.from, cents: e.cents }] : [];
  if (e.type === 'iou') {
    if (!e.person || !e.cents) return [];
    return e.direction === 'iOwe' ? [{ from: ME, to: e.person, cents: e.cents }] : [{ from: e.person, to: ME, cents: e.cents }];
  }
  return [];
}

/** Oldest first; same day in the order they were added. */
export const chronological = entries => [...entries].sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));

/** How much `a` owes `b` because of entry e (negative: b owes a). */
export function pairDelta(e, a, b) {
  let d = 0;
  for (const x of effects(e)) {
    if (x.from === a && x.to === b) d += x.cents;
    else if (x.from === b && x.to === a) d -= x.cents;
  }
  return d;
}

/**
 * Net balances for every pair that isn't square:
 * [{ from, to, cents }] meaning `from` owes `to` cents (always > 0).
 */
export function pairBalances(entries) {
  const net = new Map(); // "a|b" with a < b -> what a owes b
  for (const e of entries) {
    for (const { from, to, cents } of effects(e)) {
      const [a, b, sign] = from < to ? [from, to, 1] : [to, from, -1];
      const k = `${a}|${b}`;
      net.set(k, (net.get(k) || 0) + sign * cents);
    }
  }
  const out = [];
  for (const [k, v] of net) {
    if (!v) continue;
    const [a, b] = k.split('|');
    out.push(v > 0 ? { from: a, to: b, cents: v } : { from: b, to: a, cents: -v });
  }
  return out;
}

/** What `personId` owes you (negative: you owe them). */
export function balanceWith(entries, personId) {
  let total = 0;
  for (const e of entries) total += pairDelta(e, personId, ME);
  return total;
}

/**
 * Your balance with each person and the totals:
 * { people: [{ id, cents }], owedToMe, iOwe, others: [{ from, to, cents }] }.
 * people is sorted biggest first; others are balances between other people.
 */
export function summary(entries) {
  const pairs = pairBalances(entries);
  const people = [];
  const others = [];
  let owedToMe = 0;
  let iOwe = 0;
  for (const p of pairs) {
    if (p.to === ME) { people.push({ id: p.from, cents: p.cents }); owedToMe += p.cents; } else if (p.from === ME) { people.push({ id: p.to, cents: -p.cents }); iOwe += p.cents; } else others.push(p);
  }
  people.sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
  others.sort((a, b) => b.cents - a.cents);
  return { people, owedToMe, iOwe, others };
}

/**
 * Your history with one person, oldest first, with the running balance after
 * each entry: [{ entry, delta, balance }] (positive: they owe you).
 */
export function historyWith(entries, personId) {
  let balance = 0;
  const out = [];
  for (const e of chronological(entries)) {
    const delta = pairDelta(e, personId, ME);
    if (!delta && !involves(e, personId)) continue;
    balance += delta;
    out.push({ entry: e, delta, balance });
  }
  return out;
}

/** Does entry e mention this person at all (even with a $0 share)? */
export function involves(e, id) {
  if (e.type === 'expense') return e.payer === id || (e.participants || []).some(p => p.who === id);
  if (e.type === 'payment') return e.from === id || e.to === id;
  if (e.type === 'iou') return e.person === id;
  return false;
}

/**
 * What makes up the current balance with a person: the entries since the
 * balance was last zero or changed sides. This is the breakdown that goes
 * in the message. Returns [{ entry, delta }], oldest first.
 */
export function openItems(entries, personId) {
  const hist = historyWith(entries, personId).filter(r => r.delta);
  let start = 0;
  for (let i = 0; i < hist.length; i++) {
    const before = i ? hist[i - 1].balance : 0;
    const after = hist[i].balance;
    if (after === 0 || (before !== 0 && Math.sign(before) !== Math.sign(after))) start = i + 1;
    // An entry that flipped the balance to the other side still explains it.
    if (after !== 0 && before !== 0 && Math.sign(before) !== Math.sign(after)) start = i;
  }
  return hist.slice(start).map(({ entry, delta }) => ({ entry, delta }));
}
