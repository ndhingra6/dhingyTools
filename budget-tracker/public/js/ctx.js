// Shared singletons, so views and dialogs don't import app.js (no cycles).
import { createStore } from './store.js';
import { todayISO } from './dates.js';
import { money as fmtMoney } from './money.js';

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
export const rerender = () => document.dispatchEvent(new Event('bt-render'));
