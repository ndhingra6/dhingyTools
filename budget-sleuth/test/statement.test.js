import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTransactions, guessCategory, learnCategories, isDuplicate, isTransfer, sampleStatement } from '../public/js/statement.js';
import { STARTER_CATEGORIES, normalizeCategory } from '../public/js/store.js';

const cats = STARTER_CATEGORIES.map(c => normalizeCategory(c));

test('a bank export with signed amounts: minus is spending, plus is income', () => {
  const r = readTransactions('Date,Description,Amount\n12/01/2026,ACME PAYROLL,"2,500.00"\n12/03/2026,WHOLE FOODS #12,-86.42\n12/04/2026,REFUND,5.00\n12/05/2026,SHELL,-40.00\n');
  assert.equal(r.sign, 'negative');
  assert.deepEqual(r.txns.map(t => [t.date, t.kind, t.amount]), [
    ['2026-12-01', 'income', 2500], ['2026-12-03', 'expense', 86.42], ['2026-12-04', 'income', 5], ['2026-12-05', 'expense', 40]]);
});

test('a card statement with plus amounts for spending, and separate debit/credit columns', () => {
  const card = readTransactions('Posted Date;Payee;Amount\n03.12.2026;CAFE NERO;4,50\n15.12.2026;SHOP;12,00\n06.12.2026;PAYMENT THANK YOU;-100,00\n');
  assert.equal(card.sign, 'positive');
  assert.deepEqual(card.txns.map(t => t.kind), ['expense', 'income', 'expense']);
  assert.equal(card.txns[0].date, '2026-12-03');
  const split = readTransactions('Date,Details,Debit,Credit\n2026-12-01,RENT,1200,\n2026-12-02,SALARY,,3000\n');
  assert.deepEqual(split.txns.map(t => [t.kind, t.amount]), [['expense', 1200], ['income', 3000]]);
});

test('categories are guessed from words, and learned from earlier choices', () => {
  assert.equal(guessCategory('WHOLE FOODS MKT #123', 'expense', cats), 'groceries');
  assert.equal(guessCategory('SHELL OIL 5531', 'expense', cats), 'transport');
  assert.equal(guessCategory('ACME CORP PAYROLL', 'income', cats), 'salary');
  assert.equal(guessCategory('MYSTERY LLC', 'expense', cats), '');
  assert.equal(guessCategory('MYSTERY LLC', 'income', cats), 'other-income');
  const learned = learnCategories([{ date: '2026-11-01', desc: 'MYSTERY LLC 0042', categoryId: 'gifts' }]);
  assert.equal(guessCategory('MYSTERY LLC 0099', 'expense', cats, learned), 'gifts');
  // A category of the other kind is never picked.
  assert.equal(guessCategory('ACME CORP PAYROLL', 'expense', cats), '');
});

test('duplicates and transfers are spotted', () => {
  const existing = [{ date: '2026-12-03', amount: 86.42, kind: 'expense', desc: 'WHOLE FOODS MKT #123', note: 'Whole Foods' }];
  assert.ok(isDuplicate({ date: '2026-12-03', amount: 86.42, kind: 'expense', desc: 'WHOLE FOODS MKT #456' }, existing));
  assert.ok(!isDuplicate({ date: '2026-12-04', amount: 86.42, kind: 'expense', desc: 'WHOLE FOODS MKT #123' }, existing));
  assert.ok(isTransfer('ONLINE TRANSFER TO SAVINGS'));
  assert.ok(isTransfer('PAYMENT THANK YOU'));
  assert.ok(!isTransfer('NETFLIX.COM'));
});

test('the sample statement reads cleanly and has nothing after today', () => {
  const r = readTransactions(sampleStatement('2026-12-03'));
  assert.equal(r.skipped, 0);
  assert.ok(r.txns.length >= 14);
  assert.ok(r.txns.every(t => t.date <= '2026-12-03'));
});
