// Reading ingredient lines ("1 1/2 cups flour, sifted"), adding up the same
// ingredient across recipes, and guessing which store aisle it's in.
// No DOM here, so it's all unit-tested.

// ---------- Units ----------

// Volume in millilitres, weight in grams. "us" units show as cups/tbsp/tsp
// and oz/lb when added up; "metric" ones as ml/l and g/kg.
const UNITS = {
  tsp: { family: 'volume', base: 4.92892, system: 'us', aliases: ['t', 'tsp', 'tsps', 'teaspoon', 'teaspoons'] },
  tbsp: { family: 'volume', base: 14.7868, system: 'us', aliases: ['T', 'tbsp', 'tbsps', 'tbs', 'tbl', 'tablespoon', 'tablespoons'] },
  cup: { family: 'volume', base: 236.588, system: 'us', aliases: ['c', 'cup', 'cups'] },
  'fl oz': { family: 'volume', base: 29.5735, system: 'us', aliases: ['fl oz', 'fl. oz', 'floz', 'fluid ounce', 'fluid ounces'] },
  pint: { family: 'volume', base: 473.176, system: 'us', aliases: ['pt', 'pint', 'pints'] },
  quart: { family: 'volume', base: 946.353, system: 'us', aliases: ['qt', 'quart', 'quarts'] },
  gallon: { family: 'volume', base: 3785.41, system: 'us', aliases: ['gal', 'gallon', 'gallons'] },
  ml: { family: 'volume', base: 1, system: 'metric', aliases: ['ml', 'mls', 'milliliter', 'milliliters', 'millilitre', 'millilitres'] },
  l: { family: 'volume', base: 1000, system: 'metric', aliases: ['l', 'liter', 'liters', 'litre', 'litres'] },
  g: { family: 'weight', base: 1, system: 'metric', aliases: ['g', 'gr', 'gram', 'grams'] },
  kg: { family: 'weight', base: 1000, system: 'metric', aliases: ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms'] },
  oz: { family: 'weight', base: 28.3495, system: 'us', aliases: ['oz', 'ounce', 'ounces'] },
  lb: { family: 'weight', base: 453.592, system: 'us', aliases: ['lb', 'lbs', 'pound', 'pounds'] },
};
// Counted units: they only add up with the same unit (2 cans + 1 can).
const EACH = {
  clove: ['clove', 'cloves'], can: ['can', 'cans', 'tin', 'tins'], jar: ['jar', 'jars'], bottle: ['bottle', 'bottles'],
  package: ['package', 'packages', 'pkg', 'pkgs', 'pack', 'packs', 'packet', 'packets'], bag: ['bag', 'bags'], box: ['box', 'boxes'],
  bunch: ['bunch', 'bunches'], head: ['head', 'heads'], stalk: ['stalk', 'stalks'], sprig: ['sprig', 'sprigs'],
  slice: ['slice', 'slices'], piece: ['piece', 'pieces', 'pc', 'pcs'], stick: ['stick', 'sticks'], loaf: ['loaf', 'loaves'],
  fillet: ['fillet', 'fillets'], handful: ['handful', 'handfuls'], pinch: ['pinch', 'pinches'], dash: ['dash', 'dashes'],
  dozen: ['dozen'], block: ['block', 'blocks'], container: ['container', 'containers'], tub: ['tub', 'tubs'],
};
const UNIT_OF = new Map();
for (const [u, def] of Object.entries(UNITS)) for (const a of def.aliases) UNIT_OF.set(a === 'T' ? 'T' : a.toLowerCase(), u);
for (const [u, list] of Object.entries(EACH)) for (const a of list) UNIT_OF.set(a, u);

export const unitInfo = u => UNITS[u] || null;

/** "Cups" -> "cup", "T" -> "tbsp" (a capital T is a tablespoon), unknown -> null. */
export function unitOf(word) {
  if (!word) return null;
  const w = word.replace(/\.$/, '');
  if (w === 'T') return 'tbsp';
  return UNIT_OF.get(w.toLowerCase()) || null;
}

// ---------- Numbers ----------

const FRACTIONS = { '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8, '⅕': 1 / 5, '⅙': 1 / 6 };
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, half: 0.5 };

/** "1 1/2" -> 1.5, "1½" -> 1.5, "0,5" -> 0.5, "3/4" -> 0.75. NaN if unreadable. */
export function readNumber(s) {
  const t = String(s).trim().replace(/[¼½¾⅓⅔⅛⅜⅝⅞⅕⅙]/g, m => ` ${FRACTIONS[m]}`).trim();
  let total = 0, any = false;
  for (const part of t.split(/\s+/)) {
    let v;
    if (/^\d+\/\d+$/.test(part)) { const [a, b] = part.split('/').map(Number); v = b ? a / b : NaN; }
    else if (/^\d*[.,]?\d+$/.test(part)) v = Number(part.replace(',', '.'));
    else return NaN;
    total += v; any = true;
  }
  return any ? total : NaN;
}

const NICE = [[1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞']];

/** 1.5 -> "1½", 0.333 -> "⅓", 2 -> "2", 2.37 -> "2.4". */
export function formatQty(n, { fractions = true } = {}) {
  if (!Number.isFinite(n) || n <= 0) return '';
  const whole = Math.floor(n + 1e-9);
  const rest = n - whole;
  if (rest < 0.02) return String(whole);
  if (rest > 0.98) return String(whole + 1);
  if (fractions && n < 20) {
    const hit = NICE.find(([v]) => Math.abs(v - rest) < 0.03);
    if (hit) return `${whole || ''}${hit[1]}`;
  }
  const digits = n >= 10 ? 0 : 1;
  return String(Math.round(n * 10 ** digits) / 10 ** digits);
}

// ---------- Names ----------

// Words that describe how it's cut or its size rather than what to buy.
const PREP = new Set(['chopped', 'diced', 'minced', 'sliced', 'finely', 'roughly', 'coarsely', 'thinly', 'freshly', 'large', 'small',
  'medium', 'big', 'heaping', 'heaped', 'level', 'packed', 'lightly', 'peeled', 'cubed', 'crushed', 'halved', 'quartered', 'trimmed',
  'rinsed', 'drained', 'softened', 'melted', 'beaten', 'room-temperature', 'cooked', 'uncooked', 'whole', 'fresh', 'about', 'approx',
  'approximately', 'extra', 'good', 'quality', 'ripe', 'boneless', 'skinless']);
// Words that already end in s but aren't plurals.
const KEEP_S = new Set(['hummus', 'couscous', 'asparagus', 'molasses', 'swiss', 'brussels', 'grits', 'oats', 'lentils', 'chickpeas',
  'greens', 'citrus', 'bass', 'watercress', 'cress', 'floss', 'glass', 'harissa', 'series', 'species', 'bitters', 'jus', 'nachos',
  'quinoa', 'sprinkles', 'pancakes', 'noodles', 'tortilla chips', 'chips', 'crisps', 'peas', 'beans', 'oats', 'brussels sprouts',
  'sprouts', 'raisins', 'walnuts', 'almonds', 'pecans', 'cashews', 'peanuts', 'pistachios', 'capers', 'olives', 'scallions', 'grapes',
  'cranberries', 'blueberries', 'raspberries', 'strawberries', 'blackberries', 'cherries', 'dates', 'figs', 'prunes', 'sardines',
  'anchovies', 'shrimp', 'mussels', 'clams', 'oysters', 'scallops', 'crackers', 'pretzels', 'cornflakes', 'rolled oats']);

/** "Tomatoes" -> "tomato", "berries" -> "berry"; words like "oats" or "peas" stay as they are. */
export function singular(word) {
  const w = word.toLowerCase();
  if (KEEP_S.has(w) || w.length < 4) return w;
  if (/ies$/.test(w)) return `${w.slice(0, -3)}y`;
  if (/(tomato|potato|mango|avocado)es$/.test(w)) return w.slice(0, -2);
  if (/leaves$/.test(w)) return w.replace(/leaves$/, 'leaf');
  if (/(ch|sh|x|ss)es$/.test(w)) return w.slice(0, -2);
  if (/[^su]s$/.test(w)) return w.slice(0, -1);
  return w;
}

/** The word list for "2 Large Red Onions (diced)" -> "red onion": what to match and add up by. */
export function nameKey(name) {
  let words = String(name).toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}\s'&-]/gu, ' ')
    .split(/\s+/).filter(Boolean);
  while (words.length > 1 && (PREP.has(words[0]) || words[0] === 'of' || words[0] === 'and')) words = words.slice(1);
  words = words.filter((w, i) => !(PREP.has(w) && i < words.length - 1 && /ly$|ed$/.test(w)));
  const whole = words.join(' ');
  if (KEEP_S.has(whole)) return whole;
  if (words.length) words[words.length - 1] = singular(words[words.length - 1]);
  return words.join(' ');
}

// Size and knife words dropped from the name shown on the shopping list.
const DROP = new Set(['chopped', 'diced', 'minced', 'sliced', 'finely', 'roughly', 'coarsely', 'thinly', 'large', 'small', 'medium',
  'big', 'heaping', 'heaped', 'level', 'packed', 'lightly', 'peeled', 'cubed', 'crushed', 'halved', 'quartered', 'trimmed', 'rinsed',
  'drained', 'softened', 'melted', 'beaten', 'about', 'approx', 'approximately', 'and']);
/** "large eggs" -> "eggs", "finely chopped red onion" -> "red onion". */
export function displayName(name) {
  const words = String(name).split(/\s+/);
  let i = 0;
  while (i < words.length - 1 && DROP.has(words[i].toLowerCase())) i++;
  return words.slice(i).join(' ');
}

const tidy = s => s.replace(/\s+/g, ' ').replace(/^[\s,;:-]+|[\s,;:-]+$/g, '');
export const capitalize = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ---------- Reading a line ----------

const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*[.,]?\d+\s*[¼½¾⅓⅔⅛⅜⅝⅞⅕⅙]?|[¼½¾⅓⅔⅛⅜⅝⅞⅕⅙])`;
const QTY_RE = new RegExp(String.raw`^(${NUM})(?:\s*(?:-|–|to|or)\s*(${NUM}))?\s*`, 'i');
const NOTE_RE = /\b(to taste|as needed|for serving|for garnish|for frying|optional|if desired|or more|plus more)\b.*$/i;

/**
 * Reads one ingredient line.
 * "1 1/2 cups flour, sifted" -> { qty: 1.5, unit: 'cup', name: 'flour', note: 'sifted', key: 'flour' }
 * "2 (14 oz) cans diced tomatoes" -> { qty: 2, unit: 'can', name: 'diced tomatoes', note: '14 oz', ... }
 * "Salt to taste" -> { qty: null, unit: '', name: 'Salt', note: 'to taste' }
 * A range ("2-3 cloves") takes the larger number so you buy enough.
 */
export function parseLine(line) {
  let s = String(line ?? '').replace(/\s+/g, ' ').trim()
    .replace(/^[-*•·▢□☐]\s*/, '')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2'); // "200g" -> "200 g"
  const raw = s;
  const notes = [];
  // "Juice of 2 limes", "zest of 1 lemon" -> 2 limes (juice)
  const of = s.match(/^(juice|zest|juice and zest|zest and juice)\s+of\s+(.+)$/i);
  if (of) { s = of[2]; notes.push(of[1].toLowerCase()); }
  let qty = null, unit = '';

  const m = s.match(QTY_RE);
  if (m) {
    const a = readNumber(m[1]), b = m[2] ? readNumber(m[2]) : NaN;
    qty = Number.isFinite(b) ? Math.max(a, b) : a;
    if (!Number.isFinite(qty)) qty = null;
    s = s.slice(m[0].length);
  } else {
    const w = s.match(/^(an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half)\s+(?=\S)/i);
    if (w) {
      // "a pinch of salt" and "two onions", but not "a little oil"
      const after = s.slice(w[0].length).split(/\s+/)[0];
      if (!/^(little|few|bit|splash|drizzle|good|couple|handful|lot)$/i.test(after) || unitOf(after)) {
        qty = WORDS[w[1].toLowerCase()];
        s = s.slice(w[0].length);
      }
    }
  }

  // A size in brackets right after the number: "2 (14 oz) cans"
  s = s.replace(/^\(([^)]*)\)\s*/, (_, inner) => { notes.push(inner.trim()); return ''; });

  // The unit: one or two words ("fl oz", "fluid ounces")
  const words = s.split(' ');
  const two = words.slice(0, 2).join(' ').replace(/\./g, '').toLowerCase();
  if (qty != null || /^(pinch|dash|handful)$/i.test(words[0])) {
    if (UNIT_OF.has(two) && UNITS[UNIT_OF.get(two)]) { unit = UNIT_OF.get(two); words.splice(0, 2); }
    else if (words.length > 1 && unitOf(words[0])) { unit = unitOf(words[0]); words.splice(0, 1); }
    if (unit === 'dozen' && qty != null) { qty *= 12; unit = ''; }
    if (unit && qty == null) qty = 1;
  }
  s = words.join(' ').replace(/^of\s+/i, '');

  // Notes: after a comma, in brackets, or "to taste" and friends
  s = s.replace(/\(([^)]*)\)/g, (_, inner) => { notes.push(inner.trim()); return ' '; });
  const comma = s.indexOf(',');
  if (comma > 0) { notes.push(s.slice(comma + 1).trim()); s = s.slice(0, comma); }
  const nm = s.match(NOTE_RE);
  if (nm && nm.index > 0) { notes.unshift(nm[0].trim()); s = s.slice(0, nm.index); }
  s = tidy(s);
  const name = s || tidy(raw);
  // Canned tomatoes and fresh ones are different things to buy.
  let key = nameKey(name).replace(/^ground (black|white) pepper$/, '$1 pepper');
  if (unit === 'can' && !/^canned /.test(key)) key = `canned ${key}`;
  return { qty, unit, name: unit === 'can' ? name : displayName(name), note: tidy(notes.filter(Boolean).join(', ')), key, raw };
}

/** Lines from a text box: one per line, blank lines and headings like "For the sauce:" left out. */
export function parseLines(text) {
  return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !/:$/.test(l)).flatMap(l => {
    // "Salt and pepper" is two things to buy (or already have)
    const sp = l.match(/^(?:[-*•]\s*)?(salt)\s*(?:and|&|\+)\s*((?:freshly ground |ground )?(?:black )?pepper)\b(.*)$/i);
    return sp ? [parseLine(`${sp[1]}${sp[3]}`), parseLine(`${sp[2]}${sp[3]}`)] : [parseLine(l)];
  });
}

// ---------- Adding up ----------

function bestUnit(family, system, base) {
  if (family === 'volume') {
    if (system === 'metric') return base >= 1000 ? 'l' : 'ml';
    if (base >= UNITS.cup.base / 4 - 0.5) return 'cup';
    if (base >= UNITS.tbsp.base - 0.1) return 'tbsp';
    return 'tsp';
  }
  if (system === 'metric') return base >= 1000 ? 'kg' : 'g';
  return base >= UNITS.lb.base - 0.5 ? 'lb' : 'oz';
}

/** "1½ cups", "3 cloves", "250 g", "2". */
export function formatAmount(qty, unit) {
  if (qty == null) return '';
  const metric = unit && UNITS[unit]?.system === 'metric';
  const q = metric && (unit === 'g' || unit === 'ml') ? String(Math.round(qty)) : formatQty(qty);
  if (!unit) return q;
  const many = qty > 1 + 1e-9;
  const US_PLURAL = { cup: 'cups', pint: 'pints', quart: 'quarts', gallon: 'gallons' };
  const word = !many ? unit : UNITS[unit] ? (US_PLURAL[unit] || unit) : (EACH[unit]?.[1] || `${unit}s`);
  return `${q} ${word}`;
}

/**
 * Adds up amounts of one ingredient: [{ qty, unit }] -> [{ qty, unit }].
 * Cups and spoons add together, as do grams and pounds; counted things (cans,
 * cloves, plain numbers) only add to the same unit. A lone unit stays as typed.
 */
export function sumAmounts(amounts) {
  const groups = new Map();
  let unmeasured = false;
  for (const { qty, unit } of amounts) {
    if (qty == null) { unmeasured = true; continue; }
    const def = UNITS[unit];
    const k = def ? def.family : `each:${unit || ''}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ qty, unit });
  }
  const out = [];
  for (const [k, list] of groups) {
    const units = new Set(list.map(a => a.unit));
    if (units.size === 1 || !k.startsWith('volume') && !k.startsWith('weight')) {
      out.push({ qty: list.reduce((t, a) => t + a.qty, 0), unit: list[0].unit });
      continue;
    }
    const base = list.reduce((t, a) => t + a.qty * UNITS[a.unit].base, 0);
    const metric = list.filter(a => UNITS[a.unit].system === 'metric').length;
    const system = metric * 2 > list.length ? 'metric' : 'us';
    const u = bestUnit(k, system, base);
    out.push({ qty: base / UNITS[u].base, unit: u });
  }
  // Weights first, then volumes, then counts
  const rank = u => (UNITS[u]?.family === 'weight' ? 0 : UNITS[u] ? 1 : 2);
  out.sort((a, b) => rank(a.unit) - rank(b.unit));
  return { amounts: out, unmeasured };
}

