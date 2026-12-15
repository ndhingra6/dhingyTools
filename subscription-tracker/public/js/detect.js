// Finds recurring charges in a bank or card statement (a CSV file), entirely
// in the browser. Pure functions, unit-tested.
//
//   readStatement(text, options) -> the charges in the file, and how it was read
//   findRecurring(charges)       -> the ones that repeat at a regular interval
//
// Statements differ a lot: comma, semicolon or tab separated; one signed
// amount column or separate debit/credit columns; charges shown as negative
// (bank accounts) or positive (card statements); dates as 12/03/2026,
// 03.12.2026, 2026-12-03 or "Dec 3, 2026"; amounts as -1,234.56, 1.234,56,
// ($12.99) or 12.99 DR. Each guess can be overridden.
import { isISODate, toISO, daysBetween, addDays } from './dates.js';
import { nthCharge } from './billing.js';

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

/**
 * Reads a statement. Options (each guessed when left out): columns,
 * dateOrder ('mdy' | 'dmy'), sign ('negative' when charges are shown as
 * negative numbers, 'positive' when they are positive).
 * Returns { charges: [{ date, desc, amount }] (amount > 0 is money out),
 * columns, dateOrder, dateOrderSure, sign, rowCount, skipped, first, last }.
 */
export function readStatement(text, opts = {}) {
  const rows = parseCSV(text);
  const columns = { ...guessColumns(rows), ...(opts.columns || {}) };
  const body = rows.slice(columns.header + 1);
  const guessedOrder = guessDateOrder(body.map(r => r[columns.date] ?? ''));
  const dateOrder = opts.dateOrder || guessedOrder || 'mdy';
  const tx = [];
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
    if (!date || !desc || value == null) { skipped++; continue; }
    tx.push({ date, desc, value, split });
  }
  const neg = tx.filter(t => t.value < 0).length;
  const pos = tx.filter(t => t.value > 0).length;
  const sign = opts.sign || (columns.amount < 0 || neg >= pos ? 'negative' : 'positive');
  const charges = tx
    .map(t => ({ date: t.date, desc: t.desc, amount: sign === 'negative' ? -t.value : t.value }))
    .filter(t => t.amount > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const dates = tx.map(t => t.date).sort();
  return {
    charges, columns, dateOrder, dateOrderSure: !!guessedOrder || !body.some(r => /^\d{1,2}[-/.]\d{1,2}[-/.]/.test(r[columns.date] ?? '')),
    sign, rowCount: body.length, transactions: tx.length, skipped, first: dates[0] || null, last: dates.at(-1) || null,
  };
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

const CATEGORY_WORDS = [
  ['streaming', /netflix|hulu|disney|hbo|\bmax\b|peacock|paramount|youtube|prime ?video|crunchyroll|apple ?tv|sling|fubo|stream/i],
  ['music', /spotify|apple ?music|tidal|deezer|pandora|audible|sirius|soundcloud|music|podcast/i],
  ['cloud', /icloud|dropbox|google ?(one|storage)|onedrive|backblaze|box\.com|cloud|storage/i],
  ['software', /adobe|microsoft|office|github|notion|figma|canva|1password|lastpass|dashlane|nordvpn|expressvpn|vpn|chatgpt|openai|anthropic|claude|slack|zoom|grammarly|evernote|todoist|software|\bapps?\b|apple/i],
  ['news', /times|journal|news|economist|guardian|atlantic|substack|medium|wsj|nyt|magazine|patreon/i],
  ['gaming', /xbox|playstation|psn|nintendo|steam|game|ea play|ubisoft|twitch|roblox/i],
  ['fitness', /gym|fitness|peloton|strava|yoga|equinox|crossfit|headspace|calm|noom|health/i],
  ['food', /hellofresh|blue apron|doordash|uber ?eats|grubhub|instacart|deliveroo|meal|factor|gousto/i],
  ['shopping', /prime|costco|walmart|target|membership|club/i],
  ['phone', /verizon|at&t|t-?mobile|vodafone|comcast|xfinity|spectrum|mobile|wireless|broadband|internet|fiber|telecom/i],
  ['home', /electric|energy|water|\bgas\b|utility|utilities|power|rent|ring|adt|alarm|council/i],
  ['insurance', /insurance|geico|progressive|allstate|state farm|aviva|lemonade|insur/i],
  ['education', /duolingo|coursera|udemy|masterclass|skillshare|babbel|brilliant|school|tuition|learn/i],
  ['finance', /bank|loan|invest|robinhood|ynab|budget|mortgage/i],
];
/** A category from words in the description, else 'other'. */
export function guessCategory(text) {
  return CATEGORY_WORDS.find(([, re]) => re.test(text))?.[0] || 'other';
}

// ---------- Finding the repeats ----------

const CADENCES = [
  { every: 1, unit: 'week', days: 7, tol: 1, min: 3 },
  { every: 2, unit: 'week', days: 14, tol: 2, min: 3 },
  { every: 1, unit: 'month', days: 30.44, tol: 4, min: 3 },
  { every: 3, unit: 'month', days: 91.3, tol: 9, min: 2 },
  { every: 6, unit: 'month', days: 182.6, tol: 14, min: 2 },
  { every: 1, unit: 'year', days: 365.25, tol: 16, min: 2 },
];
const PER_YEAR = { week: 52, month: 12, year: 1 };
const byDate = (a, b) => a.date.localeCompare(b.date);
const median = xs => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const near = (a, b) => Math.abs(a - b) <= Math.max(0.05, Math.min(a, b) * 0.04);

/** The billing cycle that fits these dates (oldest first), or null. score is the share of gaps that fit. */
export function cadenceOf(dates) {
  if (dates.length < 2) return null;
  const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i], d));
  if (gaps.some(g => g < 3)) return null;
  const c = CADENCES.find(x => Math.abs(median(gaps) - x.days) <= x.tol);
  if (!c || dates.length < c.min) return null;
  // A skipped period (a missed month) still counts as on schedule.
  const fits = gaps.filter(g => Math.abs(g - c.days) <= c.tol || Math.abs(g - 2 * c.days) <= 2 * c.tol).length;
  const score = fits / gaps.length;
  if (score < 0.75) return null;
  return { every: c.every, unit: c.unit, days: c.days, score };
}

