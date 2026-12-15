import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sniffDelimiter, parseCSV, parseAmount, parseDate, guessDateOrder, guessColumns, readStatement,
  merchantKey, prettyName, guessCategory, cadenceOf, findRecurring, matchExisting, sampleStatement,
} from '../public/js/detect.js';
import { addDays, addMonths } from '../public/js/dates.js';

test('CSV: separators, quotes, line breaks in quotes, BOM', () => {
  assert.equal(sniffDelimiter('a;b;c\n1;2;3'), ';');
  assert.equal(sniffDelimiter('a\tb\n1\t2'), '\t');
  assert.equal(sniffDelimiter('"x,y";b;c\n1;2;3'), ';');
  assert.deepEqual(parseCSV('﻿Date,Desc,Amount\r\n2026-01-02,"ACME, Inc ""Pro""",-9.99\r\n\r\n'),
    [['Date', 'Desc', 'Amount'], ['2026-01-02', 'ACME, Inc "Pro"', '-9.99']]);
  assert.deepEqual(parseCSV('a,"two\nlines",c'), [['a', 'two\nlines', 'c']]);
});

test('amounts in the shapes banks write them', () => {
  const cases = {
    '-12.99': -12.99, '12.99': 12.99, '$1,234.56': 1234.56, '-$15.49': -15.49, '($15.49)': -15.49,
    '1.234,56': 1234.56, '-9,99': -9.99, '9,99 €': 9.99, '12.99 DR': -12.99, '12.99 CR': 12.99,
    '15.49-': -15.49, '1,234': 1234, '€ 1.299,00': 1299, '2 450,00': 2450, '': null, 'n/a': null,
  };
  for (const [raw, want] of Object.entries(cases)) assert.equal(parseAmount(raw), want, raw);
});

test('dates: ISO, day-first, month-first, month names, compact', () => {
  assert.equal(parseDate('2026-03-04'), '2026-03-04');
  assert.equal(parseDate('2026/3/4 10:22'), '2026-03-04');
  assert.equal(parseDate('20260304'), '2026-03-04');
  assert.equal(parseDate('03/04/2026', 'mdy'), '2026-03-04');
  assert.equal(parseDate('03/04/2026', 'dmy'), '2026-04-03');
  assert.equal(parseDate('04.03.26', 'dmy'), '2026-03-04');
  assert.equal(parseDate('4 Mar 2026'), '2026-03-04');
  assert.equal(parseDate('04-Sept-2026'), '2026-09-04');
  assert.equal(parseDate('Mar 4, 2026'), '2026-03-04');
  assert.equal(parseDate('31/02/2026', 'dmy'), null);
  assert.equal(parseDate('hello'), null);
  assert.equal(guessDateOrder(['01/02/2026', '25/02/2026']), 'dmy');
  assert.equal(guessDateOrder(['01/02/2026', '02/25/2026']), 'mdy');
  assert.equal(guessDateOrder(['01/02/2026', '02/03/2026']), null);
});

test('columns: by header, split debit and credit, and with no header row', () => {
  const a = guessColumns(parseCSV('Transaction Date,Posted Date,Description,Category,Amount,Balance\n01/05/2026,01/06/2026,NETFLIX,Ent,-15.49,100.00'));
  assert.equal(a.header, 0);
  assert.equal(a.date, 0);
  assert.equal(a.desc, 2);
  assert.equal(a.amount, 4);

  const b = guessColumns(parseCSV('Date,Details,Money out,Money in,Balance\n05/01/2026,SPOTIFY,10.99,,500.00\n06/01/2026,SALARY,,2000.00,2500.00'));
  assert.equal(b.amount, -1);
  assert.equal(b.debit, 2);
  assert.equal(b.credit, 3);

  const c = guessColumns(parseCSV('2026-01-05,"NETFLIX.COM 866-579",-15.49\n2026-02-05,"NETFLIX.COM 866-579",-15.49'));
  assert.equal(c.header, -1);
  assert.deepEqual([c.date, c.desc, c.amount], [0, 1, 2]);
});

