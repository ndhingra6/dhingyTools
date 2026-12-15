// Savings goals: how much is saved, how fast it's growing, and when it will
// get there ("on track for June"). Pure functions, unit-tested.
import { monthKey, addDays, daysBetween } from './dates.js';
import { shiftMonth } from './budget.js';

const round = n => Math.round(n * 100) / 100;

export const saved = g => round(g.moves.reduce((a, m) => a + m.amount, 0));

/** Whole months from ym a to ym b (b - a). */
export const monthsBetween = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5)) - Number(a.slice(5));

/**
 * How much goes in a month, on average: what was put in (less what was
 * taken out) over the last 90 days, as a monthly figure. A goal younger
 * than that is measured from its first money, at least a month.
 */
export function monthlyPace(g, today) {
  if (!g.moves.length) return 0;
  const from = addDays(today, -90);
  const first = g.moves.reduce((a, m) => (m.date < a ? m.date : a), g.moves[0].date);
  const start = first > from ? first : from;
  const total = g.moves.filter(m => m.date >= start && m.date <= today).reduce((a, m) => a + m.amount, 0);
  const months = Math.max(1, (daysBetween(start, today) + 1) / 30.44);
  return round(total / months);
}

/**
 * Where a goal stands:
 *   state     'done' | 'on-track' | 'behind' | 'no-pace' | 'no-date'
 *   finish    'YYYY-MM' when it should be reached at the current pace (null if never)
 *   needed    what to put in a month to make the target date (when there is one)
 */
export function forecast(g, today) {
  const have = saved(g);
  const left = round(Math.max(0, g.target - have));
  const pace = monthlyPace(g, today);
  const cur = monthKey(today);
  const pct = g.target ? Math.min(100, have / g.target * 100) : 0;
  if (left <= 0) return { state: 'done', saved: have, left: 0, pace, finish: cur, needed: 0, pct: 100 };
  // At this pace, the money still needed takes this many more monthly top-ups.
  const finish = pace > 0 ? shiftMonth(cur, Math.ceil(left / pace)) : null;
  const monthsToGo = g.by ? Math.max(1, monthsBetween(cur, g.by) + 1) : null;
  const needed = g.by ? round(left / monthsToGo) : null;
  let state;
  if (g.by && g.by < cur) state = 'behind';
  else if (!pace) state = g.by ? 'behind' : 'no-pace';
  else if (!g.by) state = 'no-date';
  else state = finish <= g.by ? 'on-track' : 'behind';
  return { state, saved: have, left, pace, finish, needed, pct };
}
