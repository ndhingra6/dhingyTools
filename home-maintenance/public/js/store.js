// Your home, its tasks and their history, saved in this browser's
// localStorage. normalize* clean every save and every restored file; the
// store has no DOM, so it is unit-tested with an in-memory storage.
import { HOME_TYPES, FEATURES, GROUPS, templatesFor, featureOf } from './catalog.js';
import { UNITS, isISO, todayISO, firstDue, nextDate, toChoreDay } from './schedule.js';
import { CURRENCIES } from './money.js';
import { normalizeProject, projectCostLog } from './projects.js';
import { normalizePro, proCostLog } from './pros.js';

export const STORAGE_KEY = 'home-maint:v1';
export const ALARMS = ['day', 'before', 'week', 'none'];

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, min, max, d) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim());
  return Number.isInteger(n) && n >= min && n <= max ? n : d;
};
const FEATURE_KEYS = new Set(FEATURES.map(f => f.key));

/** An amount of money as people type it ("$1,234.50", "12,5"); null when empty or unreadable. */
export function amount(v) {
  if (v === '' || v == null) return null;
  let t = typeof v === 'number' ? String(v) : String(v).trim();
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  const n = Number(t.replace(/[^\d.]/g, ''));
  if (t.replace(/[^\d]/g, '') === '' || !Number.isFinite(n) || n < 0 || n > 1e8) return null;
  return Math.round(n * 100) / 100;
}

