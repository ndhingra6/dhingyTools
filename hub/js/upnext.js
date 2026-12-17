// "Coming up" on the home page: what needs doing soon in each tool. All the
// tools live on the same site, so the home page can read what each one has
// saved in this browser. Each tool's own code reads its data and works out
// what's due, so the dates here match what the tool itself shows. It only
// reads; nothing is changed in any tool. No DOM here, so it is unit-tested.
import { normalizeState as normalizeHome } from '../../home-maintenance/public/js/store.js';
import { normalizeState as normalizeCars } from '../../vehicle-log/public/js/store.js';
import { currentOdometer, distPerDay, reminderStatus } from '../../vehicle-log/public/js/calc.js';
import { normalizeState as normalizeSubs } from '../../subscription-tracker/public/js/store.js';
import { trialAlerts, endedTrials, upcoming as upcomingCharges, renewalNudges } from '../../subscription-tracker/public/js/billing.js';
import { normalizeState as normalizeGifts, deliveryAlerts, upcoming as upcomingOccasions } from '../../gift-planner/public/js/store.js';
import { normalizeState as normalizeMeals, SLOTS } from '../../meal-planner/public/js/store.js';
import { normalizeState as normalizeMarket } from '../../marketplace-pricer/public/js/store.js';
import { staleDrop } from '../../marketplace-pricer/public/js/pricing.js';
import { money } from '../../subscription-tracker/public/js/money.js';
import { normalizeState as normalizePantry, placeOf } from '../../pantry/public/js/store.js';
import { useSoon, useByLevel } from '../../pantry/public/js/stock.js';
import { normalizeState as normalizeExpiry, comingUp as expiryComingUp } from '../../expiry-tracker/public/js/store.js';
import { normalizeState as normalizeTrips } from '../../trip-planner/public/js/store.js';
import { tripItems } from './trips.js';

/** How far ahead "Coming up" looks, in days. */
export const WINDOW = 7;

const pad = n => String(n).padStart(2, '0');
export const todayISO = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const utc = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const addDays = (iso, n) => new Date(utc(iso) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
/** The Date for noon on a local day (for the tools whose code takes a Date). */
const noon = iso => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12);

/** 'late' before today, 'today', else 'soon'. */
const levelOf = (date, today) => (!date ? 'soon' : date < today ? 'late' : date === today ? 'today' : 'soon');

function read(storage, key, normalize) {
  try {
    const text = storage?.getItem(key);
    return text ? normalize(JSON.parse(text)) : null;
  } catch { return null; }
}

/**
 * Each tool: where it is (from the home page), and what's coming up in it.
 * items(data, today) returns [{ date, level?, title, detail? }].
 */
