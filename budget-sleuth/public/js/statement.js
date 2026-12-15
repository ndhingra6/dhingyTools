// Reads a bank or card statement (a CSV file) into transactions, entirely in
// the browser, and guesses a budget category for each. Pure functions,
// unit-tested. The CSV, amount, date, column and merchant readers are the
// same as Subscription Tracker's (subscription-tracker/public/js/detect.js).
//
//   readTransactions(text, options) -> money in and out, and how it was read
//   guessCategory(desc, categories, learned) -> a category id, or ''
import { isISODate, toISO } from './dates.js';

// ---------- CSV ----------

/** The most likely separator, counted outside quotes in the first lines. */
export function sniffDelimiter(text) {
  const sample = text.split(/\r?\n/).slice(0, 30).join('\n');
  let best = ',', bestScore = -1;
  for (const d of [',', ';', '\t', '|']) {
    let inQ = false, n = 0;
    for (const ch of sample) {
      if (ch === '"') inQ = !inQ;
      else if (ch === d && !inQ) n++;
    }
    if (n > bestScore) { best = d; bestScore = n; }
  }
  return best;
}

/** Rows of cells. Handles quoted cells, doubled quotes, line breaks in quotes and a BOM. */
export function parseCSV(text, delimiter = sniffDelimiter(text)) {
  const rows = [];
  let row = [], cell = '', inQ = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else inQ = false;
      } else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { inQ = true; cell = ''; }
    else if (ch === delimiter) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(c => c !== '')) rows.push(row);
  return rows;
}

// ---------- Amounts and dates ----------

/** A number from a bank's amount text, or null. Negative for money out where the text says so. */
export function parseAmount(raw) {
  let s = String(raw ?? '').trim();
  if (!s || !/\d/.test(s)) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  const tag = s.match(/\s*\b(CR|DR|D|C)\.?$/i);
  if (tag) { if (/^d/i.test(tag[1])) neg = !neg; s = s.slice(0, tag.index); }
  if (/-\s*$/.test(s)) { neg = !neg; s = s.replace(/-\s*$/, ''); }
  if (/^[^\d]*-/.test(s)) neg = !neg;
  s = s.replace(/[^\d.,]/g, '');
  const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    s = /,\d{1,2}$/.test(s) && s.split(',').length === 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if ((s.match(/\./g) || []).length > 1) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  if (!Number.isFinite(n) || s === '') return null;
  return Math.round((neg ? -n : n) * 100) / 100;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const fullYear = y => (y < 100 ? 2000 + y : y);
const iso = (y, m, d) => { const out = toISO(fullYear(y), m, d); return isISODate(out) ? out : null; };

/**
 * An ISO date from a bank's date text, or null. order says how to read
 * 03/04/2026: 'mdy' (US) or 'dmy' (most other places). Year-first dates and
 * dates with month names are read either way.
 */
export function parseDate(raw, order = 'mdy') {
  const s = String(raw ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (m) return order === 'dmy' ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2]);
  m = s.match(/^(\d{1,2})[\s-]+([a-z]{3,9})\.?[\s-]+(\d{2,4})/i);
  if (m && monthNum(m[2])) return iso(+m[3], monthNum(m[2]), +m[1]);
  m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{2,4})/i);
  if (m && monthNum(m[1])) return iso(+m[3], monthNum(m[1]), +m[2]);
  return null;
}
const monthNum = w => MONTHS[w.slice(0, 4).toLowerCase()] ?? MONTHS[w.slice(0, 3).toLowerCase()];

/** 'dmy' or 'mdy' when the dates settle it (a part over 12), else null. */
export function guessDateOrder(values) {
  let dmy = false, mdy = false;
  for (const v of values) {
    const m = String(v).trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) dmy = true;
    if (+m[2] > 12) mdy = true;
  }
  return dmy && !mdy ? 'dmy' : mdy && !dmy ? 'mdy' : null;
}

// ---------- Columns ----------

const HEAD = {
  date: /^(transaction |trans\.? |posted |posting |booking |value )?date|^posted|^booked|datum|^fecha|^buchungstag|^valuta|^wertstellung/i,
  desc: /desc|payee|merchant|name|details|narrative|memo|particulars|reference|counterparty|beneficiary|transaction$|^text$|verwendungszweck|concepto/i,
  amount: /amount|^value$|^sum$|betrag|importe|montant/i,
  debit: /debit|débit|withdraw|money out|paid out|^out$|spent|charges?$|^soll|belastung|ausgang|cargo/i,
  credit: /credit|crédit|deposit|money in|paid in|^in$|received|^haben|gutschrift|eingang|abono/i,
};

/**
 * Guesses which column holds what. Returns indices (-1 when missing) and
 * the header row's index (-1 when the file has none).
 */
