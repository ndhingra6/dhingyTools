// Pure logic for the options paper trader. No DOM, no network: easy to test.

export const MULTIPLIER = 100; // shares per standard equity option contract

// side: +1 buys, -1 sells. open: whether the action should open (true) or close (false) a position.
export const ACTIONS = {
  BTO: { label: 'Buy to open', side: 1, open: true },
  STO: { label: 'Sell to open', side: -1, open: true },
  BTC: { label: 'Buy to close', side: 1, open: false },
  STC: { label: 'Sell to close', side: -1, open: false },
};

const round2 = (n) => Math.round(n * 100) / 100;

export function normalizeTrade(t) {
  return {
    id: String(t.id ?? ''),
    date: String(t.date ?? ''),
    underlying: String(t.underlying ?? '').trim().toUpperCase(),
    type: String(t.type ?? '').toLowerCase(),
    expiry: String(t.expiry ?? ''),
    strike: Number(t.strike),
    action: String(t.action ?? '').toUpperCase(),
    contracts: Number(t.contracts),
    premium: Number(t.premium),
    fees: Number(t.fees ?? 0) || 0,
    note: String(t.note ?? ''),
  };
}

// Field checks for a single trade (does not look at other trades).
export function validateTrade(raw) {
  const t = normalizeTrade(raw);
  const errors = [];
  if (!/^[A-Z][A-Z0-9.]{0,5}$/.test(t.underlying)) errors.push('Ticker should be 1 to 6 letters, like AAPL.');
  if (t.type !== 'call' && t.type !== 'put') errors.push('Pick call or put.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.expiry) || Number.isNaN(Date.parse(t.expiry))) errors.push('Expiry needs a valid date.');
  if (!(t.strike > 0) || t.strike >= 100000) errors.push('Strike must be above 0.');
  if (!ACTIONS[t.action]) errors.push('Pick an action.');
  if (!Number.isInteger(t.contracts) || t.contracts < 1) errors.push('Contracts must be a whole number of 1 or more.');
  if (!(t.premium >= 0)) errors.push('Premium must be 0 or more.');
  if (!(t.fees >= 0)) errors.push('Fees must be 0 or more.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) errors.push('Trade date needs a valid date.');
  return errors;
}

// OCC option symbol, e.g. AAPL 2027-01-15 call 150 -> AAPL270115C00150000
export function occSymbol({ underlying, expiry, type, strike }) {
  const root = String(underlying).trim().toUpperCase();
  const [y, m, d] = String(expiry).split('-');
  const cp = String(type).toLowerCase() === 'put' ? 'P' : 'C';
  const k = String(Math.round(Number(strike) * 1000)).padStart(8, '0');
  return `${root}${y.slice(2)}${m}${d}${cp}${k}`;
}

// Replays trades in date order with average-cost accounting.
// Returns { positions: [...], errors: [{ tradeId, message }] }.
export function buildPositions(trades) {
  const ordered = trades
    .map((t, i) => ({ t: normalizeTrade(t), i }))
    .sort((a, b) => (a.t.date < b.t.date ? -1 : a.t.date > b.t.date ? 1 : a.i - b.i));
  const map = new Map();
  const errors = [];
  for (const { t } of ordered) {
    const act = ACTIONS[t.action];
    if (!act) { errors.push({ tradeId: t.id, message: 'Unknown action.' }); continue; }
    const key = occSymbol(t);
    let p = map.get(key);
    if (!p) {
      p = { key, underlying: t.underlying, type: t.type, expiry: t.expiry, strike: t.strike,
        qty: 0, avg: 0, realized: 0, fees: 0, opened: t.date, lastTrade: t.date, tradeIds: [] };
      map.set(key, p);
    }
    p.tradeIds.push(t.id);
    p.lastTrade = t.date;
    p.fees += t.fees;
    p.realized -= t.fees;

    const delta = act.side * t.contracts;
    if (!act.open) {
      // A close must reduce an existing position on the opposite side.
      if (p.qty === 0 || Math.sign(p.qty) === act.side) {
        errors.push({ tradeId: t.id, message: `${act.label} on ${key} but there is no matching open position.` });
      } else if (t.contracts > Math.abs(p.qty)) {
        errors.push({ tradeId: t.id, message: `${act.label} of ${t.contracts} on ${key} but only ${Math.abs(p.qty)} open.` });
      }
    } else if (p.qty !== 0 && Math.sign(p.qty) !== act.side) {
      errors.push({ tradeId: t.id, message: `${act.label} on ${key} while the opposite side is open. Use a closing action.` });
    }

    if (p.qty === 0 || Math.sign(p.qty) === Math.sign(delta)) {
      const q = Math.abs(p.qty);
      p.avg = (q * p.avg + t.contracts * t.premium) / (q + t.contracts);
      p.qty += delta;
    } else {
      const closing = Math.min(t.contracts, Math.abs(p.qty));
      p.realized += closing * (t.premium - p.avg) * Math.sign(p.qty) * MULTIPLIER;
      const rest = t.contracts - closing;
      p.qty += Math.sign(delta) * closing;
      if (p.qty === 0) p.avg = 0;
      if (rest > 0) { p.qty = Math.sign(delta) * rest; p.avg = t.premium; }
    }
  }
  const positions = [...map.values()].map((p) => ({ ...p, realized: round2(p.realized), fees: round2(p.fees) }));
  return { positions, errors };
}

export function intrinsicValue(type, strike, underlyingPrice) {
  const s = Number(underlyingPrice);
  if (!(s >= 0)) return null;
  return type === 'put' ? Math.max(0, strike - s) : Math.max(0, s - strike);
}

export function unrealizedPnl(position, mark) {
  if (position.qty === 0 || mark == null || !Number.isFinite(Number(mark))) return null;
  return round2(position.qty * (Number(mark) - position.avg) * MULTIPLIER);
}

// Whole days from today to expiry (expiry day counts as 0). Dates as YYYY-MM-DD.
export function daysToExpiry(expiry, today) {
  const ms = Date.parse(expiry) - Date.parse(today);
  return Math.round(ms / 86400000);
}

// Account summary. marks: { [key]: number }.
export function summarize(trades, positions, marks, startingCash = 0) {
  let cash = Number(startingCash) || 0;
  for (const raw of trades) {
    const t = normalizeTrade(raw);
    const act = ACTIONS[t.action];
    if (!act) continue;
    cash -= act.side * t.contracts * t.premium * MULTIPLIER;
    cash -= t.fees;
  }
  let realized = 0, unrealized = 0, marketValue = 0, missingMarks = 0, open = 0;
  for (const p of positions) {
    realized += p.realized;
    if (p.qty === 0) continue;
    open += 1;
    const mark = marks[p.key];
    const u = unrealizedPnl(p, mark);
    if (u == null) { missingMarks += 1; marketValue += p.qty * p.avg * MULTIPLIER; continue; }
    unrealized += u;
    marketValue += p.qty * Number(mark) * MULTIPLIER;
  }
  return {
    cash: round2(cash), realized: round2(realized), unrealized: round2(unrealized),
    total: round2(realized + unrealized), accountValue: round2(cash + marketValue), open, missingMarks,
  };
}

// Reads a MarketData.app /v1/options/quotes/ response (arrays of one entry).
export function parseOptionQuote(json) {
  if (!json || json.s !== 'ok') return null;
  const first = (k) => (Array.isArray(json[k]) ? json[k][0] : json[k]);
  const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  const bid = num(first('bid')), ask = num(first('ask')), last = num(first('last'));
  let mid = num(first('mid'));
  if (mid == null && bid != null && ask != null) mid = (bid + ask) / 2;
  const mark = mid ?? last;
  if (mark == null) return null;
  const updated = num(first('updated'));
  return { mark: round2(mark), bid, ask, last, underlyingPrice: num(first('underlyingPrice')),
    updated: updated ? new Date(updated * 1000).toISOString() : null };
}

// The stock's daily close on the expiry date (or the last trading day before
// it) from a MarketData.app daily candles reply: { close, date } or null.
export function parseDailyClose(json, expiry) {
  if (!json || json.s !== 'ok' || !Array.isArray(json.c) || !Array.isArray(json.t)) return null;
  let best = null;
  json.t.forEach((t, i) => {
    const close = Number(json.c[i]);
    if (!Number.isFinite(close)) return;
    const date = new Date(t * 1000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    if (date <= expiry && (!best || date > best.date)) best = { close, date };
  });
  return best;
}

// Checks an imported backup file and returns clean data, or throws.
export function parseBackup(text) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.trades)) throw new Error('This file has no trades list.');
  const trades = data.trades.map((t, i) => normalizeTrade({ ...t, id: t.id || `imported-${i}` }));
  const bad = trades.findIndex((t) => validateTrade(t).length);
  if (bad >= 0) throw new Error(`Trade ${bad + 1} in the file is not valid: ${validateTrade(trades[bad]).join(' ')}`);
  const startingCash = Number(data.settings?.startingCash);
  return { trades, settings: { startingCash: Number.isFinite(startingCash) ? startingCash : 10000 },
    marks: typeof data.marks === 'object' && data.marks ? data.marks : {} };
}
