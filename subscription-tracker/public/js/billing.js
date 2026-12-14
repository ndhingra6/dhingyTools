// Billing maths: cycles, charge dates, monthly and yearly costs, totals,
// upcoming payments and free-trial alerts. Pure functions on plain data, so
// they are unit-tested.
//
// A subscription repeats from its anchor date (a known payment date) every
// `every` days, weeks, months or years. Charge dates are always counted from
// the anchor, so a plan that renews on the 31st lands on Feb 28 and is back on
// Mar 31 the month after, the way card billing works.
import { addDays, addMonths, daysBetween, parse } from './dates.js';

export const UNITS = {
  day: { one: 'day', many: 'days', short: 'day' },
  week: { one: 'week', many: 'weeks', short: 'wk' },
  month: { one: 'month', many: 'months', short: 'mo' },
  year: { one: 'year', many: 'years', short: 'yr' },
};

export const CYCLES = [
  { key: 'weekly', every: 1, unit: 'week', label: 'Weekly' },
  { key: 'biweekly', every: 2, unit: 'week', label: 'Every 2 weeks' },
  { key: 'monthly', every: 1, unit: 'month', label: 'Monthly' },
  { key: 'quarterly', every: 3, unit: 'month', label: 'Every 3 months' },
  { key: 'halfyearly', every: 6, unit: 'month', label: 'Every 6 months' },
  { key: 'yearly', every: 1, unit: 'year', label: 'Yearly' },
];

export function cycleKey(every, unit) {
  return CYCLES.find(c => c.every === every && c.unit === unit)?.key || 'custom';
}

/** "Monthly", "Every 2 weeks", "Every 10 days". */
export function cycleLabel(every, unit) {
  const preset = CYCLES.find(c => c.every === every && c.unit === unit);
  if (preset) return preset.label;
  if (every === 1) return unit === 'day' ? 'Daily' : `Every ${UNITS[unit].one}`;
  return `Every ${every} ${UNITS[unit].many}`;
}

/** Price suffix: "/mo", "/yr", "/3 mo", "/10 days". */
export function cycleShort(every, unit) {
  if (every === 1) return `/${UNITS[unit].short}`;
  return unit === 'day' ? `/${every} days` : `/${every} ${UNITS[unit].short}`;
}

/** Charges a year. Weeks count as 52 a year and days as 365. */
const PER_YEAR = { day: 365, week: 52, month: 12, year: 1 };
export const chargesPerYear = (every, unit) => PER_YEAR[unit] / every;
export const yearlyCost = s => s.amount * chargesPerYear(s.every, s.unit);
export const monthlyCost = s => yearlyCost(s) / 12;
/** Charged twice a year or less: worth a heads-up before it lands. */
export const isBigCycle = s => chargesPerYear(s.every, s.unit) <= 2;

// ---------- Charge dates ----------

/** The k-th charge date (k = 0 is the anchor itself). */
export function nthCharge(anchor, every, unit, k) {
  if (unit === 'day') return addDays(anchor, k * every);
  if (unit === 'week') return addDays(anchor, k * every * 7);
  const months = k * every * (unit === 'year' ? 12 : 1);
  return addMonths(anchor, months, parse(anchor).d);
}

/** The smallest k >= 0 whose charge date is on or after `from`. */
export function firstIndexFrom(anchor, every, unit, from) {
  if (from <= anchor) return 0;
  let k;
  if (unit === 'day' || unit === 'week') {
    k = Math.ceil(daysBetween(anchor, from) / (every * (unit === 'week' ? 7 : 1)));
  } else {
    const a = parse(anchor), f = parse(from);
    k = Math.floor(((f.y - a.y) * 12 + (f.m - a.m)) / (every * (unit === 'year' ? 12 : 1)));
  }
  k = Math.max(0, k);
  while (k > 0 && nthCharge(anchor, every, unit, k - 1) >= from) k--;
  while (nthCharge(anchor, every, unit, k) < from) k++;
  return k;
}

/**
 * Where a subscription stands today:
 *   active       paying
 *   trial        free trial, not over yet (ends today or later)
 *   trial-ended  the trial date has passed and nobody said cancel or keep:
 *                it is most likely charging now, so it counts as paying
 *   paused       not charging for now
 *   cancelled    stopped
 */
export function phase(s, today) {
  if (s.status === 'cancelled') return 'cancelled';
  if (s.status === 'paused') return 'paused';
  if (s.status === 'trial') return s.trialEnd >= today ? 'trial' : 'trial-ended';
  return 'active';
}
export const isPaying = p => p === 'active' || p === 'trial-ended';

/** Next charge on or after today, or null when it isn't charging. */
export function nextCharge(s, today) {
  const p = phase(s, today);
  if (p === 'cancelled' || p === 'paused') return null;
  return nthCharge(s.anchor, s.every, s.unit, firstIndexFrom(s.anchor, s.every, s.unit, today));
}

