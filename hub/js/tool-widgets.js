// The home page's tool widgets: Money this month, Who owes whom, Running
// low, Next trip, Party RSVPs and Quick add. All the tools live on the same
// site, so the home page can read what each one has saved in this browser.
// Each tool's own code reads its data and does the sums, so the numbers
// here match what the tool itself shows. Only Quick add and Running low's
// "add to the list" write anything, and they write through the tool's own
// store (Pantry & Freezer, Expiry Tracker) or the Shopping List's own
// helpers, so what's saved is exactly what the tool would save.
// No DOM here, so it is unit-tested. The page part is in widgets-ui.js.
import {
  STORAGE_KEY as BUDGET_KEY, OLD_STORAGE_KEY as OLD_BUDGET_KEY, normalizeState as normalizeBudget,
} from '../../budget-sleuth/public/js/store.js';
import { monthSummary, dueDate, level as budgetLevel } from '../../budget-sleuth/public/js/budget.js';
import { readSubscriptions, upcomingSubscriptionCharges } from '../../budget-sleuth/public/js/subs.js';
import { money as budgetMoney } from '../../budget-sleuth/public/js/money.js';
import { STORAGE_KEY as SPLIT_KEY, normalizeState as normalizeSplit } from '../../bill-splitter/public/js/store.js';
import { summary as splitSummary } from '../../bill-splitter/public/js/ledger.js';
import { money as splitMoney } from '../../bill-splitter/public/js/money.js';
import {
  STORAGE_KEY as PANTRY_KEY, normalizeState as normalizePantry, createStore as pantryStore, placeOf,
} from '../../pantry/public/js/store.js';
import { runningLow as pantryLow, qtyText, emojiFor, parseQuick, guessPlace, guessEmoji } from '../../pantry/public/js/stock.js';
import { STORAGE_KEY as TRIP_KEY, normalizeState as normalizeTrips } from '../../trip-planner/public/js/store.js';
import { tripPhase, daysBetween as tripDays, nightsOf } from '../../trip-planner/public/js/dates.js';
import { STORAGE_KEY as PARTY_KEY, normalizeState as normalizeParties } from '../../party-planner/public/js/store.js';
import { headcount, sortParties, daysUntil } from '../../party-planner/public/js/plan.js';
import { STORAGE_KEY as EXPIRY_KEY, createStore as expiryStore, hasNumber } from '../../expiry-tracker/public/js/store.js';
import { kindOf } from '../../expiry-tracker/public/js/kinds.js';
import { isISO } from '../../expiry-tracker/public/js/dates.js';
import { KEY as SHOPPING_KEY, loadMine, saveMine } from './shopping.js';
import { todayISO } from './upnext.js';

/** The storage keys each widget reads, so the page knows when to redraw. */
export const KEYS = {
  budget: [BUDGET_KEY, OLD_BUDGET_KEY, 'subscription-tracker:v1'],
  owe: [SPLIT_KEY],
  low: [PANTRY_KEY, SHOPPING_KEY],
  trip: [TRIP_KEY],
  rsvp: [PARTY_KEY],
  quick: [],
};

const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

function readText(storage, ...keys) {
  for (const k of keys) {
    try { const t = storage?.getItem(k); if (t) return t; } catch { /* storage blocked */ }
  }
  return null;
}
function read(storage, normalize, ...keys) {
  const text = readText(storage, ...keys);
  if (!text) return null;
  try { return normalize(JSON.parse(text)); } catch { return null; }
}

// ---------- Money this month (Budget Sleuth) ----------

/**
 * This month's spending against the budgets, worked out the way Budget
 * Sleuth's overview does (linked subscriptions included):
 *   null                          Budget Sleuth has never been used here
 *   { state: 'empty' }            nothing in it yet
 *   { state: 'nobudget', spent }  spending but no budgets set
 *   { state: 'ok', spent, upcoming, budgeted, left, over, level, unbudgeted, perDay, days, fmt }
 * spent and upcoming count only categories that have a budget, so the bar
 * compares like with like. level is 'ok', 'near' (close to the total, or a
 * category is over its own budget) or 'over'.
 */
export function moneyThisMonth(storage = globalThis.localStorage, today = todayISO()) {
  const state = read(storage, raw => normalizeBudget(raw, today), BUDGET_KEY, OLD_BUDGET_KEY);
  if (!state) return null;
  const fmt = (n, opts) => budgetMoney(n, state.settings.currency, opts);
  const ym = today.slice(0, 7);
  const subs = state.subLink.on ? readSubscriptions(storage, today) || [] : [];
  const extraUpcoming = upcomingSubscriptionCharges(subs, state.subLink, today, dueDate({ day: 31 }, ym));
  const s = monthSummary(state, ym, today, { extraUpcoming });
  const hasBudgets = s.rows.some(r => r.available != null);
  if (!hasBudgets) {
    const empty = !state.txns.length && !state.recurring.length && !state.goals.length;
    return empty ? { state: 'empty', fmt } : { state: 'nobudget', spent: s.spent, fmt };
  }
  const overall = budgetLevel(s.spentInBudgets + s.upcomingInBudgets, s.budgeted, state.settings.warnAt);
  return {
    state: 'ok', fmt,
    spent: s.spentInBudgets, upcoming: s.upcomingInBudgets, budgeted: s.budgeted,
    left: s.left, over: s.over, unbudgeted: s.unbudgeted, perDay: s.perDay, days: s.days,
    // One category over its budget turns the bar amber even when the total is fine.
    level: overall === 'ok' && s.over > 0 ? 'near' : overall,
  };
}

