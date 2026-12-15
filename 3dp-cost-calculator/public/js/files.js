// Spreadsheet (CSV) export of saved prints.
import { printCost } from './store.js';
import { fmtDuration } from './cost.js';

/** One CSV cell: quoted when it holds a comma, quote or line break; formulas defused. */
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Every saved print, newest first, with its cost broken down. */
export function toCSV(prints, { currency }) {
  const c = s => `${s} (${currency})`;
  const rows = [['Date', 'Print', 'Printer', 'Filaments', 'Grams', 'Print time', 'Pieces',
    c('Filament'), c('Electricity'), c('Machine wear'), c('Failed-print buffer'), c('Your time'), c('Extra parts'),
    c('Total cost'), c('Cost per piece'), 'Markup %', c('Price'), c('Profit'), 'Note']];
  for (const p of [...prints].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))) {
    const k = printCost(p);
    const f = n => n.toFixed(2);
    rows.push([p.date, p.name, p.snapshot.printer?.name || '',
      p.snapshot.filaments.map(x => `${x.material} ${x.name} ${x.grams} g`).join('; '),
      k.grams, fmtDuration(p.minutes), k.pieces,
      f(k.parts.filament), f(k.parts.electricity), f(k.parts.wear), f(k.parts.failure), f(k.parts.labour), f(k.parts.extras),
      f(k.total), f(k.perPiece), p.markup, f(k.price), f(k.profit), p.note]);
  }
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