/** Runs of about the same amount, in date order. */
function segments(list) {
  const segs = [];
  for (const t of list) {
    const s = segs.at(-1);
    if (s && near(s[0].amount, t.amount)) s.push(t); else segs.push([t]);
  }
  return segs;
}

/** Groups of about the same amount (within 2.5% of the group's smallest), each in date order. */
function byAmount(list) {
  const groups = [];
  for (const t of [...list].sort((a, b) => a.amount - b.amount)) {
    const g = groups.at(-1);
    if (g && t.amount - g[0].amount <= Math.max(0.05, g[0].amount * 0.025)) g.push(t); else groups.push([t]);
  }
  return groups.map(g => g.sort(byDate));
}

function candidate(key, list, cad, { varies = false, end }) {
  const last = list.at(-1);
  const amounts = list.map(t => t.amount);
  const changes = [];
  let approx = false;
  if (!varies) {
    const segs = segments(list);
    segs.slice(1).forEach((s, i) => changes.push({ date: s[0].date, from: segs[i].at(-1).amount, to: s[0].amount }));
    approx = segs.at(-1).some(t => t.amount !== last.amount);
  }
  // Not seen for over 1.5 cycles before the statement ends: probably stopped.
  const stale = end ? daysBetween(last.date, end) > cad.days * 1.5 + 3 : false;
  const descs = [...new Set(list.map(t => t.desc))];
  return {
    key,
    name: prettyName(descs.at(-1)),
    descriptions: descs.slice(-3),
    every: cad.every, unit: cad.unit,
    amount: varies ? Math.round(median(amounts.slice(-3)) * 100) / 100 : last.amount,
    varies, approx,
    min: Math.min(...amounts), max: Math.max(...amounts),
    count: list.length,
    total: Math.round(amounts.reduce((a, b) => a + b, 0) * 100) / 100,
    first: list[0].date, last: last.date,
    next: nthCharge(last.date, cad.every, cad.unit, 1),
    priceChanges: changes,
    stale,
    confidence: list.length >= 4 && cad.score === 1 && !varies && !approx ? 'high' : 'medium',
    category: guessCategory(descs.join(' ')),
  };
}