export function guessColumns(rows) {
  let header = -1;
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const r = rows[i];
    const hits = ['date', 'desc', 'amount', 'debit', 'credit'].filter(k => r.some(c => HEAD[k].test(c)));
    if (hits.length >= 2 && r.filter(c => parseAmount(c) != null && !/[a-z]/i.test(c)).length === 0) { header = i; break; }
  }
  const data = rows.slice(header + 1, header + 1 + 300);
  const width = Math.max(0, ...rows.map(r => r.length));
  const stats = Array.from({ length: width }, (_, c) => {
    const vals = data.map(r => r[c] ?? '').filter(v => v !== '');
    const n = Math.max(1, vals.length);
    return {
      date: vals.filter(v => parseDate(v, 'mdy') || parseDate(v, 'dmy')).length / n,
      num: vals.filter(v => parseAmount(v) != null && !parseDate(v, 'mdy') && !parseDate(v, 'dmy') && !/[a-z]{3}/i.test(v.replace(/\b(CR|DR|USD|EUR|GBP)\b/gi, ''))).length / n,
      len: vals.reduce((a, v) => a + v.length, 0) / n,
      filled: vals.length / Math.max(1, data.length),
    };
  });
  const names = header >= 0 ? rows[header] : [];
  const byHead = (key, ok) => names.findIndex((nm, c) => HEAD[key].test(nm) && ok(stats[c]));
  const best = (score, skip) => {
    let idx = -1, top = 0;
    stats.forEach((st, c) => { if (!skip.includes(c) && score(st) > top) { top = score(st); idx = c; } });
    return idx;
  };
  let date = byHead('date', st => st.date > 0.6);
  if (date < 0) date = best(st => (st.date > 0.6 ? st.date : 0), []);
  let amount = byHead('amount', st => st.num > 0.6);
  let debit = amount < 0 ? byHead('debit', st => st.num > 0) : -1;
  let credit = amount < 0 ? byHead('credit', st => st.num > 0) : -1;
  if (amount < 0 && debit < 0) amount = best(st => (st.num > 0.6 && st.filled > 0.6 ? st.num : 0), [date]);
  const taken = [date, amount, debit, credit];
  let desc = byHead('desc', st => st.num < 0.5 && st.date < 0.5);
  if (desc < 0) desc = best(st => (st.num < 0.5 && st.date < 0.5 ? st.len : 0), taken);
  return { header, date, desc, amount, debit, credit, names };
}

// ---------- Merchants ----------

const NOISE = new Set(('POS DEBIT CREDIT CARD PURCHASE RECURRING PAYMENT PMT ACH VISA MC MASTERCARD CHECKCARD CHK DBT ONLINE WWW COM NET ORG IO CO ' +
  'INC LLC LTD GMBH THE AUTOPAY AUTO BILL BILLING PREAUTHORIZED PREAUTH TRANSACTION DIRECT DD SO FPI BGC TFR INTL INTERNATIONAL USD EUR GBP CAD AUD ' +
  'HTTPS HTTP DEBITCARD CONTACTLESS SEPA LASTSCHRIFT FROM REF PURCH SALE').split(' '));
/** Payment processors that put the real merchant after their own name. */
const PROCESSORS = new Set(['PAYPAL', 'PP', 'SQ', 'SQU', 'TST', 'GOOGLE', 'APPLE', 'AMZN', 'AMAZON', 'PADDLE', 'STRIPE', 'FS', 'SP', 'GUMROAD', 'PATREON', 'MICROSOFT', 'MSFT']);
/** Place codes that follow a merchant's name: "SPOTIFY USA", "HULU CA". */
const PLACES = new Set('US USA UK GB CA AU NZ IE DE FR NL ES IT EU NY SF LA TX FL WA NJ IL MA GA NC VA OR AZ MN LONDON'.split(' '));
const ACRONYMS = new Set('HBO NYT WSJ BBC CNN ESPN AT&T EA NBA NFL MLB NHL VPN AI TV PS AOL IBM ADT AAA YMCA BT EE O2 UPS HP NPR PBS'.split(' '));

const words = desc => desc.toUpperCase().replace(/[^A-Z0-9&]+/g, ' ').trim().split(/\s+/)
  .filter(t => t.length > 1 && !/\d/.test(t) && !NOISE.has(t));

/** A short key that stays the same from one month's description to the next. */
export function merchantKey(desc) {
  const t = words(desc);
  if (!t.length) return '';
  return PROCESSORS.has(t[0]) && t.length > 1 ? `${t[0]} ${t[1]}` : t[0];
}

