// Pros you've used: who did a job, how to reach them, what they charged and
// whether you'd hire them again. A job can point at a task or a project.
// No DOM here, so it is unit-tested.
import { isISO } from './schedule.js';

export const REHIRE = { yes: 'Would hire again', maybe: 'Not sure', no: 'Wouldn’t hire again' };

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const newId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const r2 = n => Math.round(n * 100) / 100;

/** An amount of money as people type it ("$1,234.50"); null when empty or unreadable. */
function money(v) {
  if (v === '' || v == null) return null;
  let t = typeof v === 'number' ? String(v) : String(v).trim();
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  const n = Number(t.replace(/[^\d.]/g, ''));
  if (t.replace(/[^\d]/g, '') === '' || !Number.isFinite(n) || n < 0 || n > 1e8) return null;
  return r2(n);
}

/** One job a pro did. */
export function normalizeJob(j) {
  return {
    id: str(j?.id, 80) || newId(),
    date: isISO(j?.date) ? j.date : '',
    what: str(j?.what, 160),
    cost: money(j?.cost),
    taskId: str(j?.taskId, 80),
    projectId: str(j?.projectId, 80),
    // The linked task's or project's title when last saved, shown if it's deleted.
    label: str(j?.label, 160),
  };
}

/** A pro (a plumber, a lawn service, a handyman) and the jobs they did. */
export function normalizePro(p) {
  const ids = new Set();
  const jobs = (Array.isArray(p?.jobs) ? p.jobs.slice(0, 200) : []).map(normalizeJob)
    .filter(j => j.what || j.date || j.cost != null || j.taskId || j.projectId)
    .map(j => { if (ids.has(j.id)) j.id = newId(); ids.add(j.id); return j; })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return {
    id: str(p?.id, 80) || newId(),
    name: str(p?.name, 100) || 'Pro',
    trade: str(p?.trade, 80),
    phone: str(p?.phone, 40),
    email: str(p?.email, 120),
    website: /^https?:\/\//i.test(str(p?.website, 300)) ? str(p.website, 300) : '',
    rehire: REHIRE[p?.rehire] ? p.rehire : '',
    notes: str(p?.notes, 1000),
    jobs,
  };
}

/** How many jobs, what they came to and when the last one was. */
export function proTotals(p) {
  return {
    jobs: p.jobs.length,
    spent: r2(p.jobs.reduce((n, j) => n + (j.cost || 0), 0)),
    last: p.jobs.find(j => j.date)?.date || null,
  };
}

/** The title of the task or project a job points at, or '' when it has none or it was deleted. */
export function linkedTitle(state, j) {
  return (j.taskId && state.tasks.find(t => t.id === j.taskId)?.title) || (j.projectId && state.projects.find(p => p.id === j.projectId)?.title) || '';
}

/** True when a job points at a task or project that has since been deleted. */
export const linkGone = (state, j) => !!(j.taskId || j.projectId) && !linkedTitle(state, j);

/** What a job was, in words: its own text, the task or project it points at, or that one's name from before it was deleted. */
export function jobTitle(state, j) {
  return j.what || linkedTitle(state, j) || j.label || (j.taskId ? 'A deleted task' : j.projectId ? 'A deleted project' : 'A job');
}

/**
 * Charges for jobs not linked to a task or project, for yearly spending and
 * the cost log: [{ id, pro, date, cost, what }]. Linked jobs are left out, as
 * their cost is logged on the task or project.
 */
export function proCostLog(state) {
  return (state.pros || []).flatMap(pro => pro.jobs.filter(j => !j.taskId && !j.projectId && j.date && j.cost != null)
    .map(j => ({ id: `pro:${pro.id}:${j.id}`, pro, date: j.date, cost: j.cost, what: j.what || 'A job' })))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** The pros who did a task or a project, each with their jobs on it: [{ pro, jobs }]. */
export function prosFor(state, { taskId, projectId }) {
  const hit = j => (taskId && j.taskId === taskId) || (projectId && j.projectId === projectId);
  return state.pros.map(pro => ({ pro, jobs: pro.jobs.filter(hit) })).filter(x => x.jobs.length);
}