/** The plans in one merchant's charges (oldest first). */
function plansFor(key, list, end) {
  const amounts = list.map(t => t.amount);
  const spreadOK = Math.max(...amounts) <= Math.min(...amounts) * 4;

  // 1. Everything from this merchant is one bill, at a steady price, with a
  //    price change or two, or with an amount that changes each time.
  const all = cadenceOf(list.map(t => t.date));
  if (all && all.score >= 0.9) {
    const segs = segments(list);
    const steady = segs.length <= 1 + Math.max(1, Math.floor(list.length / 4))
      && segs.slice(1, -1).every(s => s.length >= 2)
      && (list.length > 2 || segs.length === 1);
    if (steady) return [candidate(key, list, all, { end })];
    if (all.unit !== 'week' && list.length >= 3 && spreadOK) return [candidate(key, list, all, { varies: true, end })];
  }

  // 2. Several plans, or a plan among one-off purchases: charges of the same
  //    amount at a regular interval. Two charges are only enough when they are
  //    for exactly the same amount.
  const units = byAmount(list).map(g => {
    const cad = cadenceOf(g.map(t => t.date));
    return { list: g, cad: cad && (g.length > 2 || g[0].amount === g[1].amount) ? cad : null };
  });
  const out = [];
  const taken = new Set();
  const seeds = units.filter(u => u.cad).sort((a, b) => b.list.length - a.list.length);
  for (const p of seeds) {
    if (taken.has(p)) continue;
    taken.add(p);
    // A price change: charges of another amount that carry on the same rhythm
    // just before the plan starts or just after it ends.
    for (let grew = true; grew;) {
      grew = false;
      for (const u of units) {
        if (taken.has(u)) continue;
        const after = u.list[0].date > p.list.at(-1).date;
        const before = u.list.at(-1).date < p.list[0].date;
        if (!after && !before) continue;
        const ref = after ? p.list.at(-1).amount : p.list[0].amount;
        const amt = after ? u.list[0].amount : u.list.at(-1).amount;
        if (amt > ref * 2 || amt < ref / 2) continue;
        const joined = after ? [...p.list, ...u.list] : [...u.list, ...p.list];
        const cad = cadenceOf(joined.map(t => t.date));
        if (!cad || cad.unit !== p.cad.unit || cad.every !== p.cad.every) continue;
        p.list = joined; p.cad = cad; taken.add(u); grew = true;
      }
    }
    out.push(candidate(key, p.list, p.cad, { end }));
  }

  // 3. What's left may be one bill whose amount changes each time.
  const rest = units.filter(u => !taken.has(u)).flatMap(u => u.list).sort(byDate);
  if (rest.length >= 3) {
    const cad = cadenceOf(rest.map(t => t.date));
    const ra = rest.map(t => t.amount);
    if (cad && cad.score >= 0.9 && cad.unit !== 'week' && Math.max(...ra) <= Math.min(...ra) * 4) {
      out.push(candidate(key, rest, cad, { varies: true, end }));
    }
  }
  return out;
}

/**
 * Finds charges that repeat at a regular interval. charges: [{ date, desc,
 * amount }] with amount > 0. A merchant's charges are first tried as one bill;
 * if they aren't, they're grouped by amount, so two plans billed by one company
 * (or through one app store) come out separately, and a plan stands out from
 * one-off purchases at the same shop. Bills that vary (like utilities) are
 * found when they come monthly or less often. statementEnd is the last date
 * the statement covers, to spot plans that seem to have stopped.
 */
