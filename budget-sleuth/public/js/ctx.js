// Shared singletons, so views and dialogs don't import app.js (no cycles).
import { createStore } from './store.js';
import { todayISO } from './dates.js';
import { money as fmtMoney } from './money.js';
import { monthSummary, dueDate } from './budget.js';
import { readSubscriptions, subscriptionCharges, upcomingSubscriptionCharges } from './subs.js';

export const store = createStore();

/** Today's date as 'YYYY-MM-DD'; the one place "now" comes from. */
export const today = () => todayISO(new Date());

/** Money in the chosen currency. */
export const money = (n, opts) => fmtMoney(n, store.state.settings.currency, opts);

/** Navigates within the app (hash routes like #/transactions?m=2026-12). */
export function go(path) {
  const next = `#${path}`;
  if (location.hash === next) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

/** Asks app.js to redraw the current view (for view-only state changes). */
export const rerender = () => document.dispatchEvent(new Event('bs-render'));

/** Subscription Tracker's list in this browser (null when there's none). */
export const subscriptions = () => readSubscriptions(globalThis.localStorage, today());

/** The month summary, with linked subscriptions' charges still to come set aside. */
export function summary(ym, t = today()) {
  const subs = store.state.subLink.on ? subscriptions() || [] : [];
  const extraUpcoming = upcomingSubscriptionCharges(subs, store.state.subLink, t, dueDate({ day: 31 }, ym));
  return monthSummary(store.state, ym, t, { extraUpcoming });
}

/** Adds subscription charges whose day has come. Returns how many were added. */
export function syncSubscriptions(t = today()) {
  if (!store.state.subLink.on) return 0;
  const subs = subscriptions();
  if (!subs) return 0;
  return store.addSubCharges(subscriptionCharges(subs, store.state.subLink, t), t).length;
}
