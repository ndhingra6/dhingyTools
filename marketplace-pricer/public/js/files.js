// Spreadsheet (CSV) export of every item.
import { CONDITIONS, CATEGORIES, netOf } from './pricing.js';
import { STATUSES } from './store.js';

/** One CSV cell: quoted when it holds a comma, quote or line break; formulas defused. */
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Every item, sold ones first by sale date, then the rest by listing date. */
export function toCSV(items, { currency }) {
  const c = s => `${s} (${currency})`;
  const f = n => (n == null ? '' : n.toFixed(2));
  const rows = [['Item', 'Status', 'Category', 'Condition', 'Listed', c('Asking price'), c('Lowest price'), c('What I paid'),
    'Sold on', 'Where', c('Sold for'), c('Fees'), c('Kept'), 'Description']];
  const sorted = [...items].sort((a, b) => (b.soldDate || '').localeCompare(a.soldDate || '') || b.listedDate.localeCompare(a.listedDate));
  for (const i of sorted) {
    const sold = i.status === 'sold';
    rows.push([i.name, STATUSES[i.status], CATEGORIES[i.category].label, CONDITIONS[i.condition].label, i.listedDate,
      f(i.price), f(i.floor), f(i.paid), sold ? i.soldDate : '', i.where, sold ? f(i.soldPrice) : '', sold ? f(i.fees) : '', sold ? f(netOf(i)) : '', i.description]);
  }
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
