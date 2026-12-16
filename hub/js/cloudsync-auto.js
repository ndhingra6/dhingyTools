// Runs sync in the background on every page (loaded by install.js only when
// sync is turned on). When a page opens or comes back to the screen, newer
// data from another device is pulled in, if nothing here changed meanwhile,
// and the page reloads to show it. Every other open tab of the site reloads
// too, so none of them saves its old data back. Changes made here are pushed
// within about 15 seconds and when the page is hidden. When sync stops for
// something only the user can settle (both devices changed, or the
// passphrase is wrong), a small notice shows on every page. Status changes
// fire 'dt-sync' on document.
import { loadConfig, syncOnce, hasLocalChanges } from './cloudsync.js';

const EVERY = 15e3;          // look for changes here this often while visible
const RECHECK = 60e3;        // after being hidden this long, look for changes elsewhere
const ROOT = new URL('../../', import.meta.url);
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('dt-sync') : null;
let busy = null;
let hiddenAt = 0;

const changed = () => { document.dispatchEvent(new Event('dt-sync')); notice(); };

/** True when sync is stopped until the user picks a copy or fixes the passphrase. */
export const needsUser = cfg => !!cfg && (cfg.conflict || /passphrase/i.test(cfg.error));

export function run(mode = 'auto') {
  if (busy) return busy;
  if (!loadConfig()) return Promise.resolve({ action: 'off' });
  busy = (async () => {
    try {
      const r = await syncOnce(localStorage, { mode });
      if (r.action === 'pulled') {
        channel?.postMessage('pulled');
        location.reload();
      }
      return r;
    } finally {
      busy = null;
      changed();
    }
  })();
  return busy;
}

function pushIfChanged() {
  if (!busy && !needsUser(loadConfig()) && hasLocalChanges()) run().catch(() => {});
}

// --- The notice on every page ------------------------------------------------
export function notice() {
  const cfg = loadConfig();
  let box = document.getElementById('dt-sync-notice');
  if (!needsUser(cfg) || document.getElementById('bkdlg')?.open) { box?.remove(); return; }
  if (!box) {
    box = document.createElement('a');
    box.id = 'dt-sync-notice';
    box.setAttribute('role', 'status');
    const style = document.createElement('style');
    style.textContent = `#dt-sync-notice{position:fixed;right:calc(12px + env(safe-area-inset-right));bottom:calc(12px + env(safe-area-inset-bottom));z-index:91;max-width:min(340px,calc(100vw - 80px));padding:10px 14px;border-radius:12px;background:#8a5a12;color:#fff;font:500 .88rem/1.35 system-ui,sans-serif;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.25)}#dt-sync-notice:hover,#dt-sync-notice:focus-visible{background:#6f480e}@media print{#dt-sync-notice{display:none}}`;
    document.head.append(style);
    document.body.append(box);
  }
  box.href = new URL('#sync', ROOT).href;
  box.textContent = cfg.conflict
    ? 'Sync is paused: this device and another both changed. Tap to choose which to keep.'
    : 'Sync is paused: it needs your passphrase. Tap to enter it.';
}

let started = false;
/** Starts background sync on this page (once) and returns the first sync's result. */
export function start() {
  if (started) return run();
  started = true;
  const first = run();
  first.catch(() => {});
  if (document.body) notice(); else document.addEventListener('DOMContentLoaded', notice);
  // Another tab pulled newer data: reload, so this tab doesn't save its old copy back.
  channel?.addEventListener('message', e => { if (e.data === 'pulled') location.reload(); });
  // Another tab changed the sync settings (paused, resolved or turned off).
  window.addEventListener('storage', e => { if (e.key === 'dt-cloud-sync' || e.key === null) notice(); });
  setInterval(() => { if (document.visibilityState === 'visible') pushIfChanged(); }, EVERY);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); pushIfChanged(); }
    else if (hiddenAt && Date.now() - hiddenAt > RECHECK) { hiddenAt = 0; run().catch(() => {}); }
  });
  window.addEventListener('online', () => run().catch(() => {}));
  return first;
}
