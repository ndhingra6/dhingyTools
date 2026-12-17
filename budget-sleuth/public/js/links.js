// Money from the other tools. They all live on the same site, so Budget
// Sleuth can read what Vehicle Log, Home Maintenance Calendar, Gift Planner
// and Marketplace Pricer save in this browser, using each tool's own code to
// read it. When a link is on, each cost (or sale) there becomes a
// transaction here, tagged with where it came from (linkSrc, linkId). Later
// changes there (a new fill-up, a corrected price, a deleted entry) are
// picked up the next time Budget Sleuth looks. Nothing is ever written back
// to the other tools.
import { normalizeState as normalizeVehicles } from '../../../vehicle-log/public/js/store.js';
import { normalizeState as normalizeHome, costLog } from '../../../home-maintenance/public/js/store.js';
import { projectCostLog } from '../../../home-maintenance/public/js/projects.js';
import { proCostLog } from '../../../home-maintenance/public/js/pros.js';
import { normalizeState as normalizeGifts, PAID } from '../../../gift-planner/public/js/store.js';
import { myCost } from '../../../gift-planner/public/js/spending.js';
import { giftDate } from '../../../gift-planner/public/js/history.js';
import { region } from '../../../gift-planner/public/js/shop.js';
import { normalizeState as normalizeMarket } from '../../../marketplace-pricer/public/js/store.js';
import { normalizeState as normalizeSplits } from '../../../bill-splitter/public/js/store.js';
import { ME, computeShares } from '../../../bill-splitter/public/js/split.js';

const r2 = n => Math.round(n * 100) / 100;

/**
 * The tools that can feed this budget. items(state, today) lists what each
 * one would add: { id, date, amount, kind, note }, id unique within the tool.
 */
