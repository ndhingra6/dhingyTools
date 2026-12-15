// What's running low, what to use soon, and reading "2 lb chicken thighs".
// No DOM here, so it's all unit-tested. Coming up and the Shopping List on
// the home page use these same functions, so they agree with this tool.
import { addDays, daysBetween, dateText } from './dates.js';
import { UNITS } from './store.js';

// ---------- Use-by dates ----------

/**
 * Where an item's use-by date stands today:
 * 'expired' (before today), 'today', 'soon' (within soonDays), 'later', or 'none' (no date).
 */
export function useByLevel(item, today, soonDays = 3) {
  if (!item?.useBy) return 'none';
  if (item.useBy < today) return 'expired';
  if (item.useBy === today) return 'today';
  return item.useBy <= addDays(today, soonDays) ? 'soon' : 'later';
}

/** Days until the use-by date (negative once it's past), or null with no date. */
export const daysLeft = (item, today) => (item?.useBy ? daysBetween(today, item.useBy) : null);

/** "Past its date 3 days ago", "Use today", "Use by tomorrow", "2 days left", "Use by Jan 4". */
export function whenText(item, today, soonDays = 3) {
  const d = daysLeft(item, today);
  if (d == null) return '';
  if (d < 0) return d === -1 ? 'Use-by date was yesterday' : `Use-by date was ${-d} days ago`;
  if (d === 0) return 'Use by today';
  if (d === 1) return 'Use by tomorrow';
  if (d <= Math.max(soonDays, 6)) return `${d} days left`;
  return `Use by ${dateText(item.useBy, today)}`;
}

/** Everything to use soon: past its date first, then by date. */
export function useSoon(items, today, soonDays = 3) {
  return items
    .filter(x => x.qty !== 0 && ['expired', 'today', 'soon'].includes(useByLevel(x, today, soonDays)))
    .sort((a, b) => a.useBy.localeCompare(b.useBy) || a.name.localeCompare(b.name));
}

// ---------- Running low ----------

/** None left. Things with no amount ("some rice") are never "out". */
export const isOut = item => item?.qty === 0;
/** Out, or down to the "running low at" amount. */
export const isLow = item => item?.qty != null && (item.qty === 0 || (item.lowAt != null && item.qty <= item.lowAt));
export const runningLow = items => items.filter(isLow).sort((a, b) => (a.qty - b.qty) || a.name.localeCompare(b.name));

// ---------- Amounts ----------

