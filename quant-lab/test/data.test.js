// Reading price files from the usual places, and the simulated market.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseDate, parseNumber, periodsPerYear, simulatePrices } from '../public/js/data.js';

function days(n, start = '2024-01-01', step = 1, weekdaysOnly = true) {
  const out = [];
  const d = new Date(`${start}T00:00:00Z`);
  while (out.length < n) {
    const wd = d.getUTCDay();
    if (!weekdaysOnly || (wd && wd !== 6)) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + step);
  }
  return out;
}

test('dates in the common formats', () => {
  assert.equal(parseDate('2024-03-05'), '2024-03-05');
  assert.equal(parseDate('2024-03-05 00:00:00-05:00'), '2024-03-05');
  assert.equal(parseDate('20240305'), '2024-03-05');
  assert.equal(parseDate('03/05/2024'), '2024-03-05');
  assert.equal(parseDate('05/03/2024', true), '2024-03-05');
  assert.equal(parseDate('1709596800'), '2024-03-05');
  assert.equal(parseDate('1709596800000'), '2024-03-05');
  assert.equal(parseDate('2024-13-01'), null);
  assert.equal(parseDate('Date'), null);
});

test('numbers with currency signs, thousands separators and decimal commas', () => {
  assert.equal(parseNumber('$1,234.50'), 1234.5);
  assert.equal(parseNumber('1.234,50', true), 1234.5);
  assert.ok(isNaN(parseNumber('null')));
  assert.ok(isNaN(parseNumber('abc')));
});

test('a Yahoo Finance download uses Adj Close', () => {
  const d = days(40);
  const csv = 'Date,Open,High,Low,Close,Adj Close,Volume\n' + d.map((x, i) => `${x},1,1,1,${100 + i},${50 + i},1000`).join('\n');
  const res = parseCsv(csv);
  assert.equal(res.closeCol, 'Adj Close');
  assert.equal(res.close[0], 50);
  assert.equal(res.dates.length, 40);
  assert.equal(res.ppy, 252);
});

test('a Nasdaq.com download: newest first, US dates, dollar signs', () => {
  const d = days(40).reverse();
  const csv = 'Date,Close/Last,Volume,Open,High,Low\n' + d.map((x, i) => {
    const [y, m, dd] = x.split('-');
    return `${m}/${dd}/${y},$${(200 - i).toFixed(2)},100,$1,$1,$1`;
  }).join('\r\n');
  const res = parseCsv(csv);
  assert.equal(res.closeCol, 'Close/Last');
  assert.equal(res.dates[0], days(40)[0], 'sorted oldest first');
  assert.equal(res.close[res.close.length - 1], 200);
});

test('semicolons with decimal commas, a file without a header, and bad rows', () => {
  const d = days(35);
  const semi = 'Datum;Schluss\n'.replace('Datum', 'Date').replace('Schluss', 'Close') + d.map((x, i) => `${x};${100 + i},5`).join('\n');
  const a = parseCsv(semi);
  assert.equal(a.close[0], 100.5);
  const bare = d.map((x, i) => `${x},${10 + i}`).join('\n') + '\n2024-12-31,null\nnot a row';
  const b = parseCsv(bare);
  assert.equal(b.close.length, 35);
  assert.equal(b.skipped, 2);
  assert.match(parseCsv('Date,Close\n2024-01-01,5').error, /at least 30/);
  assert.match(parseCsv('When,Close\n' + d.map(x => `x${x},1`).join('\n')).error, /date column/);
  assert.match(parseCsv('Date,Volume\n' + d.map(x => `${x},1`).join('\n')).error, /price column/);
});

test('how many rows make a year', () => {
  assert.equal(periodsPerYear(days(60)), 252);
  assert.equal(periodsPerYear(days(60, '2024-01-01', 1, false)), 365);
  assert.equal(periodsPerYear(days(60, '2024-01-01', 7, false)), 52);
  const months = Array.from({ length: 36 }, (_, i) => `${2020 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-01`);
  assert.equal(periodsPerYear(months), 12);
});

test('the simulated market is repeatable, on weekdays, and labelled as simulated', () => {
  const a = simulatePrices({ seed: 3, years: 2 });
  const b = simulatePrices({ seed: 3, years: 2 });
  assert.deepEqual(a.close, b.close);
  assert.notDeepEqual(simulatePrices({ seed: 4, years: 2 }).close, a.close);
  assert.ok(a.simulated);
  assert.match(a.name, /Simulated/);
  assert.ok(a.dates.every(d => { const wd = new Date(`${d}T00:00:00Z`).getUTCDay(); return wd > 0 && wd < 6; }));
  assert.ok(a.dates.length > 500 && a.dates.length < 530);
});
