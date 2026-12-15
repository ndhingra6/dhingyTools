// The gift list: people, occasions and gifts, saved in this browser's
// localStorage. The pure helpers (normalize*, summaries, upcoming) take the
// state as an argument and have no DOM, so they are unit-tested.
import { parseISO, isISODate, isMonthDay, nextBirthday, daysUntil, todayISO, addYears, addDays, nextOccasionDate } from './dates.js';
import { REGIONS } from './shop.js';
import { addressOf } from './atlas.js';
import { myCost } from './spending.js';
import { normalize } from './ideas.js';

export const STORAGE_KEY = 'gift-planner:v1';
export const STATUSES = ['idea', 'ordered', 'bought', 'wrapped', 'given'];
export const STATUS_LABEL = { idea: 'Idea', ordered: 'Ordered', bought: 'Bought', wrapped: 'Wrapped', given: 'Given' };
/** Gifts that have been paid for, so they count as spent. */
export const PAID = new Set(['ordered', 'bought', 'wrapped', 'given']);
/** Gifts you have in hand (an ordered gift is still on its way). */
export const IN_HAND = new Set(['bought', 'wrapped', 'given']);

/** How many days before an occasion to order, unless a gift says otherwise. */
export const DEFAULT_LEAD_DAYS = 7;
/** Start reminding this many days before a gift's order-by date. */
export const REMIND_DAYS = 7;

export const PERSON_COLORS = ['#a23b4b', '#2f6b52', '#b0802a', '#3d5f8c', '#7a4d8f', '#b4613c', '#3f7f86', '#8a6a4f'];

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const days = v => {
  if (v === '' || v == null) return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 365) : null;
};
const amount = v => {
  if (v === '' || v == null) return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

export function emptyState() {
  return { version: 1, people: [], occasions: [], gifts: [], exchanges: [], received: [], wrap: { have: [], extra: [] }, settings: { region: 'us', leadDays: DEFAULT_LEAD_DAYS } };
}

const birthYear = v => {
  const n = Math.round(Number(v));
  return v !== '' && v != null && Number.isFinite(n) && n >= 1900 && n <= new Date().getFullYear() + 1 ? n : null;
};
const strList = (v, max, len = 200) => {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(v) ? v : []) {
    const t = str(raw, len);
    if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t); }
  }
  return out.slice(-max);
};

// ---------- Validation (used for every save and for imported files) ----------

export function normalizeInterests(list) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(list) ? list : String(list || '').split(',')) {
    const s = str(raw, 60).replace(/\s+/g, ' ');
    if (s && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); out.push(s); }
  }
  return out.slice(0, 30);
}

export function normalizePerson(p, i = 0) {
  return {
    id: str(p?.id, 80) || uid(),
    name: str(p?.name, 80) || 'Unnamed',
    relationship: str(p?.relationship, 60),
    birthday: isMonthDay(p?.birthday) ? p.birthday : '',
    interests: normalizeInterests(p?.interests),
    budget: amount(p?.budget),
    notes: str(p?.notes, 2000),
    birthYear: birthYear(p?.birthYear),
    dismissed: strList(p?.dismissed, 500).map(normalize).filter(Boolean),
    color: /^#[0-9a-f]{6}$/i.test(p?.color || '') ? p.color : PERSON_COLORS[i % PERSON_COLORS.length],
    atlasId: str(p?.atlasId, 80),
    address: p?.atlasId ? addressOf(p?.address) : null,
    createdAt: str(p?.createdAt, 40) || new Date().toISOString(),
  };
}

export function normalizeOccasion(o, peopleIds) {
  const seen = new Set();
  const recipients = (Array.isArray(o?.recipients) ? o.recipients : [])
    .filter(r => r && peopleIds.has(r.personId) && !seen.has(r.personId) && seen.add(r.personId))
    .map(r => ({ personId: r.personId, budget: amount(r.budget) }));
  return {
    id: str(o?.id, 80) || uid(),
    name: str(o?.name, 80) || 'Occasion',
    type: str(o?.type, 40) || 'other',
    date: isISODate(o?.date) ? o.date : todayISO(),
    recipients,
    notes: str(o?.notes, 2000),
  };
}

