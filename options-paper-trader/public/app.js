import {
  ACTIONS, MULTIPLIER, validateTrade, normalizeTrade, buildPositions, occSymbol,
  unrealizedPnl, daysToExpiry, summarize, parseOptionQuote, intrinsicValue, parseBackup, parseDailyClose,
} from './core.js';

const STORE_KEY = 'options-paper-trader:v1';
const TOKEN_KEY = 'options-paper-trader:token';
const API = 'https://api.marketdata.app/v1/options/quotes/';
const STOCK_API = 'https://api.marketdata.app/v1/stocks/candles/D/';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (n == null ? '—' : (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pnlClass = (n) => (n == null || n === 0 ? '' : n > 0 ? 'pos' : 'neg');
const localToday = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

// state.marks: { [occKey]: { mark, source: 'api' | 'manual', underlyingPrice, updated } }
let state = load();

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && Array.isArray(s.trades)) return { trades: s.trades, settings: { startingCash: 10000, ...s.settings }, marks: s.marks || {} };
  } catch { /* fall through to a fresh book */ }
  return { trades: [], settings: { startingCash: 10000 }, marks: {} };
}
function save() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
const getToken = () => localStorage.getItem(TOKEN_KEY) || '';

function markNumbers() {
  const out = {};
  for (const [k, v] of Object.entries(state.marks)) if (v && Number.isFinite(Number(v.mark))) out[k] = Number(v.mark);
  return out;
}

// ---------- rendering ----------
function render() {
  const { positions, errors } = buildPositions(state.trades);
  const marks = markNumbers();
  const sum = summarize(state.trades, positions, marks, state.settings.startingCash);
  const today = localToday();

  $('#summary').innerHTML = [
    ['Account value', sum.accountValue], ['Cash', sum.cash], ['Realized P&L', sum.realized, true],
    ['Unrealized P&L', sum.unrealized, true], ['Total P&L', sum.total, true],
  ].map(([label, v, colored]) => `<div class="card"><div class="label">${label}</div><div class="value ${colored ? pnlClass(v) : ''}">${money(v)}</div></div>`).join('')
    + `<div class="card"><div class="label">Open positions</div><div class="value">${sum.open}</div>${sum.missingMarks ? `<div class="small warn">${sum.missingMarks} without a price (valued at cost)</div>` : ''}</div>`;

  const open = positions.filter((p) => p.qty !== 0).sort((a, b) => a.expiry.localeCompare(b.expiry));
  $('#open-table').innerHTML = open.length ? `<thead><tr><th>Contract</th><th>Side</th><th>Qty</th><th>Avg cost</th><th>Mark</th><th>Underlying</th><th>DTE</th><th>Unrealized</th><th>Realized</th><th></th></tr></thead><tbody>${open.map((p) => {
    const m = state.marks[p.key];
    const u = unrealizedPnl(p, marks[p.key]);
    const dte = daysToExpiry(p.expiry, today);
    const dteText = dte < 0 ? '<span class="warn">expired</span>' : dte;
    return `<tr>
      <td>${esc(describe(p))}<div class="small muted">${esc(p.key)}</div></td>
      <td>${p.qty > 0 ? 'Long' : 'Short'}</td><td>${Math.abs(p.qty)}</td><td>${p.avg.toFixed(2)}</td>
      <td><input class="mark" type="number" step="0.01" min="0" data-key="${esc(p.key)}" value="${m ? esc(m.mark) : ''}" title="${m ? esc(markTitle(m)) : 'No price yet. Type one or refresh.'}"></td>
      <td>${m?.underlyingPrice != null ? Number(m.underlyingPrice).toFixed(2) : '—'}</td>
      <td>${dteText}</td>
      <td class="${pnlClass(u)}">${money(u)}</td><td class="${pnlClass(p.realized)}">${money(p.realized)}</td>
      <td><button class="link" data-close="${esc(p.key)}">Close</button>${dte < 0 ? `<button class="link" data-settle="${esc(p.key)}" title="Close at intrinsic value, using the stock's close on expiry day">Settle</button>` : ''}</td>
    </tr>`;
  }).join('')}</tbody>` : '<tbody><tr><td class="empty">No open positions.</td></tr></tbody>';

  const closed = positions.filter((p) => p.qty === 0).sort((a, b) => b.lastTrade.localeCompare(a.lastTrade));
  $('#closed-table').innerHTML = closed.length ? `<thead><tr><th>Contract</th><th>Opened</th><th>Closed</th><th>Fees</th><th>Realized P&L</th></tr></thead><tbody>${closed.map((p) => `<tr>
      <td>${esc(describe(p))}</td><td>${esc(p.opened)}</td><td>${esc(p.lastTrade)}</td><td>${money(p.fees)}</td><td class="${pnlClass(p.realized)}">${money(p.realized)}</td></tr>`).join('')}</tbody>`
    : '<tbody><tr><td class="empty">Nothing closed yet.</td></tr></tbody>';

  $('#log-errors').innerHTML = errors.map((e) => `<div>${esc(e.message)}</div>`).join('');
  const log = state.trades.map(normalizeTrade).sort((a, b) => b.date.localeCompare(a.date));
  $('#log-table').innerHTML = log.length ? `<thead><tr><th>Date</th><th class="left">Contract</th><th class="left">Action</th><th>Contracts</th><th>Premium</th><th>Cash flow</th><th>Fees</th><th class="left">Note</th><th></th></tr></thead><tbody>${log.map((t) => {
    const flow = -ACTIONS[t.action].side * t.contracts * t.premium * MULTIPLIER;
    return `<tr><td>${esc(t.date)}</td><td class="left">${esc(describe(t))}</td><td class="left">${esc(ACTIONS[t.action].label)}</td><td>${t.contracts}</td><td>${t.premium.toFixed(2)}</td>
      <td class="${pnlClass(flow)}">${money(flow)}</td><td>${money(t.fees)}</td><td class="left">${esc(t.note)}</td><td><button class="link" data-delete="${esc(t.id)}">Delete</button></td></tr>`;
  }).join('')}</tbody>` : '<tbody><tr><td class="empty">No trades yet. Log your first one above.</td></tr></tbody>';

  const prices = Object.values(state.marks).filter((m) => m.source === 'api' && m.fetchedAt);
  if (!$('#price-status').dataset.busy) {
    $('#price-status').textContent = !getToken() ? 'No price token set. Type marks by hand, or add a free MarketData.app token in Settings.'
      : prices.length ? `Prices last refreshed ${new Date(Math.max(...prices.map((m) => Date.parse(m.fetchedAt)))).toLocaleString()} (delayed on the free plan).` : 'Press Refresh prices to fetch marks.';
  }
}

