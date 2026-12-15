// Shared singletons, so views and dialogs don't import app.js (no cycles).
import { createStore } from './store.js';

export const store = createStore();

/** Today's date as 'YYYY-MM-DD' in local time. */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Navigates within the app (hash routes like #/p/<id>). */
export function go(path) {
  const next = `#${path}`;
  if (location.hash === next) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

/** Asks app.js to redraw the current view. */
export const rerender = () => document.dispatchEvent(new Event('pp-render'));