const NICE = [[1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']];
/** 1.5 -> "1½", 2 -> "2", 0.3 -> "0.3". */
export function formatQty(n) {
  if (!Number.isFinite(n)) return '';
  const whole = Math.floor(n + 1e-9);
  const rest = n - whole;
  if (rest < 0.01) return String(whole);
  const hit = NICE.find(([v]) => Math.abs(v - rest) < 0.01);
  if (hit) return `${whole || ''}${hit[1]}`;
  return String(Math.round(n * 100) / 100);
}

/** "can" -> "cans" when there's more than one. */
export function unitWord(unit, qty) {
  const u = UNITS.find(x => x[0] === unit);
  if (!u || !unit) return '';
  return qty != null && qty > 1 + 1e-9 ? u[2] : u[1];
}

/** "2 cans", "1½ lb", "3", "None left", "Some". */
export function qtyText(item) {
  if (item.qty == null) return 'Some';
  if (item.qty === 0) return 'None left';
  const w = unitWord(item.unit, item.qty);
  return w ? `${formatQty(item.qty)} ${w}` : formatQty(item.qty);
}

/** The step the − and + buttons use: 1, or ¼ lb / 100 g / ½ cup for things you weigh or measure. */
export function stepOf(item) {
  return { lb: 0.25, kg: 0.25, g: 100, oz: 4, ml: 100, l: 0.5, cup: 0.5, gallon: 0.25, quart: 0.5 }[item.unit] || 1;
}

// ---------- Reading what you type ----------

const WORD_UNITS = new Map();
for (const [id, one, many] of UNITS) if (id) for (const w of [id, one, many]) WORD_UNITS.set(w.toLowerCase(), id);
for (const [w, id] of Object.entries({
  pound: 'lb', pounds: 'lb', lbs: 'lb', ounce: 'oz', ounces: 'oz', gram: 'g', grams: 'g', kilo: 'kg', kilos: 'kg',
  tin: 'can', tins: 'can', pack: 'package', packs: 'package', pkg: 'package', packet: 'package', packets: 'package',
  litre: 'l', litres: 'l', liter: 'l', liters: 'l', qt: 'quart', gal: 'gallon', tub: 'container', tubs: 'container',
  portion: 'serving', portions: 'serving',
})) WORD_UNITS.set(w, id);
const FRAC = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

/**
 * Reads a quick line: "2 lb chicken thighs" -> { qty: 2, unit: 'lb', name: 'chicken thighs' },
 * "3 cans of black beans" -> { qty: 3, unit: 'can', name: 'black beans' }, "Rice" -> { qty: null, unit: '', name: 'Rice' }.
 */
export function parseQuick(text) {
  let s = String(text ?? '').replace(/\s+/g, ' ').trim();
  let qty = null, unit = '';
  const m = s.match(/^(\d+(?:[.,]\d+)?(?:\s*[¼½¾⅓⅔])?|[¼½¾⅓⅔]|\d+\/\d+)\s*(?:x\s+)?/i);
  if (m) {
    const t = m[1].replace(',', '.');
    if (t.includes('/')) { const [a, b] = t.split('/').map(Number); qty = b ? a / b : null; }
    else qty = Number(t.replace(/[¼½¾⅓⅔]/g, '').trim() || 0) + (FRAC[t.match(/[¼½¾⅓⅔]/)?.[0]] || 0);
    s = s.slice(m[0].length);
    const word = s.split(' ')[0]?.toLowerCase().replace(/\.$/, '');
    if (word && WORD_UNITS.has(word) && s.includes(' ')) { unit = WORD_UNITS.get(word); s = s.slice(s.indexOf(' ') + 1); }
    s = s.replace(/^of\s+/i, '');
  }
  if (qty != null) qty = Math.round(qty * 100) / 100;
  const name = s ? s[0].toUpperCase() + s.slice(1) : '';
  return { qty, unit, name };
}

// Words that say where something usually lives. The longest match wins.
const PLACE_WORDS = {
  freezer: ['frozen', 'ice cream', 'popsicle', 'ice pop', 'freezer', 'ice'],
  fridge: ['milk', 'butter', 'cheese', 'yogurt', 'yoghurt', 'egg', 'eggs', 'cream', 'sour cream', 'cream cheese', 'tofu', 'ham', 'bacon',
    'chicken', 'beef', 'pork', 'steak', 'turkey', 'sausage', 'salmon', 'fish', 'shrimp', 'lettuce', 'spinach', 'kale', 'berries',
    'strawberries', 'blueberries', 'grapes', 'carrots', 'celery', 'broccoli', 'cucumber', 'peppers', 'hummus', 'salsa', 'juice',
    'leftovers', 'deli', 'hot dogs', 'kimchi', 'tortillas', 'mayo', 'mayonnaise', 'half and half', 'buttermilk', 'kefir', 'cilantro', 'parsley'],
  pantry: ['canned', 'can of', 'chicken broth', 'beef broth', 'chicken stock', 'chicken noodle soup', 'canned chicken', 'tuna', 'beans', 'rice', 'pasta', 'flour', 'sugar', 'cereal', 'oats', 'crackers', 'chips', 'peanut butter',
    'oil', 'vinegar', 'soup', 'broth', 'stock', 'tomato sauce', 'coffee', 'tea', 'spice', 'salt', 'onions', 'potatoes', 'garlic',
    'bread', 'nuts', 'honey', 'syrup', 'noodles', 'ramen', 'lentils', 'quinoa'],
};
const PLACE_INDEX = Object.entries(PLACE_WORDS).flatMap(([place, words]) => words.map(w => [w, place])).sort((a, b) => b[0].length - a[0].length);

/** Where something probably goes: "frozen peas" -> freezer, "milk" -> fridge, else `fallback`. */
export function guessPlace(name, fallback = 'pantry') {
  const s = ` ${String(name).toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ')} `;
  if (/ frozen /.test(s)) return 'freezer';
  for (const [w, place] of PLACE_INDEX) if (s.includes(` ${w} `)) return place;
  return fallback;
}

const EMOJI_WORDS = [
  ['ice cream', '🍨'], ['frozen pizza', '🍕'], ['pizza', '🍕'], ['peas', '🫛'], ['milk', '🥛'], ['cheese', '🧀'], ['butter', '🧈'], ['egg', '🥚'],
  ['yogurt', '🥣'], ['chicken', '🍗'], ['turkey', '🦃'], ['beef', '🥩'], ['steak', '🥩'], ['pork', '🥓'], ['bacon', '🥓'], ['sausage', '🌭'],
  ['hot dog', '🌭'], ['fish', '🐟'], ['salmon', '🐟'], ['shrimp', '🍤'], ['bread', '🍞'], ['bagel', '🥯'], ['tortilla', '🫓'], ['rice', '🍚'],
  ['pasta', '🍝'], ['spaghetti', '🍝'], ['noodle', '🍜'], ['ramen', '🍜'], ['soup', '🥫'], ['beans', '🫘'], ['canned', '🥫'], ['broth', '🥫'],
  ['tomato', '🍅'], ['potato', '🥔'], ['onion', '🧅'], ['garlic', '🧄'], ['carrot', '🥕'], ['broccoli', '🥦'], ['corn', '🌽'], ['lettuce', '🥬'],
  ['spinach', '🥬'], ['pepper', '🫑'], ['avocado', '🥑'], ['apple', '🍎'], ['banana', '🍌'], ['orange', '🍊'], ['lemon', '🍋'], ['berries', '🫐'],
  ['strawberr', '🍓'], ['grape', '🍇'], ['cereal', '🥣'], ['oats', '🥣'], ['flour', '🌾'], ['sugar', '🧂'], ['salt', '🧂'], ['oil', '🫒'],
  ['honey', '🍯'], ['peanut butter', '🥜'], ['nuts', '🥜'], ['coffee', '☕'], ['tea', '🍵'], ['juice', '🧃'], ['water', '💧'], ['chips', '🍟'],
  ['fries', '🍟'], ['cookie', '🍪'], ['chocolate', '🍫'], ['cake', '🍰'], ['leftover', '🍱'], ['dumpling', '🥟'], ['waffle', '🧇'],
];
/** A likely emoji for a name, or '' when nothing fits. */
export function guessEmoji(name) {
  const s = String(name).toLowerCase();
  return EMOJI_WORDS.find(([w]) => s.includes(w))?.[1] || '';
}
export const emojiFor = item => item.emoji || guessEmoji(item.name) || { pantry: '🥫', fridge: '🥛', freezer: '🧊' }[item.place] || '🥫';

// ---------- Lists ----------

/** Sort: 'date' (soonest use-by first, no date last), 'name', or 'new' (added most recently). */
export function sortItems(items, how = 'date') {
  const byName = (a, b) => a.name.localeCompare(b.name);
  const list = [...items];
  if (how === 'name') return list.sort(byName);
  if (how === 'new') return list.sort((a, b) => b.addedOn.localeCompare(a.addedOn) || byName(a, b));
  return list.sort((a, b) => (a.useBy || '9999').localeCompare(b.useBy || '9999') || byName(a, b));
}

/** Plain text of what's on hand, for a note or a message. */
export function asText(items, places) {
  const lines = ['What’s on hand'];
  for (const p of places) {
    const list = items.filter(x => x.place === p.id && x.qty !== 0);
    if (!list.length) continue;
    lines.push('', p.name.toUpperCase());
    for (const x of sortItems(list, 'name')) lines.push(`- ${x.name}${x.qty != null ? ` (${qtyText(x)})` : ''}${x.useBy ? `, use by ${x.useBy}` : ''}`);
  }
  return lines.join('\n');
}
