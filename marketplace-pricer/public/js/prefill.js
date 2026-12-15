// Starting a new item from another tool ("Sell this" in the 3DP Cost
// Calculator or Home Maintenance Calendar). The other tool opens
// Marketplace Pricer with the item's details in the link:
//   marketplace-pricer/public/#/new?name=Oak%20desk&years=3&category=furniture
// and the Add an item dialog opens with them filled in. Nothing is saved
// until you press Add item.
import { CATEGORIES, CONDITIONS } from './pricing.js';

const FIELDS = ['name', 'category', 'condition', 'price', 'floor', 'paid', 'years', 'description', 'from'];

/** The link that opens Marketplace Pricer (at `base`) with these details filled in. */
export function sellLink(base, item) {
  const q = new URLSearchParams();
  for (const k of FIELDS) {
    const v = item?.[k];
    if (v == null || v === '') continue;
    q.set(k, typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v));
  }
  return `${base}#/new?${q}`;
}

const num = (v, max = 1e9) => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < max ? Math.round(n * 100) / 100 : null;
};

/** Reads a "#/new?..." link: the details for a new item, or null if it isn't one. */
export function readPrefill(hash) {
  const m = /^#\/new\?(.*)$/.exec(hash || '');
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const out = {
    name: (q.get('name') || '').trim().slice(0, 80),
    category: CATEGORIES[q.get('category')] ? q.get('category') : 'other',
    condition: CONDITIONS[q.get('condition')] ? q.get('condition') : 'good',
    price: num(q.get('price')),
    floor: num(q.get('floor')),
    paid: num(q.get('paid')),
    years: num(q.get('years'), 100),
    description: (q.get('description') || '').slice(0, 1000),
    from: (q.get('from') || '').trim().slice(0, 60),
  };
  return out.name ? out : null;
}