// ---------- Who owes whom (Bill Splitter) ----------

/**
 * Your running balance with each friend, biggest first:
 *   null when Bill Splitter has never been used here, else
 *   { people: [{ id, name, cents, text, url }], owedToMe, iOwe, fmt }.
 * cents > 0: they owe you. text reads "Tazire owes you $40.00".
 */
export function whoOwesWhom(storage = globalThis.localStorage) {
  const state = read(storage, normalizeSplit, SPLIT_KEY);
  if (!state) return null;
  const fmt = cents => splitMoney(cents / 100, state.settings.currency);
  const names = new Map(state.people.map(p => [p.id, p.name]));
  const sum = splitSummary(state.entries);
  const people = sum.people.map(p => {
    const name = names.get(p.id) || 'Someone';
    return {
      id: p.id, name, cents: p.cents,
      text: p.cents > 0 ? `${name} owes you ${fmt(p.cents)}` : `You owe ${name} ${fmt(-p.cents)}`,
      url: `bill-splitter/public/#/person/${encodeURIComponent(p.id)}`,
    };
  });
  return { people, owedToMe: sum.owedToMe, iOwe: sum.iOwe, fmt, friends: state.people.filter(p => !p.archived).length };
}

// ---------- Running low (Pantry & Freezer) ----------

/** The Shopping List key for a Pantry item added from here. */
const pantrySrc = id => `pantry:${id}`;

/**
 * Pantry & Freezer items at or under their "running low" amount (or out):
 *   null when Pantry & Freezer has never been used here, else
 *   { items: [{ id, name, emoji, left, place, onList }], total }.
 * onList: already added to the Shopping List from here.
 */
export function runningLow(storage = globalThis.localStorage) {
  const state = read(storage, normalizePantry, PANTRY_KEY);
  if (!state) return null;
  const added = new Set(loadMine(storage).extras.map(x => x.src).filter(Boolean));
  const items = pantryLow(state.items).map(it => ({
    id: it.id, name: it.name, emoji: emojiFor(it),
    left: it.qty === 0 ? 'None left' : `${qtyText(it)} left`,
    place: placeOf(it.place).name,
    onList: added.has(pantrySrc(it.id)),
  }));
  return { items, total: state.items.length };
}

/**
 * Puts a running-low Pantry item on the Shopping List, under "Added here"
 * (it then leaves the list's "Running low at home" part, so it isn't there
 * twice). Returns false when it was already on it or isn't in the pantry.
 */
export function addLowToList(storage, itemId) {
  const state = read(storage, normalizePantry, PANTRY_KEY);
  const it = state?.items.find(x => x.id === itemId);
  if (!it) return false;
  const mine = loadMine(storage);
  if (mine.extras.some(x => x.src === pantrySrc(it.id))) return false;
  mine.extras.push({ id: uid(), text: it.name, src: pantrySrc(it.id) });
  saveMine(mine, storage);
  return true;
}

// ---------- Next trip (Trip Planner) ----------

/** Plans that are usually booked: travel there and back, and somewhere to stay. */
const BOOKABLE = new Set(['travel', 'stay']);

/**
 * The trip happening now, or else the next one coming up:
 *   null when Trip Planner has never been used here
 *   { trip: null, count }   no trip coming up (count: trips saved)
 *   { trip, phase, days, nights, packed, total, unpacked: [names], unbooked: [titles], url }
 * days: days until it starts (0 or less once it has). unbooked: travel and
 * stay plans in the itinerary with no booking reference yet.
 */
export function nextTrip(storage = globalThis.localStorage, today = todayISO()) {
  const state = read(storage, normalizeTrips, TRIP_KEY);
  if (!state) return null;
  const ahead = state.trips
    .map(t => ({ t, phase: tripPhase(t, today) }))
    .filter(x => x.phase === 'now' || x.phase === 'upcoming')
    .sort((a, b) => (a.phase === 'now' ? 0 : 1) - (b.phase === 'now' ? 0 : 1) || a.t.start.localeCompare(b.t.start));
  if (!ahead.length) return { trip: null, count: state.trips.length };
  const { t, phase } = ahead[0];
  const unpacked = t.packing.filter(p => !p.packed);
  return {
    trip: t, phase,
    days: tripDays(today, t.start),
    nights: nightsOf(t),
    packed: t.packing.length - unpacked.length, total: t.packing.length,
    unpacked: unpacked.map(p => (p.qty > 1 ? `${p.name} ×${p.qty}` : p.name)),
    unbooked: t.itinerary.filter(p => BOOKABLE.has(p.kind) && !p.ref).map(p => p.title),
    url: `trip-planner/public/#/trip/${encodeURIComponent(t.id)}`,
  };
}

