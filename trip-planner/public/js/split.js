// The shared cost split. Everything is worked out in whole cents so the
// shares of an expense always add back up to what was paid (a $10 dinner
// for three is 334 + 333 + 333 cents). No DOM, so unit-tested.

const cents = n => Math.round((Number(n) || 0) * 100);

/** The people an expense is split among: its own list, or everyone on the trip. */
export function sharersOf(expense, travellers) {
  const ids = new Set(travellers.map(t => t.id));
  const among = (expense.among || []).filter(id => ids.has(id));
  return among.length ? among : travellers.map(t => t.id);
}

/** Each sharer's part of an expense in cents; the odd cents go to the first sharers. */
export function sharesOf(expense, travellers) {
  const who = sharersOf(expense, travellers);
  const total = cents(expense.amount);
  if (!who.length) return new Map();
  const base = Math.floor(total / who.length);
  let rest = total - base * who.length;
  return new Map(who.map(id => [id, base + (rest-- > 0 ? 1 : 0)]));
}

/**
 * Per traveller: { id, paid, share, net } in dollars. net > 0 means the group
 * owes them; net < 0 means they owe. Payments between travellers (kind
 * 'payment') move money between two people and count toward net only.
 */
export function balances(trip) {
  const rows = new Map(trip.travellers.map(t => [t.id, { id: t.id, paid: 0, share: 0, net: 0 }]));
  for (const e of trip.expenses) {
    const payer = rows.get(e.paidBy);
    if (!payer) continue;
    const amount = cents(e.amount);
    payer.net += amount;
    if (e.kind !== 'payment') payer.paid += amount;
    for (const [id, part] of sharesOf(e, trip.travellers)) {
      const r = rows.get(id);
      r.net -= part;
      if (e.kind !== 'payment') r.share += part;
    }
  }
  return [...rows.values()].map(r => ({ id: r.id, paid: r.paid / 100, share: r.share / 100, net: r.net / 100 }));
}

/**
 * The fewest simple payments that settle everyone up: the person who owes
 * most pays the person owed most, and so on. [{ from, to, amount }]
 */
export function settleUp(rows) {
  const owe = rows.filter(r => cents(r.net) < 0).map(r => ({ id: r.id, c: -cents(r.net) }));
  const owed = rows.filter(r => cents(r.net) > 0).map(r => ({ id: r.id, c: cents(r.net) }));
  const out = [];
  while (owe.length && owed.length) {
    owe.sort((a, b) => b.c - a.c);
    owed.sort((a, b) => b.c - a.c);
    const a = owe[0];
    const b = owed[0];
    const c = Math.min(a.c, b.c);
    out.push({ from: a.id, to: b.id, amount: c / 100 });
    a.c -= c;
    b.c -= c;
    if (!a.c) owe.shift();
    if (!b.c) owed.shift();
  }
  return out;
}

/** The trip's spending, leaving out payments between travellers. */
export function totalSpent(trip) {
  return trip.expenses.filter(e => e.kind !== 'payment').reduce((s, e) => s + cents(e.amount), 0) / 100;
}

/** Spending by category, biggest first: [[category, dollars]]. */
export function byCategory(trip) {
  const m = new Map();
  for (const e of trip.expenses) if (e.kind !== 'payment') m.set(e.cat, (m.get(e.cat) || 0) + cents(e.amount));
  return [...m].map(([c, v]) => [c, v / 100]).sort((a, b) => b[1] - a[1]);
}

/** Who pays whom, as text for a group chat. `money` formats an amount. */
export function settleText(trip, money) {
  const name = id => trip.travellers.find(t => t.id === id)?.name || 'Someone';
  const rows = balances(trip);
  const pay = settleUp(rows);
  const lines = [`${trip.name}: costs`, `Total spent: ${money(totalSpent(trip))}`, ''];
  for (const r of rows) lines.push(`${name(r.id)} paid ${money(r.paid)}, share ${money(r.share)}`);
  lines.push('');
  if (pay.length) for (const p of pay) lines.push(`${name(p.from)} pays ${name(p.to)} ${money(p.amount)}`);
  else lines.push('Everyone is settled up.');
  return lines.join('\n');
}
