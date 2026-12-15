// Your home, its tasks and their history, saved in this browser's
// localStorage. normalize* clean every save and every restored file; the
// store has no DOM, so it is unit-tested with an in-memory storage.
import { HOME_TYPES, FEATURES, GROUPS, templatesFor, featureOf } from './catalog.js';
import { UNITS, isISO, todayISO, firstDue, nextDate, toChoreDay } from './schedule.js';

export const STORAGE_KEY = 'home-maint:v1';
export const ALARMS = ['day', 'before', 'week', 'none'];

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, min, max, d) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim());
  return Number.isInteger(n) && n >= min && n <= max ? n : d;
};
const FEATURE_KEYS = new Set(FEATURES.map(f => f.key));

export function defaultSettings() {
  return { choreDay: 6, alarm: 'day', alarmHour: 9 };
}
export function normalizeSettings(raw) {
  const d = defaultSettings();
  return {
    choreDay: raw?.choreDay === null ? null : int(raw?.choreDay, 0, 6, d.choreDay),
    alarm: ALARMS.includes(raw?.alarm) ? raw.alarm : d.alarm,
    alarmHour: int(raw?.alarmHour, 0, 23, d.alarmHour),
  };
}

export function normalizeHome(raw) {
  return {
    type: HOME_TYPES[raw?.type] ? raw.type : 'house',
    features: [...new Set((Array.isArray(raw?.features) ? raw.features : []).filter(k => FEATURE_KEYS.has(k)))],
    coldWinters: raw?.coldWinters !== false,
    setUp: raw?.setUp === true,
  };
}

