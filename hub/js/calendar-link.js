// The combined calendar as a link that updates itself. The site has no
// server, so the calendar file (every tool's dates, from calendar.js) is kept
// in a secret gist in your own GitHub account, the same way Home Maintenance's
// link works. Your calendar app subscribes to the gist's link and re-reads it
// every few hours; each time a page of the site sees that the dates changed,
// it writes the file again (calendar-auto.js). The GitHub token stays in this
// browser and is never put in backups or sync. Every device that turns the
// link on finds the same gist, so the link is the same everywhere.
// No DOM here, so it is unit-tested with a fake fetch.
import { SOURCES, calendarSources, combinedICS } from './calendar.js';

export const LINK_KEY = 'dt-calendar-link';
export const FILE = 'dhingytools-calendar.ics';
const API = 'https://api.github.com';
const DESCRIPTION = 'All my dates (made by dhingyTools: one calendar for every tool)';

/** Where to make a token: the user gives it only Gists "Read and write". */
export const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

/** { token, gistId, login, skip (tool ids left out), fp, lastSync, error, stop } or null.
 * stop: GitHub refused the token, so background updates wait until it's fixed. */
export function loadLink(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(LINK_KEY) || 'null');
    if (raw && typeof raw.token === 'string' && raw.token) {
      return {
        token: raw.token, gistId: raw.gistId || '', login: raw.login || '',
        skip: Array.isArray(raw.skip) ? raw.skip.filter(s => typeof s === 'string') : [],
        fp: raw.fp || '', lastSync: raw.lastSync || '', error: raw.error || '', stop: !!raw.stop,
      };
    }
  } catch { /* unreadable: off */ }
  return null;
}
export function saveLink(link, storage = globalThis.localStorage) {
  try {
    if (link) storage?.setItem(LINK_KEY, JSON.stringify(link)); else storage?.removeItem(LINK_KEY);
  } catch { /* storage blocked */ }
}

/** A GitHub token this browser already has (cloud sync's or Home Maintenance's), or ''. */
export function existingToken(storage = globalThis.localStorage) {
  for (const key of ['dt-cloud-sync', 'home-maint:sync']) {
    try { const t = JSON.parse(storage?.getItem(key) || 'null')?.token; if (typeof t === 'string' && t) return t; } catch { /* skip */ }
  }
  return '';
}

/** The link to subscribe to (always the newest version of the file). */
export const subscribeUrl = link => (link?.gistId && link.login ? `https://gist.githubusercontent.com/${link.login}/${link.gistId}/raw/${FILE}` : '');
/** The same link for Apple devices, which open webcal:// links in Calendar. */
export const webcalUrl = url => url.replace(/^https:/, 'webcal:');
/** Opens Google Calendar's "add this calendar" page for the link. */
export const googleUrl = url => `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl(url))}`;

/** The ids of the tools that go in the link (every tool, less the ones left out, so new tools join by themselves). */
export const chosenIds = link => SOURCES.map(s => s.id).filter(id => !(link?.skip || []).includes(id));

/** The file's content, minus its DTSTAMP lines (which change every time), as a short hash. */
export function fingerprint(ics) {
  const text = String(ics).split(/\r?\n/).filter(l => !l.startsWith('DTSTAMP')).join('\n');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0') + ':' + text.length;
}

// An Error with a readable message. stop is true only when the token itself
// was refused (it won't start working by itself); a rate limit or a passing
// error is tried again later.
function failure(status, body) {
  const msg = body?.message || '';
  const err = text => Object.assign(new Error(text), { status });
  if (status === 429 || (status === 403 && /rate limit/i.test(msg))) return err('GitHub is asking for a short pause. The link will be updated again in a few minutes.');
  if (status === 401) return Object.assign(err('GitHub didn’t accept that token. It may have expired or been deleted: make a new one and turn the link on again.'), { stop: true });
  if ((status === 403 || status === 404) && /scope|permission|Resource not accessible/i.test(msg)) {
    return Object.assign(err('That token can’t write gists. Make one with Gists set to “Read and write” (or a classic token with the “gist” box ticked).'), { stop: true });
  }
  if (status === 422) return err('GitHub couldn’t save the calendar file. Try again in a minute.');
  return err(`GitHub answered with an error (${status}). Try again in a minute.`);
}