export const SOURCES = [
  {
    id: 'vehicle-log', name: 'Vehicle Log', key: 'vehicle-log:v1', url: '../../vehicle-log/public/',
    normalize: normalizeVehicles, kind: 'expense', defaultCategory: 'transport', icon: 'car',
    what: 'fill-ups, services and mods', unit: ['cost', 'costs'],
    blurb: 'Fuel, service and mod or part costs for every car are added as spending on the day you logged them. 3D-printed parts are left out, since the filament was already spending.',
    count: s => s.vehicles.length,
    items(s) {
      const cars = new Map(s.vehicles.map(v => [v.id, v]));
      const names = new Map(s.vehicles.flatMap(v => v.reminders.map(r => [r.id, r.name])));
      return s.entries.filter(e => (e.kind === 'fuel' || e.kind === 'service') && e.cost > 0).map(e => {
        const car = cars.get(e.vehicleId)?.name || 'Car';
        const what = e.kind === 'fuel'
          ? `Fuel${e.station ? ` at ${e.station}` : ''}`
          : e.title || e.reminderIds.map(id => names.get(id)).filter(Boolean).join(', ') || 'Service';
        return { id: e.id, date: e.date, amount: e.cost, kind: 'expense', note: `${car}: ${what}` };
      }).concat(s.vehicles.flatMap(v => (v.mods || []).filter(m => m.cost > 0 && m.kind !== 'printed')
        .map(m => ({ id: m.id, date: m.date, amount: m.cost, kind: 'expense', note: `${v.name}: ${m.name}` }))));
    },
  },
  {
    id: 'home-maint', name: 'Home Maintenance Calendar', key: 'home-maint:v1', url: '../../home-maintenance/public/',
    normalize: normalizeHome, kind: 'expense', defaultCategory: 'rent', icon: 'home',
    what: 'job costs', unit: ['cost', 'costs'],
    blurb: 'What you paid for each home job (the cost you add when you tick it off), parts bought and costs for one-off projects, and what pros charged for jobs not tied to a task or project, are added as spending on the day you paid.',
    count: s => s.tasks.length,
    items(s) {
      const out = [];
      for (const { task, date, cost } of costLog(s)) {
        if (!(cost > 0)) continue;
        // History entries have no id of their own: the task, the day and which one that day.
        let n = 0;
        while (out.some(x => x.id === `${task.id}:${date}:${n}`)) n++;
        out.push({ id: `${task.id}:${date}:${n}`, date, amount: cost, kind: 'expense', note: task.title });
      }
      for (const c of projectCostLog(s)) out.push({ id: c.id, date: c.date, amount: c.amount, kind: 'expense', note: c.note });
      // Pros' jobs linked to a task or project are already counted there.
      for (const c of proCostLog(s)) if (c.cost > 0) out.push({ id: c.id, date: c.date, amount: c.cost, kind: 'expense', note: `${c.pro.name}: ${c.what}` });
      return out;
    },
  },
  {
    id: 'gift-planner', name: 'Gift Planner', key: 'gift-planner:v1', url: '../../gift-planner/public/',
    normalize: normalizeGifts, kind: 'expense', defaultCategory: 'gifts', icon: 'gift',
    what: 'gifts bought', unit: ['gift', 'gifts'],
    blurb: 'Each gift you mark ordered or bought (with a price) is added as spending: your share only, if others chipped in.',
    count: s => s.people.length,
    currency: s => region(s.settings.region).currency,
    items(s, today) {
      const people = new Map(s.people.map(p => [p.id, p.name]));
      return s.gifts.filter(g => PAID.has(g.status) && myCost(g) > 0).map(g => {
        // A gift for a coming occasion is counted from when it was last changed (bought), not the occasion.
        let date = giftDate(s, g);
        if (date > today) date = (g.updatedAt || g.createdAt || today).slice(0, 10);
        if (date > today) date = today;
        return { id: g.id, date, amount: myCost(g), kind: 'expense', note: `${g.title}${people.get(g.personId) ? ` for ${people.get(g.personId)}` : ''}` };
      });
    },
  },
  {
    id: 'mkt-pricer', name: 'Marketplace Pricer', key: 'mkt-pricer:v1', url: '../../marketplace-pricer/public/',
    normalize: normalizeMarket, kind: 'income', defaultCategory: 'other-income', icon: 'tag',
    what: 'things sold', unit: ['sale', 'sales'],
    blurb: 'Each thing you mark sold is added as income on the day it sold, after any fees.',
    count: s => s.items.length,
    items(s) {
      return s.items.filter(i => i.status === 'sold' && i.soldDate && r2((i.soldPrice || 0) - (i.fees || 0)) > 0)
        .map(i => ({ id: i.id, date: i.soldDate, amount: r2(i.soldPrice - (i.fees || 0)), kind: 'income', note: `Sold: ${i.name}` }));
    },
  },
  {
    id: 'bill-splitter', name: 'Bill Splitter', key: 'bill-splitter:v1', url: '../../bill-splitter/public/',
    normalize: normalizeSplits, kind: 'expense', defaultCategory: 'eating-out', icon: 'users',
    what: 'your shares', unit: ['share', 'shares'],
    blurb: 'Your share of each split bill (whoever paid) and what you owe on IOUs is added as spending. Paybacks aren’t income and settling up isn’t spending, so they’re never added.',
    count: s => s.entries.length,
    items(s) {
      const names = new Map(s.people.map(p => [p.id, p.name]));
      const name = id => names.get(id) || 'a friend';
      const out = [];
      for (const e of s.entries) {
        if (e.type === 'expense') {
          // Only your part of the bill is yours to spend; what others owe for it isn't.
          const mine = computeShares(e).shares.get(ME) || 0;
          if (mine <= 0) continue;
          out.push({ id: e.id, date: e.date, amount: mine / 100, kind: 'expense', note: `${e.title || 'Split bill'}: your share (${e.payer === ME ? 'you paid' : `${name(e.payer)} paid`})` });
        } else if (e.type === 'iou' && e.direction === 'iOwe' && e.person && e.cents > 0) {
          out.push({ id: e.id, date: e.date, amount: e.cents / 100, kind: 'expense', note: `IOU to ${name(e.person)}${e.title ? `: ${e.title}` : ''}` });
        }
        // Payments (paying back or being paid back) are never spending or income.
      }
      return out;
    },
  },
];

export const sourceOf = id => SOURCES.find(s => s.id === id) || null;

/** A tool's saved data in this browser (cleaned by its own code), or null if it has none. */
export function readSource(src, storage = globalThis.localStorage) {
  try {
    const text = storage?.getItem(src.key);
    return text ? src.normalize(JSON.parse(text)) : null;
  } catch { return null; }
}

/** The currency a tool's amounts are in. */
export const sourceCurrency = (src, state) => (src.currency ? src.currency(state) : state.settings?.currency || 'USD');

/**
 * What a link would add now: the tool's items from link.since up to today,
 * minus the ones you deleted here.
 */
export function wanted(src, state, link, today) {
  if (!state || !link?.on) return [];
  const skip = new Set(link.skip);
  return src.items(state, today).filter(x => x.date >= link.since && x.date <= today && !skip.has(x.id));
}

/**
 * How to bring the budget's transactions from a tool in line with what the
 * tool has now: { add: [txn], update: [{ id, patch }], remove: [id] }.
 * A transaction you moved to another category keeps it.
 */
