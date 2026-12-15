// Shared singletons, so views and dialogs don't import app.js (no cycles).
import { createStore } from './store.js';
import { money as fmtMoney } from './money.js';
import { todayISO } from './dates.js';

export const store = createStore();

/** Today's date as 'YYYY-MM-DD' in local time. */
export const today = () => todayISO();

/** Money in the chosen currency. */
export const money = (n, opts) => fmtMoney(n, store.state.settings.currency, opts);

/** Navigates within the app (hash routes like #/trip/abc/costs). */
export function go(path) {
  const next = `#${path}`;
  if (location.hash === next) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

/** Asks app.js to redraw the current view. */
export const rerender = () => document.dispatchEvent(new Event('tp-render'));
