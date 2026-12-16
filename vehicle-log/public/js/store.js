// Vehicles (each with its own reminders), the log of fill-ups, services and
// odometer readings, and settings, saved in this browser's localStorage.
// normalize* clean every save and every restored file; the store has no DOM,
// so it is unit-tested with an in-memory storage.
import { CURRENCIES } from './money.js';
import { isISO, todayISO, KM_PER_MI, L_PER_GAL } from './calc.js';
import { mergeStates } from './sync.js';
import { MOD_KINDS } from './mods.js';

export const STORAGE_KEY = 'vehicle-log:v1';
export const FUELS = { gas: 'Gasoline', diesel: 'Diesel', hybrid: 'Hybrid', plugin: 'Plug-in hybrid', electric: 'Electric' };
export const KINDS = { fuel: 'Fill-up', service: 'Service', odometer: 'Odometer reading' };
export const COLOURS = ['#2f6fd1', '#d23b2f', '#3d9a4a', '#f2c230', '#7b4bc9', '#f08a24', '#2b2b2b', '#c9c9c9', '#8b5a2b', '#1c8c8c'];

/**
 * Reminders a new vehicle starts with (distances in miles; converted for km).
 * Typical intervals: the owner's manual is the real answer, so they're all editable.
 */
export const STARTER_REMINDERS = [
  { key: 'oil', name: 'Oil change', everyMiles: 5000, everyMonths: 6, noEV: true },
  { key: 'tires', name: 'Tire rotation', everyMiles: 6000, everyMonths: 6 },
  { key: 'air', name: 'Engine air filter', everyMiles: 15000, everyMonths: 12, noEV: true },
  { key: 'cabin', name: 'Cabin air filter', everyMiles: 15000, everyMonths: 12 },
  { key: 'brakes', name: 'Brake check', everyMiles: 12000, everyMonths: 12 },
  { key: 'wipers', name: 'Wiper blades', everyMiles: 0, everyMonths: 12 },
  { key: 'registration', name: 'Registration renewal', everyMiles: 0, everyMonths: 12 },
];

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/**
 * A number of 0 or more as people type it ("$1,234.50", "12,5", "45,210"),
 * kept to `digits` decimals; null when empty or unreadable.
 */
export function quantity(v, { max = 1e9, digits = 3 } = {}) {
  if (v === '' || v == null) return null;
  let s = typeof v === 'number' ? String(v) : String(v).trim();
  // "12,5" and "0,157" are decimal commas; "5,000" and "45,210" are thousands.
  if (/^\d+,\d+$/.test(s) && !/^[1-9]\d{0,2}(,\d{3})+$/.test(s)) s = s.replace(',', '.');
  const n = Number(s.replace(/[^\d.]/g, ''));
  if (s.replace(/[^\d]/g, '') === '' || !Number.isFinite(n) || n < 0 || n > max) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
const or = (v, d) => (v == null ? d : v);
const hex = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '');
const date = (v, fallback) => (isISO(v) ? v : fallback);
const ODO = { max: 9999999, digits: 1 };

export function defaultSettings() {
  return { currency: 'USD', distanceUnit: 'mi', volumeUnit: 'gal', economy: 'dpv', soonDist: 500, soonDays: 30 };
}

export function normalizeSettings(raw) {
  const d = defaultSettings();
  return {
    currency: CURRENCIES[raw?.currency] ? raw.currency : d.currency,
    distanceUnit: raw?.distanceUnit === 'km' ? 'km' : 'mi',
    volumeUnit: raw?.volumeUnit === 'L' ? 'L' : 'gal',
    economy: raw?.economy === 'per100' ? 'per100' : 'dpv',
    soonDist: or(quantity(raw?.soonDist, { max: 100000, digits: 0 }), d.soonDist),
    soonDays: Math.min(365, or(quantity(raw?.soonDays, { max: 365, digits: 0 }), d.soonDays)),
  };
}

/** A reminder: every so far and/or every so many months, plus when it was last done before you started logging. */
export function normalizeReminder(r) {
  return {
    id: str(r?.id, 80) || uid(),
    name: str(r?.name, 60) || 'Service',
    everyDist: or(quantity(r?.everyDist, { max: 1e6, digits: 0 }), 0),
    everyMonths: Math.min(240, or(quantity(r?.everyMonths, { max: 240, digits: 0 }), 0)),
    lastDate: date(r?.lastDate, ''),
    lastOdo: quantity(r?.lastOdo, ODO),
    note: str(r?.note, 300),
  };
}