export function normalizeGift(g, peopleIds, occasionIds) {
  const est = Array.isArray(g?.estimate) && g.estimate.length === 2 ? g.estimate.map(amount) : null;
  return {
    id: str(g?.id, 80) || uid(),
    personId: peopleIds.has(g?.personId) ? g.personId : null,
    occasionId: occasionIds.has(g?.occasionId) ? g.occasionId : null,
    title: str(g?.title, 200) || 'Gift idea',
    url: str(g?.url, 2000),
    price: amount(g?.price),
    estimate: est && est[0] != null && est[1] != null ? est : null,
    notes: str(g?.notes, 2000),
    status: STATUSES.includes(g?.status) ? g.status : 'idea',
    arrivesBy: isISODate(g?.arrivesBy) ? g.arrivesBy : '',
    leadDays: days(g?.leadDays),
    post: g?.post === true,
    givenOn: isISODate(g?.givenOn) ? g.givenOn : '',
    store: str(g?.store, 60),
    ...shareFields(g),
    source: ['manual', 'suggestion', 'live'].includes(g?.source) ? g.source : 'manual',
    createdAt: str(g?.createdAt, 40) || new Date().toISOString(),
    updatedAt: str(g?.updatedAt, 40) || new Date().toISOString(),
  };
}

/** Other people chipping in on a gift, and who paid the shop. */
function shareFields(g) {
  const shares = (Array.isArray(g?.shares) ? g.shares : [])
    .map(x => ({ name: str(x?.name, 60), amount: amount(x?.amount), settled: x?.settled === true }))
    .filter(x => x.name)
    .slice(0, 12);
  const paidBy = shares.find(x => x.name.toLowerCase() === str(g?.paidBy, 60).toLowerCase())?.name || '';
  return { shares, paidBy, mySettled: !!paidBy && g?.mySettled === true };
}

export function normalizeExchange(x) {
  const seen = new Set();
  const participants = (Array.isArray(x?.participants) ? x.participants : [])
    .map(p => ({ id: str(p?.id, 80) || uid(), name: str(p?.name, 60), personId: str(p?.personId, 80) }))
    .filter(p => p.name && !seen.has(p.id) && seen.add(p.id))
    .slice(0, 60);
  const ids = new Set(participants.map(p => p.id));
  const couples = (Array.isArray(x?.couples) ? x.couples : [])
    .filter(c => Array.isArray(c) && c.length === 2 && ids.has(c[0]) && ids.has(c[1]) && c[0] !== c[1])
    .map(c => [c[0], c[1]]);
  let draw = null;
  if (x?.draw && typeof x.draw === 'object') {
    const entries = Object.entries(x.draw).filter(([g, r]) => ids.has(g) && ids.has(r));
    if (entries.length === participants.length) draw = Object.fromEntries(entries);
  }
  return {
    id: str(x?.id, 80) || uid(),
    name: str(x?.name, 80) || 'Secret Santa',
    date: isISODate(x?.date) ? x.date : '',
    budget: amount(x?.budget),
    participants, couples,
    avoidRepeat: x?.avoidRepeat !== false,
    draw,
    drawnAt: draw ? str(x?.drawnAt, 40) : '',
    createdAt: str(x?.createdAt, 40) || new Date().toISOString(),
  };
}

export function normalizeReceived(r, peopleIds, occasionIds) {
  return {
    id: str(r?.id, 80) || uid(),
    from: str(r?.from, 80) || 'Someone',
    personId: peopleIds.has(r?.personId) ? r.personId : '',
    occasionId: occasionIds.has(r?.occasionId) ? r.occasionId : '',
    item: str(r?.item, 200),
    date: isISODate(r?.date) ? r.date : todayISO(),
    thankedOn: isISODate(r?.thankedOn) ? r.thankedOn : '',
    how: ['card', 'note', 'message', 'call', 'in person'].includes(r?.how) ? r.how : '',
    notes: str(r?.notes, 1000),
  };
}

