// Storage back ends with the same interface:
//   ApiStore   - talks to the Node server (accounts, data on the server)
//   LocalStore - browser localStorage, used when the page is hosted as a
//                plain static site with no server.
import { validateFriend } from './lib/validate.js';
import { hasAnyAddress, nominatimUrl, parseNominatim } from './lib/geocoding.js';
import { CONFIG } from './config.js';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `Request failed (${status})`);
    this.status = status;
    this.body = body || {};
  }
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`api/${path}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty or non-JSON body */ }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

/** Finds out whether the page is served by the Node server or as static files. */
export async function detectBackend() {
  try {
    const res = await fetch('api/session', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (res.ok && (res.headers.get('content-type') || '').includes('json')) {
      const info = await res.json();
      if (info?.mode === 'server') return info;
    }
  } catch { /* no server */ }
  return { mode: 'local' };
}

export class ApiStore {
  mode = 'server';
  supportsLive = true;

  login(username, password) { return api('auth/login', { method: 'POST', body: { username, password } }); }
  register(username, password) { return api('auth/register', { method: 'POST', body: { username, password } }); }
  logout() { return api('auth/logout', { method: 'POST', body: {} }); }

  async list() { return (await api('friends')).friends; }
  async create(friend) { return (await api('friends', { method: 'POST', body: friend })).friend; }
  async update(id, friend) { return (await api(`friends/${encodeURIComponent(id)}`, { method: 'PUT', body: friend })).friend; }
  async remove(id) { await api(`friends/${encodeURIComponent(id)}`, { method: 'DELETE' }); }
  async import(friends, { replace = false } = {}) {
    const r = await api('friends/import', { method: 'POST', body: { friends, replace } });
    return { imported: r.imported, skipped: r.skipped };
  }

  // Live locations (OwnTracks)
  listLive() { return api('live'); }
  startLive(friendId) { return api(`friends/${encodeURIComponent(friendId)}/live-share`, { method: 'POST', body: {} }); }
  async stopLive(friendId) { await api(`friends/${encodeURIComponent(friendId)}/live-share`, { method: 'DELETE' }); }

  async geocode(address) {
    const p = new URLSearchParams();
    for (const k of ['street', 'city', 'state', 'zip']) if (address[k]) p.set(k, address[k]);
    return (await api(`geocode?${p}`)).result;
  }
}

const STORAGE_KEY = 'friend-atlas:friends:v1';

export class LocalStore {
  mode = 'local';
  supportsLive = false; // needs the server: phones have to send their position somewhere
  #lastGeocodeAt = 0;
  #queue = Promise.resolve();

  #read() {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  #write(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  #clean(friend) {
    const { value, errors } = validateFriend(friend);
    const first = Object.values(errors)[0];
    if (first) throw new ApiError(400, { error: first, fields: errors });
    return value;
  }

  async list() { return this.#read(); }

  async create(friend) {
    const now = new Date().toISOString();
    const record = { ...this.#clean(friend), id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    this.#write([...this.#read(), record]);
    return record;
  }

  async update(id, friend) {
    const list = this.#read();
    const i = list.findIndex((f) => f.id === id);
    if (i < 0) throw new ApiError(404, { error: 'Friend not found' });
    list[i] = { ...list[i], ...this.#clean(friend), id, updatedAt: new Date().toISOString() };
    this.#write(list);
    return list[i];
  }

  async remove(id) {
    this.#write(this.#read().filter((f) => f.id !== id));
  }

  async import(friends, { replace = false } = {}) {
    const list = replace ? [] : this.#read();
    let imported = 0;
    let skipped = 0;
    const now = new Date().toISOString();
    for (const f of friends) {
      const { value, errors } = validateFriend(f);
      if (Object.keys(errors).length) { skipped++; continue; }
      list.push({ ...value, id: crypto.randomUUID(), createdAt: now, updatedAt: now });
      imported++;
    }
    this.#write(list);
    return { imported, skipped };
  }

  // Browser-side Nominatim lookups, at most one per ~1.1 s (Nominatim's policy).
  geocode(address) {
    if (!hasAnyAddress(address)) return Promise.resolve(null);
    const run = this.#queue.then(async () => {
      const get = async (includeStreet) => {
        const wait = this.#lastGeocodeAt + 1100 - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        try {
          const res = await fetch(nominatimUrl(address, { base: CONFIG.nominatimUrl, includeStreet }));
          if (!res.ok) throw new ApiError(502, { error: 'The address lookup service is unavailable right now' });
          return parseNominatim(await res.json());
        } catch (err) {
          if (err instanceof ApiError) throw err;
          throw new ApiError(502, { error: 'The address lookup service is unavailable right now' });
        } finally {
          this.#lastGeocodeAt = Date.now();
        }
      };
      const hit = await get(true);
      if (hit || !address.street || !(address.city || address.zip)) return hit;
      const approx = await get(false);
      return approx ? { ...approx, approximate: true } : null;
    });
    this.#queue = run.catch(() => {});
    return run;
  }
}