async function call(fetchFn, token, method, path, body) {
  let res;
  try {
    res = await fetchFn(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error('Couldn’t reach GitHub. Check your internet connection.');
    err.offline = true;
    throw err;
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

/** The calendar gist already in the token's account (made on another device), or null. */
export async function findGist(token, { fetchFn = globalThis.fetch } = {}) {
  for (let page = 1; page <= 10; page++) {
    const r = await call(fetchFn, token, 'GET', `/gists?per_page=100&page=${page}`);
    if (!r.ok) throw failure(r.status, r.data);
    const list = Array.isArray(r.data) ? r.data : [];
    const hit = list.find(g => g?.files && Object.prototype.hasOwnProperty.call(g.files, FILE));
    if (hit) return { id: hit.id, login: hit.owner?.login || '' };
    if (list.length < 100) break;
  }
  return null;
}

/**
 * Writes the file to the gist, finding or making the gist first. Returns the
 * updated link record. When this device already had a gist and it's gone, the
 * link was turned off (on any device): throws an error with gone = true
 * rather than making a new gist, so turning off reaches every device.
 */
export async function publish(link, ics, { fetchFn = globalThis.fetch, now = new Date() } = {}) {
  let cur = { ...link };
  if (!cur.gistId) {
    const found = await findGist(cur.token, { fetchFn });
    if (found) cur = { ...cur, gistId: found.id, login: found.login || cur.login };
  }
  const files = { [FILE]: { content: ics } };
  const done = r => ({ ...cur, gistId: r.data?.id || cur.gistId, login: r.data?.owner?.login || cur.login, fp: fingerprint(ics), lastSync: now.toISOString(), error: '', stop: false });
  if (cur.gistId) {
    const r = await call(fetchFn, cur.token, 'PATCH', `/gists/${encodeURIComponent(cur.gistId)}`, { files });
    if (r.ok) return done(r);
    if (r.status === 404 && !/scope|permission|Resource not accessible/i.test(r.data?.message || '')) {
      throw Object.assign(new Error('The calendar link was turned off, so it’s off on this device too.'), { gone: true });
    }
    throw failure(r.status, r.data);
  }
  const r = await call(fetchFn, cur.token, 'POST', '/gists', { description: DESCRIPTION, public: false, files });
  if (!r.ok || !r.data?.id) throw failure(r.status, r.data);
  return done(r);
}

/** Deletes the gist, so the link stops working on every device. */
export async function unpublish(link, { fetchFn = globalThis.fetch } = {}) {
  if (!link?.gistId) return;
  const r = await call(fetchFn, link.token, 'DELETE', `/gists/${encodeURIComponent(link.gistId)}`);
  if (!r.ok && r.status !== 404) throw failure(r.status, r.data);
}

/**
 * Builds the combined file from this browser's data and writes it to the gist
 * when its dates changed since the last write (or always, with force).
 * ready() runs only when a write is due: it brings in newer data from other
 * devices first (sync), and returns false when this device's data can't be
 * trusted to be the newest yet, so nothing is written.
 * Returns { action: 'off' | 'same' | 'waiting' | 'updated', link }. When the
 * gist was deleted (turned off elsewhere) the link is switched off here and
 * the action is 'off'. Saves any other error on the link record and throws it.
 */
export async function refresh(storage = globalThis.localStorage, { force = false, ready = async () => true, fetchFn = globalThis.fetch, now = new Date() } = {}) {
  let link = loadLink(storage);
  if (!link) return { action: 'off', link: null };
  let ics = combinedICS(calendarSources(storage, now), chosenIds(link));
  if (!force && link.gistId && link.fp === fingerprint(ics) && !link.error) return { action: 'same', link };
  if (!(await ready())) return { action: 'waiting', link };
  // Sync may have brought in newer data or settings: build the file again.
  link = loadLink(storage);
  if (!link) return { action: 'off', link: null };
  ics = combinedICS(calendarSources(storage, now), chosenIds(link));
  try {
    const next = await publish(link, ics, { fetchFn, now });
    const latest = loadLink(storage);
    if (!latest || latest.token !== link.token) return { action: 'off', link: null }; // turned off meanwhile
    const saved = { ...next, skip: latest.skip };
    saveLink(saved, storage);
    return { action: 'updated', link: saved };
  } catch (e) {
    const latest = loadLink(storage);
    if (!latest || latest.token !== link.token) throw e;
    if (e.gone) { saveLink(null, storage); return { action: 'off', link: null, message: e.message }; }
    saveLink({ ...latest, error: e.message, stop: !!e.stop }, storage);
    throw e;
  }
}
