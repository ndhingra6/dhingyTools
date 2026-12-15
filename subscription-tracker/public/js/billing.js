// Billing maths: cycles, charge dates, monthly and yearly costs, totals,
// upcoming payments, free-trial alerts, price changes, shared plans and card
// expiry. Pure functions on plain data, so they are unit-tested.
//
// A subscription repeats from its anchor date (a known payment date) every
// `every` days, weeks, months or years. Charge dates are always counted from
// the anchor, so a plan that renews on the 31st lands on Feb 28 and is back on
// Mar 31 the month after, the way card billing works.
import { addDays, addMonths, daysBetween, parse, toISO, daysInMonth } from './dates.js';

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

/**
 * Your part of one payment: the whole price, or your share of a shared plan
 * (a fixed amount, or the price split equally).
 */
export function myShare(s, price = s.amount) {
  if (!s.share) return price;
  return s.share.mine != null ? s.share.mine : price / s.share.people;
}
/** What you pay a year and a month: your share, for shared plans. */
export const yearlyCost = s => myShare(s) * chargesPerYear(s.every, s.unit);
export const monthlyCost = s => yearlyCost(s) / 12;
/** The whole plan's price a year, whoever pays it. */
export const fullYearlyCost = s => s.amount * chargesPerYear(s.every, s.unit);
/**
 * What actually leaves your account per payment: the whole bill when you pay
 * it (and others pay you back), else your share.
 */
export const chargedEach = (s, price = s.amount) => (s.share && !s.share.iPay ? myShare(s, price) : price);
export const monthlyCharged = s => (chargedEach(s) * chargesPerYear(s.every, s.unit)) / 12;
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
  const t = {
    monthly: 0, yearly: 0, paying: 0, trials: 0, trialMonthly: 0, trialYearly: 0, paused: 0, cancelled: 0, savedYearly: 0,
    shared: 0, sharedSavedMonthly: 0, owedMonthly: 0, byCategory: [],
  };
  const cats = new Map();
  for (const s of subs) {
    const p = phase(s, today);
    if (isPaying(p)) {
      t.paying++;
      t.monthly += monthlyCost(s);
      t.yearly += yearlyCost(s);
      if (s.share) {
        const others = fullYearlyCost(s) / 12 - monthlyCost(s);
        t.shared++;
        t.sharedSavedMonthly += others;
        if (s.share.iPay) t.owedMonthly += others;
      }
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
      const price = priceOn(s, date);
      items.push({ sub: s, date, days: daysBetween(today, date), amount: chargedEach(s, price), price, kind: p === 'trial' ? 'trial' : 'renewal' });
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

// ---------- Prices over time ----------

/**
 * The price on a date. priceChanges are { date, from, to }, oldest first:
 * before a change's date the price was `from`.
 */
export function priceOn(s, date) {
  for (const c of s.priceChanges || []) if (date < c.date) return c.from;
  return s.amount;
}

/**
 * How the price moved over the last `months`: from the price before the
 * first change in that window to today's. null when it hasn't changed.
 */
export function priceTrend(s, today, months = 12) {
  const since = addMonths(today, -months);
  const recent = (s.priceChanges || []).filter(c => c.date > since && c.date <= today);
  if (!recent.length) return null;
  const from = recent[0].from;
  const to = s.amount;
  if (from === to) return null;
  const perYear = chargesPerYear(s.every, s.unit);
  return {
    since: recent[0].date, from, to, up: to > from,
    pct: from ? (to - from) / from : 1,
    yearlyExtra: (myShare(s, to) - myShare(s, from)) * perYear,
  };
}

/** Plans you pay for (or are trying) whose price went up lately, biggest yearly hit first. */
export function priceRises(subs, today, months = 12) {
  return subs
    .filter(s => isLive(s, today))
    .map(s => ({ sub: s, trend: priceTrend(s, today, months) }))
    .filter(r => r.trend?.up)
    .sort((a, b) => b.trend.yearlyExtra - a.trend.yearlyExtra || b.trend.pct - a.trend.pct);
}

// ---------- Payment methods ----------

/** Charging now or about to: paying, or in a free trial. */
export function isLive(s, today) {
  const p = phase(s, today);
  return isPaying(p) || p === 'trial';
}

/** The last day a card works: the end of its expiry month ('YYYY-MM'). */
export function cardEnd(m) {
  if (!m?.expires) return null;
  const [y, mo] = m.expires.split('-').map(Number);
  return toISO(y, mo, daysInMonth(y, mo));
}

/** 'expired', 'expiring' (within windowDays), 'ok', or null when it has no expiry. */
export function cardState(m, today, windowDays = 60) {
  const end = cardEnd(m);
  if (!end) return null;
  const left = daysBetween(today, end);
  return left < 0 ? 'expired' : left <= windowDays ? 'expiring' : 'ok';
}

/** The live subscriptions charged to each payment method, and those with none set. */
export function byMethod(methods, subs, today) {
  const make = method => ({ method, subs: [], monthly: 0 });
  const rows = methods.map(make);
  const none = make(null);
  const index = new Map(rows.map(r => [r.method.id, r]));
  for (const s of subs) {
    if (!isLive(s, today)) continue;
    const r = index.get(s.methodId) || none;
    r.subs.push(s);
    r.monthly += monthlyCharged(s);
  }
  return { rows, none };
}

/**
 * Cards that have expired or expire within windowDays and still have live
 * subscriptions on them, soonest first.
 */
export function cardAlerts(methods, subs, today, windowDays = 60) {
  const out = [];
  for (const m of methods) {
    const end = cardEnd(m);
    if (!end) continue;
    const daysLeft = daysBetween(today, end);
    if (daysLeft > windowDays) continue;
    const live = subs.filter(s => s.methodId === m.id && isLive(s, today));
    if (!live.length) continue;
    out.push({ method: m, end, daysLeft, expired: daysLeft < 0, subs: live, monthly: live.reduce((n, s) => n + monthlyCharged(s), 0) });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}
