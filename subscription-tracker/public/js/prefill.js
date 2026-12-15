// Starting a new subscription from another tool (car insurance and
// registration from Vehicle Log, a paid service from Home Maintenance
// Calendar). The other tool opens Subscription Tracker with the details in
// the link:
//   subscription-tracker/public/#/new?name=Civic%20insurance&every=6&unit=month&category=insurance
// and the Add a subscription dialog opens with them filled in. Nothing is
// saved until you press Add.
import { CATEGORIES } from './store.js';
import { UNITS } from './billing.js';

const FIELDS = ['name', 'amount', 'every', 'unit', 'next', 'category', 'notes', 'from'];

/** The link that opens Subscription Tracker (at `base`) with these details filled in. */
export function billLink(base, bill) {
  const q = new URLSearchParams();
  for (const k of FIELDS) {
    const v = bill?.[k];
    if (v == null || v === '') continue;
    q.set(k, String(v));
  }
  return `${base}#/new?${q}`;
}

const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Reads a "#/new?..." link: the details for a new subscription, or null if it isn't one. */
export function readPrefill(hash) {
  const m = /^#\/new\?(.*)$/.exec(hash || '');
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const name = (q.get('name') || '').trim().slice(0, 80);
  if (!name) return null;
  const amount = Number(q.get('amount'));
  const every = Math.round(Number(q.get('every')));
  return {
    name,
    amount: q.get('amount') && Number.isFinite(amount) && amount >= 0 && amount < 1e9 ? Math.round(amount * 100) / 100 : null,
    every: every >= 1 && every <= 999 ? every : 1,
    unit: UNITS[q.get('unit')] ? q.get('unit') : 'month',
    next: isDate(q.get('next')) ? q.get('next') : '',
    category: CATEGORIES[q.get('category')] ? q.get('category') : 'other',
    notes: (q.get('notes') || '').slice(0, 2000),
    from: (q.get('from') || '').trim().slice(0, 60),
  };
}
