// Shared singletons, so views and dialogs don't import app.js (no cycles).
import { createStore } from './store.js';
import { todayISO, weekStartOf, isISO } from './dates.js';

export const store = createStore();
export const today = todayISO;

/** The first day of the week holding today. */
export const thisWeek = () => weekStartOf(todayISO(), store.state.settings.weekStart);

// The week on screen, kept while the tab is open.
const WEEK_KEY = 'meal-planner:week';
let shown = null;
try { shown = sessionStorage.getItem(WEEK_KEY); } catch { /* blocked */ }
export function shownWeek() {
  const w = isISO(shown) ? weekStartOf(shown, store.state.settings.weekStart) : thisWeek();
  return w;
}
export function showWeek(start) {
  shown = start;
  try { sessionStorage.setItem(WEEK_KEY, start); } catch { /* blocked */ }
  rerender();
}

/** Navigates within the app (hash routes like #/list). */
export function go(path) {
  const next = `#${path}`;
  if (location.hash === next) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

/** Asks app.js to redraw the current view. */
export const rerender = () => document.dispatchEvent(new Event('mp-render'));

import { money as fmtMoney } from './money.js';
/** Money in the chosen currency. */
export const money = (n, opts) => fmtMoney(n, store.state.settings.currency, opts);
