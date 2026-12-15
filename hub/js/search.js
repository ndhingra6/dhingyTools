// Search across the tools from the home page. Each tool's saved data is
// read with its own code and turned into a few searchable records (people,
// recipes, cars, subscriptions ...), each with a link to the right page of
// its tool. Only reads; nothing is changed. No DOM here, so it is tested.
import { normalizeState as normalizeGifts } from '../../gift-planner/public/js/store.js';
import { normalizeState as normalizeSubs } from '../../subscription-tracker/public/js/store.js';
import { normalizeState as normalizeBudget } from '../../budget-sleuth/public/js/store.js';
import { normalizeState as normalizePrints } from '../../3dp-cost-calculator/public/js/store.js';
import { normalizeState as normalizeMarket } from '../../marketplace-pricer/public/js/store.js';
import { normalizeState as normalizeMeals } from '../../meal-planner/public/js/store.js';
import { normalizeState as normalizePantry, placeOf } from '../../pantry/public/js/store.js';
import { qtyText } from '../../pantry/public/js/stock.js';
import { normalizeState as normalizeHome } from '../../home-maintenance/public/js/store.js';
import { normalizeState as normalizeCars } from '../../vehicle-log/public/js/store.js';
import { normalizeState as normalizeExpiry, nameOf as expiryName } from '../../expiry-tracker/public/js/store.js';
import { normalizeState as normalizeLedger } from '../../bill-splitter/public/js/store.js';

const join = (...xs) => xs.flat().filter(Boolean).join(' · ');
const enc = encodeURIComponent;

/**
 * Each tool: its storage key, how to clean what's saved, and its records:
 * { title, detail, url, text } (text: extra words to match, not shown).
 */