test('readStatement: bank export, charges negative, payments in ignored', () => {
  const r = readStatement('Date,Description,Amount\n2026-01-05,NETFLIX.COM,-15.49\n2026-01-06,PAYROLL,2400.00\n2026-01-07,COFFEE,-4.50\nbad,row,x');
  assert.equal(r.sign, 'negative');
  assert.deepEqual(r.charges, [{ date: '2026-01-05', desc: 'NETFLIX.COM', amount: 15.49 }, { date: '2026-01-07', desc: 'COFFEE', amount: 4.5 }]);
  assert.equal(r.skipped, 1);
  assert.equal(r.first, '2026-01-05');
  assert.equal(r.last, '2026-01-07');
});

test('readStatement: card export, charges positive, payments negative', () => {
  const r = readStatement('Date,Description,Amount\n01/05/2026,SPOTIFY,10.99\n01/09/2026,HULU,7.99\n01/20/2026,PAYMENT THANK YOU,-200.00');
  assert.equal(r.sign, 'positive');
  assert.deepEqual(r.charges.map(c => c.amount), [10.99, 7.99]);
});

test('readStatement: semicolons, decimal commas, day-first dates, split columns', () => {
  const text = 'Buchungstag;Verwendungszweck;Soll;Haben\n15.01.2026;SPOTIFY AB;10,99;\n15.02.2026;SPOTIFY AB;10,99;\n28.02.2026;GEHALT;;2.400,00';
  const r = readStatement(text);
  assert.equal(r.dateOrder, 'dmy');
  assert.equal(r.columns.debit, 2);
  assert.deepEqual(r.charges, [{ date: '2026-01-15', desc: 'SPOTIFY AB', amount: 10.99 }, { date: '2026-02-15', desc: 'SPOTIFY AB', amount: 10.99 }]);
});

test('readStatement: overrides win over the guesses', () => {
  const text = 'Date,Description,Amount\n01/02/2026,A,-1\n02/03/2026,B,-2';
  assert.equal(readStatement(text).dateOrder, 'mdy');
  assert.equal(readStatement(text).dateOrderSure, false);
  assert.equal(readStatement(text, { dateOrder: 'dmy' }).charges[0].date, '2026-02-01');
  assert.deepEqual(readStatement(text, { sign: 'positive' }).charges, []);
});

test('merchant keys stay the same while the reference numbers change', () => {
  assert.equal(merchantKey('NETFLIX.COM 866-579-7172 CA'), merchantKey('NETFLIX.COM 866-716-0414 CA'));
  assert.equal(merchantKey('POS DEBIT SPOTIFY P1E8A2B3C4'), 'SPOTIFY');
  assert.equal(merchantKey('PAYPAL *DISNEYPLUS 402-935-7733'), 'PAYPAL DISNEYPLUS');
  assert.notEqual(merchantKey('GOOGLE *YouTube Premium'), merchantKey('GOOGLE *Google One'));
  assert.equal(merchantKey('12345 6789'), '');
});

test('readable names from bank descriptions', () => {
  assert.equal(prettyName('NETFLIX.COM 866-579-7172 CA'), 'Netflix');
  assert.equal(prettyName('SPOTIFY USA P1E8A2B3C4'), 'Spotify');
  assert.equal(prettyName('PLANET FITNESS #0421'), 'Planet Fitness');
  assert.equal(prettyName('PAYPAL *DISNEYPLUS 402-935-7733'), 'Disneyplus');
  assert.equal(prettyName('HBO MAX 855-442-6629'), 'HBO Max');
  assert.equal(prettyName('Dropbox*4R8T2 dropbox.com'), 'Dropbox');
  assert.equal(guessCategory('SPOTIFY USA'), 'music');
  assert.equal(guessCategory('CITY ELECTRIC CO'), 'home');
  assert.equal(guessCategory('ZZZ TRADING'), 'other');
});