/** Cleans a whole state object; drops gifts whose person no longer exists. */
export function normalizeState(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const people = (Array.isArray(raw.people) ? raw.people : []).map(normalizePerson);
  const pIds = new Set(people.map(p => p.id));
  const occasions = (Array.isArray(raw.occasions) ? raw.occasions : []).map(o => normalizeOccasion(o, pIds));
  const oIds = new Set(occasions.map(o => o.id));
  const gifts = (Array.isArray(raw.gifts) ? raw.gifts : [])
    .map(g => normalizeGift(g, pIds, oIds))
    .filter(g => g.personId);
  const regionKey = REGIONS[raw.settings?.region] ? raw.settings.region : 'us';
  const leadDays = days(raw.settings?.leadDays) ?? DEFAULT_LEAD_DAYS;
  const exchanges = (Array.isArray(raw.exchanges) ? raw.exchanges : []).map(normalizeExchange);
  const received = (Array.isArray(raw.received) ? raw.received : []).map(r => normalizeReceived(r, pIds, oIds));
  const wrap = { have: strList(raw.wrap?.have, 60, 60), extra: strList(raw.wrap?.extra, 30, 60) };
  return { version: 1, people, occasions, gifts, exchanges, received, wrap, settings: { region: regionKey, leadDays } };
}

// ---------- Money and progress ----------

/** What a gift costs or is expected to cost (midpoint of an estimate). */
export function giftAmount(g) {
  if (g.price != null) return g.price;
  if (g.estimate) return Math.round((g.estimate[0] + g.estimate[1]) / 2);
  return 0;
}

/** Budget for a person at an occasion: the occasion's own figure, else the person's default. */
export function budgetFor(state, occasion, personId) {
  const r = occasion.recipients.find(x => x.personId === personId);
  if (r?.budget != null) return r.budget;
  return state.people.find(p => p.id === personId)?.budget ?? null;
}

/** Per-person and total budget, spending and status for one occasion. */
export function occasionSummary(state, occasion, now = new Date()) {
  const rows = occasion.recipients.map(r => {
    const person = state.people.find(p => p.id === r.personId);
    const gifts = state.gifts.filter(g => g.occasionId === occasion.id && g.personId === r.personId);
    const paid = gifts.filter(g => PAID.has(g.status));
    const spent = paid.reduce((s, g) => s + myCost(g), 0);
    const planned = gifts.filter(g => g.status === 'idea').reduce((s, g) => s + giftAmount(g), 0);
    const budget = budgetFor(state, occasion, r.personId);
    const covered = paid.length > 0;
    const inHand = paid.some(g => IN_HAND.has(g.status));
    const wrapped = covered && paid.every(g => g.status === 'wrapped' || g.status === 'given');
    const late = gifts.some(g => deliveryInfo(state, g, now)?.kind === 'late');
    return { person, gifts, spent, planned, budget, covered, inHand, wrapped, late };
  }).filter(r => r.person);
  const budget = rows.reduce((s, r) => s + (r.budget ?? 0), 0);
  const spent = rows.reduce((s, r) => s + r.spent, 0);
  return {
    rows, budget, spent,
    planned: rows.reduce((s, r) => s + r.planned, 0),
    covered: rows.filter(r => r.covered).length,
    wrapped: rows.filter(r => r.wrapped).length,
    total: rows.length,
  };
}

export function statusCounts(gifts) {
  const c = { idea: 0, ordered: 0, bought: 0, wrapped: 0, given: 0 };
  for (const g of gifts) c[g.status]++;
  return c;
}

// ---------- Ordering and delivery ----------

/** Days a gift takes to arrive: its own figure, else the list's default. */
export function leadDaysFor(state, g) {
  return g.leadDays ?? state.settings?.leadDays ?? DEFAULT_LEAD_DAYS;
}

/**
 * When to order a gift, or whether an ordered gift will arrive in time.
 * Returns null when there's nothing to say, else { kind, level, ... }:
 *   ordered gifts: 'late' (arrives after the occasion), 'tight' (arrives on
 *     the day), 'overdue' (expected date has passed), 'on-way'
 *   ideas for an occasion: 'order-late' (order-by date has passed),
 *     'order-soon' (within REMIND_DAYS), 'order-by'
 * level is 'danger', 'warn' or 'info'. Occasions that are over are ignored.
 */
