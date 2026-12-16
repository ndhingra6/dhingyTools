// Sync between devices. The site has no server, so everything the tools have
// saved (the same data as the one-file Backup) is kept in one file in a
// secret GitHub Gist under your own GitHub account. Each device that has the
// GitHub token reads that file when a page opens, and writes it again after a
// change, so a new phone or the installed iPhone app starts with your data
// instead of empty.
//
// - The token and passphrase stay in this browser under CONFIG_KEY, which
//   backup.js treats as a secret: never backed up or synced.
// - A passphrase is required and the file is always encrypted (AES-GCM, key
//   from PBKDF2), because anyone with a secret gist's link can open it, and
//   a gist keeps every earlier version in its history.
// - Nothing is ever merged key by key: when this device and another have both
//   changed since they last synced, the user chooses which copy to keep.
//
// No DOM here, so it is unit-tested with a fake storage and a fake fetch.
import { APPS, snapshot, makeBackup, readBackup, restore } from './backup.js';

export const CONFIG_KEY = 'dt-cloud-sync';
export const FILE = 'dhingytools-sync.json';
export const FORMAT = 'dhingytools-sync';
export const VERSION = 1;
const API = 'https://api.github.com';
const DESCRIPTION = 'dhingyTools data, synced between my devices (made by dhingyTools). Keep it secret.';
const ITERATIONS = 250000;

/**
 * Where to make a fine-grained token: the user gives it only the "Gists"
 * account permission (read and write) and an expiry date.
 */
export const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';
/** The shortest passphrase accepted. A passphrase is required: without one, anyone with the gist's link could read it. */
export const MIN_PASSPHRASE = 8;

// Fields a sync writes back. The token and passphrase are never among them,
// so a passphrase typed (or sync turned off) while a sync runs is kept.
const STATE = ['gistId', 'login', 'remoteVersion', 'syncedFp', 'lastSync', 'lastDevice', 'lastRemoteDate', 'conflict', 'error'];
function saveState(storage, started, cfg) {
  const now = loadConfig(storage);
  if (!now || now.token !== started.token) return; // turned off or changed meanwhile
  const next = { ...now };
  for (const k of STATE) next[k] = cfg[k];
  // A passphrase changed meanwhile: its error, if any, is no longer known.
  if (now.passphrase !== started.passphrase && /passphrase/i.test(next.error)) next.error = '';
  saveConfig(next, storage);
}

// --- Settings saved in this browser ----------------------------------------

/**
 * { token, passphrase, gistId, login, remoteVersion, syncedFp, lastSync,
 *   lastDevice, lastRemoteDate, conflict, error } or null when sync is off.
 */
export function loadConfig(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(CONFIG_KEY) || 'null');
    if (raw && typeof raw.token === 'string' && raw.token) {
      return {
        token: raw.token, passphrase: typeof raw.passphrase === 'string' ? raw.passphrase : '',
        gistId: raw.gistId || '', login: raw.login || '', remoteVersion: raw.remoteVersion || '',
        syncedFp: raw.syncedFp || '', lastSync: raw.lastSync || '', lastDevice: raw.lastDevice || '',
        lastRemoteDate: raw.lastRemoteDate || '', conflict: !!raw.conflict, error: raw.error || '',
      };
    }
  } catch { /* unreadable: sync is off */ }
  return null;
}
export function saveConfig(cfg, storage = globalThis.localStorage) {
  try {
    if (cfg) storage?.setItem(CONFIG_KEY, JSON.stringify(cfg)); else storage?.removeItem(CONFIG_KEY);
  } catch { /* storage blocked or full */ }
}

// --- What's saved here -------------------------------------------------------

