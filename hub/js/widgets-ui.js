// The home page's side widgets, in columns on the left and right of the
// tiles (stacked above the tiles on narrower screens): weather and stocks,
// plus the widgets that show what's in the tools (tool-widgets-ui.js).
// The logic is in widgets.js. Weather comes from Open-Meteo (free, no key).
// Stock prices come from Finnhub, which needs a free key that's kept only
// in this browser.
import { LOCAL } from './tool-widgets-ui.js';
import { KEYS as LOCAL_KEYS } from './tool-widgets.js';
import {
  KEY, STOCK_KEY, TYPES, MARKET, normalize, cleanSymbol, move,
  forecastUrl, geocodeUrl, placeLabel, parseForecast,
  quoteUrl, statusUrl, parseQuote, fmtPrice, fmtChange
} from './widgets.js';

const EVERY = { weather: 30 * 60e3, stocks: 60e3 };
// The tool widgets only read this browser's storage, so redrawing is cheap;
// once a minute keeps "days to go" right after midnight.
const LOCAL_EVERY = 60e3;

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter(k => k != null && k !== false));
  return n;
};
const svg = d => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true'); s.innerHTML = d;
  return s;
};
const ICON_GEAR = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>';
const ICON_CHEV = '<path d="M6 9l6 6 6-6"/>';
const ICON_WIDGETS = '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>';

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* storage blocked */ } }
};
let cfg = load();
function load() { let raw = null; try { raw = JSON.parse(store.get(KEY)); } catch {} return normalize(raw); }
const save = () => store.set(KEY, JSON.stringify(cfg));
const stockKey = () => (store.get(STOCK_KEY) || '').trim();

// ---------- Page structure ----------
const dock = el('div', { class: 'wdock', id: 'wdock' });
const cols = {
  left: el('aside', { class: 'wcol wcol-left', 'aria-label': 'Widgets, left side' }),
  right: el('aside', { class: 'wcol wcol-right', 'aria-label': 'Widgets, right side' })
};
dock.append(cols.left, cols.right);
document.getElementById('grid').before(dock);

const opts = document.querySelector('.page-opts');
const wBtn = el('button', { class: 'tb', id: 'w-btn', title: 'Add, remove or move the side widgets', onclick: openManager }, svg(ICON_WIDGETS), 'Widgets');
opts.querySelector('#cal-btn')?.before(wBtn);

// Each widget: { type, node, body, settings, refresh(), timer }
const live = {};

function render() {
  for (const side of ['left', 'right']) cols[side].replaceChildren();
  for (const w of cfg.list) {
    const inst = live[w.type] || (live[w.type] = make(w.type));
    inst.node.classList.toggle('collapsed', w.collapsed);
    inst.toggle.setAttribute('aria-expanded', String(!w.collapsed));
    cols[w.side].append(inst.node);
  }
  for (const type of Object.keys(live)) {
    if (!cfg.list.some(w => w.type === type)) { clearInterval(live[type].timer); live[type].node.remove(); delete live[type]; }
  }
  document.body.classList.toggle('w-left', cfg.list.some(w => w.side === 'left'));
  document.body.classList.toggle('w-right', cfg.list.some(w => w.side === 'right'));
  dock.hidden = !cfg.list.length;
}

