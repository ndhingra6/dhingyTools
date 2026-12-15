// Shopping list (gifts still to buy, grouped by store), the wrapping
// checklist and thank-you notes. Pure helpers with no DOM, so they are
// unit-tested.
import { hostLabel, safeUrl } from './shop.js';
import { todayISO } from './dates.js';

export const NO_STORE = 'Store not decided';

const SITE_NAMES = [
  [/(^|\.)amazon\./, 'Amazon'], [/(^|\.)google\./, 'Online (Google Shopping)'], [/(^|\.)etsy\.com$/, 'Etsy'],
  [/(^|\.)target\.com$/, 'Target'], [/(^|\.)walmart\.com$/, 'Walmart'], [/(^|\.)ebay\./, 'eBay'],
  [/(^|\.)bestbuy\./, 'Best Buy'], [/(^|\.)ikea\./, 'IKEA'], [/(^|\.)johnlewis\.com$/, 'John Lewis'],
];

/** The shop a gift comes from: what you typed, else a name from its link. */
export function storeOf(g) {
  if (g.store) return g.store;
  const url = safeUrl(g.url);
  if (!url) return NO_STORE;
  const host = hostLabel(url);
  for (const [re, name] of SITE_NAMES) if (re.test(host)) return name;
  return host;
}

/** True when a store name is a website rather than a shop you walk into. */
export const isOnline = name => name !== NO_STORE && (/^(amazon|etsy|ebay|online)/i.test(name) || /\.[a-z]{2,}$/i.test(name));

/**
 * Gifts still to buy, grouped by store. scope: an occasion id, or 'upcoming'
 * for every occasion from today on plus ideas with no occasion yet.
 * Returns [{ store, online, gifts: [...] }], shops you visit first, then websites,
 * then undecided.
 */
export function shoppingList(state, scope = 'upcoming', now = new Date()) {
  const today = todayISO(now);
  const occ = new Map(state.occasions.map(o => [o.id, o]));
  const gifts = state.gifts.filter(g => {
    if (g.status !== 'idea') return false;
    if (scope === 'upcoming') return !g.occasionId || (occ.get(g.occasionId)?.date || '') >= today;
    return g.occasionId === scope;
  });
  const groups = new Map();
  for (const g of gifts) {
    const s = storeOf(g);
    if (!groups.has(s)) groups.set(s, []);
    groups.get(s).push(g);
  }
  const rank = s => (s === NO_STORE ? 2 : isOnline(s) ? 1 : 0);
  return [...groups.entries()].map(([store, list]) => ({ store, online: isOnline(store), gifts: list.sort((a, b) => a.title.localeCompare(b.title)) }))
    .sort((a, b) => rank(a.store) - rank(b.store) || a.store.localeCompare(b.store));
}

/** Gifts in hand but not wrapped yet, for occasions from today on. */
export function toWrap(state, now = new Date()) {
  const today = todayISO(now);
  const occ = new Map(state.occasions.map(o => [o.id, o]));
  return state.gifts.filter(g => g.status === 'bought' && (!g.occasionId || (occ.get(g.occasionId)?.date || '') >= today));
}

export const WRAP_SUPPLIES = ['Wrapping paper', 'Gift bags', 'Tissue paper', 'Sticky tape', 'Ribbon and bows', 'Gift tags', 'Cards', 'Boxes', 'Scissors'];

/** The wrapping checklist: built-in supplies plus your own, each with a checked flag. */
export function wrapChecklist(wrap) {
  const have = new Set(wrap?.have || []);
  return [...WRAP_SUPPLIES, ...(wrap?.extra || [])].map(name => ({ name, have: have.has(name), custom: !WRAP_SUPPLIES.includes(name) }));
}

/**
 * How many tags and cards you need: one tag per gift, one card per person.
 */
export function wrapCounts(gifts) {
  return { gifts: gifts.length, tags: gifts.length, cards: new Set(gifts.map(g => g.personId)).size };
}

// ---------- Thank-you notes ----------

/** Gifts you've received, split into still to thank (oldest first) and thanked (newest first). */
export function thankYous(state) {
  const list = state.received || [];
  return {
    todo: list.filter(r => !r.thankedOn).sort((a, b) => a.date.localeCompare(b.date)),
    done: list.filter(r => r.thankedOn).sort((a, b) => b.thankedOn.localeCompare(a.thankedOn)),
  };
}
