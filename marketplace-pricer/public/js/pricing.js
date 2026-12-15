// The pricing maths: a suggested price from what you paid, totals of what
// you've made, and which listings have gone quiet. No DOM, so it's unit-tested.

/** Conditions, best first. factor: a rough share of the new price a used item sells for. */
export const CONDITIONS = {
  new: { label: 'New', hint: 'Unused, often still in the box', factor: 0.8 },
  likenew: { label: 'Like new', hint: 'Used a little, no marks', factor: 0.65 },
  good: { label: 'Good', hint: 'Works well, light wear', factor: 0.5 },
  fair: { label: 'Fair', hint: 'Works, clear wear or small faults', factor: 0.35 },
  parts: { label: 'For parts', hint: 'Broken or needs repair', factor: 0.15 },
};

export const CATEGORIES = {
  furniture: { label: 'Furniture', emoji: '🛋️' },
  electronics: { label: 'Electronics', emoji: '📱' },
  clothing: { label: 'Clothing & shoes', emoji: '👕' },
  kids: { label: 'Kids, baby & toys', emoji: '🧸' },
  home: { label: 'Home & kitchen', emoji: '🍳' },
  tools: { label: 'Tools & garden', emoji: '🛠️' },
  sports: { label: 'Sports & outdoors', emoji: '🚲' },
  media: { label: 'Books, music & games', emoji: '📚' },
  vehicles: { label: 'Vehicles & parts', emoji: '🚗' },
  collectibles: { label: 'Collectibles & art', emoji: '🖼️' },
  other: { label: 'Other', emoji: '📦' },
};

export const PLACES = ['Facebook Marketplace', 'Craigslist', 'eBay', 'OfferUp', 'Nextdoor', 'Mercari', 'Poshmark', 'Garage sale', 'Friends & family', 'Other'];

/** Rounds a price to what people expect to see: $7, $45, $120, $850, $1,250. */
export function nicePrice(n) {
  if (!(n > 0)) return 0;
  const step = n < 20 ? 1 : n < 100 ? 5 : n < 1000 ? 10 : 50;
  return Math.max(step, Math.round(n / step) * step);
}

/**
 * A rule-of-thumb price for a used item: what it cost new, times a share for
 * its condition, less about 12% for each year of age (never below 40% of the
 * condition price). ask leaves room to haggle; floor is the least to take.
 */
export function suggestPrice({ paid, years = 0, condition = 'good' }) {
  const c = CONDITIONS[condition] || CONDITIONS.good;
  if (!(paid > 0)) return null;
  const age = Math.max(0.4, 0.88 ** Math.max(0, years || 0));
  const fair = paid * c.factor * age;
  return { fair: nicePrice(fair), ask: nicePrice(fair * 1.15), floor: nicePrice(fair * 0.85) };
}

/** What you keep from a sale: the price less any fees. */
export const netOf = item => Math.max(0, (item.soldPrice || 0) - (item.fees || 0));

/** Whole days from one 'YYYY-MM-DD' to another. */
export function daysBetween(from, to) {
  if (!from || !to) return 0;
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
}

/** The date the asking price was last set (the listing date if never changed). */
export const lastPriceDate = item => item.history?.length ? item.history[item.history.length - 1].date : item.listedDate;

/**
 * A listing that's been up a while without a price change. Returns the
 * suggested lower price, or null. Never suggests going under the lowest price.
 */
export function staleDrop(item, today, staleDays = 14) {
  if (item.status !== 'listed' || !(item.price > 0)) return null;
  const days = daysBetween(lastPriceDate(item), today);
  if (days < staleDays) return null;
  let to = nicePrice(item.price * 0.9);
  if (to >= item.price) to = item.price - (item.price < 20 ? 1 : 5);
  if (item.floor > 0 && to < item.floor) to = item.floor;
  if (to >= item.price || to <= 0) return null;
  return { days, to };
}

/** Headline numbers for a list of items. */
export function totals(items) {
  const sold = items.filter(i => i.status === 'sold');
  const open = items.filter(i => i.status !== 'sold');
  const made = sold.reduce((s, i) => s + netOf(i), 0);
  const withPaid = sold.filter(i => i.paid > 0);
  const withAsk = sold.filter(i => i.price > 0);
  return {
    made,
    gross: sold.reduce((s, i) => s + (i.soldPrice || 0), 0),
    fees: sold.reduce((s, i) => s + (i.fees || 0), 0),
    soldCount: sold.length,
    openCount: open.length,
    pendingCount: open.filter(i => i.status === 'pending').length,
    openValue: open.reduce((s, i) => s + (i.price || 0), 0),
    /** Sold price as a share of the asking price, across sales that had one. */
    ofAsking: withAsk.length ? withAsk.reduce((s, i) => s + (i.soldPrice || 0), 0) / withAsk.reduce((s, i) => s + i.price, 0) : null,
    /** What you got back against what you paid, for sales where you entered that. */
    paidBack: withPaid.length ? { net: withPaid.reduce((s, i) => s + netOf(i), 0), paid: withPaid.reduce((s, i) => s + i.paid, 0), count: withPaid.length } : null,
    avgDays: sold.length ? Math.round(sold.reduce((s, i) => s + Math.max(0, daysBetween(i.listedDate, i.soldDate)), 0) / sold.length) : null,
  };
}

/** Sales grouped by month ('YYYY-MM'), newest first. */
export function byMonth(items) {
  const m = new Map();
  for (const i of items) {
    if (i.status !== 'sold' || !i.soldDate) continue;
    const k = i.soldDate.slice(0, 7);
    const row = m.get(k) || { month: k, made: 0, count: 0 };
    row.made += netOf(i); row.count += 1;
    m.set(k, row);
  }
  return [...m.values()].sort((a, b) => b.month.localeCompare(a.month));
}

/** Sales grouped by where they sold, biggest first. */
export function byPlace(items) {
  const m = new Map();
  for (const i of items) {
    if (i.status !== 'sold') continue;
    const k = i.where || 'Not set';
    const row = m.get(k) || { where: k, made: 0, fees: 0, count: 0 };
    row.made += netOf(i); row.fees += i.fees || 0; row.count += 1;
    m.set(k, row);
  }
  return [...m.values()].sort((a, b) => b.made - a.made);
}

/** Text to paste into a marketplace listing. */
export function listingText(item, fmt) {
  const c = CONDITIONS[item.condition]?.label;
  return [
    `${item.name} – ${fmt(item.price)}`,
    c ? `Condition: ${c}` : '',
    item.description || '',
  ].filter(Boolean).join('\n\n');
}
