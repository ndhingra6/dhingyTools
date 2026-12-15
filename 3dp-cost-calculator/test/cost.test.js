import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costOf, parseDuration, fmtDuration, pricePerGram, wearPerHour, biggestPart, round2 } from '../public/js/cost.js';

const printer = { watts: 120, price: 400, lifeHours: 5000, maintPerHour: 0.03 };
const pla = { spoolPrice: 20, spoolGrams: 1000 };

test('price per gram and wear per hour', () => {
  assert.equal(pricePerGram(pla), 0.02);
  assert.equal(pricePerGram({ spoolPrice: 20, spoolGrams: 0 }), 0);
  assert.equal(round2(wearPerHour(printer) * 100) / 100, 0.11); // 400/5000 = 0.08 + 0.03
  assert.equal(wearPerHour({ price: 400 }), 0); // no life given: no wear
});

test('a print: filament, electricity and wear add up', () => {
  // 100 g of $20/kg PLA, 5 hours at 120 W and $0.20/kWh, no buffer or markup.
  const k = costOf({ printer, filaments: [{ ...pla, grams: 100 }], minutes: 300, kwhPrice: 0.2, failRate: 0, markup: 0 });
  assert.equal(round2(k.parts.filament), 2);
  assert.equal(round2(k.kwh), 0.6);
  assert.equal(round2(k.parts.electricity), 0.12);
  assert.equal(round2(k.parts.wear), 0.55);
  assert.equal(round2(k.total), 2.67);
  assert.equal(k.price, k.total);
  assert.equal(k.grams, 100);
  assert.equal(k.hours, 5);
  assert.equal(biggestPart(k).key, 'filament');
});

test('failed-print buffer covers machine costs only; labour, extras, pieces and markup', () => {
  const k = costOf({
    printer, filaments: [{ ...pla, grams: 100 }, { spoolPrice: 30, spoolGrams: 500, grams: 10 }],
    minutes: 300, kwhPrice: 0.2, failRate: 10, labourMinutes: 30, labourRate: 20, extras: 1.5, pieces: 4, markup: 50,
  });
  assert.equal(round2(k.parts.filament), 2.6); // 2 + 10 × 0.06
  const machine = 2.6 + 0.12 + 0.55;
  assert.equal(round2(k.parts.failure), round2(machine * 0.1));
  assert.equal(k.parts.labour, 10);
  assert.equal(k.parts.extras, 1.5);
  assert.equal(round2(k.total), round2(machine * 1.1 + 11.5));
  assert.equal(round2(k.perPiece), round2(k.total / 4));
  assert.equal(round2(k.price), round2(k.total * 1.5));
  assert.equal(round2(k.profit), round2(k.total * 0.5));
  assert.equal(biggestPart(k).key, 'labour');
});

test('missing or silly inputs cost nothing rather than NaN', () => {
  const k = costOf({});
  assert.equal(k.total, 0);
  assert.equal(k.pieces, 1);
  assert.equal(biggestPart(k), null);
  const n = costOf({ printer: { watts: -5 }, filaments: [{ grams: 'lots' }], minutes: 'x', failRate: 500, pieces: 0 });
  assert.ok(Number.isFinite(n.total));
  assert.equal(n.pieces, 1);
});

test('print times read the way slicers and people write them', () => {
  const cases = { '3h 25m': 205, '3h25m': 205, '3h25': 205, '3:25': 205, '3:25:40': 206, '205m': 205, '205 min': 205,
    '2.5h': 150, '2.5': 150, '2,5': 150, '1d 2h 5m': 1565, '45m 30s': 46, '2 hours 10 minutes': 130, '90s': 2 };
  for (const [text, minutes] of Object.entries(cases)) assert.equal(parseDuration(text), minutes, text);
  for (const bad of ['', 'soon', '3x', 'h3', '3:75']) assert.equal(parseDuration(bad), null, bad);
  assert.equal(fmtDuration(205), '3h 25m');
  assert.equal(fmtDuration(120), '2h');
  assert.equal(fmtDuration(45), '45m');
});