test('cadences, with a skipped month allowed', () => {
  assert.equal(cadenceOf(['2026-01-05', '2026-02-05', '2026-03-05']).unit, 'month');
  assert.equal(cadenceOf(['2026-01-05', '2026-02-05', '2026-04-05', '2026-05-05']).unit, 'month');
  assert.deepEqual(
    (({ every, unit }) => ({ every, unit }))(cadenceOf(['2026-01-01', '2026-01-15', '2026-01-29'])),
    { every: 2, unit: 'week' });
  assert.equal(cadenceOf(['2025-03-10', '2026-03-08']).unit, 'year');
  assert.equal(cadenceOf(['2026-01-05', '2026-02-05']), null, 'two monthly charges are not enough');
  assert.equal(cadenceOf(['2026-01-05', '2026-01-19', '2026-03-02', '2026-03-09']), null);
  assert.equal(cadenceOf(['2026-01-05', '2026-01-05', '2026-02-05']), null);
});

/** A statement's charges: [desc, amount, firstDate, count, every, unit]. */
function charges(...plans) {
  const out = [];
  for (const [desc, amount, first, count, every = 1, unit = 'month'] of plans) {
    for (let k = 0; k < count; k++) {
      const date = unit === 'week' ? addDays(first, 7 * every * k) : addMonths(first, k * every * (unit === 'year' ? 12 : 1), +first.slice(8));
      out.push({ date, desc: typeof desc === 'function' ? desc(k) : desc, amount: typeof amount === 'function' ? amount(k) : amount });
    }
  }
  return out;
}

test('finds monthly, weekly and yearly plans; ignores irregular spending', () => {
  const list = [
    ...charges([k => `NETFLIX.COM 866-579-${7100 + k} CA`, 15.49, '2026-01-07', 6]),
    ...charges(['MEAL BOX DELIVERY', 59.95, '2026-01-03', 24, 1, 'week']),
    ...charges(['DOMAIN RENEWAL CO', 12, '2025-02-10', 2, 1, 'year']),
    ...[3, 9, 10, 18, 26, 40, 41, 55, 70, 88, 92, 120, 140, 160].map((d, i) => ({ date: addDays('2026-01-01', d), desc: `GREEN GROCER #${i}`, amount: 20 + ((i * 7) % 30) + 0.45 })),
    { date: '2026-02-03', desc: 'CORNER CAFE', amount: 4.5 },
    { date: '2026-03-03', desc: 'CORNER CAFE', amount: 4.5 },
  ];
  const found = findRecurring(list, { statementEnd: '2026-06-20' });
  const names = found.map(f => f.name).sort();
  assert.deepEqual(names, ['Domain Renewal', 'Meal Box', 'Netflix']);
  const nf = found.find(f => f.name === 'Netflix');
  assert.deepEqual([nf.every, nf.unit, nf.amount, nf.count, nf.next, nf.confidence, nf.category], [1, 'month', 15.49, 6, '2026-07-07', 'high', 'streaming']);
  const meal = found.find(f => f.name === 'Meal Box');
  assert.deepEqual([meal.every, meal.unit], [1, 'week']);
  const dom = found.find(f => f.name === 'Domain Renewal');
  assert.deepEqual([dom.unit, dom.next, dom.confidence], ['year', '2027-02-10', 'medium']);
});

test('a price rise joins the old and new prices into one plan', () => {
  const list = charges(['SPOTIFY USA', 10.99, '2026-01-12', 4], ['SPOTIFY USA', 11.99, '2026-05-12', 3]);
  const [f, ...rest] = findRecurring(list);
  assert.equal(rest.length, 0);
  assert.equal(f.amount, 11.99);
  assert.equal(f.count, 7);
  assert.deepEqual(f.priceChanges, [{ date: '2026-05-12', from: 10.99, to: 11.99 }]);
});

