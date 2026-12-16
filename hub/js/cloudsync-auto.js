// Runs sync in the background on every page (loaded by install.js only when
// sync is turned on). When a page opens or comes back to the screen, newer
// data from another device is pulled in, if nothing here changed meanwhile,
// and the page reloads to show it. Changes made here are pushed a few seconds
// after they're saved and when the page is hidden. Status changes fire
// 'dt-sync' on document.
import { loadConfig, syncOnce, hasLocalChanges, fingerprint } from './cloudsync.js';
import { snapshot } from './backup.js';

const EVERY = 15e3;          // look for changes here this often while visible
const RECHECK = 60e3;        // after being hidden this long, look for changes elsewhere
let busy = null;
let hiddenAt = 0;
let openFp = '';             // this page's data when it opened or was last synced

const changed = () => document.dispatchEvent(new Event('dt-sync'));

export function run(mode = 'auto') {
  if (busy) return busy;
  if (!loadConfig()) return Promise.resolve({ action: 'off' });
  busy = (async () => {
    try {
      const r = await syncOnce(localStorage, {
        mode,
        // Replace data here only if this page hasn't saved anything since it opened.
        canPull: () => fingerprint(snapshot(localStorage)) === openFp,
      });
      openFp = fingerprint(snapshot(localStorage));
      if (r.action === 'pulled') location.reload();
      return r;
    } finally {
      busy = null;
      changed();
    }
  })();
  return busy;
}

function pushIfChanged() {
  if (!busy && !loadConfig()?.conflict && hasLocalChanges()) run().catch(() => {});
}

let started = false;
/** Starts background sync on this page (once) and returns the first sync's result. */
export function start() {
  if (started) return run();
  started = true;
  openFp = fingerprint(snapshot(localStorage));
  const first = run();
  first.catch(() => {});
  setInterval(() => { if (document.visibilityState === 'visible') pushIfChanged(); }, EVERY);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); pushIfChanged(); }
    else if (hiddenAt && Date.now() - hiddenAt > RECHECK) { hiddenAt = 0; run().catch(() => {}); }
  });
  window.addEventListener('online', () => run().catch(() => {}));
  return first;
}