export function findRecurring(charges, { statementEnd } = {}) {
  const end = statementEnd || charges.map(c => c.date).sort().at(-1);
  const byKey = new Map();
  for (const c of [...charges].sort(byDate)) {
    const key = merchantKey(c.desc);
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(c);
  }
  const out = [];
  for (const [key, list] of byKey) if (list.length >= 2) out.push(...plansFor(key, list, end));
  const perYear = c => (c.amount * PER_YEAR[c.unit]) / c.every;
  return out.sort((a, b) => a.stale - b.stale || perYear(b) - perYear(a));
}

/** The tracked subscription a found charge probably is, or null. */
export function matchExisting(cand, subs) {
  const parts = cand.key.split(' ');
  const main = (parts.length > 1 && PROCESSORS.has(parts[0]) ? parts[1] : parts[0]).toLowerCase();
  if (main.length < 3) return null;
  const norm = s => s.toLowerCase().replace(/[^a-z0-9& ]+/g, ' ').trim();
  const candFirst = norm(cand.name).split(/\s+/)[0];
  const hits = subs.filter(s => {
    if (s.status === 'cancelled') return false;
    const name = norm(s.name), first = name.split(/\s+/)[0];
    const joined = name.replace(/\s+/g, '');
    // "Netflix Standard" ~ NETFLIX, "Meal Box" ~ MEALBOX, "Disney+" ~ DISNEYPLUS; not "MealCrate" ~ MEAL.
    return name.split(/\s+/).includes(main) || joined === main || (main.length >= 6 && joined.startsWith(main))
      || (first.length >= 4 && main.startsWith(first)) || (candFirst.length >= 3 && candFirst === first);
  });
  if (!hits.length) return null;
  // Prefer the one on the same cycle and closest in price.
  const cost = s => Math.abs(s.amount - cand.amount) / Math.max(1, cand.amount) + (s.unit === cand.unit && s.every === cand.every ? 0 : 1);
  return hits.sort((a, b) => cost(a) - cost(b))[0];
}

/** A small made-up statement, for trying the import without a real file. */
export function sampleStatement(today) {
  const rows = [['Date', 'Description', 'Amount']];
  const add = (d, desc, amt) => rows.push([d, desc, amt.toFixed(2)]);
  const back = n => addDays(today, -n);
  for (let k = 0; k < 6; k++) {
    add(back(10 + k * 30), 'NETFLIX.COM 866-579-7172 CA', k < 2 ? -17.99 : -15.49);
    add(back(4 + k * 30), 'SPOTIFY USA P1E8A2B3C4', -11.99);
    add(back(20 + k * 30), 'PLANET FITNESS #0421', -24.99);
    add(back(15 + k * 30), 'CITY ELECTRIC CO AUTOPAY', -(62 + ((k * 37) % 41)));
    add(back(7 + k * 30), 'APPLE.COM/BILL 866-712-7753', -2.99);
  }
  for (let k = 0; k < 12; k++) add(back(2 + k * 14), 'MEAL BOX DELIVERY', -59.95);
  for (let k = 0; k < 25; k++) add(back(1 + k * 7 + (k % 3)), `GREEN GROCER #${100 + k}`, -(30 + ((k * 13) % 50) + 0.37));
  for (let k = 0; k < 6; k++) add(back(12 + k * 30), 'PAYROLL DEPOSIT ACME CO', 2450);
  add(back(170), 'HULU 877-8244858 CA', -7.99);
  add(back(140), 'HULU 877-8244858 CA', -7.99);
  add(back(110), 'HULU 877-8244858 CA', -7.99);
  add(back(25), 'CORNER CAFE', -4.5);
  add(back(26), 'CORNER CAFE', -6.25);
  return rows.map(r => r.map(c => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
}