// ---------- Aisles ----------

export const DEFAULT_AISLES = [
  { id: 'produce', name: 'Fruit & veg', emoji: '🥬' },
  { id: 'bakery', name: 'Bakery', emoji: '🥖' },
  { id: 'meat', name: 'Meat & fish', emoji: '🥩' },
  { id: 'deli', name: 'Deli', emoji: '🧀' },
  { id: 'dairy', name: 'Dairy & eggs', emoji: '🥛' },
  { id: 'frozen', name: 'Frozen', emoji: '🧊' },
  { id: 'pasta', name: 'Pasta, rice & grains', emoji: '🍝' },
  { id: 'canned', name: 'Canned & jars', emoji: '🥫' },
  { id: 'baking', name: 'Baking', emoji: '🧁' },
  { id: 'spices', name: 'Spices & seasonings', emoji: '🧂' },
  { id: 'condiments', name: 'Oils, sauces & condiments', emoji: '🫙' },
  { id: 'international', name: 'International', emoji: '🌮' },
  { id: 'breakfast', name: 'Breakfast & cereal', emoji: '🥣' },
  { id: 'snacks', name: 'Snacks & nuts', emoji: '🥨' },
  { id: 'drinks', name: 'Drinks', emoji: '🧃' },
  { id: 'household', name: 'Household', emoji: '🧻' },
  { id: 'other', name: 'Other', emoji: '🛒' },
];