export function deliveryInfo(state, g, now = new Date()) {
  const o = g.occasionId ? state.occasions.find(x => x.id === g.occasionId) : null;
  if (o && daysUntil(o.date, now) < 0) return null;
  if (g.status === 'ordered') {
    if (!g.arrivesBy) return null;
    const days = daysUntil(g.arrivesBy, now);
    if (o && g.arrivesBy > o.date) return { kind: 'late', level: 'danger', date: g.arrivesBy, days, occasion: o, daysLate: daysUntil(g.arrivesBy, parseISO(o.date)) };
    if (days < 0) return { kind: 'overdue', level: 'warn', date: g.arrivesBy, days, occasion: o };
    if (o && g.arrivesBy === o.date) return { kind: 'tight', level: 'warn', date: g.arrivesBy, days, occasion: o };
    return { kind: 'on-way', level: 'info', date: g.arrivesBy, days, occasion: o };
  }
  if (g.status === 'idea' && o) {
    const date = addDays(o.date, -leadDaysFor(state, g));
    const days = daysUntil(date, now);
    if (days < 0) return { kind: 'order-late', level: 'danger', date, days, occasion: o };
    if (days <= REMIND_DAYS) return { kind: 'order-soon', level: 'warn', date, days, occasion: o };
    return { kind: 'order-by', level: 'info', date, days, occasion: o };
  }
  return null;
}

/** Gifts that need ordering soon or may arrive late, most urgent first. */
export function deliveryAlerts(state, now = new Date()) {
  const rank = { danger: 0, warn: 1 };
  return state.gifts
    .map(gift => ({ gift, info: deliveryInfo(state, gift, now) }))
    .filter(x => x.info && x.info.level !== 'info')
    .sort((a, b) => rank[a.info.level] - rank[b.info.level] || a.info.date.localeCompare(b.info.date));
}

// ---------- What's coming up ----------

/**
 * Upcoming occasions plus birthdays that have no occasion yet, soonest first.
 * Each entry: { kind: 'occasion'|'birthday', date, days, occasion?, person? }.
 */
export function upcoming(state, { now = new Date(), within = 400 } = {}) {
  const items = [];
  for (const o of state.occasions) {
    const days = daysUntil(o.date, now);
    if (days >= 0 && days <= within) items.push({ kind: 'occasion', date: o.date, days, occasion: o });
  }
  for (const p of state.people) {
    if (!p.birthday) continue;
    const date = nextBirthday(p.birthday, now);
    const days = daysUntil(date, now);
    if (days > within) continue;
    const planned = state.occasions.some(o => o.date === date && o.recipients.some(r => r.personId === p.id));
    if (!planned) items.push({ kind: 'birthday', date, days, person: p });
  }
  return items.sort((a, b) => a.days - b.days || (a.kind === 'occasion' ? -1 : 1));
}

