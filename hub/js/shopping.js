// One shopping list for every tool: this week's groceries from Meal Planner
// (less what Pantry & Freezer says you have), food running low in Pantry &
// Freezer, gift ideas still to buy from Gift Planner, filters and parts for
// home jobs due soon from Home Maintenance Calendar, what nobody has claimed
// yet for upcoming parties in Party Planner, plus anything you add here.
// Each tool's own code builds its part, so amounts and aisles match what
// the tool shows. Ticks and added items are kept by this page (under
// "dt-shopping"); nothing is changed in the tools. No DOM here.
import { normalizeState as normalizeMeals } from '../../meal-planner/public/js/store.js';
import { buildList, groupByAisle } from '../../meal-planner/public/js/grocery.js';
import { DEFAULT_AISLES } from '../../meal-planner/public/js/ingredients.js';
import { weekStartOf, weekDays } from '../../meal-planner/public/js/dates.js';
import { onHandFor } from '../../meal-planner/public/js/pantry.js';
import { normalizeState as normalizePantry, placeOf } from '../../pantry/public/js/store.js';
import { runningLow, qtyText, emojiFor } from '../../pantry/public/js/stock.js';
import { normalizeState as normalizeGifts } from '../../gift-planner/public/js/store.js';
import { shoppingList } from '../../gift-planner/public/js/lists.js';
import { region } from '../../gift-planner/public/js/shop.js';
import { normalizeState as normalizeHome, appliancesFor } from '../../home-maintenance/public/js/store.js';
import { money } from '../../subscription-tracker/public/js/money.js';
import { normalizeState as normalizeParties } from '../../party-planner/public/js/store.js';
import { shoppingItems as partyShopping, amountText as partyAmount } from '../../party-planner/public/js/plan.js';
import { addDays, todayISO } from './upnext.js';

export const KEY = 'dt-shopping';
/** Home jobs due within this many days have their filters and parts listed. */
export const HOME_DAYS = 30;

const noon = iso => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12);
const shortDate = iso => new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  .format(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));

function read(storage, key, normalize) {
  try {
    const text = storage?.getItem(key);
    return text ? normalize(JSON.parse(text)) : null;
  } catch { return null; }
}

/** This page's own ticks and added items. */
export function loadMine(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(KEY) || 'null');
    return {
      checked: raw?.checked && typeof raw.checked === 'object' ? Object.fromEntries(Object.entries(raw.checked).filter(([, v]) => v === true)) : {},
      // src: where an item came from when another part of the site added it
      // (the home page's Running low widget adds "pantry:<item id>").
      extras: Array.isArray(raw?.extras) ? raw.extras.filter(x => x && typeof x.text === 'string' && x.text.trim())
        .map(x => ({ id: String(x.id || ''), text: x.text.trim().slice(0, 120), ...(typeof x.src === 'string' && x.src ? { src: x.src.slice(0, 120) } : {}) })).slice(0, 200) : [],
    };
  } catch { return { checked: {}, extras: [] }; }
}
export function saveMine(mine, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(mine)); } catch { /* storage blocked */ }
}

function meals(storage, today) {
  const s = read(storage, 'meal-planner:v1', normalizeMeals);
  if (!s) return null;
  const week = weekStartOf(today, s.settings.weekStart);
  const planned = weekDays(week).flatMap(date => (s.plan[date] || []).map(m => ({ ...m, date })));
  if (!planned.some(m => m.recipeId)) return { groups: [], note: 'No recipes planned this week.' };
  const marks = s.lists[week] || {};
  const onHand = onHandFor(s.settings, storage, today);
  const items = buildList({ recipes: s.recipes, meals: planned, extras: marks.extras || [], settings: s.settings, marks, onHand });
  const aisles = s.settings.aisleOrder.map(id => DEFAULT_AISLES.find(a => a.id === id)).filter(Boolean);
  const { groups } = groupByAisle(items, aisles);
  return {
    note: '',
    groups: groups.map(g => ({
      title: `${g.aisle.emoji} ${g.aisle.name}`,
      items: g.items.map(it => ({
        key: `meal:${week}:${it.key}`, name: it.name, amount: it.amount,
        note: [it.uses.map(u => u.label).filter((x, i, a) => a.indexOf(x) === i).join(', '),
          it.pantryShort ? `you have ${it.inPantry}` : it.pantryCheck ? `you have ${it.inPantry}: check it's enough` : ''].filter(Boolean).join(' · '),
        done: it.checked,
      })),
    })),
  };
}

function pantry(storage) {
  const s = read(storage, 'pantry:v1', normalizePantry);
  if (!s || !s.items.length) return null;
  // Items already put under "Added here" (from the home page) aren't listed twice.
  const added = new Set(loadMine(storage).extras.map(x => x.src).filter(Boolean));
  const low = runningLow(s.items);
  const items = low.filter(it => !added.has(`pantry:${it.id}`)).map(it => ({
    key: `pantry:${it.id}`, name: `${emojiFor(it)} ${it.name}`, amount: '',
    note: it.qty === 0 ? `None left (${placeOf(it.place).name.toLowerCase()})` : `${qtyText(it)} left (${placeOf(it.place).name.toLowerCase()})`,
    done: false,
  }));
  return {
    groups: items.length ? [{ title: '', items }] : [],
    note: items.length ? '' : low.length ? 'Everything running low is already under “Added here”.' : 'Nothing is running low. Set “Running low at” on an item to see it here.',
  };
}

