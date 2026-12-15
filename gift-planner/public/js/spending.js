// Money: your share of each gift, yearly spending, and who owes what on
// shared gifts. Pure helpers with no DOM, so they are unit-tested.
//
// A shared gift has a full price and a list of other people chipping in
// (gift.shares: [{ name, amount, settled }]). Your share is what's left.
//   - paidBy '' means you paid the shop, so each share is owed to you.
//   - paidBy '<name>' means that person paid, so you owe them your share
//     (gift.mySettled once you've paid them back).
import { giftDate } from './history.js';

const PAID = new Set(['ordered', 'bought', 'wrapped', 'given']);
const round = n => Math.round(n * 100) / 100;

/** Sum of everyone else's shares. */
export const othersTotal = g => round((g.shares || []).reduce((s, x) => s + (x.amount || 0), 0));

/** What a gift costs you: the price less other people's shares (never below 0). */
export function myCost(g) {
  if (g.price == null) return 0;
  return round(Math.max(0, g.price - othersTotal(g)));
}

/** Splits a price evenly between you and the named people: { mine, each }. */
export function evenSplit(price, others) {
  const n = others + 1;
  if (!(price > 0) || n < 2) return { mine: price || 0, each: 0 };
  const each = Math.floor((price / n) * 100) / 100;
  return { each, mine: round(price - each * others) };
}

/** Paid-for gifts (with a price) that fall in a year, with your cost and date. */
function paidIn(state, year) {
  const out = [];
  for (const g of state.gifts) {
    if (!PAID.has(g.status) || g.price == null) continue;
    const date = giftDate(state, g);
    if (+date.slice(0, 4) !== year) continue;
    out.push({ gift: g, date, cost: myCost(g) });
  }
  return out;
}

/**
 * Spending for one year: total, by month (12 entries, Jan first),
 * by person and by occasion. Every amount is your share.
 */
export function yearSpending(state, year) {
  const items = paidIn(state, year);
  const months = Array(12).fill(0);
  const people = new Map();
  const occasions = new Map();
  let total = 0;
  for (const { gift: g, date, cost } of items) {
    total += cost;
    months[+date.slice(5, 7) - 1] += cost;
    people.set(g.personId, (people.get(g.personId) || 0) + cost);
    const key = g.occasionId || '';
    occasions.set(key, (occasions.get(key) || 0) + cost);
  }
  return {
    year, total: round(total), count: items.length,
    months: months.map(round),
    people: Object.fromEntries([...people].map(([k, v]) => [k, round(v)])),
    occasions: Object.fromEntries([...occasions].map(([k, v]) => [k, round(v)])),
  };
}

/**
 * This year against last year: { now, last, change (fraction or null),
 * people: [{ personId, now, last }] biggest first }.
 */
export function compareYears(state, year) {
  const a = yearSpending(state, year);
  const b = yearSpending(state, year - 1);
  const ids = new Set([...Object.keys(a.people), ...Object.keys(b.people)]);
  const people = [...ids].map(personId => ({ personId, now: a.people[personId] || 0, last: b.people[personId] || 0 }))
    .sort((x, y) => y.now - x.now || y.last - x.last);
  return { now: a, last: b, change: b.total > 0 ? (a.total - b.total) / b.total : null, people };
}

/** Years that have any spending, newest first, always including `current`. */
export function spendingYears(state, current) {
  const years = new Set([current]);
  for (const g of state.gifts) if (PAID.has(g.status) && g.price != null) years.add(+giftDate(state, g).slice(0, 4));
  return [...years].sort((a, b) => b - a);
}

// ---------- Who owes what ----------

const key = name => String(name || '').trim().toLowerCase();

/**
 * Money between you and the people you share gifts with, one entry per
 * name: { name, owesYou, youOwe, net, items: [{ gift, amount, dir: 'owes-you'|'you-owe', settled }] }.
 * owesYou and youOwe count only unsettled items. Names match ignoring case.
 */
export function ledger(state) {
  const map = new Map();
  const entry = name => {
    const k = key(name);
    if (!map.has(k)) map.set(k, { name: String(name).trim(), owesYou: 0, youOwe: 0, items: [] });
    return map.get(k);
  };
  for (const g of state.gifts) {
    if (!g.shares?.length || g.price == null || !PAID.has(g.status)) continue;
    if (!g.paidBy) {
      for (const s of g.shares) {
        if (!(s.amount > 0)) continue;
        const e = entry(s.name);
        e.items.push({ gift: g, amount: s.amount, dir: 'owes-you', settled: s.settled, share: s.name });
        if (!s.settled) e.owesYou += s.amount;
      }
    } else {
      const mine = myCost(g);
      if (!(mine > 0)) continue;
      const e = entry(g.paidBy);
      e.items.push({ gift: g, amount: mine, dir: 'you-owe', settled: g.mySettled, share: g.paidBy });
      if (!g.mySettled) e.youOwe += mine;
    }
  }
  return [...map.values()].map(e => ({ ...e, owesYou: round(e.owesYou), youOwe: round(e.youOwe), net: round(e.owesYou - e.youOwe) }))
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.name.localeCompare(b.name));
}

/** Total still owed to you and by you, across everyone. */
export function ledgerTotals(state) {
  const l = ledger(state);
  return { owesYou: round(l.reduce((s, e) => s + e.owesYou, 0)), youOwe: round(l.reduce((s, e) => s + e.youOwe, 0)), people: l.filter(e => e.owesYou || e.youOwe).length };
}