/** The occasion a person is next shopping for (soonest, today included). */
export function nextOccasionFor(state, personId, now = new Date()) {
  return state.occasions
    .filter(o => o.recipients.some(r => r.personId === personId) && daysUntil(o.date, now) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}

// ---------- Sample list ----------

export function sampleState(now = new Date()) {
  const ids = { maya: uid(), dev: uid(), nana: uid(), leo: uid() };
  const y = now.getFullYear();
  const xmas = { id: uid(), name: `Christmas ${y}`, type: 'christmas', date: nextOccasionDate('christmas', now), notes: 'Family exchange at Nana\'s.', recipients: [
    { personId: ids.maya, budget: 120 }, { personId: ids.dev, budget: 80 }, { personId: ids.nana, budget: 60 }, { personId: ids.leo, budget: 50 },
  ] };
  const lastXmas = { id: uid(), name: `Christmas ${y - 1}`, type: 'christmas', date: `${y - 1}-12-25`, notes: '', recipients: [{ personId: ids.maya, budget: 100 }, { personId: ids.dev, budget: 70 }] };
  const vday = { id: uid(), name: "Valentine's Day", type: 'valentines', date: nextOccasionDate('valentines', now), notes: '', recipients: [{ personId: ids.maya, budget: 60 }] };
  const offset = (iso, n) => addDays(iso, n);
  const md = d => { const t = new Date(now); t.setDate(t.getDate() + d); return `${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const raw = {
    people: [
      { id: ids.maya, name: 'Maya', relationship: 'Partner', birthday: md(48), interests: ['Pottery', 'Coffee', 'Hiking'], budget: 100, notes: 'Ring size 6. Loves earthy colors; no more mugs!', color: PERSON_COLORS[0] },
      { id: ids.dev, name: 'Dev', relationship: 'Brother', birthday: md(19), interests: ['Board games', 'Cooking', 'Running'], budget: 75, notes: 'Shoe size 10.5.', color: PERSON_COLORS[1] },
      { id: ids.nana, name: 'Nana', relationship: 'Grandmother', birthday: md(140), interests: ['Gardening', 'Tea', 'Crosswords'], budget: 60, notes: 'Prefers large print.', color: PERSON_COLORS[2] },
      { id: ids.leo, name: 'Leo', relationship: 'Nephew', birthYear: y - 9, birthday: md(230), interests: ['Dinosaurs', 'Lego', 'Space'], budget: 50, notes: '', color: PERSON_COLORS[3] },
    ],
    occasions: [xmas, vday, lastXmas],
    gifts: [
      { personId: ids.maya, occasionId: xmas.id, title: 'Pottery wheel class for two', price: 110, status: 'bought', notes: 'Booked for January 18.' },
      { personId: ids.maya, occasionId: null, title: 'Burr coffee grinder', estimate: [60, 120], status: 'idea', notes: 'She mentioned it in June.' },
      { personId: ids.maya, occasionId: vday.id, title: 'Trail map print of our first hike', estimate: [30, 50], status: 'idea' },
      { personId: ids.dev, occasionId: xmas.id, title: 'Cooperative strategy board game', price: 45, status: 'wrapped' },
      { personId: ids.dev, occasionId: xmas.id, title: 'Running socks (3-pack)', price: 24, status: 'wrapped' },
      { personId: ids.nana, occasionId: xmas.id, title: 'Loose-leaf tea sampler', estimate: [25, 45], status: 'idea' },
      { personId: ids.nana, occasionId: null, title: 'Kneeling garden bench', estimate: [35, 60], status: 'idea', notes: 'For spring.' },
      { personId: ids.leo, occasionId: xmas.id, title: 'Glow-in-the-dark dinosaur skeleton kit', price: 32, status: 'ordered', arrivesBy: offset(xmas.date, -4) },
      { personId: ids.nana, occasionId: xmas.id, title: 'Large-print crossword collection', price: 18, status: 'ordered', arrivesBy: offset(xmas.date, 3), notes: 'Shipping from overseas.' },
      { personId: ids.maya, occasionId: lastXmas.id, title: 'Wool hiking socks', price: 22, status: 'given' },
      { personId: ids.maya, occasionId: lastXmas.id, title: 'Ceramic pour-over coffee set', price: 48, status: 'given' },
      { personId: ids.dev, occasionId: lastXmas.id, title: 'Chef\'s knife', price: 65, status: 'given' },
      { personId: ids.nana, occasionId: null, title: 'Digital photo frame', price: 120, status: 'given', givenOn: `${y - 1}-${String(now.getMonth() + 1).padStart(2, '0')}-01`, shares: [{ name: 'Dev', amount: 60, settled: true }] },
      { personId: ids.nana, occasionId: xmas.id, title: 'Cosy cashmere wrap', price: 90, status: 'bought', store: 'Nordstrom', shares: [{ name: 'Dev', amount: 30 }, { name: 'Priya', amount: 30 }] },
      { personId: ids.leo, occasionId: xmas.id, title: 'Space Lego set', price: 60, status: 'bought', store: 'Target', paidBy: 'Dev', shares: [{ name: 'Dev', amount: 30 }] },
      { personId: ids.dev, occasionId: null, title: 'Trail running vest', estimate: [50, 90], status: 'idea', store: 'REI' },
      { personId: ids.maya, occasionId: xmas.id, title: 'Linen apron for the pottery studio', estimate: [30, 45], status: 'idea', store: 'Etsy' },
    ],
    exchanges: [{
      name: `Family Secret Santa ${y}`, date: xmas.date, budget: 40,
      participants: [{ id: 'me', name: 'Me' }, { id: 'maya', name: 'Maya', personId: ids.maya }, { id: 'dev', name: 'Dev', personId: ids.dev }, { id: 'priya', name: 'Priya' }, { id: 'nana', name: 'Nana', personId: ids.nana }],
      couples: [['me', 'maya'], ['dev', 'priya']],
    }],
    received: [
      { from: 'Nana', personId: ids.nana, occasionId: lastXmas.id, item: 'Hand-knitted scarf', date: lastXmas.date, thankedOn: `${y}-01-03`, how: 'card' },
      { from: 'Aunt Rita', item: 'Cookbook', date: addDays(todayISO(now), -20) },
      { from: 'Dev', personId: ids.dev, item: 'Concert tickets', date: addDays(todayISO(now), -6) },
    ],
    settings: { region: 'us', leadDays: DEFAULT_LEAD_DAYS },
  };
  return normalizeState(raw);
}

// ---------- The store ----------

export function createStore(storage = globalThis.localStorage) {
  let state = emptyState();
  let saveError = null;
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (text) state = normalizeState(JSON.parse(text));
  } catch { /* unreadable: start empty, keep the old text untouched */ }
  const listeners = new Set();

  function save() {
    try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); saveError = null; } catch (e) { saveError = e; }
  }
  function commit(fn) {
    const result = fn(state);
    save();
    listeners.forEach(l => l(state));
    return result;
  }
  const people = () => new Set(state.people.map(p => p.id));
  const occasions = () => new Set(state.occasions.map(o => o.id));

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    isEmpty: () => !state.people.length && !state.occasions.length && !state.gifts.length,

    person: id => state.people.find(p => p.id === id) || null,
    occasion: id => state.occasions.find(o => o.id === id) || null,
    gift: id => state.gifts.find(g => g.id === id) || null,

    savePerson(data) {
      return commit(s => {
        const i = s.people.findIndex(p => p.id === data.id);
        const p = normalizePerson({ ...(i >= 0 ? s.people[i] : {}), ...data }, i >= 0 ? i : s.people.length);
        if (i >= 0) s.people[i] = p; else s.people.push(p);
        return p;
      });
    },
    /**
     * Adds Friend Atlas friends as people. A friend whose name matches an
     * unlinked person links to that person instead of adding a copy.
     * matches: entries from atlas.js matchAtlas(). Returns counts.
     */
    importFriends(matches) {
      return commit(s => {
        let added = 0, linked = 0;
        for (const { friend, linked: already, sameName } of matches) {
          if (already) continue;
          const existing = sameName && s.people.find(p => p.id === sameName.id && !p.atlasId);
          if (existing) { existing.atlasId = friend.id; existing.address = addressOf(friend); linked++; continue; }
          s.people.push(normalizePerson({ name: friend.name, relationship: 'Friend', atlasId: friend.id, address: friend }, s.people.length));
          added++;
        }
        return { added, linked };
      });
    },
    /** Refreshes linked people's saved addresses from Friend Atlas. Saves only if something changed. */
    syncAddresses(friends) {
      const updates = [];
      for (const p of state.people) {
        const f = p.atlasId && friends.find(x => x.id === p.atlasId);
        if (f && JSON.stringify(addressOf(f)) !== JSON.stringify(p.address)) updates.push([p, addressOf(f)]);
      }
      if (updates.length) commit(() => { for (const [p, a] of updates) p.address = a; });
      return updates.length;
    },
    removePerson(id) {
      commit(s => {
        s.people = s.people.filter(p => p.id !== id);
        s.gifts = s.gifts.filter(g => g.personId !== id);
        s.occasions.forEach(o => { o.recipients = o.recipients.filter(r => r.personId !== id); });
        s.received.forEach(r => { if (r.personId === id) r.personId = ''; });
        s.exchanges.forEach(x => x.participants.forEach(p => { if (p.personId === id) p.personId = ''; }));
      });
    },

    saveOccasion(data) {
      return commit(s => {
        const i = s.occasions.findIndex(o => o.id === data.id);
        const o = normalizeOccasion({ ...(i >= 0 ? s.occasions[i] : {}), ...data }, people());
        if (i >= 0) s.occasions[i] = o; else s.occasions.push(o);
        return o;
      });
    },
    removeOccasion(id) {
      commit(s => {
        s.occasions = s.occasions.filter(o => o.id !== id);
        s.gifts.forEach(g => { if (g.occasionId === id) g.occasionId = null; });
        s.received.forEach(r => { if (r.occasionId === id) r.occasionId = ''; });
      });
    },
    /** Copies an occasion one year on, with the same people and budgets. */
    repeatOccasion(id) {
      const o = state.occasions.find(x => x.id === id);
      if (!o) return null;
      const date = addYears(o.date, 1);
      const name = o.name.replace(/\b(\d{4})\b/, (m, yr) => String(+yr + 1));
      return this.saveOccasion({ ...structuredClone(o), id: uid(), date, name });
    },

    saveGift(data) {
      return commit(s => {
        const i = s.gifts.findIndex(g => g.id === data.id);
        const g = normalizeGift({ ...(i >= 0 ? s.gifts[i] : {}), ...data, updatedAt: new Date().toISOString() }, people(), occasions());
        if (!g.personId) return null;
        if (g.status === 'given' && !g.givenOn && !g.occasionId) g.givenOn = todayISO();
        if (i >= 0) s.gifts[i] = g; else s.gifts.push(g);
        return g;
      });
    },
    setStatus(id, status) {
      const g = state.gifts.find(x => x.id === id);
      if (g && STATUSES.includes(status)) this.saveGift({ ...g, status });
    },
    removeGift(id) { commit(s => { s.gifts = s.gifts.filter(g => g.id !== id); }); },

    /** Shared gifts: mark one person's share as paid back to you (or not). */
    settleShare(giftId, name, settled = true) {
      commit(s => {
        const g = s.gifts.find(x => x.id === giftId);
        const sh = g?.shares.find(x => x.name === name);
        if (sh) sh.settled = settled;
      });
    },
    /** Shared gifts: mark that you've paid back whoever paid the shop. */
    settleMine(giftId, settled = true) {
      commit(s => { const g = s.gifts.find(x => x.id === giftId); if (g?.paidBy) g.mySettled = settled; });
    },

    /** "Not for them": hides a suggestion for this person. */
    dismissIdea(personId, title) {
      commit(s => {
        const p = s.people.find(x => x.id === personId);
        const t = normalize(title);
        if (p && t && !p.dismissed.includes(t)) p.dismissed.push(t);
      });
    },
    restoreIdea(personId, title) {
      commit(s => { const p = s.people.find(x => x.id === personId); if (p) p.dismissed = p.dismissed.filter(t => t !== normalize(title)); });
    },
    restoreAllIdeas(personId) {
      commit(s => { const p = s.people.find(x => x.id === personId); if (p) p.dismissed = []; });
    },

    // Secret Santa
    exchange: id => (state.exchanges || []).find(x => x.id === id) || null,
    saveExchange(data) {
      return commit(s => {
        const i = s.exchanges.findIndex(x => x.id === data.id);
        const x = normalizeExchange({ ...(i >= 0 ? s.exchanges[i] : {}), ...data });
        if (i >= 0) s.exchanges[i] = x; else s.exchanges.push(x);
        return x;
      });
    },
    removeExchange(id) { commit(s => { s.exchanges = s.exchanges.filter(x => x.id !== id); }); },

    // Thank-you notes
    saveReceived(data) {
      return commit(s => {
        const i = s.received.findIndex(r => r.id === data.id);
        const r = normalizeReceived({ ...(i >= 0 ? s.received[i] : {}), ...data }, people(), occasions());
        if (i >= 0) s.received[i] = r; else s.received.push(r);
        return r;
      });
    },
    setThanked(id, thankedOn, how) {
      commit(s => {
        const r = s.received.find(x => x.id === id);
        if (r) { r.thankedOn = thankedOn || ''; if (how !== undefined) r.how = how; }
      });
    },
    removeReceived(id) { commit(s => { s.received = s.received.filter(r => r.id !== id); }); },

    // Wrapping checklist
    toggleSupply(name, have) {
      commit(s => {
        s.wrap.have = s.wrap.have.filter(x => x !== name);
        if (have) s.wrap.have.push(name);
      });
    },
    addSupply(name) {
      const t = str(name, 60);
      if (!t) return;
      commit(s => { if (![...s.wrap.extra].some(x => x.toLowerCase() === t.toLowerCase())) s.wrap.extra.push(t); });
    },
    removeSupply(name) { commit(s => { s.wrap.extra = s.wrap.extra.filter(x => x !== name); s.wrap.have = s.wrap.have.filter(x => x !== name); }); },
    resetSupplies() { commit(s => { s.wrap.have = []; }); },

    setRegion(key) { commit(s => { s.settings.region = REGIONS[key] ? key : 'us'; }); },
    setLeadDays(n) { commit(s => { s.settings.leadDays = days(n) ?? DEFAULT_LEAD_DAYS; }); },

    exportJSON() {
      return JSON.stringify({ app: 'gift-planner', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces the list with an exported file's contents. Returns counts. */
    importJSON(text) {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.people)) throw new Error('This file is not a Gift Planner export.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return { people: next.people.length, occasions: next.occasions.length, gifts: next.gifts.length };
    },
    loadSample(now) { commit(s => Object.assign(s, sampleState(now))); },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings })); },
  };
}
