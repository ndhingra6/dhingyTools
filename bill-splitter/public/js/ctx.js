// Shared singletons, so views and dialogs don't import app.js (no cycles).
import { createStore, todayISO } from './store.js';
import { money as fmtMoney } from './money.js';
import { ME } from './split.js';

export const store = createStore();
export { ME };

/** Today's date as 'YYYY-MM-DD' in local time. */
export const today = () => todayISO();

/** Money in the chosen currency (from cents). */
export const money = (cents, opts) => fmtMoney((cents || 0) / 100, store.state.settings.currency, opts);

/** A name for anyone in the ledger: "You" (or "you") for ME. */
export const nameOf = (id, me = 'You') => store.nameOf(id, { me });

/** Your name in messages to other people. */
export const myName = () => store.state.settings.myName || 'me';

/** Navigates within the app (hash routes like #/person/abc). */
export function go(path) {
  const next = `#${path}`;
  if (location.hash === next) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

/** Asks app.js to redraw the current view. */
export const rerender = () => document.dispatchEvent(new Event('bs-render'));

/** Copies text; resolves true when it worked. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}
