// The calendar link that updates itself. The site has no server, so the
// calendar file is kept in a secret GitHub Gist under your own GitHub
// account: each change here rewrites that gist, and your calendar app
// re-reads its link every few hours. The GitHub token stays in this browser
// (never in backups). No DOM here, so it is unit-tested with a fake fetch.

export const SYNC_KEY = 'home-maint:sync';
export const FILE = 'home-maintenance.ics';
const API = 'https://api.github.com';
const DESCRIPTION = 'Home maintenance calendar (made by Home Maintenance Calendar on dhingyTools)';

/** Where to make a token that can only write gists. */
export const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Home%20Maintenance%20Calendar';

export function loadSync(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(SYNC_KEY) || 'null');
    if (raw && typeof raw.token === 'string') {
      return { token: raw.token, gistId: raw.gistId || '', login: raw.login || '', lastSync: raw.lastSync || '', error: raw.error || '' };
    }
  } catch { /* unreadable: not connected */ }
  return null;
}
export function saveSync(sync, storage = globalThis.localStorage) {
  try {
    if (sync) storage?.setItem(SYNC_KEY, JSON.stringify(sync)); else storage?.removeItem(SYNC_KEY);
  } catch { /* storage blocked */ }
}

/** The link to subscribe to (always the newest version of the file). */
export const subscribeUrl = sync => (sync?.gistId && sync.login ? `https://gist.githubusercontent.com/${sync.login}/${sync.gistId}/raw/${FILE}` : '');
/** The same link for Apple devices, which open webcal:// links in Calendar. */
export const webcalUrl = url => url.replace(/^https:/, 'webcal:');

function explain(status, body) {
  if (status === 401) return 'GitHub didn’t accept that token. It may have expired or been deleted: make a new one and connect again.';
  if (status === 403 || status === 404) {
    if (/scope|permission|Resource not accessible/i.test(body?.message || '')) return 'That token can’t write gists. Make one with the “gist” box ticked.';
  }
  if (status === 422) return 'GitHub couldn’t save the calendar file. Try again in a minute.';
  return `GitHub answered with an error (${status}). Try again in a minute.`;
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

/**
 * Writes the calendar file to the gist, making the gist the first time (or
 * again if it was deleted). Returns the updated sync record.
 */
export async function publish(sync, ics, { fetchFn = globalThis.fetch, now = new Date() } = {}) {
  const files = { [FILE]: { content: ics } };
  if (sync.gistId) {
    const r = await call(fetchFn, sync.token, 'PATCH', `/gists/${encodeURIComponent(sync.gistId)}`, { files });
    if (r.ok) return { ...sync, login: r.data?.owner?.login || sync.login, lastSync: now.toISOString(), error: '' };
    if (r.status !== 404) throw new Error(explain(r.status, r.data));
  }
  const r = await call(fetchFn, sync.token, 'POST', '/gists', { description: DESCRIPTION, public: false, files });
  if (!r.ok || !r.data?.id) throw new Error(explain(r.status, r.data));
  return { ...sync, gistId: r.data.id, login: r.data.owner?.login || '', lastSync: now.toISOString(), error: '' };
}

/** Deletes the gist, so the link stops working. */
export async function unpublish(sync, { fetchFn = globalThis.fetch } = {}) {
  if (!sync?.gistId) return;
  const r = await call(fetchFn, sync.token, 'DELETE', `/gists/${encodeURIComponent(sync.gistId)}`);
  if (!r.ok && r.status !== 404) throw new Error(explain(r.status, r.data));
}
