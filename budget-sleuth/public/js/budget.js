// The budget maths: what's spent and left in each category for a month,
// rollover, recurring items, "safe to spend a day", and month-by-month
// history. Pure functions on plain data, unit-tested.
import { toISO, parse, daysInMonth, addMonths, monthKey } from './dates.js';

const round = n => Math.round(n * 100) / 100;

/** 'YYYY-MM' n months from ym. */
export const shiftMonth = (ym, n) => addMonths(`${ym}-01`, n).slice(0, 7);

/** The day a recurring item falls on in a month: its day, or the month's last day if shorter. */
export function dueDate(r, ym) {
  const [y, m] = ym.split('-').map(Number);
  return toISO(y, m, Math.min(r.day, daysInMonth(y, m)));
}

/** Its dates from `from` to `to` (inclusive), within its start and end. */
export function occurrences(r, from, to) {
  const out = [];
  const last = r.end && r.end < to ? r.end : to;
  for (let ym = monthKey(from > r.start ? from : r.start), n = 0; ym <= monthKey(last) && n < 600; ym = shiftMonth(ym, 1), n++) {
    const d = dueDate(r, ym);
    if (d >= r.start && d >= from && d <= last) out.push(d);
  }
  return out;
}

/**
 * The transactions recurring items should have added by today, and the
 * items with `posted` moved on. Nothing older than 24 months is filled in.
 */
export function dueRecurring(recurring, today) {
  const txns = [];
  const floor = addMonths(today, -24);
  const next = recurring.map(r => {
    const from = r.posted || r.start;
    const dates = occurrences(r, from > floor ? from : floor, today).filter(d => !r.posted || d > r.posted);
    if (!dates.length) return r;
    for (const date of dates) {
      txns.push({ date, amount: r.amount, kind: r.kind, categoryId: r.categoryId, note: r.name, recurringId: r.id });
    }
    return { ...r, posted: dates.at(-1) };
  });
  return { txns, recurring: next };
}