export function plan(src, txns, want, link) {
  const have = new Map(txns.filter(t => t.linkSrc === src.id).map(t => [t.linkId, t]));
  const add = [];
  const update = [];
  const seen = new Set();
  for (const w of want) {
    seen.add(w.id);
    const t = have.get(w.id);
    if (!t) {
      add.push({ date: w.date, amount: w.amount, kind: w.kind, categoryId: link.categoryId, note: w.note, linkSrc: src.id, linkId: w.id });
    } else if (t.date !== w.date || t.amount !== w.amount || t.note !== w.note || t.kind !== w.kind) {
      update.push({ id: t.id, patch: { date: w.date, amount: w.amount, note: w.note, kind: w.kind } });
    }
  }
  // Gone from the tool (deleted, or no longer bought or sold): take it off here too.
  const remove = [...have.values()].filter(t => !seen.has(t.linkId)).map(t => t.id);
  return { add, update, remove };
}

/** "This month", "This year" or "Everything" for a link's start date. */
export const SINCE_CHOICES = [
  { id: 'month', label: 'This month', date: today => `${today.slice(0, 7)}-01` },
  { id: 'year', label: 'This year', date: today => `${today.slice(0, 4)}-01-01` },
  { id: 'all', label: 'Everything', date: () => '2000-01-01' },
];
export function sinceChoice(since, today) {
  return SINCE_CHOICES.find(c => c.date(today) === since)?.id || (since <= '2000-01-01' ? 'all' : 'month');
}

const PAY_APP = /venmo|zelle|cash ?app|paypal|apple ?cash/i;
const days = (a, b) => (Date.parse(a) - Date.parse(b)) / 86400000;
const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Does a statement description name this friend (full name, or a first name of 3+ letters)? */
function names(desc, name) {
  const full = name.trim();
  const first = full.split(/\s+/)[0];
  const words = [full, first.length >= 3 ? first : ''].filter(Boolean);
  return words.some(w => new RegExp(`(^|[^a-z])${esc(w)}($|[^a-z])`, 'i').test(desc));
}

/**
 * For a statement line, whether Bill Splitter already explains it, so the
 * import can leave it unticked:
 *   { type: 'payback', who }  money a friend paid you back: not income
 *   { type: 'settle', who }   you paying a friend back: your share already counts
 *   { type: 'bill', share }   a bill you paid and split: your share already counts
 *   { type: 'lent', who }     something you bought for a friend who owes you (an IOU)
 * or null. Only lines whose amount matches a payment, IOU or bill there count. `data` is Bill Splitter's saved state; `link` is its link here.
 */
export function splitterMatch(line, data, link) {
  if (!data || !link?.on) return null;
  const cents = Math.round(line.amount * 100);
  const people = new Map(data.people.map(p => [p.id, p.name]));
  const skip = new Set(link.skip);
  const friend = data.people.find(p => names(line.desc, p.name));
  const viaApp = PAY_APP.test(line.desc);
  for (const e of data.entries) {
    // A payment recorded in Bill Splitter: same amount, posted up to a week later,
    // through a payment app or naming the friend (so a paycheck of the same amount isn't).
    if (e.type === 'payment' && e.cents === cents && e.from !== e.to && (viaApp || friend)) {
      const d = days(line.date, e.date);
      if (d < -2 || d > 7) continue;
      if (line.kind === 'income' && e.to === ME) return { type: 'payback', who: people.get(e.from) || null };
      if (line.kind === 'expense' && e.from === ME) return { type: 'settle', who: people.get(e.to) || null };
    }
    // An IOU: a payback of it, paying it off, or what you bought for a friend on your card.
    if (e.type === 'iou' && e.person && e.cents === cents) {
      const d = days(line.date, e.date);
      const who = people.get(e.person) || null;
      if (line.kind === 'income' && e.direction === 'owesMe' && (viaApp || friend) && d >= -2 && d <= 60) return { type: 'payback', who };
      if (line.kind === 'expense' && e.direction === 'iOwe' && (viaApp || friend) && d >= -2 && d <= 60) return { type: 'settle', who };
      if (line.kind === 'expense' && e.direction === 'owesMe' && d >= -1 && d <= 5) return { type: 'lent', who };
    }
    // The whole bill on your card, for a bill you paid and split (and that counts here).
    if (e.type === 'expense' && e.payer === ME && line.kind === 'expense' && e.date >= link.since && !skip.has(e.id)) {
      const { shares, total } = computeShares(e);
      const d = days(line.date, e.date);
      if (total === cents && d >= -1 && d <= 5 && (shares.get(ME) || 0) < total) return { type: 'bill', share: (shares.get(ME) || 0) / 100 };
    }
  }
  return null;
}
