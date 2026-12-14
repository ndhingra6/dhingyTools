// Shared singletons, so views and dialogs don't import app.js (no cycles).
import { createStore } from './store.js';

export const store = createStore();

/** Navigates within the app (hash routes like #/person/<id>). */
export function go(path) {
  const next = `#${path}`;
  if (location.hash === next) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

/** Asks app.js to redraw the current view (for view-only state changes). */
export const rerender = () => document.dispatchEvent(new Event('gp-render'));

/** The current moment; one place to override when testing. */
export const now = () => new Date();