/** A short fingerprint of a set of key → text pairs, the same whatever order the keys are in. */
export function fingerprint(data) {
  const text = Object.keys(data).sort().map(k => `${k}\u0000${data[k]}`).join('\u0001');
  // cyrb53: a fast 53-bit string hash. Only used to notice changes.
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${text.length}-${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

/** True when the data has nothing from any tool (home page settings alone don't count). */
export function isEmpty(data) {
  return !Object.keys(data).some(k => !k.startsWith('dt-'));
}

/** "iPhone", "Mac", "Windows PC" ... for "last changed on". */
export function deviceName(ua = globalThis.navigator?.userAgent || '', touch = globalThis.navigator?.maxTouchPoints || 0) {
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Macintosh|Mac OS X/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  if (/CrOS/.test(ua)) return 'Chromebook';
  if (/Linux/.test(ua)) return 'Linux computer';
  return 'another device';
}

// --- The file in the gist ----------------------------------------------------

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('This browser can’t encrypt. Open the site over https, or turn sync on without a passphrase.');
  return s;
};
function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(text) {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function deriveKey(passphrase, salt, iterations) {
  const base = await subtle().importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** The text written to the gist: this browser's backup, encrypted when there's a passphrase. */
export async function packFile(storage, { passphrase = '', now = new Date(), device = deviceName() } = {}) {
  const backup = makeBackup(storage, now);
  const head = { format: FORMAT, version: VERSION, updated: now.toISOString(), device };
  if (!passphrase) return JSON.stringify({ ...head, encrypted: false, backup });
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(backup))));
  return JSON.stringify({ ...head, encrypted: true, kdf: { name: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: toB64(salt) }, iv: toB64(iv), data: toB64(ct) });
}

/**
 * Reads the gist's file. Returns { updated, device, encrypted, data } (data is
 * key → text, as in a backup) or throws an Error fit to show. An error with
 * `needsPassphrase` set means the file is encrypted and the passphrase is
 * missing or wrong.
 */
export async function unpackFile(text, passphrase = '') {
  let raw = null;
  try { raw = JSON.parse(text); } catch { /* checked below */ }
  if (!raw || raw.format !== FORMAT) throw new Error('The synced file in your gist isn’t one this page can read.');
  if (typeof raw.version !== 'number' || raw.version > VERSION) {
    throw new Error('Another device synced with a newer version of this page. Reload the page to get the newest version.');
  }
  let backupText;
  if (raw.encrypted) {
    if (!passphrase) {
      const err = new Error('Your synced data is locked with a passphrase. Enter the same passphrase you used on your other device.');
      err.needsPassphrase = true;
      throw err;
    }
    try {
      const key = await deriveKey(passphrase, fromB64(raw.kdf.salt), raw.kdf.iterations || ITERATIONS);
      const plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(raw.iv) }, key, fromB64(raw.data));
      backupText = new TextDecoder().decode(plain);
    } catch (e) {
      if (e.needsPassphrase || /encrypt/.test(e.message || '')) throw e;
      const err = new Error('That passphrase doesn’t unlock your synced data. Check it matches the one on your other device.');
      err.needsPassphrase = true;
      throw err;
    }
  } else {
    backupText = JSON.stringify(raw.backup);
  }
  let backup;
  try { backup = readBackup(backupText); } catch (e) {
    // An empty backup is fine here: the other device simply had nothing saved.
    if (/empty/.test(e.message)) backup = { data: {} }; else throw e;
  }
  return { updated: raw.updated || '', device: raw.device || '', encrypted: !!raw.encrypted, data: backup.data };
}

// --- GitHub ------------------------------------------------------------------

function explain(status, body) {
  if (status === 401) return 'GitHub didn’t accept that token. It may have expired or been deleted: make a new one and turn sync on again.';
  if (status === 403 && /rate limit/i.test(body?.message || '')) return 'GitHub is limiting how often this token can be used. Sync will try again later.';
  if (status === 403 || status === 404) {
    if (/scope|permission|Resource not accessible/i.test(body?.message || '')) return 'That token can’t read or write gists. Make one with Gists set to “Read and write” (or a classic token with the “gist” box ticked).';
  }
  if (status === 422) return 'GitHub couldn’t save the synced file. Try again in a minute.';
  return `GitHub answered with an error (${status}). Try again in a minute.`;
}