function make(type) {
  const body = el('div', { class: 'w-body', id: `w-${type}-body` });
  const settings = el('div', { class: 'w-settings', hidden: true });
  const toggle = el('button', { class: 'w-toggle', 'aria-controls': body.id, onclick: () => {
    const w = cfg.list.find(x => x.type === type); w.collapsed = !w.collapsed; save(); render();
  } }, el('h2', {}, TYPES[type].name), svg(ICON_CHEV));
  const gear = el('button', { class: 'w-gear', title: `${TYPES[type].name} settings`, 'aria-label': `${TYPES[type].name} settings`, 'aria-expanded': 'false', onclick: () => {
    const open = settings.hidden;
    settings.hidden = !open; gear.setAttribute('aria-expanded', String(open));
    if (open) { const w = cfg.list.find(x => x.type === type); if (w.collapsed) { w.collapsed = false; save(); render(); } inst.fillSettings(); }
  } }, svg(ICON_GEAR));
  const node = el('section', { class: `widget w-${type}` }, el('div', { class: 'w-head' }, toggle, gear), el('div', { class: 'w-inner' }, settings, body));
  const inst = { type, node, body, settings, toggle, gear, closeSettings() { settings.hidden = true; gear.setAttribute('aria-expanded', 'false'); } };
  if (type === 'weather') Object.assign(inst, weather(inst));
  else if (type === 'stocks') Object.assign(inst, stocks(inst));
  else Object.assign(inst, LOCAL[type](inst, { cfg: () => cfg, save }), { local: true });
  if (!inst.fillSettings) gear.remove();
  inst.refresh();
  inst.timer = setInterval(() => { if (!document.hidden) inst.refresh(); }, EVERY[type] || LOCAL_EVERY);
  return inst;
}

const msg = (text, cls = '') => el('p', { class: `w-msg ${cls}` }, text);
async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
  return r.json();
}

