import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineFromJob, quoteTotals, quoteText, quoteNo, addDays } from '../public/js/quote.js';
import { createStore } from '../public/js/store.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

const job = {
  name: 'Desk tidy', minutes: 123, pieces: 2, markup: 50, failRate: 0, kwhPrice: 0,
  printer: null,
  filaments: [{ material: 'PLA', name: 'Bambu PLA Basic', spoolPrice: 20, spoolGrams: 1000, grams: 33.33 }, { material: 'PETG', name: 'White', spoolPrice: 20, spoolGrams: 1000, grams: 0 }],
};

test('a quote line shows the price each (rounded up), never the cost', () => {
  const l = lineFromJob(job);
  assert.equal(l.desc, 'Desk tidy');
  assert.equal(l.detail, 'Bambu PLA Basic · about 2h 3m to print'); // unused filament left out
  assert.equal(l.qty, 2);
  // 33.33 g × $0.02 = $0.6666, +50% = $0.9999, ÷ 2 = $0.49995 -> $0.50
  assert.equal(l.unit, 0.5);
  assert.equal(lineFromJob({ ...job, name: ' ' }).desc, 'Custom 3D print');
});

test('totals: shipping, discount and tax', () => {
  const q = { lines: [{ qty: 2, unit: 10.5 }, { qty: 1, unit: 4 }], shipping: 5, discount: 2 };
  const t = quoteTotals(q, 10);
  assert.equal(t.subtotal, 25);
  assert.equal(t.tax, 2.8); // 10% of 25 + 5 − 2
  assert.equal(t.total, 30.8);
  assert.equal(quoteTotals({ lines: [{ qty: 1, unit: 3 }], discount: 50 }).total, 0);
});

test('plain-text quote', () => {
  const q = { number: 7, date: '2026-12-15', customer: 'Sam Lee\nsam@example.com', lines: [{ desc: 'Desk tidy', detail: 'PLA', qty: 2, unit: 0.9 }], shipping: 6.5, discount: 0, note: 'Thanks!' };
  const shop = { name: 'Layer Lab', contact: 'hello@example.com', terms: 'Half up front.', validDays: 30, taxRate: 0, taxLabel: 'Tax' };
  const text = quoteText(q, shop, v => `$${v.toFixed(2)}`);
  assert.match(text, /^Quote Q-0007 from Layer Lab\nDate: 2026-12-15 · Valid until 2027-01-14\nFor: Sam Lee, sam@example.com/);
  assert.match(text, /Desk tidy: 2 × \$0\.90 = \$1\.80\n {2}PLA/);
  assert.match(text, /Shipping: \$6\.50\nTotal: \$8\.30/);
  assert.match(text, /Thanks!\n\nHalf up front\.\n\nLayer Lab\nhello@example\.com$/);
  assert.equal(quoteNo(12), 'Q-0012');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('the store numbers quotes and keeps one open', () => {
  const s = createStore(memory());
  const q1 = s.startQuote([lineFromJob(job)], '2026-12-15');
  assert.equal(q1.number, 1);
  assert.equal(s.state.settings.nextQuote, 2);
  s.addQuoteLines([{ desc: 'Painting', qty: 1, unit: '12.5' }]);
  assert.equal(s.state.quote.lines.length, 2);
  assert.equal(s.state.quote.lines[1].unit, 12.5);
  const id = s.state.quote.lines[0].id;
  s.setQuoteLine(id, { qty: '3' });
  assert.equal(s.state.quote.lines[0].qty, 3);
  s.setQuote({ customer: 'Sam', shipping: '4' });
  assert.equal(s.state.quote.shipping, 4);
  s.removeQuoteLine(id);
  assert.equal(s.state.quote.lines.length, 1);
  s.setShop({ name: 'Layer Lab', taxRate: '8.875', validDays: '14' });
  assert.equal(s.state.settings.shop.taxRate, 8.875);
  assert.equal(s.state.settings.shop.validDays, 14);
  assert.equal(s.startQuote([], '2026-12-16').number, 2);
  const restored = createStore(memory());
  restored.importJSON(s.exportJSON());
  assert.equal(restored.state.quote.number, 2);
  assert.equal(restored.state.settings.shop.name, 'Layer Lab');
  s.clearQuote();
  assert.equal(s.state.quote, null);
});
