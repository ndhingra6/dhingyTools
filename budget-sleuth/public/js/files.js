// Spreadsheet (CSV) export of transactions.

/** One CSV cell: quoted when it holds a comma, quote or line break; formulas defused. */
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Every transaction, newest first: date, type, category, note, amount (money out negative). */
export function toCSV(txns, categories, { currency }) {
  const name = id => categories.find(c => c.id === id)?.name || 'Uncategorised';
  const rows = [['Date', 'Type', 'Category', 'Note', 'Statement text', `Amount (${currency})`, 'Recurring']];
  for (const t of [...txns].sort((a, b) => b.date.localeCompare(a.date))) {
    rows.push([t.date, t.kind === 'income' ? 'Income' : 'Spending', name(t.categoryId), t.note, t.desc,
      (t.kind === 'income' ? t.amount : -t.amount).toFixed(2), t.recurringId ? 'Yes' : '']);
  }
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