const nice = w => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase()
  : w !== w.toUpperCase() ? w
  : w.toLowerCase().replace(/(^|[^a-z'])([a-z])/g, (m, a, b) => a + b.toUpperCase()));

/** A readable name from a description: "NETFLIX.COM 866-579-7172 CA" -> "Netflix". */
export function prettyName(desc) {
  let parts = desc.replace(/[*/\\|_#]/g, ' ').split(/\s+/)
    .map(p => p.replace(/^[^\w&]+|[^\w&+]+$/g, ''))
    .filter(p => p.length > 1 && !/\d/.test(p) && !NOISE.has(p.toUpperCase()));
  if (parts.length > 1 && PROCESSORS.has(parts[0].toUpperCase().replace(/\..*/, ''))) parts = parts.slice(1);
  if (!parts.length) return desc.trim().slice(0, 40);
  const domain = parts[0].match(/^(.+?)\.(com|net|org|io|tv|co|app|fm|uk|de)$/i);
  if (domain) return nice(domain[1]);
  let pick = parts.slice(0, 2);
  // Drop a second word that's a place code, a web address or the first word again.
  if (pick.length === 2 && (PLACES.has(pick[1].toUpperCase()) || pick[1].includes('.') || pick[1].toLowerCase() === pick[0].toLowerCase())) pick = pick.slice(0, 1);
  return pick.map(nice).join(' ');
}


// ---------- Transactions ----------

/**
 * Reads a statement. Options (each guessed when left out): columns,
 * dateOrder ('mdy' | 'dmy'), sign ('negative' when money out is shown as
 * negative numbers, as bank accounts do; 'positive' when spending is
 * positive, as most card statements do).
 * Returns { txns: [{ date, desc, amount, kind }] (amount > 0; kind
 * 'expense' or 'income'), columns, dateOrder, dateOrderSure, sign,
 * rowCount, skipped, first, last }.
 */
export function readTransactions(text, opts = {}) {
  const rows = parseCSV(text);
  const columns = { ...guessColumns(rows), ...(opts.columns || {}) };
  const body = rows.slice(columns.header + 1);
  const guessedOrder = guessDateOrder(body.map(r => r[columns.date] ?? ''));
  const dateOrder = opts.dateOrder || guessedOrder || 'mdy';
  const raw = [];
  let skipped = 0;
  for (const r of body) {
    const date = parseDate(r[columns.date], dateOrder);
    const desc = String(r[columns.desc] ?? '').replace(/\s+/g, ' ').trim();
    let value = null, split = false;
    if (columns.amount >= 0) value = parseAmount(r[columns.amount]);
    else if (columns.debit >= 0) {
      const d = parseAmount(r[columns.debit]);
      const c = columns.credit >= 0 ? parseAmount(r[columns.credit]) : null;
      if (d) { value = -Math.abs(d); split = true; } else if (c) { value = Math.abs(c); split = true; }
    }
    if (!date || !desc || !value) { skipped++; continue; }
    raw.push({ date, desc, value, split });
  }
  const neg = raw.filter(t => t.value < 0).length;
  const pos = raw.filter(t => t.value > 0).length;
  const sign = opts.sign || (columns.amount < 0 || neg >= pos ? 'negative' : 'positive');
  const txns = raw
    .map(t => {
      const out = t.split || sign === 'negative' ? t.value < 0 : t.value > 0;
      return { date: t.date, desc: t.desc, amount: Math.abs(t.value), kind: out ? 'expense' : 'income' };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const dates = txns.map(t => t.date);
  return {
    txns, columns, dateOrder, sign, rowCount: body.length, skipped,
    dateOrderSure: !!guessedOrder || !body.some(r => /^\d{1,2}[-/.]\d{1,2}[-/.]/.test(r[columns.date] ?? '')),
    first: dates[0] || null, last: dates.at(-1) || null,
  };
}

/** Money moved between your own accounts (a card payment, a transfer): not spending or income. */
export function isTransfer(desc) {
  return /\b(transfer|xfer|tfr)\b|payment[\s-]*(thank|received)|thank you|autopay(ment)? payment|credit card payment|card payment|to savings|from savings|internal/i.test(desc);
}

/** Words in a description that point to one of the starting categories. */
const CATEGORY_WORDS = [
  ['salary', /payroll|salary|wages|direct dep|paycheck|\bpay\b.*\b(inc|ltd|llc)\b/i],
  ['rent', /\brent\b|mortgage|landlord|letting|property management|hoa\b/i],
  ['groceries', /grocery|groceries|supermarket|market|whole foods|trader joe|kroger|safeway|aldi|lidl|tesco|sainsbury|asda|costco|walmart|publix|wegmans|heb\b|food lion|albertsons|instacart/i],
  ['eating-out', /restaurant|cafe|café|coffee|starbucks|dunkin|mcdonald|burger|pizza|taco|chipotle|subway|kfc|wendy|grill|diner|bar\b|pub\b|bistro|kitchen|sushi|doordash|uber ?eats|grubhub|deliveroo|just eat/i],
  ['transport', /uber|lyft|taxi|cab\b|metro|transit|subway fare|train|rail|amtrak|bus\b|parking|toll|shell|chevron|exxon|\bbp\b|texaco|mobil|fuel|gas station|petrol|citgo|sunoco|76\b/i],
  ['bills', /electric|energy|water|utility|utilities|power|internet|broadband|comcast|xfinity|spectrum|verizon|at&t|t-?mobile|vodafone|phone|wireless|insurance|geico|progressive|council tax/i],
  ['subscriptions', /netflix|spotify|hulu|disney|hbo|youtube|apple\.com\/bill|icloud|prime video|audible|patreon|dropbox|adobe|microsoft|google storage|subscription/i],
  ['shopping', /amazon|amzn|target|ebay|etsy|best buy|ikea|home depot|lowe'?s|walmart\.com|shop|store|apparel|clothing|zara|h&m|uniqlo|nike/i],
  ['health', /pharmacy|cvs|walgreens|boots|doctor|dental|dentist|clinic|hospital|medical|optician|gym|fitness/i],
  ['entertainment', /cinema|movie|theater|theatre|amc\b|ticketmaster|steam|playstation|xbox|nintendo|concert|museum|bowling/i],
  ['travel', /airline|airways|air lines|delta|united|southwest|ryanair|easyjet|hotel|airbnb|booking\.com|expedia|marriott|hilton/i],
  ['gifts', /gift|florist|flowers|donation|charity/i],
];

/**
 * The likely category for a description: one you've used before for the
 * same merchant (learned: Map of merchantKey -> categoryId), else a match on
 * the starting categories' keywords, else ''. Only ids in categories count.
 */
export function guessCategory(desc, kind, categories, learned = new Map()) {
  const ok = id => categories.some(c => c.id === id && c.kind === kind && !c.archived);
  const prev = learned.get(merchantKey(desc));
  if (prev && ok(prev)) return prev;
  const hit = CATEGORY_WORDS.find(([id, re]) => ok(id) && re.test(desc));
  if (hit) return hit[0];
  if (kind === 'income' && ok('other-income')) return 'other-income';
  return '';
}

/** Merchant -> category from transactions you've already sorted (the latest wins). */
export function learnCategories(txns) {
  const map = new Map();
  for (const t of [...txns].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!t.categoryId) continue;
    const key = merchantKey(t.desc || t.note || '');
    if (key) map.set(key, t.categoryId);
  }
  return map;
}

/** Whether a statement line is already in the list (same day, amount and merchant). */
export function isDuplicate(line, txns) {
  const key = merchantKey(line.desc);
  return txns.some(t => t.date === line.date && t.amount === line.amount && t.kind === line.kind
    && (merchantKey(t.desc || t.note || '') === key || (t.desc && t.desc === line.desc) || !!t.subId || !!t.linkSrc));
}

/** A small made-up statement for trying the import. */
export function sampleStatement(today) {
  const [y, m] = today.split('-').map(Number);
  const prev = m === 1 ? [y - 1, 12] : [y, m - 1];
  const d = (day, [yy, mm] = [y, m]) => `${String(mm).padStart(2, '0')}/${String(day).padStart(2, '0')}/${yy}`;
  const rows = [
    [d(1, prev), 'ACME CORP PAYROLL', '3150.00'],
    [d(1, prev), 'MAPLE PROPERTY MGMT RENT', '-1450.00'],
    [d(3, prev), 'WHOLE FOODS MKT #123', '-86.42'],
    [d(5, prev), 'SHELL OIL 5531', '-41.20'],
    [d(7, prev), 'STARBUCKS STORE 0921', '-6.45'],
    [d(9, prev), 'CITY ELECTRIC CO', '-72.18'],
    [d(12, prev), 'TRADER JOE S #552', '-64.90'],
    [d(14, prev), 'AMZN Mktp US*2K4', '-38.99'],
    [d(15, prev), 'ACME CORP PAYROLL', '3150.00'],
    [d(18, prev), 'CHIPOTLE 1123', '-14.25'],
    [d(21, prev), 'NETFLIX.COM', '-15.49'],
    [d(24, prev), 'ONLINE TRANSFER TO SAVINGS', '-400.00'],
    [d(1), 'ACME CORP PAYROLL', '3150.00'],
    [d(1), 'MAPLE PROPERTY MGMT RENT', '-1450.00'],
    [d(2), 'WHOLE FOODS MKT #123', '-92.10'],
    [d(4), 'LYFT *RIDE', '-18.60'],
    [d(5), 'CORNER BISTRO', '-48.00'],
  ];
  const iso = s => { const [mm, dd, yy] = s.split('/'); return `${yy}-${mm}-${dd}`; };
  return ['Date,Description,Amount', ...rows.filter(r => iso(r[0]) <= today).map(r => r.map(c => (/[,"]/.test(c) ? `"${c}"` : c)).join(','))].join('\n');
}