function gifts(storage, today) {
  const s = read(storage, 'gift-planner:v1', normalizeGifts);
  if (!s) return null;
  const people = new Map(s.people.map(p => [p.id, p.name]));
  const occ = new Map(s.occasions.map(o => [o.id, o]));
  const cur = region(s.settings.region).currency;
  const groups = shoppingList(s, 'upcoming', noon(today)).map(g => ({
    title: g.store,
    items: g.gifts.map(x => ({
      key: `gift:${x.id}`, name: x.title, amount: x.price != null ? money(x.price, cur) : '',
      note: [people.get(x.personId) ? `For ${people.get(x.personId)}` : '', occ.get(x.occasionId)?.name || ''].filter(Boolean).join(' · '),
      done: false,
    })),
  }));
  return { groups, note: groups.length ? '' : 'No gift ideas waiting to be bought.' };
}

function home(storage, today) {
  const s = read(storage, 'home-maint:v1', normalizeHome);
  if (!s) return null;
  const end = addDays(today, HOME_DAYS);
  const parts = new Map();
  for (const t of s.tasks.filter(x => !x.paused && x.nextDue <= end).sort((a, b) => a.nextDue.localeCompare(b.nextDue))) {
    for (const a of appliancesFor(s, t)) {
      if (!a.filter) continue;
      const k = a.filter.toLowerCase();
      const p = parts.get(k) || { key: `home:${k}`, name: a.filter, uses: [] };
      p.uses.push(`${t.title} (${a.name}), ${t.nextDue < today ? 'late' : shortDate(t.nextDue)}`);
      parts.set(k, p);
    }
  }
  const items = [...parts.values()].map(p => ({ key: p.key, name: p.name, amount: '', note: p.uses.join('; '), done: false }));
  return {
    groups: items.length ? [{ title: '🔧 Filters and parts', items }] : [],
    note: items.length ? '' : `No filters or parts needed for jobs in the next ${HOME_DAYS} days. Add filter sizes to your appliances to see them here.`,
  };
}

function parties(storage, today) {
  const s = read(storage, 'party-planner:v1', normalizeParties);
  if (!s) return null;
  const groups = s.parties
    .filter(p => p.toShopping && (!p.date || p.date >= today))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))
    .map(p => ({
      title: `🎉 ${p.name}${p.date ? `, ${shortDate(p.date)}` : ''}`,
      items: partyShopping(p).map(({ item, left, mine }) => ({
        key: `party:${p.id}:${item.id}`, name: item.name, amount: partyAmount(left, item),
        note: mine ? 'You said you’d get this' : 'Nobody has claimed this yet', done: false,
      })),
    }))
    .filter(g => g.items.length);
  return { groups, note: groups.length ? '' : 'Everything for your upcoming parties is covered.' };
}

/**
 * Every section of the list: [{ id, name, url, groups: [{ title, items }], note }].
 * Items: { key, name, amount, note, checked }. Tools never used here are left out.
 */
export function shoppingSections(storage = globalThis.localStorage, today = todayISO()) {
  const mine = loadMine(storage);
  const out = [];
  const add = (id, name, url, part) => {
    if (!part) return;
    for (const g of part.groups) for (const it of g.items) it.checked = it.done || !!mine.checked[it.key];
    out.push({ id, name, url, ...part });
  };
  add('meal-planner', 'Groceries for this week', 'meal-planner/public/#/list', safe(() => meals(storage, today)));
  add('pantry', 'Running low at home', 'pantry/public/#/low', safe(() => pantry(storage)));
  add('gift-planner', 'Gifts to buy', 'gift-planner/public/', safe(() => gifts(storage, today)));
  add('home-maint', 'For the house', 'home-maintenance/public/#/appliances', safe(() => home(storage, today)));
  add('party-planner', 'For parties', 'party-planner/public/', safe(() => parties(storage, today)));
  out.push({
    id: 'mine', name: 'Added here', url: '', note: '',
    groups: [{ title: '', items: mine.extras.map(x => ({ key: `mine:${x.id}`, id: x.id, name: x.text, amount: '', note: '', checked: !!mine.checked[`mine:${x.id}`] })) }],
  });
  return out;
}
function safe(fn) { try { return fn(); } catch { return null; } }

/** The list as plain text (unticked items only), for pasting into a message or notes app. */
export function asText(sections) {
  const lines = ['Shopping list'];
  for (const s of sections) {
    const groups = s.groups.map(g => ({ ...g, items: g.items.filter(i => !i.checked) })).filter(g => g.items.length);
    if (!groups.length) continue;
    lines.push('', s.name.toUpperCase());
    for (const g of groups) {
      if (g.title) lines.push(g.title.replace(/^\p{Extended_Pictographic}\s*/u, ''));
      for (const i of g.items) lines.push(`- ${i.name}${i.amount ? ` (${i.amount})` : ''}`);
    }
  }
  return lines.join('\n');
}