export function normalizeVehicle(v) {
  const seen = new Set();
  return {
    id: str(v?.id, 80) || uid(),
    name: str(v?.name, 60) || 'My car',
    year: or(quantity(v?.year, { max: 2100, digits: 0 }), null),
    make: str(v?.make, 40),
    model: str(v?.model, 40),
    driver: str(v?.driver, 60),
    plate: str(v?.plate, 20),
    fuel: FUELS[v?.fuel] ? v.fuel : 'gas',
    colour: hex(v?.colour) || COLOURS[0],
    startOdometer: quantity(v?.startOdometer, ODO),
    startDate: date(v?.startDate, ''),
    reminders: (Array.isArray(v?.reminders) ? v.reminders : []).slice(0, 50).map(normalizeReminder).filter(r => !seen.has(r.id) && seen.add(r.id)),
    vin: str(v?.vin, 60).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17),
    glovebox: normalizeGlovebox(v?.glovebox),
    warranties: (Array.isArray(v?.warranties) ? v.warranties : []).slice(0, 20).map(normalizeWarranty),
    recalls: normalizeRecalls(v?.recalls),
    mods: (Array.isArray(v?.mods) ? v.mods : []).slice(0, 200).map(normalizeMod).filter((ids => m => !ids.has(m.id) && ids.add(m.id))(new Set())),
    archived: !!v?.archived,
    note: str(v?.note, 500),
    createdAt: str(v?.createdAt, 40) || new Date().toISOString(),
    updatedAt: str(v?.updatedAt, 40) || str(v?.createdAt, 40) || new Date().toISOString(),
  };
}

/** What goes on the printable glovebox page. */
export const GLOVEBOX_FIELDS = {
  insurer: 'Insurance company', policy: 'Policy number', insurerPhone: 'Insurance phone (claims)',
  roadside: 'Roadside assistance', roadsidePhone: 'Roadside phone', memberNo: 'Roadside member number',
  tireFront: 'Tire pressure, front', tireRear: 'Tire pressure, rear', tireSize: 'Tire size',
  oilType: 'Oil type', oilCapacity: 'Oil capacity', fuelGrade: 'Fuel', emergency: 'In an emergency, call', extra: 'Other notes',
};
export function normalizeGlovebox(g) {
  const out = {};
  for (const k of Object.keys(GLOVEBOX_FIELDS)) out[k] = str(g?.[k], k === 'extra' ? 400 : 80);
  return out;
}

/** A warranty: until a date and/or a distance, whichever comes first. */
export function normalizeWarranty(w) {
  return {
    id: str(w?.id, 80) || uid(),
    name: str(w?.name, 60) || 'Warranty',
    untilDate: date(w?.untilDate, ''),
    untilDist: quantity(w?.untilDist, ODO),
    note: str(w?.note, 200),
  };
}

/** A mod or part: lights, tint, a printed part… with what it cost and when it went on. */
export function normalizeMod(m) {
  return {
    id: str(m?.id, 80) || uid(),
    name: str(m?.name, 80) || 'Mod',
    kind: MOD_KINDS[m?.kind] ? m.kind : 'part',
    date: date(m?.date, todayISO()),
    cost: or(quantity(m?.cost, { digits: 2 }), 0),
    where: str(m?.where, 60),
    note: str(m?.note, 300),
  };
}

/** Recalls found for the vehicle's year, make and model, and which ones are fixed. */
export function normalizeRecalls(r) {
  const items = (Array.isArray(r?.items) ? r.items : []).slice(0, 100).map(i => ({
    id: str(i?.id, 40),
    date: date(i?.date, ''),
    component: str(i?.component, 200),
    summary: str(i?.summary, 2000),
    consequence: str(i?.consequence, 2000),
    remedy: str(i?.remedy, 2000),
    parkIt: !!i?.parkIt,
  })).filter(i => i.id);
  const ids = new Set(items.map(i => i.id));
  const fixed = {};
  for (const [k, v] of Object.entries(r?.fixed && typeof r.fixed === 'object' ? r.fixed : {})) if (ids.has(k)) fixed[k] = date(v, todayISO());
  return { checkedAt: str(r?.checkedAt, 40), key: str(r?.key, 120), items, fixed };
}