export const SOURCES = [
  {
    id: 'home-maint', name: 'Home Maintenance Calendar', key: 'home-maint:v1', url: 'home-maintenance/public/', normalize: normalizeHome,
    items(s, today) {
      const end = addDays(today, WINDOW);
      return s.tasks.filter(t => !t.paused && t.nextDue <= end)
        .map(t => ({ date: t.nextDue, title: t.title, detail: t.pro ? 'Usually a job for a pro' : '' }));
    },
  },
  {
    id: 'vehicle-log', name: 'Vehicle Log', key: 'vehicle-log:v1', url: 'vehicle-log/public/', normalize: normalizeCars,
    items(s, today) {
      const st = s.settings;
      const unit = st.distanceUnit === 'km' ? 'km' : 'mi';
      const end = addDays(today, WINDOW);
      const out = [];
      for (const v of s.vehicles.filter(x => !x.archived)) {
        const entries = s.entries.filter(e => e.vehicleId === v.id);
        const odometer = currentOdometer(v, entries);
        const ctx = { today, odometer, rate: distPerDay(v, entries, today), soonDist: st.soonDist, soonDays: st.soonDays };
        for (const r of v.reminders) {
          const x = reminderStatus(r, entries, ctx);
          const overdue = x.state === 'overdue';
          const close = x.state === 'soon' && ((x.dueOn && x.dueOn <= end) || (x.distLeft != null && x.distLeft <= st.soonDist));
          if (!overdue && !close) continue;
          let detail = '';
          if (x.distLeft != null && x.first === 'dist') {
            detail = x.distLeft <= 0 ? `${Math.round(-x.distLeft).toLocaleString()} ${unit} over` : `in ${Math.round(x.distLeft).toLocaleString()} ${unit}`;
          }
          const date = overdue && x.dueOn && x.dueOn > today ? today : x.dueOn;
          out.push({ date, level: overdue ? 'late' : levelOf(date, today), title: `${v.name}: ${r.name}`, detail });
        }
      }
      return out;
    },
  },
  {
    id: 'subscription-tracker', name: 'Subscription Tracker', key: 'subscription-tracker:v1', url: 'subscription-tracker/public/',
    normalize: raw => normalizeSubs(raw),
    items(s, today) {
      const cur = s.settings.currency;
      const out = [];
      for (const { sub } of endedTrials(s.subs, today)) {
        out.push({ date: sub.trialEnd || today, level: 'late', title: `Did you cancel ${sub.name}?`, detail: 'Its free trial has ended' });
      }
      for (const a of trialAlerts(s.subs, today, WINDOW)) {
        out.push({ date: a.sub.trialEnd, level: a.daysLeft <= 1 ? 'today' : 'soon', title: `${a.sub.name}: free trial ends`, detail: 'Cancel before then if you don’t want it' });
      }
      // Yearly plans get a "keep or cancel?" a few weeks ahead, in place of the plain renewal.
      const nudged = new Set();
      for (const n of renewalNudges(s.subs, today)) {
        nudged.add(n.sub.id);
        out.push({ date: n.date, title: `${n.sub.name}: keep or cancel?`, detail: `Renews yearly${n.amount > 0 ? ` for ${money(n.amount, cur)}` : ''}` });
      }
      for (const c of upcomingCharges(s.subs, today, WINDOW)) {
        if (c.kind !== 'renewal' || !(c.amount > 0) || nudged.has(c.sub.id)) continue;
        out.push({ date: c.date, title: `${c.sub.name} renews`, detail: money(c.amount, cur) });
      }
      return out;
    },
  },
  {
    id: 'gift-planner', name: 'Gift Planner', key: 'gift-planner:v1', url: 'gift-planner/public/', normalize: normalizeGifts,
    items(s, today) {
      const now = noon(today);
      const people = new Map(s.people.map(p => [p.id, p.name]));
      const out = [];
      for (const { gift: g, info } of deliveryAlerts(s, now)) {
        const who = people.get(g.personId);
        const what = `${g.title}${who ? ` for ${who}` : ''}`;
        const titles = {
          'order-late': `Order ${what}`, 'order-soon': `Order ${what}`,
          late: `${what} may arrive late`, tight: `${what} arrives on the day`, overdue: `${what} hasn’t arrived`,
        };
        const level = info.kind === 'order-late' || info.kind === 'late' || info.kind === 'overdue' ? 'late' : levelOf(info.date, today);
        if (level === 'soon' && info.date > addDays(today, WINDOW)) continue;
        out.push({ date: info.date, level, title: titles[info.kind] || what, detail: info.occasion ? `For ${info.occasion.name}` : '' });
      }
      for (const u of upcomingOccasions(s, { now, within: WINDOW })) {
        out.push(u.kind === 'birthday'
          ? { date: u.date, title: `${u.person.name}’s birthday`, detail: '' }
          : { date: u.date, title: u.occasion.name, detail: '' });
      }
      return out;
    },
  },
  {
    id: 'meal-planner', name: 'Meal Planner', key: 'meal-planner:v1', url: 'meal-planner/public/', normalize: normalizeMeals,
    items(s, today) {
      const recipes = new Map(s.recipes.map(r => [r.id, r.name]));
      const slotName = new Map(SLOTS.map(x => [x.id, x.name]));
      const meals = (s.plan[today] || []).filter(m => m.slot === 'dinner' || m.slot === 'lunch');
      return meals.map(m => ({
        date: today, level: 'today',
        title: `${m.slot === 'dinner' ? 'Tonight' : slotName.get(m.slot)}: ${m.recipeId ? recipes.get(m.recipeId) || 'Recipe' : m.note}`,
        detail: '',
      }));
    },
  },
  {
    id: 'pantry', name: 'Pantry & Freezer', key: 'pantry:v1', url: 'pantry/public/#/soon', normalize: normalizePantry,
    items(s, today) {
      return useSoon(s.items, today, s.settings.soonDays).map(it => {
        const expired = useByLevel(it, today) === 'expired';
        return {
          date: it.useBy, level: expired ? 'late' : levelOf(it.useBy, today),
          title: expired ? `${it.name} is past its use-by date` : `Use up ${it.name}`,
          detail: `In the ${placeOf(it.place).name.toLowerCase()}`,
        };
      });
    },
  },
  {
    id: 'mkt-pricer', name: 'Marketplace Pricer', key: 'mkt-pricer:v1', url: 'marketplace-pricer/public/', normalize: normalizeMarket,
    items(s, today) {
      const out = [];
      for (const i of s.items) {
        const drop = staleDrop(i, today, s.settings.staleDays);
        if (drop) out.push({ date: null, level: 'soon', title: `Drop ${i.name} to ${money(drop.to, s.settings.currency, { round: Number.isInteger(drop.to) })}?`, detail: `No price change in ${drop.days} days` });
      }
      return out;
    },
  },
  {
    id: 'expiry-tracker', name: 'Document & ID Expiry Tracker', key: 'expiry-tracker:v1', url: 'expiry-tracker/public/', normalize: normalizeExpiry,
    items: (s, today) => expiryComingUp(s, today, WINDOW),
  },
  {
    id: 'trip-planner', name: 'Trip Planner', key: 'trip-planner:v1', url: 'trip-planner/public/', normalize: normalizeTrips,
    // Reads the Expiry Tracker too, to check the travellers' passports and IDs.
    items: (s, today, storage) => tripItems(s, read(storage, 'expiry-tracker:v1', normalizeExpiry), today, WINDOW),
  },
];

