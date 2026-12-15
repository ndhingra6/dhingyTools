// The link with Subscription Tracker. Both apps live on the same site, so
// Budget Sleuth can read the subscription list Subscription Tracker saves in
// this browser. Its billing maths is imported straight from that app, so a
// subscription's charge dates and amounts are worked out the same way in both.
import { normalizeState as normalizeSubsState } from '../../../subscription-tracker/public/js/store.js';
import { chargesInRange, phase, isPaying, monthlyCharged } from '../../../subscription-tracker/public/js/billing.js';
import { addDays } from './dates.js';

export const SUBS_KEY = 'subscription-tracker:v1';
/** Where Subscription Tracker is, from this app's page (budget-sleuth/public/). */
export const SUBS_URL = '../../subscription-tracker/public/';

/** The subscriptions saved by Subscription Tracker in this browser, or null if there are none. */
export function readSubscriptions(storage = globalThis.localStorage, today) {
  try {
    const text = storage?.getItem(SUBS_KEY);
    if (!text) return null;
    const state = normalizeSubsState(JSON.parse(text), today);
    return state.subs;
  } catch { return null; }
}

/** What the subscriptions charge a month now, and how many are charging. */
export function subsMonthly(subs, today) {
  const paying = subs.filter(s => isPaying(phase(s, today)));
  return { count: paying.length, monthly: Math.round(paying.reduce((a, s) => a + monthlyCharged(s), 0) * 100) / 100 };
}

/**
 * Transactions for every charge since the link began (or since each
 * subscription's last one was added) up to today, and the new `posted`
 * map. Free-trial charges that haven't happened yet are left out.
 */
export function subscriptionCharges(subs, link, today) {
  const posted = { ...link.posted };
  const txns = [];
  if (!link.on || !link.since) return { txns, posted };
  for (const s of subs) {
    const from = posted[s.id] ? addDays(posted[s.id], 1) : link.since;
    if (from > today) continue;
    const items = chargesInRange([s], from, today, today).filter(c => c.kind === 'renewal' && c.amount > 0);
    for (const c of items) {
      txns.push({ date: c.date, amount: c.amount, kind: 'expense', categoryId: link.categoryId, note: s.name, subId: s.id });
    }
    if (items.length) posted[s.id] = items.at(-1).date;
  }
  return { txns, posted };
}

/** Charges still to come from tomorrow to `end`, shaped like upcoming recurring items. */
export function upcomingSubscriptionCharges(subs, link, today, end) {
  if (!link.on) return [];
  return chargesInRange(subs, addDays(today, 1), end, today)
    .filter(c => c.kind === 'renewal' && c.amount > 0)
    .map(c => ({ item: { name: c.sub.name, subscription: true }, date: c.date, amount: c.amount, kind: 'expense', categoryId: link.categoryId }));
}