// Keyword -> aisle. The longest match wins, so "chicken broth" (canned)
// beats "chicken" (meat) and "garlic powder" (spices) beats "garlic".
// Comma-separated phrases. Ambiguous words go where you'd usually find them
// (fresh ginger and garlic in produce; "ground ginger" in spices).
const AISLE_WORDS = {
  produce: 'apple, apricot, artichoke, arugula, rocket, asparagus, avocado, banana, basil, bean sprouts, beet, beetroot, bell pepper, red pepper, green pepper, yellow pepper, berry, blackberries, blueberries, bok choy, broccoli, brussels sprouts, cabbage, cantaloupe, carrot, cauliflower, celery, chard, cherries, chives, cilantro, fresh coriander, clementine, corn on the cob, cucumber, dates, dill, eggplant, aubergine, endive, fennel, figs, garlic, ginger, fresh ginger, grapes, grapefruit, green beans, green onion, spring onion, scallions, jalapeño, jalapeno, serrano, poblano, habanero, chili pepper, chile, kale, kiwi, leek, lemon, lemongrass, lettuce, romaine, lime, mango, melon, mint, mushroom, nectarine, okra, onion, red onion, orange, parsley, parsnip, snap peas, snow peas, peach, pear, persimmon, pineapple, plum, pomegranate, potato, sweet potato, pumpkin, radish, raspberries, rhubarb, rosemary, sage, shallot, spinach, baby spinach, squash, butternut squash, strawberries, tangerine, thyme, tomato, cherry tomato, turnip, watercress, watermelon, yam, zucchini, courgette, mixed greens, salad greens, salad, coleslaw mix, lemon juice, lime juice, lemon zest, lime zest, fresh herbs',
  bakery: 'bread, baguette, bagel, bun, roll, croissant, pita, naan, tortilla, flour tortilla, corn tortilla, wrap, english muffin, brioche, sourdough, ciabatta, focaccia, hamburger bun, hot dog bun, loaf, flatbread, breadcrumbs, bread crumbs',
  meat: 'beef, steak, ground beef, minced beef, mince, chicken, chicken breast, chicken thigh, chicken wings, whole chicken, turkey, ground turkey, pork, pork chop, pork shoulder, pork tenderloin, bacon, ham, sausage, italian sausage, lamb, veal, salmon, tuna steak, cod, tilapia, shrimp, prawns, fish, white fish, halibut, trout, scallops, crab, lobster, mussels, clams, oysters, duck, chorizo, brisket, ribs, meatballs, ground pork, ground chicken',
  deli: 'salami, pepperoni, prosciutto, deli meat, sliced turkey, roast beef, hummus, rotisserie chicken, pastrami',
  dairy: 'milk, whole milk, butter, unsalted butter, salted butter, cheese, cheddar, mozzarella, parmesan, parmigiano, pecorino, feta, goat cheese, ricotta, cottage cheese, cream cheese, sour cream, cream, heavy cream, double cream, single cream, whipping cream, half and half, yogurt, yoghurt, greek yogurt, egg, buttermilk, ghee, brie, gouda, swiss cheese, monterey jack, pepper jack, provolone, mascarpone, creme fraiche, crème fraîche, kefir, oat milk, almond milk, soy milk, shredded cheese, grated cheese, tofu, tempeh, halloumi, paneer',
  frozen: 'ice cream, frozen peas, peas, frozen corn, frozen spinach, frozen berries, frozen fruit, frozen vegetables, puff pastry, phyllo, filo, ice, edamame, hash browns, waffles',
  pasta: 'pasta, spaghetti, penne, linguine, fettuccine, macaroni, rigatoni, fusilli, farfalle, lasagna, lasagne, lasagna noodles, noodles, egg noodles, rice noodles, ramen, udon, soba, rice, white rice, brown rice, basmati, basmati rice, jasmine rice, arborio, arborio rice, quinoa, couscous, bulgur, farro, barley, orzo, lentils, red lentils, green lentils, gnocchi, tortellini, ravioli',
  canned: 'diced tomatoes, crushed tomatoes, chopped tomatoes, whole tomatoes, plum tomatoes, tomato paste, tomato puree, tomato sauce, passata, black beans, kidney beans, pinto beans, cannellini beans, white beans, butter beans, navy beans, baked beans, chickpeas, garbanzo beans, refried beans, coconut milk, broth, stock, chicken broth, beef broth, vegetable broth, chicken stock, vegetable stock, beef stock, bouillon, stock cube, canned tuna, tuna, soup, sweetcorn, corn, corn kernels, artichoke hearts, roasted red peppers, pickles, olives, black olives, kalamata olives, capers, sun-dried tomatoes, evaporated milk, condensed milk, pumpkin puree, applesauce, jam, jelly, beans',
  baking: 'flour, all-purpose flour, plain flour, self-raising flour, bread flour, whole wheat flour, sugar, white sugar, granulated sugar, caster sugar, brown sugar, powdered sugar, icing sugar, baking soda, bicarbonate of soda, baking powder, yeast, cornstarch, corn starch, cornflour, cocoa, cocoa powder, chocolate chips, chocolate, dark chocolate, vanilla, vanilla extract, almond extract, honey, maple syrup, molasses, sprinkles, cornmeal, polenta, shortening, gelatin, shredded coconut, desiccated coconut',
  spices: 'salt, kosher salt, sea salt, table salt, pepper, black pepper, ground black pepper, white pepper, salt and pepper, cumin, ground cumin, cumin seeds, paprika, smoked paprika, chili powder, chilli powder, cayenne, cayenne pepper, cinnamon, ground cinnamon, cinnamon stick, nutmeg, turmeric, curry powder, garam masala, dried oregano, oregano, dried basil, dried thyme, dried parsley, dried rosemary, bay leaf, red pepper flakes, chili flakes, chilli flakes, crushed red pepper, garlic powder, onion powder, ground ginger, allspice, ground cloves, cardamom, ground coriander, coriander seeds, fennel seeds, mustard seeds, italian seasoning, taco seasoning, cajun seasoning, seasoning, everything bagel seasoning, za’atar, sumac, five spice, chinese five spice, star anise, saffron, peppercorns, chili, dried chili',
  condiments: 'oil, olive oil, extra virgin olive oil, vegetable oil, canola oil, sunflower oil, sesame oil, coconut oil, avocado oil, cooking spray, vinegar, balsamic vinegar, red wine vinegar, white wine vinegar, apple cider vinegar, rice vinegar, white vinegar, soy sauce, tamari, ketchup, mustard, dijon mustard, dijon, wholegrain mustard, mayonnaise, mayo, hot sauce, sriracha, worcestershire sauce, bbq sauce, barbecue sauce, salsa, pesto, tahini, peanut butter, almond butter, fish sauce, oyster sauce, hoisin sauce, teriyaki sauce, salad dressing, ranch, relish, marinara, marinara sauce, pasta sauce, chutney, gochujang, miso, miso paste',
  international: 'taco shells, tortilla chips, enchilada sauce, curry paste, green curry paste, red curry paste, rice paper, nori, seaweed, wasabi, panko, panko breadcrumbs, kimchi, harissa, chipotle, chipotles in adobo, adobo sauce, coconut cream, tikka masala sauce, sweet chili sauce',
  breakfast: 'cereal, oats, rolled oats, porridge oats, oatmeal, granola, muesli, pancake mix, syrup',
  snacks: 'chips, crisps, crackers, pretzels, popcorn, nuts, almonds, walnuts, pecans, cashews, peanuts, pistachios, pine nuts, sunflower seeds, pumpkin seeds, chia seeds, flax seeds, flaxseed, hemp seeds, sesame seeds, raisins, dried cranberries, dried fruit, trail mix, granola bars',
  drinks: 'water, sparkling water, juice, orange juice, apple juice, coffee, tea, soda, beer, wine, red wine, white wine, cooking wine, kombucha',
  household: 'foil, aluminum foil, tin foil, plastic wrap, cling film, parchment paper, baking paper, paper towels, napkins, zip bags, trash bags, bin bags, dish soap, sponges',
};
// Lower case, plain words, last word singular, nothing dropped.
function phraseKey(s) {
  const words = String(s).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).filter(Boolean);
  const whole = words.join(' ');
  if (KEEP_S.has(whole)) return whole;
  if (words.length) words[words.length - 1] = singular(words[words.length - 1]);
  return words.join(' ');
}
const AISLE_INDEX = Object.entries(AISLE_WORDS)
  .flatMap(([aisle, text]) => text.split(',').map(p => [phraseKey(p), aisle]))
  .filter(([p]) => p)
  .sort((a, b) => b[0].length - a[0].length);

/**
 * Which aisle an ingredient is probably in: the longest dictionary phrase
 * found in its name, whole words only. "other" when nothing matches.
 */
export function guessAisle(name, unit = '') {
  const raw = ` ${phraseKey(name)} `;
  const key = ` ${nameKey(name)} `;
  if (/ frozen /.test(raw)) return 'frozen';
  if (/ (canned|tinned) /.test(raw) || unit === 'can') return 'canned';
  if (/ dried /.test(raw) && / (basil|thyme|oregano|parsley|rosemary|dill|sage|mint|herb|chili|chile) /.test(raw)) return 'spices';
  if (/ ground /.test(raw) && / (cumin|ginger|cinnamon|nutmeg|clove|coriander|cardamom|allspice|pepper|black pepper|turmeric) /.test(raw)) return 'spices';
  for (const [phrase, aisle] of AISLE_INDEX) {
    if (raw.includes(` ${phrase} `) || key.includes(` ${phrase} `)) return aisle;
  }
  return 'other';
}