/** One recurring task. */
export function normalizeTask(t, today = todayISO()) {
  const unit = UNITS.includes(t?.unit) ? t.unit : 'month';
  const every = int(t?.every, 1, unit === 'week' ? 52 : unit === 'month' ? 60 : 20, 1);
  const season = unit === 'year' ? [] : [...new Set((Array.isArray(t?.season) ? t.season : []).map(Number).filter(m => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b);
  const history = (Array.isArray(t?.history) ? t.history : [])
    .filter(h => isISO(h?.date))
    .map(h => ({ date: h.date, note: str(h.note, 300) }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 200);
  const feature = featureOf(t?.feature) ? t.feature : '';
  return {
    id: str(t?.id, 80) || uid(),
    templateId: str(t?.templateId, 60),
    feature,
    group: feature ? featureOf(feature).group : 'custom',
    title: str(t?.title, 120) || 'Task',
    notes: str(t?.notes, 1000),
    every,
    unit,
    season: season.length === 12 ? [] : season,
    month: int(t?.month, 1, 12, 0) || null,
    minutes: int(t?.minutes, 0, 6000, 0),
    pro: t?.pro === true,
    nextDue: isISO(t?.nextDue) ? t.nextDue : today,
    paused: t?.paused === true,
    history,
  };
}

export function emptyState() {
  return { version: 1, home: normalizeHome({}), tasks: [], settings: defaultSettings() };
}

export function normalizeState(raw) {
  const ids = new Set();
  const tasks = [];
  for (const t of Array.isArray(raw?.tasks) ? raw.tasks.slice(0, 1000) : []) {
    const task = normalizeTask(t);
    if (ids.has(task.id)) task.id = uid();
    ids.add(task.id);
    tasks.push(task);
  }
  return { version: 1, home: normalizeHome(raw?.home), tasks, settings: normalizeSettings(raw?.settings) };
}

/** A task made from a catalog template. */
export function taskFromTemplate(tpl, today, opts) {
  return normalizeTask({
    templateId: tpl.id, feature: tpl.feature, title: tpl.title, notes: tpl.tip,
    every: tpl.every, unit: tpl.unit, season: tpl.season, month: tpl.month, minutes: tpl.minutes, pro: tpl.pro,
    nextDue: firstDue(tpl, today, opts),
  }, today);
}

export const lastDone = task => task.history[0]?.date || null;
export const groupOf = task => GROUPS[task.group] || GROUPS.custom;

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
  const find = id => state.tasks.find(t => t.id === id) || null;
  const snapshot = () => JSON.parse(JSON.stringify(state.tasks));

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    task: find,

    /**
     * Saves the home and brings the task list in line with it: adds tasks
     * for newly ticked things and removes ones made for things no longer
     * ticked (your own tasks and changed ones stay). Returns what changed
     * and an undo token.
     */
    setHome(home, today = todayISO()) {
      return commit(s => {
        const before = { home: { ...s.home }, tasks: snapshot() };
        s.home = normalizeHome({ ...home, setUp: true });
        const wanted = templatesFor(s.home);
        const wantedIds = new Set(wanted.map(t => t.id));
        const removed = s.tasks.filter(t => t.templateId && !wantedIds.has(t.templateId) && !t.history.length);
        s.tasks = s.tasks.filter(t => !removed.includes(t));
        const have = new Set(s.tasks.map(t => t.templateId).filter(Boolean));
        const added = [];
        wanted.filter(t => !have.has(t.id)).forEach((tpl, index) => {
          const task = taskFromTemplate(tpl, today, { choreDay: s.settings.choreDay, index });
          s.tasks.push(task);
          added.push(task);
        });
        return { added: added.length, removed: removed.length, undo: before };
      });
    },
    undoHome(before) {
      commit(s => { s.home = normalizeHome(before.home); s.tasks = before.tasks.map(t => normalizeTask(t)); });
    },

    saveTask(data, today = todayISO()) {
      return commit(s => {
        const prev = s.tasks.find(t => t.id === data.id);
        const task = normalizeTask({ ...(prev || {}), ...data }, today);
        if (prev) s.tasks[s.tasks.indexOf(prev)] = task; else s.tasks.push(task);
        return task;
      });
    },
    removeTask(id) {
      return commit(s => {
        const index = s.tasks.findIndex(t => t.id === id);
        return index < 0 ? null : { item: s.tasks.splice(index, 1)[0], index };
      });
    },
    restoreTask({ item, index }) {
      commit(s => { if (!s.tasks.some(t => t.id === item.id)) s.tasks.splice(Math.min(index, s.tasks.length), 0, item); });
    },

    /**
     * Marks a task done on `date`: it goes in the history and the next due
     * date counts on from then. Returns the task as it was, for undo.
     */
    markDone(id, date = todayISO(), note = '') {
      return commit(s => {
        const t = s.tasks.find(x => x.id === id);
        if (!t || !isISO(date)) return null;
        const before = JSON.parse(JSON.stringify(t));
        t.history = [{ date, note: str(note, 300) }, ...t.history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 200);
        const next = toChoreDay(nextDate(date, t), s.settings.choreDay);
        // Keep a season's first chore day from slipping out of the season.
        t.nextDue = t.season.length && !t.season.includes(Number(next.slice(5, 7))) ? nextDate(date, t) : next;
        return before;
      });
    },
    /** Moves a task on to its next date without recording it as done. */
    skip(id) {
      return commit(s => {
        const t = s.tasks.find(x => x.id === id);
        if (!t) return null;
        const before = JSON.parse(JSON.stringify(t));
        const next = toChoreDay(nextDate(t.nextDue, t), s.settings.choreDay);
        t.nextDue = t.season.length && !t.season.includes(Number(next.slice(5, 7))) ? nextDate(t.nextDue, t) : next;
        return before;
      });
    },
    /** Puts a task back the way it was (after markDone or skip). */
    restoreTaskState(before) {
      commit(s => { const i = s.tasks.findIndex(t => t.id === before.id); if (i >= 0) s.tasks[i] = normalizeTask(before); });
    },
    removeHistory(id, date) {
      commit(s => { const t = s.tasks.find(x => x.id === id); if (t) t.history = t.history.filter(h => h.date !== date); });
    },

    setSettings(patch) {
      commit(s => { s.settings = normalizeSettings({ ...s.settings, ...patch }); });
    },

    exportJSON() {
      return JSON.stringify({ app: 'home-maintenance-calendar', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    /** Replaces everything with a backup file's contents. Returns the number of tasks. */
    importJSON(text) {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !Array.isArray(data.tasks) || !data.home) throw new Error('This file is not a Home Maintenance Calendar backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.tasks.length;
    },
    clear() { commit(s => Object.assign(s, emptyState(), { settings: s.settings })); },
  };
}
