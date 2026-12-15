// Gift history and ages. Pure helpers with no DOM, so they are unit-tested.
//   - When a gift happened (its occasion's date, else the day it was given).
//   - What you've given each person, by year.
//   - Whether a new idea is too close to something you've already given.
//   - A person's age on a given day, from an optional birth year.
import { normalize } from './ideas.js';
import { parseISO, todayISO } from './dates.js';

/** The day a gift belongs to: its occasion, else when it was given, else when it was last changed. */
export function giftDate(state, g) {
  const o = g.occasionId ? state.occasions.find(x => x.id === g.occasionId) : null;
  if (o) return o.date;
  if (g.givenOn) return g.givenOn;
  return (g.updatedAt || g.createdAt || todayISO()).slice(0, 10);
}

/** A gift counts as given once it is marked Given, or its occasion is over and it was paid for. */
export function isGiven(state, g, now = new Date()) {
  if (g.status === 'given') return true;
  if (g.status === 'idea') return false;
  const o = g.occasionId ? state.occasions.find(x => x.id === g.occasionId) : null;
  return !!o && o.date < todayISO(now);
}

/**
 * What you've given one person, newest year first:
 * [{ year, gifts: [{ gift, date, occasion }] }].
 */
export function giftHistory(state, personId, now = new Date()) {
  const byYear = new Map();
  for (const g of state.gifts) {
    if (g.personId !== personId || !isGiven(state, g, now)) continue;
    const date = giftDate(state, g);
    const year = +date.slice(0, 4);
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push({ gift: g, date, occasion: g.occasionId ? state.occasions.find(o => o.id === g.occasionId) || null : null });
  }
  return [...byYear.entries()].sort((a, b) => b[0] - a[0])
    .map(([year, gifts]) => ({ year, gifts: gifts.sort((a, b) => b.date.localeCompare(a.date)) }));
}

// ---------- "Too close to an old gift" ----------

// Words that don't say what a gift is.
const FILLER = new Set(('a an the of for with and or in on to from by set kit pack pair box gift gifts personalised personalized '
  + 'custom premium luxury deluxe mini small large big new my her his their our your two three 2 3 4 5 6 12 one').split(' '));
const singular = w => (w.length > 3 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

/** The words that say what a gift is: lower case, singular, no filler. */
export function giftWords(title) {
  return normalize(title).split(' ').map(singular).filter(w => w.length > 1 && !FILLER.has(w));
}

/**
 * How alike two gift titles are, 0 to 1. Shared words count (Jaccard), and
 * two gifts that are the same kind of thing ("wool socks", "running socks")
 * score at least 0.6.
 */
export function similarity(a, b) {
  const A = giftWords(a), B = giftWords(b);
  if (!A.length || !B.length) return 0;
  const sa = new Set(A), sb = new Set(B);
  let shared = 0;
  for (const w of sa) if (sb.has(w)) shared++;
  let score = shared / (sa.size + sb.size - shared);
  const headA = A.at(-1), headB = B.at(-1);
  if (headA === headB && headA.length >= 3) score = Math.max(score, 0.6);
  return Math.round(score * 100) / 100;
}

export const SIMILAR_AT = 0.5;

/**
 * Gifts already given to this person that a new idea is too close to,
 * closest first: [{ gift, date, score }]. ignoreId skips the gift being edited.
 */
export function similarPastGifts(state, personId, title, { ignoreId = null, now = new Date() } = {}) {
  if (!title || !personId) return [];
  const out = [];
  for (const g of state.gifts) {
    if (g.personId !== personId || g.id === ignoreId || !isGiven(state, g, now)) continue;
    const score = similarity(title, g.title);
    if (score >= SIMILAR_AT) out.push({ gift: g, date: giftDate(state, g), score });
  }
  return out.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date));
}

// ---------- Ages ----------

/**
 * Age on a day, from a birth year and (if known) the 'MM-DD' birthday.
 * Without a birthday, it's the age they turn that year. null when unknown.
 */
export function ageOn(birthYear, birthday, iso) {
  if (!birthYear) return null;
  const d = parseISO(iso);
  if (!d) return null;
  let age = d.getFullYear() - birthYear;
  if (birthday) {
    const [m, day] = birthday.split('-').map(Number);
    if (d.getMonth() + 1 < m || (d.getMonth() + 1 === m && d.getDate() < day)) age--;
  }
  return age >= 0 && age < 130 ? age : null;
}

/** A child's age to shop for: at the given occasion date, else today. */
export function shoppingAge(person, iso) {
  return ageOn(person?.birthYear, person?.birthday, iso);
}
