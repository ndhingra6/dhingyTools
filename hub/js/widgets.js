// Logic for the home page's side widgets (weather, stocks). No DOM here, so
// it can be tested in Node. The page part is in widgets-ui.js.
//
// Settings live in localStorage "dt-widgets" (so Backup includes them).
// The stock data key lives in "dt-finnhub-key", which Backup leaves out.

export const KEY = 'dt-widgets';
export const STOCK_KEY = 'dt-finnhub-key';

export const TYPES = {
  weather: { name: 'Weather', blurb: 'Now and the next few days for a place you pick.' },
  stocks: { name: 'Stocks & market', blurb: 'Your watchlist plus how the big US indexes are doing.' }
};

// Index funds stand in for the indexes themselves: the free data plan
// covers US stocks and funds, not index values. They move almost exactly
// with the index they track.
export const MARKET = [
  { sym: 'SPY', label: 'S&P 500' },
  { sym: 'QQQ', label: 'Nasdaq 100' },
  { sym: 'DIA', label: 'Dow' },
  { sym: 'IWM', label: 'Russell 2000' }
];

export function defaults() {
  return {
    list: [
      { type: 'weather', side: 'left', collapsed: false },
      { type: 'stocks', side: 'right', collapsed: false }
    ],
    weather: { place: null, unit: 'f' },
    stocks: { symbols: ['AAPL', 'MSFT', 'NVDA'], market: true }
  };
}

/** Cleans saved settings: unknown widgets dropped, one of each type, sides fixed. */
export function normalize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  const seen = new Set();
  const list = Array.isArray(raw.list) ? raw.list.filter(w => {
    if (!w || !TYPES[w.type] || seen.has(w.type)) return false;
    seen.add(w.type); return true;
  }).map(w => ({ type: w.type, side: w.side === 'right' ? 'right' : 'left', collapsed: !!w.collapsed })) : d.list;
  const wr = raw.weather || {};
  const p = wr.place;
  const place = p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? { name: String(p.name || 'My location'), lat: p.lat, lon: p.lon } : null;
  const st = raw.stocks || {};
  const symbols = Array.isArray(st.symbols) ? [...new Set(st.symbols.map(cleanSymbol).filter(Boolean))].slice(0, 20) : d.stocks.symbols;
  return {
    list,
    weather: { place, unit: wr.unit === 'c' ? 'c' : 'f' },
    stocks: { symbols, market: st.market !== false }
  };
}

/** "brk.b " → "BRK.B"; nonsense → "". */
export function cleanSymbol(s) {
  const t = String(s || '').trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9.\-:]{0,14}$/.test(t) ? t : '';
}

/** Moves a widget up (-1) or down (+1) within its own column. */
export function move(list, type, dir) {
  const i = list.findIndex(w => w.type === type);
  if (i < 0) return list;
  const side = list[i].side;
  let j = i + dir;
  while (j >= 0 && j < list.length && list[j].side !== side) j += dir;
  if (j < 0 || j >= list.length) return list;
  const out = list.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

// WMO weather codes, as Open-Meteo returns them.
const WMO = [
  [[0], 'Clear', '☀️', '🌙'],
  [[1], 'Mostly clear', '🌤️', '🌙'],
  [[2], 'Partly cloudy', '⛅', '☁️'],
  [[3], 'Cloudy', '☁️'],
  [[45, 48], 'Fog', '🌫️'],
  [[51, 53, 55, 56, 57], 'Drizzle', '🌦️'],
  [[61, 63, 65, 66, 67, 80, 81, 82], 'Rain', '🌧️'],
  [[71, 73, 75, 77, 85, 86], 'Snow', '🌨️'],
  [[95, 96, 99], 'Thunderstorms', '⛈️']
];
export function weatherInfo(code, isDay = true) {
  const hit = WMO.find(([codes]) => codes.includes(code));
  if (!hit) return { text: 'Unknown', icon: '🌡️' };
  return { text: hit[1], icon: (!isDay && hit[3]) || hit[2] };
}

export function forecastUrl(place, unit) {
  const q = new URLSearchParams({
    latitude: place.lat, longitude: place.lon,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto', forecast_days: '5',
    temperature_unit: unit === 'c' ? 'celsius' : 'fahrenheit',
    wind_speed_unit: unit === 'c' ? 'kmh' : 'mph'
  });
  return 'https://api.open-meteo.com/v1/forecast?' + q;
}

export function geocodeUrl(name) {
  return 'https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name, count: '6', language: 'en', format: 'json' });
}

/** "Springfield, Illinois, United States" from an Open-Meteo place. */
export function placeLabel(r) {
  return [r.name, r.admin1, r.country].filter((v, i, a) => v && a.indexOf(v) === i).join(', ');
}

/** Turns Open-Meteo's answer into what the widget shows. */
export function parseForecast(j) {
  const c = j.current || {}, d = j.daily || {};
  const days = (d.time || []).map((t, i) => ({
    date: t,
    hi: d.temperature_2m_max?.[i], lo: d.temperature_2m_min?.[i],
    rain: d.precipitation_probability_max?.[i],
    ...weatherInfo(d.weather_code?.[i], true)
  }));
  return {
    temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m,
    wind: c.wind_speed_10m, ...weatherInfo(c.weather_code, c.is_day !== 0), days
  };
}

export const quoteUrl = (sym, key) => 'https://finnhub.io/api/v1/quote?' + new URLSearchParams({ symbol: sym, token: key });
export const statusUrl = key => 'https://finnhub.io/api/v1/stock/market-status?' + new URLSearchParams({ exchange: 'US', token: key });

/** Finnhub quote → { price, change, pct } or null when the symbol is unknown. */
export function parseQuote(j) {
  if (!j || typeof j.c !== 'number' || (j.c === 0 && !j.pc)) return null;
  const change = typeof j.d === 'number' ? j.d : j.c - j.pc;
  const pct = typeof j.dp === 'number' ? j.dp : (j.pc ? change / j.pc * 100 : 0);
  return { price: j.c, change, pct, time: j.t ? j.t * 1000 : null };
}

export function fmtPrice(n) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 });
}
export function fmtChange(q) {
  const s = q.change > 0 ? '+' : q.change < 0 ? '−' : '';
  return `${s}${Math.abs(q.pct).toFixed(2)}%`;
}
