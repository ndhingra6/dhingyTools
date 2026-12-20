// Price data for the backtester: a seeded simulated market (so the page works
// with no download and no API key) and a reader for price files saved from
// Yahoo Finance, Stooq, Nasdaq.com, a broker or a spreadsheet.
import { createRng } from './math.js';

/* ---------------- Simulated prices ---------------- */

const iso = d => d.toISOString().slice(0, 10);

/**
 * A made-up daily price series that switches between a calm rising market
 * and a volatile falling one (a two-state Markov regime model). Weekdays
 * only. The same seed always gives the same series.
 */
export function simulatePrices({ seed = 7, years = 15, start = '2011-01-03', s0 = 100 } = {}) {
  const rng = createRng(`prices:${seed}`);
  const regimes = [
    { mu: 0.13, sigma: 0.14, leave: 1 / 600 }, // calm bull
    { mu: -0.22, sigma: 0.32, leave: 1 / 90 }, // stressed bear
  ];
  const dt = 1 / 252;
  const dates = [], close = [];
  const d = new Date(`${start}T00:00:00Z`);
  const end = new Date(d); end.setUTCFullYear(end.getUTCFullYear() + years);
  let s = s0, state = 0;
  while (d < end) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) {
      if (close.length) {
        if (rng.next() < regimes[state].leave) state = 1 - state;
        const { mu, sigma } = regimes[state];
        s *= Math.exp((mu - 0.5 * sigma * sigma) * dt + sigma * Math.sqrt(dt) * rng.normal());
      }
      dates.push(iso(d));
      close.push(Math.round(s * 100) / 100);
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return { name: `Simulated market (seed ${seed})`, simulated: true, dates, close, ppy: 252 };
}

/* ---------------- Reading a price file ---------------- */

const DATE_COLS = ['date', 'datetime', 'timestamp', 'time', 'day', 'period'];
const CLOSE_COLS = ['adj close', 'adj_close', 'adjclose', 'adjusted close', 'adjusted_close', 'adj. close', 'close', 'close/last', 'closing price', 'price', 'last', 'value'];

function splitLine(line, delim) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim());
}

function pickDelimiter(line) {
  const counts = [',', ';', '\t', '|'].map(d => [d, splitLine(line, d).length]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 1 ? counts[0][0] : ',';
}

/** A number from text such as "$1,234.50", "1.234,50" (decimal comma) or "12.3". */
export function parseNumber(text, decimalComma = false) {
  let s = String(text ?? '').trim().replace(/[$€£¥\s]/g, '');
  if (!s || /^(null|nan|n\/a|-)$/i.test(s)) return NaN;
  if (decimalComma) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? Number(s) : NaN;
}

const pad = n => String(n).padStart(2, '0');
const validYmd = (y, m, d) => y > 1800 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31;

/**
 * A date as YYYY-MM-DD, or null. Takes ISO dates (with or without a time),
 * YYYYMMDD, US M/D/YYYY (or D/M/YYYY when dayFirst), and Unix timestamps in
 * seconds or milliseconds.
 */
export function parseDate(text, dayFirst = false) {
  const s = String(text ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (m) return validYmd(+m[1], +m[2], +m[3]) ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : null;
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return validYmd(+m[1], +m[2], +m[3]) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s.*)?$/);
  if (m) {
    let [a, b, y] = [+m[1], +m[2], +m[3]];
    if (y < 100) y += y < 70 ? 2000 : 1900;
    const [mo, d] = dayFirst ? [b, a] : [a, b];
    return validYmd(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  if (/^\d{9,13}$/.test(s)) {
    const t = s.length >= 12 ? +s : +s * 1000;
    const dt = new Date(t);
    return isFinite(dt) ? iso(dt) : null;
  }
  return null;
}

/** How many rows make a year, from the spacing of the dates (daily, weekly or monthly). */
export function periodsPerYear(dates) {
  if (dates.length < 3) return 252;
  const gaps = [];
  let weekend = 0;
  for (let i = 1; i < dates.length; i++) {
    gaps.push((Date.parse(dates[i]) - Date.parse(dates[i - 1])) / 864e5);
    const wd = new Date(`${dates[i]}T00:00:00Z`).getUTCDay();
    if (wd === 0 || wd === 6) weekend++;
  }
  gaps.sort((a, b) => a - b);
  const med = gaps[Math.floor(gaps.length / 2)];
  if (med <= 4) return weekend / dates.length > 0.1 ? 365 : 252; // crypto trades every day
  if (med <= 9) return 52;
  if (med <= 35) return 12;
  return Math.max(1, Math.round(365.25 / med));
}

/**
 * Reads a CSV (or semicolon / tab separated) price file. Looks for a date
 * column and an adjusted-close or close column by name; a file with no
 * header is read as date, price. Sorts oldest first and drops repeated dates
 * and rows without a usable price.
 * Returns { dates, close, ppy, dateCol, closeCol, skipped } or { error }.
 */
export function parseCsv(text, name = 'Your prices') {
  const lines = String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return { error: 'The file looks empty.' };
  const delim = pickDelimiter(lines[0]);
  const first = splitLine(lines[0], delim);
  const hasHeader = parseDate(first[0]) == null || first.some(c => /[a-z]/i.test(c) && !parseDate(c));
  let dateIdx = 0, closeIdx = 1, dateCol = 'column 1', closeCol = 'column 2';
  if (hasHeader) {
    const low = first.map(c => c.toLowerCase().replace(/\s+/g, ' ').trim());
    dateIdx = low.findIndex(c => DATE_COLS.includes(c));
    if (dateIdx < 0) dateIdx = low.findIndex(c => DATE_COLS.some(d => c.includes(d)));
    closeIdx = -1;
    for (const want of CLOSE_COLS) { closeIdx = low.indexOf(want); if (closeIdx >= 0) break; }
    if (closeIdx < 0) closeIdx = low.findIndex(c => c.includes('close'));
    if (dateIdx < 0) return { error: 'No date column found. Name it "Date".' };
    if (closeIdx < 0) return { error: 'No price column found. Name it "Close" or "Adj Close".' };
    dateCol = first[dateIdx]; closeCol = first[closeIdx];
  }
  const body = (hasHeader ? lines.slice(1) : lines).map(l => splitLine(l, delim));
  if (!hasHeader && body[0].length < 2) return { error: 'Each row needs a date and a price.' };
  const decimalComma = delim !== ',' && body.slice(0, 50).some(r => /^\s*-?\d+,\d+\s*$/.test(r[closeIdx] || ''));
  const dayFirst = body.some(r => {
    const m = String(r[dateIdx] || '').match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    return m && +m[1] > 12;
  });
  const byDate = new Map();
  let skipped = 0;
  for (const r of body) {
    const d = parseDate(r[dateIdx], dayFirst);
    const v = parseNumber(r[closeIdx], decimalComma);
    if (!d || !(v > 0)) { skipped++; continue; }
    byDate.set(d, v);
  }
  const dates = [...byDate.keys()].sort();
  if (dates.length < 30) return { error: `Only ${dates.length} usable rows were found; a backtest needs at least 30.` };
  const close = dates.map(d => byDate.get(d));
  return { name, simulated: false, dates, close, ppy: periodsPerYear(dates), dateCol, closeCol, skipped };
}
