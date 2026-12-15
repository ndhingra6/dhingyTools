// Shared singletons, so views and dialogs don't import app.js (no cycles).
import { createStore } from './store.js';
import { todayISO } from './dates.js';

export const store = createStore();

/** Today's date as 'YYYY-MM-DD' in local time. */
export const today = () => todayISO();

/** Navigates within the app (hash routes like #/timeline). */
export function go(path) {
  const next = `#${path}`;
  if (location.hash === next) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

/** Asks app.js to redraw the current view. */
export const rerender = () => document.dispatchEvent(new Event('et-render'));