/** This month's recurring items that haven't come round yet (after today). */
export function upcomingRecurring(recurring, ym, today) {
  const end = dueDate({ day: 31 }, ym);
  const start = `${ym}-01`;
  const items = [];
  for (const r of recurring) {
    for (const date of occurrences(r, start, end)) {
      if (date > today && (!r.posted || date > r.posted)) items.push({ item: r, date, amount: r.amount, kind: r.kind, categoryId: r.categoryId });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/** Transactions in a month. */
export const inMonth = (txns, ym) => txns.filter(t => t.date.startsWith(ym));

/** Total by category id ('' for uncategorised) for one kind. */
export function totalsByCategory(txns, kind) {
  const map = new Map();
  for (const t of txns) if (t.kind === kind) map.set(t.categoryId, round((map.get(t.categoryId) || 0) + t.amount));
  return map;
}

/**
 * What a category carries into month ym: the budget minus spending in each
 * month from rolloverFrom up to (not including) ym. Negative after overspending.
 */
export function rolloverInto(cat, txns, ym) {
  if (!cat.rollover || cat.budget == null || !cat.rolloverFrom || ym <= cat.rolloverFrom) return 0;
  let carry = 0;
  for (let m = cat.rolloverFrom, n = 0; m < ym && n < 240; m = shiftMonth(m, 1), n++) {
    const spent = txns.reduce((a, t) => (t.kind === 'expense' && t.categoryId === cat.id && t.date.startsWith(m) ? a + t.amount : a), 0);
    carry += cat.budget - spent;
  }
  return round(carry);
}

/** 'ok', 'near' (at warnAt% or more) or 'over'. */
export function level(spent, available, warnAt = 80) {
  if (available <= 0) return spent > 0 ? 'over' : 'ok';
  if (spent > available + 0.004) return 'over';
  return spent / available * 100 >= warnAt ? 'near' : 'ok';
}

/** Days left in month ym counting today: all of a future month, none of a past one. */
export function daysLeft(ym, today) {
  const { y, m } = parse(`${ym}-01`);
  const cur = monthKey(today);
  if (ym < cur) return 0;
  if (ym > cur) return daysInMonth(y, m);
  return daysInMonth(y, m) - Number(today.slice(8)) + 1;
}

/**
 * Everything the overview shows for month ym.
 * rows: one per expense category with a budget or spending, with spent,
 * budget, rollover, available (budget + rollover), upcoming (recurring items
 * still to come this month), left (available - spent - upcoming) and level.
 */
export function monthSummary(state, ym, today, { extraUpcoming = [] } = {}) {
  const { categories, txns, recurring, settings } = state;
  const month = inMonth(txns, ym);
  const spentBy = totalsByCategory(month, 'expense');
  const incomeBy = totalsByCategory(month, 'income');
  const isNowOrLater = ym >= monthKey(today);
  // Recurring items, plus anything else known to be coming (linked subscriptions).
  const upcoming = isNowOrLater
    ? [...upcomingRecurring(recurring, ym, today), ...extraUpcoming.filter(u => u.date > today && u.date.startsWith(ym))].sort((a, b) => a.date.localeCompare(b.date))
    : [];
  const upcomingBy = new Map();
  for (const u of upcoming) if (u.kind === 'expense') upcomingBy.set(u.categoryId, round((upcomingBy.get(u.categoryId) || 0) + u.amount));

  const known = new Set(categories.map(c => c.id));
  const rows = [];
  for (const cat of categories) {
    if (cat.kind !== 'expense') continue;
    const spent = spentBy.get(cat.id) || 0;
    const coming = upcomingBy.get(cat.id) || 0;
    if (cat.budget == null && !spent && !coming) continue;
    if (cat.archived && !spent) continue;
    const rollover = rolloverInto(cat, txns, ym);
    const available = cat.budget == null ? null : round(cat.budget + rollover);
    rows.push({
      cat, spent, upcoming: coming, budget: cat.budget, rollover, available,
      left: available == null ? null : round(available - spent - coming),
      level: available == null ? 'none' : level(spent + coming, available, settings.warnAt),
    });
  }
  const loose = [...spentBy.keys()].filter(id => !id || !known.has(id));
  const uncategorised = round(loose.reduce((a, id) => a + spentBy.get(id), 0));
  const looseUpcoming = round([...upcomingBy.entries()].filter(([id]) => !id || !known.has(id)).reduce((a, [, v]) => a + v, 0));

  const budgeted = rows.filter(r => r.available != null);
  const spent = round([...spentBy.values()].reduce((a, v) => a + v, 0));
  const income = round([...incomeBy.values()].reduce((a, v) => a + v, 0));
  const totalAvailable = round(budgeted.reduce((a, r) => a + r.available, 0));
  const spentInBudgets = round(budgeted.reduce((a, r) => a + r.spent, 0));
  const upcomingInBudgets = round(budgeted.reduce((a, r) => a + r.upcoming, 0));
  // Left to spend: what's left in each budget, not letting one overspent
  // category eat into the others' money.
  const left = round(budgeted.reduce((a, r) => a + Math.max(0, r.left), 0));
  const over = round(budgeted.reduce((a, r) => a + Math.max(0, -r.left), 0));
  const days = daysLeft(ym, today);
  const incomeUpcoming = round(upcoming.filter(u => u.kind === 'income').reduce((a, u) => a + u.amount, 0));
  const billsUpcoming = round(upcoming.filter(u => u.kind === 'expense').reduce((a, u) => a + u.amount, 0));

  return {
    ym, income, spent, net: round(income - spent),
    budgeted: totalAvailable, spentInBudgets, upcomingInBudgets, left, over,
    unbudgeted: round(rows.filter(r => r.available == null).reduce((a, r) => a + r.spent, 0) + uncategorised),
    uncategorised, looseUpcoming,
    days, perDay: budgeted.length && days ? round(left / days) : null,
    incomeUpcoming, billsUpcoming, upcoming,
    rows: rows.sort((a, b) => order(a) - order(b) || b.spent - a.spent),
    incomeRows: categories.filter(c => c.kind === 'income' && incomeBy.get(c.id)).map(cat => ({ cat, amount: incomeBy.get(cat.id) }))
      .concat(incomeBy.get('') ? [{ cat: null, amount: incomeBy.get('') }] : []),
    count: month.length,
    goalMoves: round((state.goals || []).reduce((a, g) => a + g.moves.filter(m => m.date.startsWith(ym)).reduce((b, m) => b + m.amount, 0), 0)),
  };
}
// Over budget first, then close to it, then the rest; no-budget rows last.
const order = r => ({ over: 0, near: 1, ok: 2, none: 3 })[r.level];

/** Income and spending for the n months ending at ym, oldest first. */
export function history(txns, ym, n = 6) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const m = shiftMonth(ym, -i);
    let income = 0, spent = 0;
    for (const t of txns) {
      if (!t.date.startsWith(m)) continue;
      if (t.kind === 'income') income += t.amount; else spent += t.amount;
    }
    out.push({ ym: m, income: round(income), spent: round(spent) });
  }
  return out;
}

/** Monthly budgets added up (expense categories with a budget, not archived). */
export function totalBudget(categories) {
  return round(categories.filter(c => c.kind === 'expense' && c.budget != null && !c.archived).reduce((a, c) => a + c.budget, 0));
}

/** Recurring items added up as a month: { income, expense }. */
export function recurringMonthly(recurring, today) {
  const live = recurring.filter(r => !r.end || r.end >= today);
  const sum = k => round(live.filter(r => r.kind === k).reduce((a, r) => a + r.amount, 0));
  return { income: sum('income'), expense: sum('expense') };
}

/** The average monthly spend in a category over the 3 full months before ym (for suggesting a budget). */
export function averageSpend(txns, categoryId, ym, months = 3) {
  let total = 0;
  for (let i = 1; i <= months; i++) {
    const m = shiftMonth(ym, -i);
    for (const t of txns) if (t.kind === 'expense' && t.categoryId === categoryId && t.date.startsWith(m)) total += t.amount;
  }
  return round(total / months);
}

/**
 * A year at a glance: income and spending for each month, and each
 * category's total, monthly average and budget for the months so far.
 * Months after today's are left out of averages and budgets.
 */
export function yearSummary(state, year, today) {
  const { categories, txns } = state;
  const y = String(year);
  const curYm = monthKey(today);
  const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const inYear = txns.filter(t => t.date.startsWith(`${y}-`));
  const per = months.map(ym => {
    let income = 0, spent = 0;
    for (const t of inYear) if (t.date.startsWith(ym)) { if (t.kind === 'income') income += t.amount; else spent += t.amount; }
    return { ym, income: round(income), spent: round(spent), future: ym > curYm };
  });
  // Months that count: from the first month with anything in it to this month.
  const firstActive = per.find(m => m.income || m.spent)?.ym;
  const counted = per.filter(m => !m.future && firstActive && m.ym >= firstActive);
  const n = Math.max(1, counted.length);
  const spentBy = totalsByCategory(inYear, 'expense');
  const incomeBy = totalsByCategory(inYear, 'income');
  const rows = categories.filter(c => c.kind === 'expense' && (spentBy.get(c.id) || (c.budget != null && !c.archived))).map(cat => {
    const spent = spentBy.get(cat.id) || 0;
    const budget = cat.budget == null ? null : round(cat.budget * counted.length);
    return { cat, spent, average: round(spent / n), budget, diff: budget == null ? null : round(budget - spent) };
  }).sort((a, b) => b.spent - a.spent);
  const known = new Set(categories.map(c => c.id));
  const loose = round([...spentBy.entries()].filter(([id]) => !known.has(id)).reduce((a, [, v]) => a + v, 0));
  const income = round(per.reduce((a, m) => a + m.income, 0));
  const spent = round(per.reduce((a, m) => a + m.spent, 0));
  const withData = counted.filter(m => m.income || m.spent);
  const best = withData.length > 1 ? withData.reduce((a, m) => (m.income - m.spent > a.income - a.spent ? m : a)) : null;
  const priciest = withData.length > 1 ? withData.reduce((a, m) => (m.spent > a.spent ? m : a)) : null;
  return {
    year: Number(year), months: per, income, spent, net: round(income - spent),
    rate: income ? Math.round((income - spent) / income * 100) : null,
    monthsCounted: counted.length, avgSpent: round(spent / n), avgIncome: round(income / n),
    rows, uncategorised: loose,
    incomeRows: categories.filter(c => c.kind === 'income' && incomeBy.get(c.id)).map(cat => ({ cat, amount: incomeBy.get(cat.id) })),
    best, priciest,
  };
}

/**
 * The categories whose spending changed most against the month before.
 * For the current month it compares like with like: this month so far
 * against the same days of last month. Changes under 1 are left out.
 */
export function changesVsLastMonth(state, ym, today, limit = 5) {
  const prev = shiftMonth(ym, -1);
  const partial = ym === monthKey(today);
  const day = partial ? Number(today.slice(8)) : 31;
  const until = m => dueDate({ day }, m);
  const sumBy = (m) => {
    const end = until(m);
    const map = new Map();
    for (const t of state.txns) {
      if (t.kind !== 'expense' || !t.date.startsWith(m) || t.date > end) continue;
      map.set(t.categoryId, round((map.get(t.categoryId) || 0) + t.amount));
    }
    return map;
  };
  const now = sumBy(ym);
  const before = sumBy(prev);
  const ids = new Set([...now.keys(), ...before.keys()]);
  const cat = id => state.categories.find(c => c.id === id) || null;
  const items = [...ids].map(id => {
    const a = before.get(id) || 0, b = now.get(id) || 0;
    return { cat: cat(id), categoryId: id, before: a, now: b, change: round(b - a), pct: a ? Math.round((b - a) / a * 100) : null };
  }).filter(x => Math.abs(x.change) >= 1)
    .sort((x, y) => Math.abs(y.change) - Math.abs(x.change));
  const total = { before: round([...before.values()].reduce((a, v) => a + v, 0)), now: round([...now.values()].reduce((a, v) => a + v, 0)) };
  return { items: items.slice(0, limit), partial, day, prev, total: { ...total, change: round(total.now - total.before) } };
}
