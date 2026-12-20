// Everything the lab remembers, in one localStorage entry ("quant-lab:v1"):
// the inputs on each page, the strategy legs and an imported price file.
// The home page's Backup and Sync pick it up by its "quant-lab:" prefix.
export const KEY = 'quant-lab:v1';

export function defaults() {
  return {
    pricer: {
      type: 'call', style: 'european', S: 100, K: 100, days: 30, vol: 25, rate: 4, div: 0,
      steps: 500, paths: 100000, seed: 1, market: 3.2, chart: 'value',
      exotic: 'asian', barrier: 115, direction: 'up', exoticPaths: 20000,
    },
    builder: { spot: 100, rate: 4, div: 0, mult: 100, days: 30, iv: 25, preset: 'iron-condor', legs: null, elapsed: 0, ivShift: 0 },
    backtest: {
      source: 'sim', seed: 7, csv: null, strategy: 'sma', params: {}, allowShort: false,
      costBps: 5, rf: 2, capital: 10000, logScale: true,
      volTarget: { on: false, target: 15, lookback: 20, maxLev: 2 },
      split: 70, sweepOn: false,
    },
    hedge: {
      S: 100, K: 100, days: 63, rate: 4, div: 0, drift: 8, implied: 25, realized: 20,
      type: 'call', side: 'short', every: 1, hedgeWith: 'implied', costBps: 0, paths: 2000, seed: 1,
    },
  };
}

const isObj = x => x && typeof x === 'object' && !Array.isArray(x);

// Saved values win where they have the same type as the default; anything
// else (missing, renamed or broken) falls back to the default.
function merge(def, saved) {
  if (!isObj(saved)) return def;
  const out = { ...def };
  for (const [k, v] of Object.entries(def)) {
    const s = saved[k];
    if (s === undefined) continue;
    if (isObj(v)) out[k] = Object.keys(v).length ? merge(v, s) : (isObj(s) ? s : v);
    else if (v === null || typeof s === typeof v) out[k] = s;
  }
  return out;
}

/** Cleans saved data into a full, safe state. Exported for the tests. */
export function normalizeState(raw) {
  const state = merge(defaults(), raw);
  const b = state.builder;
  if (!Array.isArray(b.legs)) b.legs = null;
  else {
    b.legs = b.legs.filter(isObj).slice(0, 12).map(l => ({
      kind: ['call', 'put', 'stock'].includes(l.kind) ? l.kind : 'call',
      qty: Number.isFinite(l.qty) && l.qty !== 0 ? Math.max(-1000, Math.min(1000, Math.round(l.qty))) : 1,
      strike: Number.isFinite(l.strike) && l.strike >= 0 ? l.strike : 100,
      days: Number.isFinite(l.days) && l.days >= 0 ? Math.min(3650, l.days) : 30,
      iv: Number.isFinite(l.iv) && l.iv > 0 ? Math.min(500, l.iv) : 25,
      premium: Number.isFinite(l.premium) && l.premium >= 0 ? l.premium : 0,
      fixed: !!l.fixed,
    }));
  }
  const csv = state.backtest.csv;
  if (csv && !(Array.isArray(csv.dates) && Array.isArray(csv.close) && csv.dates.length === csv.close.length && csv.dates.length >= 30)) {
    state.backtest.csv = null;
  }
  if (!state.backtest.params || !isObj(state.backtest.params)) state.backtest.params = {};
  return state;
}

export function load(storage = globalThis.localStorage) {
  try {
    const text = storage?.getItem(KEY);
    return normalizeState(text ? JSON.parse(text) : null);
  } catch {
    return normalizeState(null);
  }
}

let timer = null;
/** Saves soon (typing in a box saves once it pauses). Returns false if storage is full or blocked. */
export function save(state, storage = globalThis.localStorage, now = false) {
  const write = () => {
    try { storage?.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
  };
  clearTimeout(timer);
  if (now) return write();
  timer = setTimeout(write, 300);
  return true;
}

export function reset(storage = globalThis.localStorage) {
  try { storage?.removeItem(KEY); } catch { /* blocked */ }
}