// ---------- Weather ----------
function weather(inst) {
  const deg = () => (cfg.weather.unit === 'c' ? '°C' : '°F');
  const round = n => (n == null ? '–' : Math.round(n));

  async function refresh() {
    const place = cfg.weather.place;
    if (!place) {
      inst.body.replaceChildren(msg('Pick a place to see its weather.'), el('button', { class: 'btn primary w-btn', onclick: () => inst.gear.click() }, 'Choose a place'));
      return;
    }
    if (!inst.body.childElementCount) inst.body.append(msg('Loading…'));
    try {
      const f = parseForecast(await getJSON(forecastUrl(place, cfg.weather.unit)));
      const wind = cfg.weather.unit === 'c' ? 'km/h' : 'mph';
      inst.body.replaceChildren(
        el('p', { class: 'wx-place' }, place.name),
        el('div', { class: 'wx-now' },
          el('span', { class: 'wx-icon', 'aria-hidden': 'true' }, f.icon),
          el('span', { class: 'wx-temp' }, `${round(f.temp)}${deg()}`),
          el('span', { class: 'wx-desc' }, f.text)),
        el('p', { class: 'wx-extra' }, `Feels like ${round(f.feels)}° · Humidity ${round(f.humidity)}% · Wind ${round(f.wind)} ${wind}`),
        el('ul', { class: 'wx-days' }, f.days.map((d, i) => el('li', {},
          el('span', { class: 'wx-day' }, i === 0 ? 'Today' : new Date(d.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' })),
          el('span', { class: 'wx-dicon', title: d.text, 'aria-label': d.text }, d.icon),
          el('span', { class: 'wx-rain', title: 'Chance of rain or snow' }, d.rain ? `${d.rain}%` : ''),
          el('span', { class: 'wx-hilo' }, el('strong', {}, `${round(d.hi)}°`), ` ${round(d.lo)}°`))))
      );
    } catch {
      inst.body.replaceChildren(msg('Couldn’t reach the weather service. It will try again shortly.', 'err'));
    }
  }

  function fillSettings() {
    const s = inst.settings;
    const input = el('input', { type: 'search', placeholder: 'City or town', 'aria-label': 'Search for a city or town', autocomplete: 'off' });
    const results = el('ul', { class: 'w-results' });
    const status = el('p', { class: 'w-msg', role: 'status' });
    const pick = place => { cfg.weather.place = place; save(); inst.closeSettings(); refresh(); };
    async function search() {
      const q = input.value.trim();
      if (q.length < 2) return;
      status.textContent = 'Searching…'; results.replaceChildren();
      try {
        const j = await getJSON(geocodeUrl(q));
        const found = j.results || [];
        status.textContent = found.length ? '' : 'No places found. Try a bigger nearby town.';
        results.replaceChildren(...found.map(r => el('li', {}, el('button', { class: 'linkbtn', onclick: () => pick({ name: placeLabel(r), lat: r.latitude, lon: r.longitude }) }, placeLabel(r)))));
      } catch { status.textContent = 'Couldn’t search right now. Check your connection.'; }
    }
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
    const here = el('button', { class: 'linkbtn', onclick: () => {
      if (!navigator.geolocation) { status.textContent = 'This browser can’t share your location.'; return; }
      status.textContent = 'Asking your browser for your location…';
      navigator.geolocation.getCurrentPosition(
        p => pick({ name: 'My location', lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3) }),
        () => { status.textContent = 'Location wasn’t shared. Search for a town instead.'; },
        { timeout: 15000, maximumAge: 3600e3 });
    } }, 'Use my current location');
    const unit = el('div', { class: 'w-seg', role: 'group', 'aria-label': 'Temperature unit' },
      ['f', 'c'].map(u => el('button', { 'aria-pressed': String(cfg.weather.unit === u), onclick: () => { cfg.weather.unit = u; save(); fillSettings(); refresh(); } }, u === 'f' ? '°F' : '°C')));
    s.replaceChildren(
      el('div', { class: 'w-row' }, input, el('button', { class: 'btn', onclick: search }, 'Find')),
      here, status, results,
      el('div', { class: 'w-row w-between' }, unit, el('button', { class: 'btn primary', onclick: inst.closeSettings }, 'Done')));
    if (!cfg.weather.place) input.focus();
  }
  return { refresh, fillSettings };
}

// ---------- Stocks ----------
function stocks(inst) {
  let last = {};   // symbol → quote, kept so a failed refresh doesn't blank the list

  function row(sym, label, q) {
    const dir = !q ? '' : q.change > 0 ? 'up' : q.change < 0 ? 'down' : 'flat';
    return el('li', { class: `st-row ${dir}` },
      el('span', { class: 'st-name' }, el('strong', {}, label || sym), label ? el('small', {}, sym) : null),
      q ? el('span', { class: 'st-price' }, fmtPrice(q.price)) : el('span', { class: 'st-price' }, '–'),
      q ? el('span', { class: 'st-chg', 'aria-label': `${q.change >= 0 ? 'up' : 'down'} ${Math.abs(q.pct).toFixed(2)} percent today` },
        dir === 'up' ? '▲ ' : dir === 'down' ? '▼ ' : '', fmtChange(q)) : el('span', { class: 'st-chg' }, q === null ? 'not found' : ''));
  }

  async function refresh() {
    const key = stockKey();
    if (!key) {
      inst.body.replaceChildren(
        msg('Stock prices need a free key from Finnhub, a market data service. It takes about a minute to get one.'),
        el('button', { class: 'btn primary w-btn', onclick: () => inst.gear.click() }, 'Set it up'));
      return;
    }
    const syms = [...(cfg.stocks.market ? MARKET.map(m => m.sym) : []), ...cfg.stocks.symbols];
    if (!Object.keys(last).length) inst.body.replaceChildren(msg('Loading…'));
    let authFail = false, netFail = false;
    const quotes = {};
    // A few at a time keeps well under the free plan's 60 requests a minute.
    for (let i = 0; i < syms.length; i += 5) {
      await Promise.all(syms.slice(i, i + 5).map(async s => {
        if (s in quotes) return;
        try { quotes[s] = parseQuote(await getJSON(quoteUrl(s, key))); }
        catch (e) { if (e.status === 401 || e.status === 403) authFail = true; else netFail = true; quotes[s] = last[s]; }
      }));
      if (authFail) break;
    }
    if (authFail) {
      inst.body.replaceChildren(msg('Finnhub didn’t accept the key. Open settings (the gear) and paste it again.', 'err'));
      return;
    }
    last = { ...last, ...quotes };
    let status = null;
    try { status = await getJSON(statusUrl(key)); } catch { /* optional */ }
    const parts = [];
    if (cfg.stocks.market) {
      parts.push(el('h3', { class: 'st-h' }, 'Market', status && typeof status.isOpen === 'boolean'
        ? el('span', { class: `st-pill ${status.isOpen ? 'open' : ''}` }, status.isOpen ? 'Open' : status.session === 'pre-market' ? 'Pre-market' : status.session === 'post-market' ? 'After hours' : 'Closed') : null));
      parts.push(el('ul', { class: 'st-list' }, MARKET.map(m => row(m.sym, m.label, last[m.sym]))));
    }
    parts.push(el('h3', { class: 'st-h' }, 'Watchlist'));
    parts.push(cfg.stocks.symbols.length
      ? el('ul', { class: 'st-list' }, cfg.stocks.symbols.map(s => row(s, '', last[s])))
      : msg('No stocks yet. Add some with the gear.'));
    const now = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    parts.push(el('p', { class: 'st-foot' }, netFail ? 'Some prices couldn’t update. ' : '', `Updated ${now}. US prices from Finnhub.`));
    inst.body.replaceChildren(...parts);
  }

  function fillSettings() {
    const s = inst.settings;
    const has = !!stockKey();
    const keyIn = el('input', { type: 'password', placeholder: has ? 'Key saved (paste a new one to replace)' : 'Paste your Finnhub key', 'aria-label': 'Finnhub key', autocomplete: 'off', spellcheck: 'false' });
    const status = el('p', { class: 'w-msg', role: 'status' });
    const saveKey = () => { const v = keyIn.value.trim(); if (!v) return; store.set(STOCK_KEY, v); keyIn.value = ''; last = {}; fillSettings(); refresh(); };
    keyIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveKey(); } });
    const add = el('input', { type: 'text', placeholder: 'Ticker, e.g. AAPL', 'aria-label': 'Add a ticker', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters' });
    const addSym = () => {
      const sym = cleanSymbol(add.value);
      if (!sym) { status.textContent = 'Type a ticker symbol like AAPL or VOO.'; return; }
      if (!cfg.stocks.symbols.includes(sym)) { cfg.stocks.symbols.push(sym); save(); }
      add.value = ''; fillSettings(); refresh();
    };
    add.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addSym(); } });
    const list = el('ul', { class: 'st-edit' }, cfg.stocks.symbols.map((sym, i) => el('li', {},
      el('span', {}, sym),
      el('button', { class: 'w-x', 'aria-label': `Move ${sym} up`, disabled: i === 0, onclick: () => { const a = cfg.stocks.symbols; [a[i - 1], a[i]] = [a[i], a[i - 1]]; save(); fillSettings(); refresh(); } }, '↑'),
      el('button', { class: 'w-x', 'aria-label': `Remove ${sym}`, onclick: () => { cfg.stocks.symbols.splice(i, 1); save(); fillSettings(); refresh(); } }, '✕'))));
    const market = el('label', { class: 'w-check' }, el('input', { type: 'checkbox', checked: cfg.stocks.market, onchange: e => { cfg.stocks.market = e.target.checked; save(); refresh(); } }), 'Show market overview');
    s.replaceChildren(
      el('p', { class: 'w-help' }, has ? 'Your Finnhub key is saved in this browser. ' : 'Get a free key at ',
        has ? null : el('a', { href: 'https://finnhub.io/register', target: '_blank', rel: 'noopener' }, 'finnhub.io/register'),
        has ? null : ' (sign up, then copy the key from your dashboard) and paste it here. ',
        'It stays in this browser only and is left out of Backup.'),
      el('div', { class: 'w-row' }, keyIn, el('button', { class: 'btn', onclick: saveKey }, 'Save')),
      has ? el('button', { class: 'linkbtn', onclick: () => { store.set(STOCK_KEY, null); last = {}; fillSettings(); refresh(); } }, 'Forget my key') : null,
      el('div', { class: 'w-row' }, add, el('button', { class: 'btn', onclick: addSym }, 'Add')),
      status, list, market,
      el('p', { class: 'w-help' }, 'The market rows use index funds (SPY, QQQ, DIA, IWM) that track each index, since the free plan has US stocks and funds but not index values. Prices refresh every minute while the page is open.'),
      el('div', { class: 'w-row w-end' }, el('button', { class: 'btn primary', onclick: inst.closeSettings }, 'Done')));
    if (!has) keyIn.focus();
  }
  return { refresh, fillSettings };
}

