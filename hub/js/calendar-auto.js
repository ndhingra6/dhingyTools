// Keeps the combined calendar link up to date from every page (loaded by
// install.js only when the link is turned on). A few seconds after a page
// opens, every half minute while it's on screen, and when it's hidden, the
// calendar file is built again from this browser's data; it's only written to
// GitHub when its dates changed. Before a write, sync between devices (when
// it's on) runs first, so a device with old data doesn't write over newer
// dates: if sync pulls newer data the page reloads, and if it's paused or
// can't finish, nothing is written until it can. Status changes fire
// 'dt-cal-link' on document.
import { loadLink, refresh } from './calendar-link.js';

const EVERY = 30e3;
let busy = null;

/** True when this device's data is the newest it can know of (sync is off, or it just synced with nothing pulled). */
async function ready() {
  let on = false;
  try { on = !!localStorage.getItem('dt-cloud-sync'); } catch { /* storage blocked */ }
  if (!on) return true;
  try {
    const m = await import('./cloudsync-auto.js');
    const cfg = () => JSON.parse(localStorage.getItem('dt-cloud-sync') || 'null');
    if (m.needsUser(cfg())) return false; // paused until the user picks a copy: no need to ask GitHub again
    const r = await m.run();
    return r?.action !== 'pulled' && r?.action !== 'conflict' && !m.needsUser(cfg());
  } catch { return false; }
}

export function run(opts = {}) {
  if (busy) return busy;
  if (!loadLink()) return Promise.resolve({ action: 'off' });
  busy = refresh(localStorage, { ready, ...opts }).finally(() => {
    busy = null;
    document.dispatchEvent(new Event('dt-cal-link'));
  });
  return busy;
}

// A token GitHub refused won't start working by itself: wait until it's fixed in the dialog.
const quiet = () => { if (loadLink()?.stop) return; run().catch(() => {}); };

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