export const SOURCES = [
  {
    name: 'Friend Atlas', key: 'friend-atlas:friends:v1', url: 'friend-atlas/public/',
    normalize: raw => (Array.isArray(raw) ? raw : []),
    records: list => list.filter(f => f && typeof f.name === 'string').map(f => ({
      kind: 'Friend', title: f.name, detail: join(f.occupation, [f.city, f.state].filter(Boolean).join(', ')),
      text: join(f.university, f.notes, f.street, f.zip), url: '',
    })),
  },
  {
    name: 'Gift Planner', key: 'gift-planner:v1', url: 'gift-planner/public/', normalize: normalizeGifts,
    records: s => {
      const people = new Map(s.people.map(p => [p.id, p.name]));
      return [
        ...s.people.map(p => ({ kind: 'Person', title: p.name, detail: join(p.relationship, p.interests.slice(0, 4).join(', ')), text: join(p.interests, p.notes), url: `#/person/${enc(p.id)}` })),
        ...s.occasions.map(o => ({ kind: 'Occasion', title: o.name, detail: o.date, text: o.notes, url: `#/occasion/${enc(o.id)}` })),
        ...s.gifts.map(g => ({ kind: 'Gift', title: g.title, detail: join(people.get(g.personId) ? `for ${people.get(g.personId)}` : '', g.status), text: join(g.store, g.notes), url: g.personId ? `#/person/${enc(g.personId)}` : '#/gifts' })),
      ];
    },
  },
  {
    name: 'Subscription Tracker', key: 'subscription-tracker:v1', url: 'subscription-tracker/public/', normalize: raw => normalizeSubs(raw),
    records: s => [
      ...s.subs.map(x => ({ kind: 'Subscription', title: x.name, detail: join(x.status !== 'active' ? x.status : '', x.category), text: join(x.notes, x.url), url: '#/subscriptions' })),
      ...s.methods.map(m => ({ kind: 'Card or account', title: m.name, detail: m.type, text: '', url: '#/wallet' })),
    ],
  },
  {
    name: 'Budget Sleuth', key: 'budget-sleuth:v1', url: 'budget-sleuth/public/', normalize: raw => normalizeBudget(raw),
    records: s => [
      ...s.categories.filter(c => !c.archived).map(c => ({ kind: 'Budget', title: `${c.emoji} ${c.name}`, detail: c.budget != null ? `${c.budget} a month` : '', text: '', url: '#/budgets' })),
      ...s.recurring.map(r => ({ kind: 'Recurring', title: r.name, detail: `${r.amount} every month`, text: '', url: '#/budgets' })),
      ...s.goals.map(g => ({ kind: 'Goal', title: `${g.emoji} ${g.name}`, detail: g.target ? `target ${g.target}` : '', text: '', url: '#/goals' })),
    ],
  },
  {
    name: '3DP Cost Calculator', key: '3dp-cost:v1', url: '3dp-cost-calculator/public/', normalize: normalizePrints,
    records: s => [
      ...s.prints.map(p => ({ kind: 'Saved print', title: p.name, detail: p.date, text: '', url: '#/prints' })),
      ...s.printers.map(p => ({ kind: 'Printer', title: p.name, detail: '', text: '', url: '#/gear' })),
      ...s.filaments.map(f => ({ kind: 'Filament', title: f.name, detail: f.material, text: '', url: '#/gear' })),
    ],
  },
  {
    name: 'Marketplace Pricer', key: 'mkt-pricer:v1', url: 'marketplace-pricer/public/', normalize: normalizeMarket,
    records: s => s.items.map(i => ({ kind: i.status === 'sold' ? 'Sold item' : 'For sale', title: i.name, detail: join(i.where, i.category), text: i.description, url: i.status === 'sold' ? '#/sold' : '#/' })),
  },
  {
    name: 'Meal Planner', key: 'meal-planner:v1', url: 'meal-planner/public/', normalize: normalizeMeals,
    records: s => s.recipes.map(r => ({ kind: 'Recipe', title: r.name, detail: r.tags.join(', '), text: r.ingredients, url: '#/recipes' })),
  },
  {
    name: 'Pantry & Freezer', key: 'pantry:v1', url: 'pantry/public/', normalize: normalizePantry,
    records: s => s.items.map(i => ({ kind: 'Food', title: i.name, detail: join(qtyText(i), placeOf(i.place).name, i.useBy ? `use by ${i.useBy}` : ''), text: i.notes, url: '#/' })),
  },
  {
    name: 'Home Maintenance Calendar', key: 'home-maint:v1', url: 'home-maintenance/public/', normalize: normalizeHome,
    records: s => [
      ...s.tasks.map(t => ({ kind: 'Home job', title: t.title, detail: t.paused ? 'paused' : `next ${t.nextDue}`, text: t.notes, url: '#/tasks' })),
      ...s.appliances.map(a => ({ kind: 'Appliance', title: a.name, detail: join([a.brand, a.model].filter(Boolean).join(' '), a.filter), text: join(a.serial, a.notes), url: '#/appliances' })),
    ],
  },
  {
    name: 'Vehicle Log', key: 'vehicle-log:v1', url: 'vehicle-log/public/', normalize: normalizeCars,
    records: s => [
      ...s.vehicles.map(v => ({ kind: 'Vehicle', title: v.name, detail: join([v.year, v.make, v.model].filter(Boolean).join(' '), v.plate), text: join(v.vin, v.driver, v.note, Object.values(v.glovebox)), url: `#/car/${enc(v.id)}` })),
      ...s.vehicles.flatMap(v => v.reminders.map(r => ({ kind: 'Reminder', title: `${v.name}: ${r.name}`, detail: '', text: '', url: `#/car/${enc(v.id)}` }))),
    ],
  },  {
    name: 'Document & ID Expiry Tracker', key: 'expiry-tracker:v1', url: 'expiry-tracker/public/', normalize: normalizeExpiry,
    records: s => s.items.map(i => ({ kind: 'Expiry date', title: expiryName(i), detail: i.expires ? `expires ${i.expires}` : '', text: i.archived ? 'archived' : '', url: i.archived ? '#/archived' : '#/' })),
  },
  {
    name: 'Bill Splitter', key: 'bill-splitter:v1', url: 'bill-splitter/public/', normalize: normalizeLedger,
    records: s => [
      ...s.people.map(p => ({ kind: 'Friend in Bill Splitter', title: p.name, detail: p.venmo ? `@${p.venmo}` : '', text: p.note, url: `#/person/${enc(p.id)}` })),
      ...s.entries.filter(e => e.title).map(e => ({ kind: e.type === 'payment' ? 'Payment' : e.type === 'iou' ? 'IOU' : 'Shared bill', title: e.title, detail: e.date, text: join(e.note, (e.items || []).map(i => i.name)), url: '#/activity' })),
    ],
  },
];

/** Every searchable record in this browser: { tool, kind, title, detail, href, hay }. */
export function buildIndex(storage = globalThis.localStorage) {
  const out = [];
  for (const src of SOURCES) {
    let data = null;
    try { const text = storage?.getItem(src.key); data = text ? src.normalize(JSON.parse(text)) : null; } catch { data = null; }
    if (!data) continue;
    let recs = [];
    try { recs = src.records(data); } catch { recs = []; }
    for (const r of recs) {
      out.push({
        tool: src.name, kind: r.kind, title: r.title, detail: r.detail || '', href: src.url + (r.url || ''),
        hay: fold(`${r.title} ${r.kind} ${r.detail || ''} ${r.text || ''} ${src.name}`),
        name: fold(r.title),
      });
    }
  }
  return out;
}

/** Lower case without accents, so "creme" finds "Crème". */
export const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Records matching every word of `query`, best first: titles that start
 * with the query, then titles containing it, then other matches.
 */
export function search(index, query, limit = 20) {
  const q = fold(query).trim();
  if (!q) return [];
  const words = q.split(/\s+/);
  const scored = [];
  for (const r of index) {
    if (!words.every(w => r.hay.includes(w))) continue;
    const score = r.name.startsWith(q) ? 0 : r.name.includes(q) ? 1 : words.every(w => r.name.includes(w)) ? 2 : 3;
    scored.push({ r, score });
  }
  return scored.sort((a, b) => a.score - b.score || a.r.title.localeCompare(b.r.title)).slice(0, limit).map(x => x.r);
}