const RANK = { late: 0, today: 1, soon: 2 };

/**
 * Everything coming up across the tools, most urgent first:
 * [{ source, date, level, title, detail }]. A tool that can't be read is skipped.
 */
export function comingUp(storage = globalThis.localStorage, today = todayISO()) {
  const out = [];
  for (const src of SOURCES) {
    const data = read(storage, src.key, src.normalize);
    if (!data) continue;
    let items = [];
    try { items = src.items(data, today, storage); } catch { items = []; }
    for (const x of items) out.push({ source: src, level: x.level || levelOf(x.date, today), ...x });
  }
  return out.sort((a, b) => RANK[a.level] - RANK[b.level] || (a.date || '9999').localeCompare(b.date || '9999') || a.title.localeCompare(b.title));
}

/** Late and today counts for each tool's tile: { [toolName]: { late, today } }. */
export function badges(items) {
  const out = {};
  for (const x of items) {
    if (x.level === 'soon') continue;
    const b = (out[x.source.name] ||= { late: 0, today: 0 });
    b[x.level]++;
  }
  return out;
}

/** "Late", "Today", "Tomorrow", "Sat, Dec 19". */
export function whenText(item, today) {
  if (item.level === 'late') {
    const d = item.date ? daysBetween(item.date, today) : 0;
    return d > 0 ? `${d} day${d === 1 ? '' : 's'} late` : 'Due now';
  }
  if (item.level === 'today' || item.date === today) return 'Today';
  if (item.date === addDays(today, 1)) return 'Tomorrow';
  if (!item.date) return 'Anytime';
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(utc(item.date));
}
