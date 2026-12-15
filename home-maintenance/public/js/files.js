// The cost log as a spreadsheet (CSV). No DOM here (unit-tested).
import { costLog, groupOf } from './store.js';

const cell = v => {
  const s = String(v ?? '');
  // Quote anything with commas, quotes or line breaks; stop spreadsheet formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function costCSV(state) {
  const rows = [['Date', 'Task', 'Area', `Cost (${state.settings.currency})`, 'Note']];
  for (const e of costLog(state)) rows.push([e.date, e.task.title, groupOf(e.task).label, e.cost.toFixed(2), e.note]);
  return `${rows.map(r => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