async function call(fetchFn, token, method, path, body) {
  let res;
  try {
    res = await fetchFn(`${API}${path}`, {
      method,
      cache: 'no-store', // a cached copy would look like an old version and undo newer changes
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error('Couldn’t reach GitHub. Sync will try again when you’re back online.');
    err.offline = true;
    throw err;
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}
const fail = r => { throw new Error(explain(r.status, r.data)); };

/** The gist's version: its newest revision, or failing that when it was last updated. */
const versionOf = gist => gist?.history?.[0]?.version || gist?.updated_at || '';

/** Finds the sync gist in the token's account (the newest one, if there are several). Returns its id or ''. */
export async function findGist(token, { fetchFn = globalThis.fetch } = {}) {
  for (let page = 1; page <= 10; page++) {
    const r = await call(fetchFn, token, 'GET', `/gists?per_page=100&page=${page}`);
    if (!r.ok) fail(r);
    const list = Array.isArray(r.data) ? r.data : [];
    const hit = list.find(g => g?.files && Object.prototype.hasOwnProperty.call(g.files, FILE));
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  return '';
}

/** The token's GitHub user name (to check the token works). */
export async function whoAmI(token, { fetchFn = globalThis.fetch } = {}) {
  const r = await call(fetchFn, token, 'GET', '/user');
  if (!r.ok) fail(r);
  return r.data?.login || '';
}

/** The gist's file and version, or null if the gist is gone. */
export async function getRemote(cfg, { fetchFn = globalThis.fetch } = {}) {
  if (!cfg.gistId) return null;
  const r = await call(fetchFn, cfg.token, 'GET', `/gists/${encodeURIComponent(cfg.gistId)}`);
  if (r.status === 404) return null;
  if (!r.ok) fail(r);
  const file = r.data?.files?.[FILE];
  if (!file) return null;
  let text = file.content;
  if (file.truncated || typeof text !== 'string') {
    // Big files (over about 1 MB) only come whole from their raw link.
    let res;
    try { res = await fetchFn(file.raw_url, { cache: 'no-store' }); } catch {
      const err = new Error('Couldn’t reach GitHub. Sync will try again when you’re back online.');
      err.offline = true;
      throw err;
    }
    if (!res.ok) throw new Error(explain(res.status, null));
    text = await res.text();
  }
  return { version: versionOf(r.data), login: r.data?.owner?.login || '', text };
}

async function writeRemote(cfg, text, fetchFn) {
  const files = { [FILE]: { content: text } };
  if (cfg.gistId) {
    const r = await call(fetchFn, cfg.token, 'PATCH', `/gists/${encodeURIComponent(cfg.gistId)}`, { files });
    if (r.ok) return { id: cfg.gistId, version: versionOf(r.data), login: r.data?.owner?.login || cfg.login };
    if (r.status !== 404) fail(r);
  }
  const r = await call(fetchFn, cfg.token, 'POST', '/gists', { description: DESCRIPTION, public: false, files });
  if (!r.ok || !r.data?.id) fail(r);
  return { id: r.data.id, version: versionOf(r.data), login: r.data.owner?.login || '' };
}

/** Deletes the synced gist (sync is then off on every device until it's turned on again). */
export async function deleteRemote(cfg, { fetchFn = globalThis.fetch } = {}) {
  if (!cfg?.gistId) return;
  const r = await call(fetchFn, cfg.token, 'DELETE', `/gists/${encodeURIComponent(cfg.gistId)}`);
  if (!r.ok && r.status !== 404) fail(r);
}

// --- One sync ------------------------------------------------------------------

/**
 * What to do, given whether this device and the gist have changed since they
 * last synced. `first` is a device that has never synced.
 */
export function decide({ first, localEmpty, localChanged, remoteChanged, same }) {
  if (same) return 'adopt';           // both already hold the same data
  if (first) return localEmpty ? 'pull' : 'conflict';
  if (remoteChanged && localChanged) return 'conflict';
  if (remoteChanged) return 'pull';
  if (localChanged) return 'push';
  return 'none';
}

const ALL = APPS.map(a => a.id);

/**
 * Syncs once. `mode` is 'auto' (do the safe thing; stop at a conflict),
 * 'push' (keep this device's data and overwrite the gist) or 'pull' (replace
 * this device's data with the gist's).
 *
 * Just before data here is replaced in 'auto' mode, it checks that nothing
 * was saved here while the sync ran; if something was, it's a conflict.
 *
 * Returns { action: 'off' | 'none' | 'pushed' | 'pulled' | 'adopted' | 'conflict', cfg }.
 * Throws an Error fit to show; the error is also saved on the config.
 */
export async function syncOnce(storage, { mode = 'auto', fetchFn = globalThis.fetch, now = new Date(), device = deviceName() } = {}) {
  let cfg = loadConfig(storage);
  if (!cfg) return { action: 'off', cfg: null };
  const started = cfg;
  try {
    if (!cfg.passphrase) throw new Error('Sync needs a passphrase, so only your devices can read the synced data. Add one in Backup.');
    const local = snapshot(storage);
    const fp = fingerprint(local);
    if (!cfg.gistId) cfg.gistId = await findGist(cfg.token, { fetchFn });
    const remote = await getRemote(cfg, { fetchFn });

    const push = async () => {
      const text = await packFile(storage, { passphrase: cfg.passphrase, now, device });
      const w = await writeRemote(cfg, text, fetchFn);
      cfg = { ...cfg, gistId: w.id, login: w.login || cfg.login, remoteVersion: w.version, syncedFp: fp, lastSync: now.toISOString(), lastDevice: device, lastRemoteDate: now.toISOString(), conflict: false, error: '' };
      return 'pushed';
    };

    let action;
    if (!remote) {
      if (mode === 'pull') throw new Error('There’s nothing synced in your GitHub account yet. Turn sync on from the device that has your data first.');
      action = await push();
    } else {
      const remoteChanged = remote.version !== cfg.remoteVersion;
      let file = null;
      const read = async () => (file ||= await unpackFile(remote.text, cfg.passphrase));
      const settle = (extra = {}) => {
        cfg = { ...cfg, login: remote.login || cfg.login, remoteVersion: remote.version, lastSync: now.toISOString(), lastDevice: file?.device || cfg.lastDevice, lastRemoteDate: file?.updated || cfg.lastRemoteDate, conflict: false, error: '', ...extra };
      };
      const pull = async () => {
        const f = await read();
        restore(storage, f.data, ALL);
        settle({ syncedFp: fingerprint(snapshot(storage)) });
        return 'pulled';
      };

      if (mode === 'push') action = await push();
      else if (mode === 'pull') action = await pull();
      else {
        const first = !cfg.remoteVersion;
        const localChanged = fp !== cfg.syncedFp;
        // Only open the file when it could matter: it may need decrypting.
        const same = (first || remoteChanged) ? fingerprint((await read()).data) === fp : false;
        action = decide({ first, localEmpty: isEmpty(local), localChanged, remoteChanged, same });
        if (action === 'pull' && fingerprint(snapshot(storage)) !== fp) action = 'conflict';
        if (action === 'pull') action = await pull();
        else if (action === 'push') action = await push();
        else if (action === 'adopt') { settle({ syncedFp: fp }); action = 'adopted'; }
        else if (action === 'conflict') {
          await read();
          cfg = { ...cfg, login: remote.login || cfg.login, conflict: true, lastDevice: file.device || cfg.lastDevice, lastRemoteDate: file.updated || cfg.lastRemoteDate, error: '' };
        }
      }
    }
    saveState(storage, started, cfg);
    return { action, cfg: loadConfig(storage) };
  } catch (e) {
    // The config may have been turned off meanwhile; don't bring it back.
    saveState(storage, started, { ...cfg, error: e.message || 'Sync didn’t work.' });
    throw e;
  }
}

/** True when this browser has changes the gist doesn't have yet (cheap: no network). */
export function hasLocalChanges(storage = globalThis.localStorage) {
  const cfg = loadConfig(storage);
  return !!cfg && fingerprint(snapshot(storage)) !== cfg.syncedFp;
}