/** A log entry: a fill-up, a service or just an odometer reading. */
export function normalizeEntry(e) {
  const kind = KINDS[e?.kind] ? e.kind : 'odometer';
  const out = {
    id: str(e?.id, 80) || uid(),
    vehicleId: str(e?.vehicleId, 80),
    kind,
    date: date(e?.date, todayISO()),
    odometer: quantity(e?.odometer, ODO),
    note: str(e?.note, 500),
    createdAt: str(e?.createdAt, 40) || new Date().toISOString(),
    updatedAt: str(e?.updatedAt, 40) || str(e?.createdAt, 40) || new Date().toISOString(),
  };
  if (kind === 'fuel') {
    Object.assign(out, {
      volume: or(quantity(e?.volume, { max: 10000 }), 0),
      cost: or(quantity(e?.cost, { digits: 2 }), 0),
      full: e?.full !== false,
      missed: !!e?.missed,
      station: str(e?.station, 60),
    });
  } else if (kind === 'service') {
    Object.assign(out, {
      reminderIds: [...new Set((Array.isArray(e?.reminderIds) ? e.reminderIds : []).map(x => str(x, 80)).filter(Boolean))].slice(0, 50),
      title: str(e?.title, 120),
      cost: or(quantity(e?.cost, { digits: 2 }), 0),
      shop: str(e?.shop, 60),
    });
  }
  return out;
}

export function emptyState() {
  return { version: 1, vehicles: [], entries: [], deleted: {}, settings: defaultSettings(), lastVehicleId: '' };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const uniq = (list, fn) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map(fn).filter(x => !seen.has(x.id) && seen.add(x.id));
  };
  const vehicles = uniq(raw.vehicles, normalizeVehicle);
  const ids = new Set(vehicles.map(v => v.id));
  const entries = uniq(raw.entries, normalizeEntry).filter(e => ids.has(e.vehicleId));
  return {
    version: 1,
    vehicles,
    entries,
    deleted: normalizeDeleted(raw.deleted),
    settings: normalizeSettings(raw.settings),
    lastVehicleId: ids.has(raw.lastVehicleId) ? raw.lastVehicleId : '',
  };
}

/** Ids of deleted vehicles and entries, with when, so a family merge doesn't bring them back. */
export function normalizeDeleted(d) {
  const out = {};
  if (d && typeof d === 'object') for (const [k, v] of Object.entries(d).slice(-5000)) if (typeof v === 'string' && k.length <= 80) out[k] = v.slice(0, 40);
  return out;
}

/** Starter reminders for a new vehicle, in the chosen distance unit. */
export function starterReminders(settings, fuel = 'gas', keys = null) {
  const toKm = settings.distanceUnit === 'km';
  return STARTER_REMINDERS
    .filter(r => !(fuel === 'electric' && r.noEV))
    .filter(r => !keys || keys.includes(r.key))
    .map(r => normalizeReminder({
      name: r.name, everyMonths: r.everyMonths,
      everyDist: toKm ? Math.round((r.everyMiles * KM_PER_MI) / 500) * 500 : r.everyMiles,
    }));
}

/**
 * Converts every stored distance (or fuel volume) when the units change, so
 * 45,000 mi becomes 72,420 km rather than 45,000 km.
 */
export function convertUnits(state, next) {
  const s = state.settings;
  const round1 = n => (n == null ? n : Math.round(n * 10) / 10);
  if (next.distanceUnit && next.distanceUnit !== s.distanceUnit) {
    const k = next.distanceUnit === 'km' ? KM_PER_MI : 1 / KM_PER_MI;
    const d = n => (n == null ? n : round1(n * k));
    for (const v of state.vehicles) {
      v.startOdometer = d(v.startOdometer);
      for (const r of v.reminders) { r.everyDist = Math.round(r.everyDist * k); r.lastOdo = d(r.lastOdo); }
    }
    for (const e of state.entries) e.odometer = d(e.odometer);
    next.soonDist = Math.round((next.soonDist ?? s.soonDist) * k);
  }
  if (next.volumeUnit && next.volumeUnit !== s.volumeUnit) {
    const k = next.volumeUnit === 'L' ? L_PER_GAL : 1 / L_PER_GAL;
    const electric = new Set(state.vehicles.filter(v => v.fuel === 'electric').map(v => v.id));
    for (const e of state.entries) if (e.kind === 'fuel' && !electric.has(e.vehicleId)) e.volume = Math.round(e.volume * k * 1000) / 1000;
  }
}

