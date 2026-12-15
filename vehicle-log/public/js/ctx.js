// Shared singletons, so views and dialogs don't import app.js (no cycles).
import { createStore } from './store.js';
import { money as fmtMoney } from './money.js';
import { todayISO, currentOdometer, distPerDay, reminderStatus } from './calc.js';

export const store = createStore();

/** Today's date as 'YYYY-MM-DD' in local time. */
export const today = () => todayISO();

/** Money in the chosen currency. */
export const money = (n, opts) => fmtMoney(n, store.state.settings.currency, opts);

/** A vehicle's log, odometer, driving rate and each reminder's status. */
export function vehicleInfo(v) {
  const s = store.state.settings;
  const entries = store.entriesOf(v.id);
  const t = today();
  const odometer = currentOdometer(v, entries);
  const rate = distPerDay(v, entries, t);
  const ctx = { today: t, odometer, rate, soonDist: s.soonDist, soonDays: s.soonDays };
  const reminders = v.reminders.map(r => ({ vehicle: v, reminder: r, status: reminderStatus(r, entries, ctx) }));
  return { entries, odometer, rate, reminders };
}

/** Navigates within the app (hash routes like #/car/abc). */
export function go(path) {
  const next = `#${path}`;
  if (location.hash === next) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}

/** Asks app.js to redraw the current view. */
export const rerender = () => document.dispatchEvent(new Event('vl-render'));
