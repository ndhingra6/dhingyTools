// Keeps the combined calendar link up to date from every page (loaded by
// install.js only when the link is turned on). A few seconds after a page
// opens, every half minute while it's on screen, and when it's hidden, the
// calendar file is built again from this browser's data; it's only written to
// GitHub when its dates changed. Status changes fire 'dt-cal-link' on document.
import { loadLink, refresh } from './calendar-link.js';

const EVERY = 30e3;
let busy = null;

export function run(opts = {}) {
  if (busy) return busy;
  if (!loadLink()) return Promise.resolve({ action: 'off' });
  busy = refresh(localStorage, opts).finally(() => {
    busy = null;
    document.dispatchEvent(new Event('dt-cal-link'));
  });
  return busy;
}

// A token GitHub refused won't start working by itself: wait until it's fixed in the dialog.
const quiet = () => { if (/token/i.test(loadLink()?.error || '')) return; run().catch(() => {}); };

let started = false;
export function start() {
  if (started) return;
  started = true;
  // Wait a moment, so sync between devices can bring in newer data first.
  setTimeout(quiet, 4000);
  setInterval(() => { if (document.visibilityState === 'visible') quiet(); }, EVERY);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') quiet(); });
  window.addEventListener('online', quiet);
}