/** The most recent charge before today, or null. */
export function lastCharge(s, today) {
  if (phase(s, today) === 'trial') return null;
  const k = firstIndexFrom(s.anchor, s.every, s.unit, today);
  if (k === 0) return null;
  const d = nthCharge(s.anchor, s.every, s.unit, k - 1);
  return s.status === 'cancelled' && s.cancelledOn && d >= s.cancelledOn ? null : d;
}

/**
 * Charge dates from start to end (both included). Paused subscriptions have
 * none; cancelled ones only before the day they were cancelled.
 */
export function chargesBetween(s, start, end) {
  if (s.status === 'paused') return [];
  if (s.status === 'cancelled') {
    if (!s.cancelledOn) return [];
    const lastDay = addDays(s.cancelledOn, -1);
    if (lastDay < end) end = lastDay;
  }
  const out = [];
  for (let k = firstIndexFrom(s.anchor, s.every, s.unit, start); out.length < 400; k++) {
    const d = nthCharge(s.anchor, s.every, s.unit, k);
    if (d > end) break;
    out.push(d);
  }
  return out;
}

// ---------- Totals ----------

/**
 * Monthly and yearly totals of what's being paid now, plus what's waiting
 * in free trials and what cancelling has saved. byCategory is sorted, most
 * expensive first.
 */
export function totals(subs, today) {
  const t = { monthly: 0, yearly: 0, paying: 0, trials: 0, trialMonthly: 0, trialYearly: 0, paused: 0, cancelled: 0, savedYearly: 0, byCategory: [] };
  const cats = new Map();
  for (const s of subs) {
    const p = phase(s, today);
    if (isPaying(p)) {
      t.paying++;
      t.monthly += monthlyCost(s);
      t.yearly += yearlyCost(s);
      const c = cats.get(s.category) || { key: s.category, monthly: 0, yearly: 0, count: 0 };
      c.monthly += monthlyCost(s); c.yearly += yearlyCost(s); c.count++;
      cats.set(s.category, c);
    } else if (p === 'trial') {
      t.trials++;
      t.trialMonthly += monthlyCost(s);
      t.trialYearly += yearlyCost(s);
    } else if (p === 'paused') t.paused++;
    else { t.cancelled++; t.savedYearly += yearlyCost(s); }
  }
  t.byCategory = [...cats.values()].sort((a, b) => b.monthly - a.monthly || a.key.localeCompare(b.key));
  return t;
}

/**
 * Every charge from start to end (both included), soonest first. A trial's
 * first charge is marked kind: 'trial', so it can be told apart (and left
 * out of totals until the trial is kept). Paused plans have none; cancelled
 * ones only before the day they were cancelled.
 */
export function chargesInRange(subs, start, end, today) {
  const items = [];
  for (const s of subs) {
    const p = phase(s, today);
    for (const date of chargesBetween(s, start, end)) {
      items.push({ sub: s, date, days: daysBetween(today, date), amount: s.amount, kind: p === 'trial' ? 'trial' : 'renewal' });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount || a.sub.name.localeCompare(b.sub.name));
}

/** Payments due from today through today + days. */
export function upcoming(subs, today, days = 30) {
  return chargesInRange(subs, today, addDays(today, days), today);
}

/** Sums upcoming() into what's due and what trials would add. */
export function dueSummary(items) {
  const due = items.filter(i => i.kind === 'renewal');
  const trial = items.filter(i => i.kind === 'trial');
  return {
    amount: due.reduce((n, i) => n + i.amount, 0), count: due.length,
    trialAmount: trial.reduce((n, i) => n + i.amount, 0), trialCount: trial.length,
  };
}

// ---------- Free trials ----------

/** 'urgent' with a day or less to go, 'soon' within three days, else 'upcoming'. */
export function trialLevel(daysLeft) {
  return daysLeft <= 1 ? 'urgent' : daysLeft <= 3 ? 'soon' : 'upcoming';
}

/**
 * Free trials that end within `windowDays` (today included), soonest first.
 * These are the "cancel before the trial ends" alerts.
 */
export function trialAlerts(subs, today, windowDays = 7) {
  return subs
    .filter(s => phase(s, today) === 'trial')
    .map(s => ({ sub: s, daysLeft: daysBetween(today, s.trialEnd) }))
    .filter(a => a.daysLeft <= windowDays)
    .map(a => ({ ...a, level: trialLevel(a.daysLeft) }))
    .sort((a, b) => a.daysLeft - b.daysLeft || a.sub.name.localeCompare(b.sub.name));
}

/** Trials whose end date has passed without a decision, most recent first. */
export function endedTrials(subs, today) {
  return subs
    .filter(s => phase(s, today) === 'trial-ended')
    .map(s => ({ sub: s, daysAgo: daysBetween(s.trialEnd, today) }))
    .sort((a, b) => a.daysAgo - b.daysAgo);
}
