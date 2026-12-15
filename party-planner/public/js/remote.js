// Talks to the optional Party Planner server (server/app.js). Without one
// (config.js serverUrl empty) nothing here runs. No DOM, so it is
// unit-tested with a fake fetch, and against the real server in server.test.js.

export class RemoteError extends Error {
  constructor(message, status = 0) { super(message); this.status = status; }
}

/** Keys are random and long; only the server's hash of them is stored. */
export function newKey(bytes = 24) {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function createRemote(base, fetchFn = (...a) => globalThis.fetch(...a)) {
  const root = String(base || '').replace(/\/+$/, '');
  async function call(method, path, { body, key } = {}) {
    let res;
    try {
      res = await fetchFn(`${root}/api${path}`, {
        method,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new RemoteError('Couldn’t reach the party server. Check your connection and try again.');
    }
    let data = null;
    try { data = await res.json(); } catch { /* empty body */ }
    if (!res.ok) {
      const msg = data?.error || (res.status === 404 ? 'This party isn’t on the server any more.' : res.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'The party server had a problem. Try again in a minute.');
      throw new RemoteError(msg, res.status);
    }
    return data;
  }
  const enc = encodeURIComponent;
  return {
    enabled: !!root,
    /** Puts a party on the server. Returns { id, hostKey }: keep hostKey, it's how you change it later. */
    async createParty(pub) {
      const hostKey = newKey();
      const out = await call('POST', '/parties', { body: { party: pub, hostKey } });
      return { id: out.id, hostKey };
    },
    updateParty: (id, hostKey, pub) => call('PUT', `/parties/${enc(id)}`, { body: { party: pub }, key: hostKey }),
    deleteParty: (id, hostKey) => call('DELETE', `/parties/${enc(id)}`, { key: hostKey }),
    /** What guests see: { party, replies }. With the host key, replies keep the guests' notes to the host. */
    getParty: (id, hostKey) => call('GET', `/parties/${enc(id)}`, { key: hostKey }),
    /** A guest's answer. editKey is made in their browser the first time, so only they can change it. */
    sendReply: (id, guestId, editKey, reply) => call('PUT', `/parties/${enc(id)}/replies/${enc(guestId)}`, { body: { reply, editKey } }),
    removeReply: (id, guestId, hostKey) => call('DELETE', `/parties/${enc(id)}/replies/${enc(guestId)}`, { key: hostKey }),
  };
}