function describe(p) {
  return `${p.underlying} ${p.expiry} ${Number(p.strike)} ${p.type === 'put' ? 'Put' : 'Call'}`;
}
function markTitle(m) {
  return m.source === 'manual' ? 'Typed by hand' : `From MarketData.app${m.updated ? `, quote time ${new Date(m.updated).toLocaleString()}` : ''}`;
}

// ---------- prices ----------
async function fetchQuote(key) {
  const token = getToken();
  if (!token) throw new Error('Add your MarketData.app token in Settings first.');
  const res = await fetch(API + encodeURIComponent(key) + '/', { headers: { Authorization: `Bearer ${token}` } });
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON error body */ }
  if (res.status === 401) throw new Error('The API token was refused. Check it in Settings.');
  if (res.status === 402 || res.status === 429) throw new Error('Daily request limit reached. Prices reset at 9:30 AM Eastern.');
  if (!res.ok) throw new Error(json?.errmsg || `Price request failed (${res.status}).`);
  const q = parseOptionQuote(json);
  if (!q) throw new Error(json?.errmsg || `No price found for ${key}.`);
  return q;
}

async function refreshPrices() {
  const { positions } = buildPositions(state.trades);
  const keys = positions.filter((p) => p.qty !== 0 && daysToExpiry(p.expiry, localToday()) >= 0).map((p) => p.key);
  const status = $('#price-status');
  if (!keys.length) { status.textContent = 'No open, unexpired positions to price.'; return; }
  if (!getToken()) { openSettings(); return; }
  const btn = $('#refresh-btn');
  btn.disabled = true;
  status.dataset.busy = '1';
  const failures = [];
  for (const [i, key] of keys.entries()) {
    status.textContent = `Fetching ${i + 1} of ${keys.length}…`;
    try {
      const q = await fetchQuote(key);
      state.marks[key] = { mark: q.mark, source: 'api', underlyingPrice: q.underlyingPrice, updated: q.updated, fetchedAt: new Date().toISOString() };
    } catch (e) {
      failures.push(`${key}: ${e.message}`);
      if (/token|limit/i.test(e.message)) break; // no point continuing
    }
  }
  save();
  delete status.dataset.busy;
  btn.disabled = false;
  render();
  if (failures.length) status.textContent = failures.join(' · ');
}