test('a plan amid one-off purchases at the same shop, and a price rise there', () => {
  const list = [
    ...charges(['APPLE.COM/BILL', 2.99, '2026-01-08', 4], ['APPLE.COM/BILL', 3.99, '2026-05-08', 2]),
    ...[['2026-01-20', 0.99], ['2026-02-02', 4.99], ['2026-03-15', 19.99], ['2026-04-01', 1.99], ['2026-06-11', 0.99]]
      .map(([date, amount]) => ({ date, desc: 'APPLE.COM/BILL', amount })),
  ];
  const found = findRecurring(list);
  assert.equal(found.length, 1);
  assert.deepEqual([found[0].name, found[0].amount, found[0].count], ['Apple', 3.99, 6]);
  assert.deepEqual(found[0].priceChanges, [{ date: '2026-05-08', from: 2.99, to: 3.99 }]);
});

test('two plans billed under one name come out separately', () => {
  const list = charges(['GOOGLE *Google One', 2.99, '2026-01-03', 5], ['GOOGLE *Google One', 9.99, '2026-01-21', 5]);
  const found = findRecurring(list);
  assert.deepEqual(found.map(f => f.amount).sort(), [2.99, 9.99]);
});

test('a bill that changes each month is found, marked as varying', () => {
  const list = charges(['CITY ELECTRIC CO AUTOPAY', k => [62.1, 81.4, 95.03, 77.8, 64.2, 70.55][k], '2026-01-15', 6]);
  const [f] = findRecurring(list);
  assert.equal(f.varies, true);
  assert.equal(f.unit, 'month');
  assert.deepEqual(f.priceChanges, []);
  assert.equal(f.amount, 70.55);
  assert.deepEqual([f.min, f.max], [62.1, 95.03]);
});

test('a plan not seen for a while is marked as stopped', () => {
  const list = charges(['HULU 877-824', 7.99, '2026-01-10', 3]);
  assert.equal(findRecurring(list, { statementEnd: '2026-03-20' })[0].stale, false);
  assert.equal(findRecurring(list, { statementEnd: '2026-06-20' })[0].stale, true);
});

test('matching a found plan to one already tracked', () => {
  const subs = [
    { id: 'a', name: 'Netflix Standard', amount: 15.49, every: 1, unit: 'month', status: 'active' },
    { id: 'b', name: 'Disney+', amount: 13.99, every: 1, unit: 'month', status: 'active' },
    { id: 'c', name: 'Spotify', amount: 99, every: 1, unit: 'year', status: 'cancelled' },
  ];
  const cand = (key, name, amount = 10) => ({ key, name, amount, every: 1, unit: 'month' });
  assert.equal(matchExisting(cand('NETFLIX', 'Netflix', 17.99), subs).id, 'a');
  assert.equal(matchExisting(cand('PAYPAL DISNEYPLUS', 'Disneyplus'), subs).id, 'b');
  assert.equal(matchExisting(cand('SPOTIFY', 'Spotify'), subs), null, 'cancelled ones are not matched');
  assert.equal(matchExisting(cand('HULU', 'Hulu'), subs), null);
  assert.equal(matchExisting(cand('MEAL', 'Meal Box'), [{ id: 'm', name: 'MealCrate', amount: 50, every: 2, unit: 'week', status: 'active' }]), null);
  assert.equal(matchExisting(cand('MEALBOX', 'Mealbox'), [{ id: 'm', name: 'Meal Box', amount: 50, every: 2, unit: 'week', status: 'active' }]).id, 'm');
});

test('the sample statement finds the expected plans', () => {
  const r = readStatement(sampleStatement('2026-12-15'));
  const found = findRecurring(r.charges, { statementEnd: r.last });
  const by = Object.fromEntries(found.map(f => [f.name, f]));
  assert.deepEqual(Object.keys(by).sort(), ['Apple', 'City Electric', 'Hulu', 'Meal Box', 'Netflix', 'Planet Fitness', 'Spotify']);
  assert.equal(by.Netflix.priceChanges.length, 1);
  assert.equal(by['City Electric'].varies, true);
  assert.equal(by.Hulu.stale, true);
  assert.equal(found.at(-1).name, 'Hulu', 'stopped plans last');
});