// ---------- Party RSVPs (Party Planner) ----------

/**
 * Replies for the next party (today's included):
 *   null when Party Planner has never been used here
 *   { party: null, count }  no party coming up
 *   { party, yes, maybe, no, waiting, people, days, url }
 * yes, maybe and no count guests' replies; people is the headcount (you
 * included) the way Party Planner adds it up.
 */
export function partyRsvps(storage = globalThis.localStorage, today = todayISO()) {
  const state = read(storage, normalizeParties, PARTY_KEY);
  if (!state) return null;
  const { up } = sortParties(state.parties, today);
  const party = up.find(p => p.date) || up[0];
  if (!party) return { party: null, count: state.parties.length };
  const count = r => party.guests.filter(g => g.rsvp === r).length;
  return {
    party,
    yes: count('yes'), maybe: count('maybe'), no: count('no'),
    people: headcount(party).total,
    days: daysUntil(party, today),
    url: `party-planner/public/#/p/${encodeURIComponent(party.id)}`,
  };
}

// ---------- Quick add ----------

export const QUICK_TARGETS = {
  pantry: { name: 'Pantry', hint: 'e.g. 2 cans black beans, milk' },
  expiry: { name: 'Expiry', hint: 'e.g. Passport, Costco membership' },
  shopping: { name: 'Shopping list', hint: 'e.g. paper towels, batteries' },
};

/** Several things in one line, split the way Pantry & Freezer's own box splits them. */
export const splitLine = text => String(text ?? '').split(/[;\n]|,(?!\d)/).map(s => s.trim()).filter(Boolean).slice(0, 30);

/**
 * Adds food to Pantry & Freezer, the way its own quick-add box does:
 * "2 lb chicken thighs" reads the amount and unit, and where it goes
 * (pantry, fridge, freezer) is guessed from the name. Returns the saved items.
 */
export function quickAddPantry(storage, text, today = todayISO()) {
  const store = pantryStore(storage);
  const added = [];
  for (const line of splitLine(text)) {
    const q = parseQuick(line);
    if (!q.name) continue;
    const it = store.saveItem({ name: q.name, qty: q.qty, unit: q.unit, place: guessPlace(q.name, 'pantry'), emoji: guessEmoji(q.name), addedOn: today });
    if (it) added.push(it);
  }
  if (added.length && store.saveError) throw store.saveError;
  return added;
}

// Words that name a kind of thing in Expiry Tracker. The first match wins.
const EXPIRY_WORDS = [
  ['global-entry', /global entry/], ['tsa-precheck', /tsa|pre-?check/], ['passport', /passport/],
  ['state-id', /state id|\bid card\b/], ['license', /licen[cs]e|driver/], ['registration', /registration|plates?\b|tags?\b/],
  ['car-insurance', /(car|auto|vehicle) insurance/], ['home-insurance', /(home|house|homeowner'?s?) insurance/],
  ['renters-insurance', /rent(er'?s|al) insurance/], ['other-insurance', /insurance|policy/],
  ['costco', /costco/], ['sams', /sam'?s club|\bsams\b/], ['membership', /membership|member\b/],
];
/** Expiry Tracker's kind for a name: "Passport (Tazire)" → 'passport', "Costco" → 'costco', else 'other'. */
export function guessExpiryKind(text) {
  const s = String(text ?? '').toLowerCase().replace(/[’]/g, "'");
  return EXPIRY_WORDS.find(([, re]) => re.test(s))?.[0] || 'other';
}

/**
 * Adds something that expires to Expiry Tracker. "Passport (Tazire)" keeps
 * Tazire as whose it is; the reminder lead time and renewal cycle come from
 * the kind, as when you add it in the tool. Returns the saved item, or
 * throws when the date is missing. Expiry Tracker strips anything that looks
 * like an ID number out of the name; numbersRemoved says so.
 */
export function quickAddExpiry(storage, text, expires) {
  if (!isISO(expires)) throw new Error('Pick the expiry date');
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  const m = line.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  const label = (m ? m[1] : line) || '';
  const kind = guessExpiryKind(label);
  const store = expiryStore(storage);
  const item = store.saveItem({ kind, label: label || kindOf(kind).label, person: m ? m[2] : '', expires });
  if (store.saveError) throw store.saveError;
  return { item, numbersRemoved: hasNumber(line) };
}

/** Adds things to the Shopping List's "Added here". Returns how many were added. */
export function quickAddShopping(storage, text) {
  const lines = splitLine(text).map(s => s.slice(0, 120));
  if (!lines.length) return 0;
  const mine = loadMine(storage);
  for (const t of lines) mine.extras.push({ id: uid(), text: t });
  saveMine(mine, storage);
  return lines.length;
}