// ---------- The store ----------

export function createStore(storage = globalThis.localStorage) {
  let state = emptyState();
  let saveError = null;
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (text) state = normalizeState(JSON.parse(text));
  } catch { /* unreadable: start fresh, keep the old text untouched */ }
  const listeners = new Set();

  function save() {
    try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); saveError = null; } catch (e) { saveError = e; }
  }
  function commit(fn) {
    const result = fn(state);
    save();
    listeners.forEach(l => l(state));
    return result;
  }
  const upsert = (list, item) => {
    const i = list.findIndex(x => x.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    return item;
  };

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    vehicle: id => state.vehicles.find(v => v.id === id) || null,
    entry: id => state.entries.find(e => e.id === id) || null,
    /** A vehicle's log entries. */
    entriesOf: id => state.entries.filter(e => e.vehicleId === id),

    // Vehicles
    saveVehicle(data) {
      return commit(s => {
        const prev = s.vehicles.find(v => v.id === data.id);
        const v = normalizeVehicle({ ...(prev || {}), ...data, updatedAt: new Date().toISOString() });
        upsert(s.vehicles, v);
        if (!prev) s.lastVehicleId = v.id;
        return v;
      });
    },
    /** Removes a vehicle and its log. Returns what restoreVehicle needs to undo it. */
    removeVehicle(id) {
      return commit(s => {
        const index = s.vehicles.findIndex(v => v.id === id);
        if (index < 0) return null;
        const vehicle = s.vehicles.splice(index, 1)[0];
        const entries = s.entries.filter(e => e.vehicleId === id);
        s.entries = s.entries.filter(e => e.vehicleId !== id);
        const now = new Date().toISOString();
        s.deleted[id] = now;
        for (const e of entries) s.deleted[e.id] = now;
        if (s.lastVehicleId === id) s.lastVehicleId = '';
        return { vehicle, entries, index };
      });
    },
    restoreVehicle(undo) {
      commit(s => {
        if (s.vehicles.some(v => v.id === undo.vehicle.id)) return;
        s.vehicles.splice(Math.min(undo.index, s.vehicles.length), 0, undo.vehicle);
        s.entries.push(...undo.entries);
        delete s.deleted[undo.vehicle.id];
        for (const e of undo.entries) delete s.deleted[e.id];
      });
    },
    moveVehicle(id, by) {
      commit(s => {
        const i = s.vehicles.findIndex(v => v.id === id), j = i + by;
        if (i < 0 || j < 0 || j >= s.vehicles.length) return;
        [s.vehicles[i], s.vehicles[j]] = [s.vehicles[j], s.vehicles[i]];
      });
    },

    // Reminders
    saveReminder(vehicleId, data) {
      return commit(s => {
        const v = s.vehicles.find(x => x.id === vehicleId);
        if (!v) return null;
        v.updatedAt = new Date().toISOString();
        return upsert(v.reminders, normalizeReminder({ ...(v.reminders.find(r => r.id === data.id) || {}), ...data }));
      });
    },
    removeReminder(vehicleId, id) {
      return commit(s => {
        const v = s.vehicles.find(x => x.id === vehicleId);
        const index = v ? v.reminders.findIndex(r => r.id === id) : -1;
        if (index < 0) return null;
        v.updatedAt = new Date().toISOString();
        return { vehicleId, item: v.reminders.splice(index, 1)[0], index };
      });
    },
    restoreReminder(undo) {
      commit(s => {
        const v = s.vehicles.find(x => x.id === undo.vehicleId);
        if (v && !v.reminders.some(r => r.id === undo.item.id)) { v.reminders.splice(Math.min(undo.index, v.reminders.length), 0, undo.item); v.updatedAt = new Date().toISOString(); }
      });
    },

    // The log
    saveEntry(data) {
      return commit(s => {
        const prev = s.entries.find(e => e.id === data.id);
        const e = normalizeEntry({ ...(prev || {}), ...data, updatedAt: new Date().toISOString() });
        if (!s.vehicles.some(v => v.id === e.vehicleId)) return null;
        upsert(s.entries, e);
        s.lastVehicleId = e.vehicleId;
        return e;
      });
    },
    removeEntry(id) {
      return commit(s => {
        const index = s.entries.findIndex(e => e.id === id);
        if (index < 0) return null;
        s.deleted[id] = new Date().toISOString();
        return { item: s.entries.splice(index, 1)[0], index };
      });
    },
    restoreEntry(undo) {
      commit(s => {
        if (!s.entries.some(e => e.id === undo.item.id) && s.vehicles.some(v => v.id === undo.item.vehicleId)) s.entries.splice(Math.min(undo.index, s.entries.length), 0, undo.item);
        delete s.deleted[undo.item.id];
      });
    },

    // Mods and parts
    saveMod(vehicleId, data) {
      return commit(s => {
        const v = s.vehicles.find(x => x.id === vehicleId);
        if (!v) return null;
        v.updatedAt = new Date().toISOString();
        return upsert(v.mods, normalizeMod({ ...(v.mods.find(m => m.id === data.id) || {}), ...data }));
      });
    },
    removeMod(vehicleId, id) {
      return commit(s => {
        const v = s.vehicles.find(x => x.id === vehicleId);
        const index = v ? v.mods.findIndex(m => m.id === id) : -1;
        if (index < 0) return null;
        v.updatedAt = new Date().toISOString();
        return { vehicleId, item: v.mods.splice(index, 1)[0], index };
      });
    },
    restoreMod(undo) {
      commit(s => {
        const v = s.vehicles.find(x => x.id === undo.vehicleId);
        if (v && !v.mods.some(m => m.id === undo.item.id)) { v.mods.splice(Math.min(undo.index, v.mods.length), 0, undo.item); v.updatedAt = new Date().toISOString(); }
      });
    },

    // Warranties and recalls
    saveWarranty(vehicleId, data) {
      return commit(s => {
        const v = s.vehicles.find(x => x.id === vehicleId);
        if (!v) return null;
        v.updatedAt = new Date().toISOString();
        return upsert(v.warranties, normalizeWarranty({ ...(v.warranties.find(w => w.id === data.id) || {}), ...data }));
      });
    },
    removeWarranty(vehicleId, id) {
      commit(s => {
        const v = s.vehicles.find(x => x.id === vehicleId);
        if (!v) return;
        v.warranties = v.warranties.filter(w => w.id !== id);
        v.updatedAt = new Date().toISOString();
      });
    },
    /** Stores the recalls found for a vehicle, keeping which ones were marked fixed. */
    setRecalls(vehicleId, items, key) {
      return commit(s => {
        const v = s.vehicles.find(x => x.id === vehicleId);
        if (!v) return null;
        v.recalls = normalizeRecalls({ items, key, checkedAt: new Date().toISOString(), fixed: v.recalls.fixed });
        v.updatedAt = new Date().toISOString();
        return v.recalls;
      });
    },
    setRecallFixed(vehicleId, recallId, fixed) {
      commit(s => {
        const v = s.vehicles.find(x => x.id === vehicleId);
        if (!v) return;
        if (fixed) v.recalls.fixed[recallId] = todayISO(); else delete v.recalls.fixed[recallId];
        v.updatedAt = new Date().toISOString();
      });
    },

    /** Merges a family member's vehicles and log into this one (see sync.js). Returns what changed. */
    merge(incoming) {
      let result;
      commit(s => {
        const { state: next, changes } = mergeStates(s, normalizeState(incoming));
        Object.assign(s, next);
        result = changes;
      });
      return result;
    },

    setSettings(patch) {
      commit(s => {
        const next = { ...patch };
        convertUnits(s, next);
        s.settings = normalizeSettings({ ...s.settings, ...next });
      });
    },

    exportJSON() {
      return JSON.stringify({ app: 'vehicle-log', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces everything with a backup file's contents. Returns the number of vehicles. */
    importJSON(text) {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.vehicles) || !Array.isArray(data.entries)) throw new Error('This file is not a Vehicle Log backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.vehicles.length;
    },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings })); },
  };
}