// ---------- Manage widgets dialog ----------
const dlg = el('dialog', { id: 'wdlg', 'aria-labelledby': 'wdlg-title' });
document.body.append(dlg);
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

function openManager() { fillManager(); dlg.showModal(); }
function fillManager() {
  const rows = Object.entries(TYPES).map(([type, t]) => {
    const w = cfg.list.find(x => x.type === type);
    const change = fn => { fn(); save(); render(); fillManager(); };
    return el('li', { class: 'wm-row' },
      el('label', { class: 'w-check' }, el('input', { type: 'checkbox', checked: !!w, onchange: e => change(() => {
        if (e.target.checked) cfg.list.push({ type, side: cfg.list.filter(x => x.side === 'left').length <= cfg.list.filter(x => x.side === 'right').length ? 'left' : 'right', collapsed: false });
        else cfg.list = cfg.list.filter(x => x.type !== type);
      }) }), el('span', {}, el('strong', {}, t.name), el('small', {}, t.blurb))),
      w ? el('div', { class: 'wm-ctl' },
        el('div', { class: 'w-seg', role: 'group', 'aria-label': `${t.name} side` },
          ['left', 'right'].map(side => el('button', { 'aria-pressed': String(w.side === side), onclick: () => change(() => {
            cfg.list = cfg.list.filter(x => x !== w); w.side = side; cfg.list.push(w);
          }) }, side === 'left' ? 'Left' : 'Right'))),
        el('button', { class: 'w-x', 'aria-label': `Move ${t.name} up`, onclick: () => change(() => { cfg.list = move(cfg.list, type, -1); }) }, '↑'),
        el('button', { class: 'w-x', 'aria-label': `Move ${t.name} down`, onclick: () => change(() => { cfg.list = move(cfg.list, type, 1); }) }, '↓')) : null);
  });
  dlg.replaceChildren(el('div', { class: 'dlg' },
    el('div', { class: 'dlg-head' }, el('h2', { id: 'wdlg-title' }, 'Widgets'), el('button', { class: 'close', 'aria-label': 'Close', onclick: () => dlg.close() }, '✕')),
    el('p', {}, 'Pick which widgets to show and which side they sit on. On smaller screens they stack above the tiles. A gear on a widget opens its settings.'),
    el('ul', { class: 'wm-list' }, rows),
    el('p', { class: 'note' }, 'Widget choices are saved in this browser and included in Backup. A stock data key is never included.'),
    el('div', { class: 'actions' }, el('button', { class: 'btn primary', onclick: () => dlg.close() }, 'Done'))));
}

const refreshLocal = () => Object.values(live).forEach(i => { if (i.local) i.refresh(); });

// Another tab (or a restore) changed the settings, or a tool's data.
addEventListener('storage', e => {
  if (e.key === KEY || e.key === null) { cfg = load(); render(); Object.values(live).forEach(i => i.refresh()); }
  else if (e.key === STOCK_KEY && live.stocks) live.stocks.refresh();
  else for (const i of Object.values(live)) if (i.local && LOCAL_KEYS[i.type]?.includes(e.key)) i.refresh();
});
// Coming back from a tool's tab, or this page's Quick add changed something.
document.addEventListener('visibilitychange', () => { if (!document.hidden) { live.stocks?.refresh(); refreshLocal(); } });
document.addEventListener('dt-data-changed', refreshLocal);

render();