// ---------- events ----------
const form = $('#trade-form');
form.date.value = localToday();

function formTrade() {
  const f = new FormData(form);
  return normalizeTrade({ ...Object.fromEntries(f), id: newId() });
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const t = formTrade();
  const msg = $('#form-msg');
  const errs = validateTrade(t);
  if (!errs.length) {
    const mine = buildPositions([...state.trades, t]).errors.find((x) => x.tradeId === t.id);
    if (mine) errs.push(mine.message);
  }
  if (errs.length) { msg.className = 'errors'; msg.textContent = errs.join(' '); return; }
  state.trades.push(t);
  save();
  msg.className = 'muted';
  msg.textContent = `Added: ${ACTIONS[t.action].label} ${t.contracts} × ${describe(t)} at ${t.premium.toFixed(2)}.`;
  form.premium.value = '';
  form.note.value = '';
  render();
});

$('#quote-btn').addEventListener('click', async () => {
  const t = formTrade();
  const msg = $('#form-msg');
  const errs = validateTrade({ ...t, premium: 0, contracts: 1, action: 'BTO', date: localToday() });
  if (errs.length) { msg.className = 'errors'; msg.textContent = errs.join(' '); return; }
  msg.className = 'muted';
  msg.textContent = 'Fetching price…';
  try {
    const q = await fetchQuote(occSymbol(t));
    form.premium.value = q.mark.toFixed(2);
    msg.textContent = `Mid ${q.mark.toFixed(2)}${q.bid != null ? ` (bid ${q.bid}, ask ${q.ask})` : ''}${q.underlyingPrice != null ? `, ${t.underlying} at ${q.underlyingPrice}` : ''}. Delayed on the free plan.`;
  } catch (err) { msg.className = 'errors'; msg.textContent = err.message; }
});

$('#refresh-btn').addEventListener('click', refreshPrices);

document.addEventListener('change', (e) => {
  const input = e.target.closest('input.mark');
  if (!input) return;
  const key = input.dataset.key;
  if (input.value === '') delete state.marks[key];
  else if (Number(input.value) >= 0) state.marks[key] = { ...state.marks[key], mark: Number(input.value), source: 'manual', updated: null, fetchedAt: null };
  save();
  render();
});

document.addEventListener('click', (e) => {
  const del = e.target.closest('[data-delete]');
  if (del) {
    if (!confirm('Delete this trade?')) return;
    state.trades = state.trades.filter((t) => String(t.id) !== del.dataset.delete);
    save(); render(); return;
  }
  const closeBtn = e.target.closest('[data-close]');
  const settleBtn = e.target.closest('[data-settle]');
  const key = closeBtn?.dataset.close || settleBtn?.dataset.settle;
  if (!key) return;
  const p = buildPositions(state.trades).positions.find((x) => x.key === key);
  if (!p) return;
  form.underlying.value = p.underlying;
  form.type.value = p.type;
  form.expiry.value = p.expiry;
  form.strike.value = p.strike;
  form.action.value = p.qty > 0 ? 'STC' : 'BTC';
  form.contracts.value = Math.abs(p.qty);
  const m = state.marks[key];
  const msg = $('#form-msg');
  msg.className = 'muted';
  if (settleBtn) {
    form.date.value = p.expiry;
    form.premium.value = '';
    form.note.value = '';
    msg.textContent = `Looking up ${p.underlying}'s close on ${p.expiry}…`;
    form.scrollIntoView({ behavior: 'smooth' });
    settleAtExpiry(p, m).then((text) => { msg.textContent = text; });
    return;
  }
  form.premium.value = m ? Number(m.mark).toFixed(2) : '';
  form.date.value = localToday();
  msg.textContent = 'Check the closing price, then press Add trade.';
  form.scrollIntoView({ behavior: 'smooth' });
});