export function defaultSettings() {
  return { choreDay: 6, alarm: 'day', alarmHour: 9, currency: 'USD' };
}
export function normalizeSettings(raw) {
  const d = defaultSettings();
  return {
    choreDay: raw?.choreDay === null ? null : int(raw?.choreDay, 0, 6, d.choreDay),
    alarm: ALARMS.includes(raw?.alarm) ? raw.alarm : d.alarm,
    alarmHour: int(raw?.alarmHour, 0, 23, d.alarmHour),
    currency: CURRENCIES[raw?.currency] ? raw.currency : d.currency,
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
    .map(h => ({ date: h.date, note: str(h.note, 300), cost: amount(h.cost) }))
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

/** An appliance or fixture: what it is, its model and filter size, and its warranty. */
export function normalizeAppliance(a) {
  return {
    id: str(a?.id, 80) || uid(),
    feature: featureOf(a?.feature) ? a.feature : '',
    name: str(a?.name, 80) || 'Appliance',
    brand: str(a?.brand, 60),
    model: str(a?.model, 80),
    serial: str(a?.serial, 80),
    filter: str(a?.filter, 120),
    installed: isISO(a?.installed) ? a.installed : '',
    warrantyUntil: isISO(a?.warrantyUntil) ? a.warrantyUntil : '',
    notes: str(a?.notes, 1000),
  };
}

export function emptyState() {
  return { version: 1, home: normalizeHome({}), tasks: [], appliances: [], projects: [], pros: [], settings: defaultSettings() };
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
  const appliances = (Array.isArray(raw?.appliances) ? raw.appliances.slice(0, 300) : []).map(normalizeAppliance);
  const pids = new Set();
  const projects = (Array.isArray(raw?.projects) ? raw.projects.slice(0, 300) : []).map(x => {
    const p = normalizeProject(x);
    if (pids.has(p.id)) p.id = uid();
    pids.add(p.id);
    return p;
  });
  const prIds = new Set();
  const pros = (Array.isArray(raw?.pros) ? raw.pros.slice(0, 300) : []).map(x => {
    const p = normalizePro(x);
    if (prIds.has(p.id)) p.id = uid();
    prIds.add(p.id);
    return p;
  });
  return { version: 1, home: normalizeHome(raw?.home), tasks, appliances, projects, pros, settings: normalizeSettings(raw?.settings) };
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

/** Every logged cost, newest first: { task, date, cost, note }. */
export function costLog(state) {
  return state.tasks.flatMap(t => t.history.filter(h => h.cost != null).map(h => ({ task: t, ...h })))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Money spent per year ({ '2026': 120.5 }), and per area for one year. Includes one-off projects and pros' charges for jobs not linked to either. */
export function spending(state, year) {
  const byYear = {};
  const byGroup = {};
  const entries = [...costLog(state).map(e => ({ date: e.date, cost: e.cost, group: e.task.group })),
    ...projectCostLog(state).map(e => ({ date: e.date, cost: e.amount, group: e.project.group })),
    ...proCostLog(state).map(e => ({ date: e.date, cost: e.cost, group: 'general' }))];
  for (const e of entries) {
    const y = e.date.slice(0, 4);
    byYear[y] = Math.round(((byYear[y] || 0) + e.cost) * 100) / 100;
    if (y === String(year)) byGroup[e.group] = Math.round(((byGroup[e.group] || 0) + e.cost) * 100) / 100;
  }
  return { byYear, byGroup, year: byYear[String(year)] || 0 };
}

/** The appliances that go with a task (same feature). */
export const appliancesFor = (state, task) => (task.feature ? state.appliances.filter(a => a.feature === task.feature) : []);
export const groupOf = task => GROUPS[task.group] || GROUPS.custom;

/** Saves a task's or project's title on the pros' jobs linked to it, so they still say what the job was once it's deleted. */
function labelJobs(s, key, id, title) {
  for (const p of s.pros) for (const j of p.jobs) if (j[key] === id) j.label = title;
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
        if (index >= 0) labelJobs(s, 'taskId', id, s.tasks[index].title);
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
    markDone(id, date = todayISO(), note = '', cost = null) {
      return commit(s => {
        const t = s.tasks.find(x => x.id === id);
        if (!t || !isISO(date)) return null;
        const before = JSON.parse(JSON.stringify(t));
        t.history = [{ date, note: str(note, 300), cost: amount(cost) }, ...t.history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 200);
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
    /** Changes the note or cost of one history entry. */
    updateHistory(id, date, patch) {
      commit(s => {
        const h = s.tasks.find(x => x.id === id)?.history.find(x => x.date === date);
        if (!h) return;
        if ('note' in patch) h.note = str(patch.note, 300);
        if ('cost' in patch) h.cost = amount(patch.cost);
      });
    },
    removeHistory(id, date) {
      commit(s => { const t = s.tasks.find(x => x.id === id); if (t) t.history = t.history.filter(h => h.date !== date); });
    },

    appliance: id => state.appliances.find(a => a.id === id) || null,
    saveAppliance(data) {
      return commit(s => {
        const prev = s.appliances.find(a => a.id === data.id);
        const a = normalizeAppliance({ ...(prev || {}), ...data });
        if (prev) s.appliances[s.appliances.indexOf(prev)] = a; else s.appliances.push(a);
        return a;
      });
    },
    removeAppliance(id) {
      return commit(s => {
        const index = s.appliances.findIndex(a => a.id === id);
        return index < 0 ? null : { item: s.appliances.splice(index, 1)[0], index };
      });
    },
    restoreAppliance({ item, index }) {
      commit(s => { if (!s.appliances.some(a => a.id === item.id)) s.appliances.splice(Math.min(index, s.appliances.length), 0, item); });
    },

    project: id => state.projects.find(p => p.id === id) || null,
    /** Adds or changes a one-off project (data is merged over what's saved). */
    saveProject(data, today = todayISO()) {
      return commit(s => {
        const prev = s.projects.find(p => p.id === data.id);
        const p = normalizeProject({ ...(prev || {}), ...data }, today);
        if (prev && prev.status !== 'done' && p.status === 'done' && !isISO(data.doneOn)) p.doneOn = today;
        if (prev) s.projects[s.projects.indexOf(prev)] = p; else s.projects.push(p);
        return p;
      });
    },
    /** Ticks a part bought (today, so the cost lands on the day you bought it) or not bought. */
    setPartBought(projectId, partId, bought, today = todayISO()) {
      commit(s => {
        const x = s.projects.find(p => p.id === projectId)?.parts.find(q => q.id === partId);
        if (!x) return;
        x.bought = !!bought;
        // The first day it was bought is kept, also if you untick and tick it again.
        if (bought && !isISO(x.boughtOn)) x.boughtOn = today;
      });
    },
    removeProject(id) {
      return commit(s => {
        const index = s.projects.findIndex(p => p.id === id);
        if (index >= 0) labelJobs(s, 'projectId', id, s.projects[index].title);
        return index < 0 ? null : { item: s.projects.splice(index, 1)[0], index };
      });
    },
    restoreProject({ item, index }) {
      commit(s => { if (!s.projects.some(p => p.id === item.id)) s.projects.splice(Math.min(index, s.projects.length), 0, item); });
    },

    pro: id => state.pros.find(p => p.id === id) || null,
    /** Adds or changes a pro you've used (data is merged over what's saved). */
    savePro(data) {
      return commit(s => {
        const prev = s.pros.find(p => p.id === data.id);
        const p = normalizePro({ ...(prev || {}), ...data });
        if (prev) s.pros[s.pros.indexOf(prev)] = p; else s.pros.push(p);
        return p;
      });
    },
    removePro(id) {
      return commit(s => {
        const index = s.pros.findIndex(p => p.id === id);
        return index < 0 ? null : { item: s.pros.splice(index, 1)[0], index };
      });
    },
    restorePro({ item, index }) {
      commit(s => { if (!s.pros.some(p => p.id === item.id)) s.pros.splice(Math.min(index, s.pros.length), 0, item); });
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
