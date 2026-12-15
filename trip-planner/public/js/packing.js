// Packing list templates. A template item is { n: name, c: category, q: qty,
// per: 'night' | 'day' }; with `per`, the quantity follows the trip's length
// (q extra on top), capped so a long trip doesn't ask for 30 pairs of socks.
// No DOM, so unit-tested.

export const CATEGORIES = ['Clothes', 'Toiletries', 'Tech', 'Documents', 'Gear', 'Other'];

export const TEMPLATES = {
  basics: {
    label: 'Basics', blurb: 'Clothes, toiletries, chargers and documents for any trip',
    items: [
      { n: 'Underwear', c: 'Clothes', per: 'night', q: 1 },
      { n: 'Socks', c: 'Clothes', per: 'night', q: 1 },
      { n: 'Tops', c: 'Clothes', per: 'day' },
      { n: 'Pants or shorts', c: 'Clothes', per: 'half' },
      { n: 'Sleepwear', c: 'Clothes' },
      { n: 'Light jacket', c: 'Clothes' },
      { n: 'Toothbrush and toothpaste', c: 'Toiletries' },
      { n: 'Deodorant', c: 'Toiletries' },
      { n: 'Shampoo and body wash', c: 'Toiletries' },
      { n: 'Razor', c: 'Toiletries' },
      { n: 'Medications', c: 'Toiletries' },
      { n: 'Phone charger', c: 'Tech' },
      { n: 'Headphones', c: 'Tech' },
      { n: 'Power bank', c: 'Tech' },
      { n: 'Wallet and cards', c: 'Documents' },
      { n: 'Driver’s license or passport', c: 'Documents' },
      { n: 'Tickets and booking confirmations', c: 'Documents' },
      { n: 'House keys', c: 'Documents' },
    ],
  },
  beach: {
    label: 'Beach', blurb: 'Swimwear, sun care and the beach bag',
    items: [
      { n: 'Swimsuit', c: 'Clothes', q: 2 },
      { n: 'Cover-up', c: 'Clothes' },
      { n: 'Sandals or flip-flops', c: 'Clothes' },
      { n: 'Sun hat', c: 'Clothes' },
      { n: 'Sunglasses', c: 'Gear' },
      { n: 'Sunscreen', c: 'Toiletries' },
      { n: 'After-sun lotion', c: 'Toiletries' },
      { n: 'Bug spray', c: 'Toiletries' },
      { n: 'Beach towel', c: 'Gear' },
      { n: 'Beach bag', c: 'Gear' },
      { n: 'Reusable water bottle', c: 'Gear' },
      { n: 'Waterproof phone pouch', c: 'Tech' },
      { n: 'Snorkel and mask', c: 'Gear' },
    ],
  },
  ski: {
    label: 'Ski', blurb: 'Layers, snow gear and lift passes',
    items: [
      { n: 'Ski jacket', c: 'Clothes' },
      { n: 'Ski pants', c: 'Clothes' },
      { n: 'Base layers', c: 'Clothes', q: 2 },
      { n: 'Fleece or mid layer', c: 'Clothes' },
      { n: 'Ski socks', c: 'Clothes', per: 'day' },
      { n: 'Gloves or mittens', c: 'Clothes' },
      { n: 'Neck gaiter', c: 'Clothes' },
      { n: 'Warm hat', c: 'Clothes' },
      { n: 'Snow boots', c: 'Clothes' },
      { n: 'Helmet', c: 'Gear' },
      { n: 'Goggles', c: 'Gear' },
      { n: 'Hand warmers', c: 'Gear', per: 'day' },
      { n: 'Lift pass', c: 'Documents' },
      { n: 'Lip balm with SPF', c: 'Toiletries' },
      { n: 'Sunscreen', c: 'Toiletries' },
    ],
  },
  work: {
    label: 'Work trip', blurb: 'Laptop, work clothes and what the meetings need',
    items: [
      { n: 'Laptop', c: 'Tech' },
      { n: 'Laptop charger', c: 'Tech' },
      { n: 'Display adapter (HDMI/USB-C)', c: 'Tech' },
      { n: 'Work badge', c: 'Documents' },
      { n: 'Work outfits', c: 'Clothes', per: 'day' },
      { n: 'Dress shoes', c: 'Clothes' },
      { n: 'Belt', c: 'Clothes' },
      { n: 'Notebook and pen', c: 'Gear' },
      { n: 'Business cards', c: 'Documents' },
      { n: 'Folder for receipts', c: 'Documents' },
    ],
  },
};

export const DEFAULT_NIGHTS = 3;
const CAP = 10;

/** How many of a template item to pack for a trip of `nights` nights. */
export function quantityFor(item, nights) {
  const n = Number.isFinite(nights) && nights >= 0 ? nights : DEFAULT_NIGHTS;
  const extra = item.q || 0;
  let q;
  if (item.per === 'night') q = n + extra;
  else if (item.per === 'day') q = n + 1 + extra;
  else if (item.per === 'half') q = Math.ceil((n + 1) / 2) + extra;
  else q = extra || 1;
  return Math.max(1, Math.min(item.per ? CAP : 99, q));
}

const key = s => String(s || '').trim().toLowerCase();

/**
 * The items a set of templates adds to `existing` (a list of { name }):
 * duplicates (by name, ignoring case) are skipped, so applying Beach on top
 * of Basics doesn't add a second "Sunscreen".
 * `templates` is a list of template objects ({ items }).
 */
export function itemsFromTemplates(templates, nights, existing = []) {
  const seen = new Set(existing.map(i => key(i.name)));
  const out = [];
  for (const t of templates) {
    for (const it of t?.items || []) {
      const k = key(it.n);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push({ name: it.n, cat: CATEGORIES.includes(it.c) ? it.c : 'Other', qty: quantityFor(it, nights), packed: false });
    }
  }
  return out;
}

/** The suggested templates for a kind of trip (Basics always, plus its own). */
export function templatesForKind(kind) {
  return ['basics', ...(TEMPLATES[kind] ? [kind] : [])];
}

/** Turns a trip's list into a template of your own (quantities kept as they are). */
export function templateFromList(name, packing) {
  return { name, items: packing.map(i => ({ n: i.name, c: i.cat, q: i.qty })) };
}

/** Items grouped by category, in CATEGORIES order; each group keeps list order. */
export function groupByCategory(items) {
  const groups = new Map(CATEGORIES.map(c => [c, []]));
  for (const i of items) (groups.get(i.cat) || groups.get('Other')).push(i);
  return [...groups].filter(([, list]) => list.length);
}

/** { packed, total } counting items, not quantities. */
export function progress(items) {
  return { packed: items.filter(i => i.packed).length, total: items.length };
}

/** The list as plain text, for copying into a message or a notes app. */
export function packingText(trip) {
  const lines = [`Packing list: ${trip.name}`];
  for (const [cat, list] of groupByCategory(trip.packing)) {
    lines.push('', cat);
    for (const i of list) lines.push(`${i.packed ? '[x]' : '[ ]'} ${i.name}${i.qty > 1 ? ` ×${i.qty}` : ''}`);
  }
  return lines.join('\n');
}
