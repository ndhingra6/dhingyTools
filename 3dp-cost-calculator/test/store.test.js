import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizePrinter, normalizeFilament, normalizeState, quantity, printCost, STORAGE_KEY } from '../public/js/store.js';
import { costOf } from '../public/js/cost.js';
import { toCSV, csvCell } from '../public/js/files.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}

test('numbers read the way people type them', () => {
  assert.equal(quantity('$1,234.50'), 1234.5);
  assert.equal(quantity('12,5'), 12.5);
  assert.equal(quantity('0,157'), 0.157);
  assert.equal(quantity('5,000'), 5000);
  assert.equal(quantity('0.1574'), 0.1574);
  assert.equal(quantity(''), null);
  assert.equal(quantity('abc'), null);
  assert.equal(quantity('5', { max: 4 }), null);
});

test('a new store has a starter printer and filaments, and the calculator picks them', () => {
  const s = createStore(memory());
  assert.equal(s.state.printers.length, 1);
  assert.equal(s.state.filaments.length, 2);
  assert.equal(s.state.draft.printerId, s.state.printers[0].id);
  assert.equal(s.state.draft.items[0].filamentId, s.state.filaments[0].id);
  assert.equal(s.state.draft.failRate, 10);
  assert.equal(s.state.draft.markup, 30);
});

test('normalizing: bad values fall back to safe ones', () => {
  const p = normalizePrinter({ name: '  ', watts: 'abc', price: '$399.99', lifeHours: '5,000' });
  assert.equal(p.name, 'Printer');
  assert.equal(p.watts, 0);
  assert.equal(p.price, 399.99);
  assert.equal(p.lifeHours, 5000);
  const f = normalizeFilament({ material: 'Cheese', colour: 'red', spoolGrams: 0 });
  assert.equal(f.material, 'PLA');
  assert.equal(f.colour, '#8a8a8a');
  assert.equal(f.spoolGrams, 1000);
  const st = normalizeState({ printers: [{ id: 'a' }, { id: 'a' }], filaments: [], draft: { printerId: 'gone', items: [{ filamentId: 'gone', grams: '12' }], pieces: 0, failRate: 400 } });
  assert.equal(st.printers.length, 1);
  assert.equal(st.draft.printerId, '');
  assert.equal(st.draft.items[0].filamentId, '');
  assert.equal(st.draft.items[0].grams, 12);
  assert.equal(st.draft.pieces, 1);
  assert.equal(st.draft.failRate, 10); // out of range: the default
});

test('saving a print keeps its cost when prices change later', () => {
  const mem = memory();
  const s = createStore(mem);
  const pla = s.state.filaments[0];
  s.setDraft({ name: 'Planter', items: [{ filamentId: pla.id, grams: 100 }], minutes: 300, failRate: 0, markup: 0 });
  const before = costOf(s.draftJob()).total;
  const saved = s.saveDraftAsPrint({ date: '2026-12-15' });
  assert.equal(saved.name, 'Planter');
  assert.equal(s.state.draft.editingId, saved.id);
  assert.equal(round(printCost(saved).total), round(before));

  s.saveFilament({ id: pla.id, spoolPrice: 40 });
  assert.ok(costOf(s.draftJob()).total > before, 'the calculator uses the new price');
  assert.equal(round(printCost(s.print(saved.id)).total), round(before), 'the saved print does not move');

  // Saving again updates the same print; "as new" adds another.
  s.saveDraftAsPrint();
  assert.equal(s.state.prints.length, 1);
  s.saveDraftAsPrint({ asNew: true });
  assert.equal(s.state.prints.length, 2);

  const again = createStore(mem);
  assert.equal(again.state.prints.length, 2);
  assert.ok(mem.map.has(STORAGE_KEY));
});

test('open, copy and delete with undo', () => {
  const s = createStore(memory());
  s.setDraft({ name: 'Hook', items: [{ filamentId: s.state.filaments[1].id, grams: 20 }], minutes: 60 });
  const p = s.saveDraftAsPrint();
  s.resetDraft();
  assert.equal(s.state.draft.name, '');
  s.openPrint(p.id, { copy: true });
  assert.equal(s.state.draft.name, 'Hook (copy)');
  assert.equal(s.state.draft.editingId, '');
  s.openPrint(p.id);
  assert.equal(s.state.draft.editingId, p.id);
  const undo = s.removePrint(p.id);
  assert.equal(s.state.prints.length, 0);
  assert.equal(s.state.draft.editingId, '');
  s.restorePrint(undo);
  assert.equal(s.state.prints.length, 1);
});

test('removing a printer or filament clears it from the calculator', () => {
  const s = createStore(memory());
  const extra = s.savePrinter({ name: 'Second', watts: 300 });
  const first = s.state.printers[0].id;
  const undo = s.removePrinter(first);
  assert.equal(s.state.draft.printerId, extra.id);
  s.restorePrinter(undo);
  assert.equal(s.state.printers[0].id, first);
  const fil = s.state.draft.items[0].filamentId;
  s.removeFilament(fil);
  assert.equal(s.state.draft.items[0].filamentId, '');
  s.move('printers', extra.id, -1);
  assert.equal(s.state.printers[0].id, extra.id);
});

test('backups restore, and other files are refused', () => {
  const a = createStore(memory());
  a.setDraft({ name: 'Box', items: [{ filamentId: a.state.filaments[0].id, grams: 50 }], minutes: 90 });
  a.saveDraftAsPrint();
  a.setSettings({ kwhPrice: '0.31', currency: 'GBP' });
  const b = createStore(memory());
  assert.equal(b.importJSON(a.exportJSON()), 1);
  assert.equal(b.state.settings.kwhPrice, 0.31);
  assert.equal(b.state.settings.currency, 'GBP');
  assert.throws(() => b.importJSON('{"txns":[]}'), /not a 3DP Cost Calculator backup/);
});

test('spreadsheet export', () => {
  const s = createStore(memory());
  s.setDraft({ name: '=Evil, "quoted"', items: [{ filamentId: s.state.filaments[0].id, grams: 100 }], minutes: 300 });
  s.saveDraftAsPrint({ date: '2026-12-01' });
  const csv = toCSV(s.state.prints, { currency: 'USD' });
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^Date,Print,Printer/);
  assert.match(lines[1], /^2026-12-01,"'=Evil, ""quoted""",My printer,PLA Black 100 g,100,5h,1,2\.00,/);
  assert.equal(csvCell('-5'), '-5');
});

const round = n => Math.round(n * 100) / 100;
