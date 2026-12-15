import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, normalize, defaults, cleanSymbol, move, weatherInfo, parseForecast, parseQuote, fmtChange, placeLabel, forecastUrl } from '../js/widgets.js';

test('normalize falls back to defaults and cleans junk', () => {
  assert.deepEqual(normalize(null), defaults());
  const n = normalize({ known: Object.keys(TYPES), list: [{ type: 'weather', side: 'right' }, { type: 'weather' }, { type: 'nope' }], weather: { place: { lat: 'x' }, unit: 'c' }, stocks: { symbols: ['aapl', 'AAPL', '!!', ' msft '], market: false } });
  assert.deepEqual(n.list, [{ type: 'weather', side: 'right', collapsed: false }]);
  assert.equal(n.weather.place, null);
  assert.equal(n.weather.unit, 'c');
  assert.deepEqual(n.stocks, { symbols: ['AAPL', 'MSFT'], market: false });
});

test('cleanSymbol', () => {
  assert.equal(cleanSymbol(' brk.b '), 'BRK.B');
  assert.equal(cleanSymbol('a b'), '');
  assert.equal(cleanSymbol(''), '');
});

test('move stays within a column', () => {
  const list = [{ type: 'a', side: 'left' }, { type: 'b', side: 'right' }, { type: 'c', side: 'left' }];
  assert.deepEqual(move(list, 'c', -1).map(w => w.type), ['c', 'b', 'a']);
  assert.equal(move(list, 'a', -1), list);
  assert.equal(move(list, 'b', 1), list);
});

test('weather codes and forecast parsing', () => {
  assert.equal(weatherInfo(0, false).icon, '🌙');
  assert.equal(weatherInfo(63).text, 'Rain');
  assert.equal(weatherInfo(1234).text, 'Unknown');
  const f = parseForecast({ current: { temperature_2m: 50, weather_code: 3, is_day: 1 }, daily: { time: ['2026-12-15'], temperature_2m_max: [55], temperature_2m_min: [40], weather_code: [71], precipitation_probability_max: [80] } });
  assert.equal(f.text, 'Cloudy');
  assert.deepEqual([f.days[0].hi, f.days[0].lo, f.days[0].text, f.days[0].rain], [55, 40, 'Snow', 80]);
  assert.match(forecastUrl({ lat: 1, lon: 2 }, 'c'), /temperature_unit=celsius/);
  assert.equal(placeLabel({ name: 'Paris', admin1: 'Île-de-France', country: 'France' }), 'Paris, Île-de-France, France');
  assert.equal(placeLabel({ name: 'Singapore', admin1: 'Singapore', country: 'Singapore' }), 'Singapore');
});

test('quotes', () => {
  assert.equal(parseQuote({ c: 0, d: null, dp: null, pc: 0 }), null);
  const q = parseQuote({ c: 110, d: 10, dp: 10, pc: 100, t: 1 });
  assert.equal(q.price, 110);
  assert.equal(fmtChange(q), '+10.00%');
  assert.equal(fmtChange(parseQuote({ c: 90, pc: 100 })), '−10.00%');
});
