// The cost log as a spreadsheet (CSV). No DOM here (unit-tested).
import { costLog, groupOf } from './store.js';
import { projectCostLog } from './projects.js';
import { proCostLog } from './pros.js';
import { GROUPS } from './catalog.js';

const cell = v => {
  const s = String(v ?? '');
  // Quote anything with commas, quotes or line breaks; stop spreadsheet formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function costCSV(state) {
  const rows = [['Date', 'Task', 'Area', `Cost (${state.settings.currency})`, 'Note']];
  const all = [...costLog(state).map(e => [e.date, e.task.title, groupOf(e.task).label, e.cost, e.note]),
    ...projectCostLog(state).map(e => [e.date, e.note, `Project (${GROUPS[e.project.group].label})`, e.amount, '']),
    ...proCostLog(state).map(e => [e.date, e.what, `Pro (${e.pro.name})`, e.cost, ''])]
    .sort((a, b) => b[0].localeCompare(a[0]));
  for (const [date, what, area, cost, note] of all) rows.push([date, what, area, cost.toFixed(2), note]);
  return `${rows.map(r => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
