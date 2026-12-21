import { test } from 'node:test';
import assert from 'node:assert/strict';
import { occSymbol, validateTrade, buildPositions, unrealizedPnl, summarize, parseOptionQuote, intrinsicValue, daysToExpiry, parseBackup } from '../public/core.js';

const base = { underlying: 'AAPL', type: 'call', expiry: '2027-01-15', strike: 150, fees: 0, date: '2026-12-01' };
const tr = (o) => ({ ...base, id: Math.random().toString(36).slice(2), ...o });

test('OCC symbol', () => {
  assert.equal(occSymbol(base), 'AAPL270115C00150000');
  assert.equal(occSymbol({ ...base, type: 'put', strike: 2.5, underlying: 'spy' }), 'SPY270115P00002500');
});

test('validation catches bad fields', () => {
  assert.deepEqual(validateTrade(tr({ action: 'BTO', contracts: 1, premium: 1 })), []);
  assert.ok(validateTrade(tr({ action: 'BTO', contracts: 1.5, premium: 1 })).length);
  assert.ok(validateTrade(tr({ action: 'XX', contracts: 1, premium: 1 })).length);
});

test('long call: partial close realizes P&L at average cost', () => {
  const trades = [
    tr({ action: 'BTO', contracts: 2, premium: 2.0 }),
    tr({ action: 'BTO', contracts: 2, premium: 3.0, date: '2026-12-02' }),
    tr({ action: 'STC', contracts: 3, premium: 4.0, date: '2026-12-03', fees: 1.95 }),
  ];
  const { positions, errors } = buildPositions(trades);
  assert.deepEqual(errors, []);
  const p = positions[0];
  assert.equal(p.qty, 1);
  assert.equal(p.avg, 2.5);
  assert.equal(p.realized, 3 * 1.5 * 100 - 1.95);
  assert.equal(unrealizedPnl(p, 3.0), 50);
});

test('short put: buy to close and summary cash', () => {
  const trades = [
    tr({ type: 'put', action: 'STO', contracts: 1, premium: 1.2 }),
    tr({ type: 'put', action: 'BTC', contracts: 1, premium: 0.3, date: '2026-12-05' }),
  ];
  const { positions, errors } = buildPositions(trades);
  assert.deepEqual(errors, []);
  assert.equal(positions[0].qty, 0);
  assert.equal(positions[0].realized, 90);
  const s = summarize(trades, positions, {}, 1000);
  assert.equal(s.cash, 1090);
  assert.equal(s.accountValue, 1090);
  assert.equal(s.total, 90);
});

test('open short is marked against the price', () => {
  const trades = [tr({ action: 'STO', contracts: 2, premium: 1.0 })];
  const { positions } = buildPositions(trades);
  assert.equal(unrealizedPnl(positions[0], 1.5), -100);
  const s = summarize(trades, positions, { [positions[0].key]: 1.5 }, 0);
  assert.equal(s.cash, 200);
  assert.equal(s.accountValue, -100);
  assert.equal(s.unrealized, -100);
});

test('closing more than open or with nothing open is flagged', () => {
  const a = buildPositions([tr({ id: 'x', action: 'STC', contracts: 1, premium: 1 })]);
  assert.equal(a.errors[0].tradeId, 'x');
  const b = buildPositions([tr({ action: 'BTO', contracts: 1, premium: 1 }), tr({ id: 'y', action: 'STC', contracts: 2, premium: 1, date: '2026-12-02' })]);
  assert.equal(b.errors[0].tradeId, 'y');
});

test('trades are replayed in date order', () => {
  const { positions, errors } = buildPositions([
    tr({ action: 'STC', contracts: 1, premium: 2, date: '2026-12-10' }),
    tr({ action: 'BTO', contracts: 1, premium: 1, date: '2026-12-01' }),
  ]);
  assert.deepEqual(errors, []);
  assert.equal(positions[0].realized, 100);
});

test('quote parsing', () => {
  assert.deepEqual(parseOptionQuote({ s: 'ok', bid: [1.1], ask: [1.3], mid: [1.2], last: [1.25], underlyingPrice: [151.2], updated: [1700000000] }),
    { mark: 1.2, bid: 1.1, ask: 1.3, last: 1.25, underlyingPrice: 151.2, updated: new Date(1700000000000).toISOString() });
  assert.equal(parseOptionQuote({ s: 'ok', bid: [1], ask: [2], last: [null] }).mark, 1.5);
  assert.equal(parseOptionQuote({ s: 'no_data' }), null);
});

test('helpers', () => {
  assert.equal(intrinsicValue('call', 150, 160), 10);
  assert.equal(intrinsicValue('put', 150, 160), 0);
  assert.equal(daysToExpiry('2027-01-15', '2027-01-10'), 5);
  assert.throws(() => parseBackup('{"trades":[{"underlying":""}]}'));
  assert.equal(parseBackup(JSON.stringify({ trades: [tr({ action: 'BTO', contracts: 1, premium: 1 })] })).trades.length, 1);
});

test('daily close on expiry day, or the last trading day before it', async () => {
  const { parseDailyClose } = await import('../public/core.js');
  // Daily candles stamped at midnight New York time (05:00 UTC in January).
  const day = (d) => Date.parse(`${d}T05:00:00Z`) / 1000;
  const json = { s: 'ok', c: [148, 151.25, 160], t: [day('2027-01-14'), day('2027-01-15'), day('2027-01-19')] };
  assert.deepEqual(parseDailyClose(json, '2027-01-15'), { close: 151.25, date: '2027-01-15' });
  assert.deepEqual(parseDailyClose(json, '2027-01-16'), { close: 151.25, date: '2027-01-15' }, 'Saturday expiry uses Friday');
  assert.equal(parseDailyClose(json, '2027-01-13'), null);
  assert.equal(parseDailyClose({ s: 'no_data' }, '2027-01-15'), null);
});