// Settles at intrinsic value from the stock's close on expiry day. The price
// saved by the last refresh is from before expiry (refresh skips expired
// contracts), so it is only a fallback, with a warning.
async function fetchExpiryClose(symbol, expiry) {
  const token = getToken();
  if (!token) return null;
  const from = new Date(`${expiry}T12:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 7);
  const url = `${STOCK_API}${encodeURIComponent(symbol)}/?from=${from.toISOString().slice(0, 10)}&to=${expiry}`;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    return res.ok ? parseDailyClose(await res.json(), expiry) : null;
  } catch { return null; }
}
async function settleAtExpiry(p, m) {
  const fill = (price, note) => {
    form.premium.value = intrinsicValue(p.type, p.strike, price).toFixed(2);
    form.note.value = note;
  };
  const c = await fetchExpiryClose(p.underlying, p.expiry);
  if (c) {
    fill(c.close, `Settled at expiry: ${p.underlying} closed at ${c.close} on ${c.date}`);
    return `Filled from ${p.underlying}'s close of ${c.close} on ${c.date}. Check it, then press Add trade.`;
  }
  if (m?.underlyingPrice != null) {
    const when = m.fetchedAt ? new Date(m.fetchedAt).toLocaleDateString() : 'your last refresh';
    fill(m.underlyingPrice, `Settled at expiry (${p.underlying} at ${m.underlyingPrice}, price from ${when})`);
    return `Couldn't get ${p.underlying}'s close on ${p.expiry}, so this uses ${m.underlyingPrice} from ${when}, before expiry. Change the premium to the intrinsic value at the real close, then press Add trade.`;
  }
  return `Couldn't get ${p.underlying}'s close on ${p.expiry}. Type the intrinsic value as the premium (0 if it expired worthless), then press Add trade.`;
}

// ---------- settings and backup ----------
const dialog = $('#settings-dialog');
function openSettings() {
  const sf = $('#settings-form');
  sf.token.value = getToken();
  sf.startingCash.value = state.settings.startingCash;
  dialog.returnValue = ''; // Esc leaves returnValue as it was, so clear the last Save
  dialog.showModal();
}
$('#settings-btn').addEventListener('click', openSettings);
dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'save') return;
  const sf = $('#settings-form');
  const token = sf.token.value.trim();
  if (token) localStorage.setItem(TOKEN_KEY, token); else localStorage.removeItem(TOKEN_KEY);
  const cash = Number(sf.startingCash.value);
  if (Number.isFinite(cash)) state.settings.startingCash = cash;
  save(); render();
});

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('#export-btn').addEventListener('click', () => {
  // The API token lives under its own key and is never part of the backup.
  download(`options-paper-trader-${localToday()}.json`, JSON.stringify({ version: 1, ...state }, null, 2), 'application/json');
});
$('#export-csv-btn').addEventListener('click', () => {
  const cols = ['date', 'underlying', 'type', 'expiry', 'strike', 'action', 'contracts', 'premium', 'fees', 'note'];
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+@]/.test(s)) s = `'${s}`; // keep spreadsheets from running a note as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = state.trades.map(normalizeTrade).map((t) => cols.map((c) => cell(t[c])).join(','));
  download(`options-trades-${localToday()}.csv`, [cols.join(','), ...rows].join('\n'), 'text/csv');
});
$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = parseBackup(await file.text());
    if (!confirm(`Replace your ${state.trades.length} trades with ${data.trades.length} from the file?`)) return;
    state = data;
    save(); render(); dialog.close('done');
  } catch (err) { alert(`Could not import: ${err.message}`); }
});
$('#clear-btn').addEventListener('click', () => {
  if (!confirm('Delete every trade and price? Export a backup first if you want to keep them.')) return;
  state = { trades: [], settings: state.settings, marks: {} };
  save(); render(); dialog.close('done');
});

render();
