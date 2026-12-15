// Keeps the subscribed calendar link up to date: a few seconds after any
// change (and once a day, so late tasks move to today) the calendar file is
// written to the gist again. Status changes fire 'hm-sync' on document.
import { store } from './ctx.js';
import { buildICS } from './ics.js';
import { loadSync, saveSync, publish } from './sync.js';
import { todayISO } from './schedule.js';

export const syncStatus = { state: 'idle', message: '' };
let timer = 0;
let busy = false;
let again = false;

function setStatus(state, message = '') {
  syncStatus.state = state;
  syncStatus.message = message;
  document.dispatchEvent(new Event('hm-sync'));
}

/** Writes the calendar file now. Resolves with the sync record, or throws with a readable message. */
export async function syncNow() {
  clearTimeout(timer);
  timer = 0;
  const s = loadSync();
  if (!s) return null;
  if (busy) { again = true; return s; }
  busy = true;
  setStatus('saving');
  try {
    const next = await publish(s, buildICS(store.state));
    saveSync(next);
    setStatus('ok');
    return next;
  } catch (e) {
    saveSync({ ...s, error: e.message });
    setStatus('error', e.message);
    throw e;
  } finally {
    busy = false;
    if (again) { again = false; schedule(); }
  }
}

export function schedule(ms = 3000) {
  if (!loadSync()) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch(() => {}), ms);
}

export function startAutoSync() {
  store.subscribe(() => schedule());
  // Don't lose a change made just before the tab closes.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) syncNow().catch(() => {}); });
  const s = loadSync();
  if (s && (!s.lastSync || todayISO(new Date(s.lastSync)) !== todayISO())) schedule(800);
}
