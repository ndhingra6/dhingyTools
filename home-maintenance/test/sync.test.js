import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publish, unpublish, subscribeUrl, webcalUrl, loadSync, saveSync, SYNC_KEY } from '../public/js/sync.js';

function fakeGitHub({ fail } = {}) {
  const calls = [];
  const gists = new Map();
  const fetchFn = async (url, opts) => {
    calls.push({ url, method: opts.method, auth: opts.headers.Authorization, body: opts.body && JSON.parse(opts.body) });
    const reply = (status, data) => ({ status, ok: status < 300, json: async () => data });
    if (fail) return reply(fail, { message: 'Bad credentials' });
    const path = url.replace('https://api.github.com', '');
    if (opts.method === 'POST' && path === '/gists') {
      const id = `g${gists.size + 1}`;
      gists.set(id, opts.body);
      return reply(201, { id, owner: { login: 'octo' } });
    }
    const id = path.split('/')[2];
    if (!gists.has(id)) return reply(404, { message: 'Not Found' });
    if (opts.method === 'PATCH') { gists.set(id, opts.body); return reply(200, { id, owner: { login: 'octo' } }); }
    if (opts.method === 'DELETE') { gists.delete(id); return { status: 204, ok: true, json: async () => null }; }
    return reply(405, {});
  };
  return { fetchFn, calls, gists };
}

test('publish makes a secret gist, then updates it', async () => {
  const gh = fakeGitHub();
  const now = new Date('2026-12-15T12:00:00Z');
  let sync = await publish({ token: 't0k' }, 'BEGIN:VCALENDAR', { fetchFn: gh.fetchFn, now });
  assert.equal(sync.gistId, 'g1');
  assert.equal(sync.login, 'octo');
  assert.equal(sync.lastSync, now.toISOString());
  assert.equal(gh.calls[0].body.public, false);
  assert.equal(gh.calls[0].auth, 'Bearer t0k');
  assert.equal(gh.calls[0].body.files['home-maintenance.ics'].content, 'BEGIN:VCALENDAR');
  sync = await publish(sync, 'v2', { fetchFn: gh.fetchFn, now });
  assert.equal(gh.calls[1].method, 'PATCH');
  assert.equal(gh.gists.size, 1);
  assert.equal(subscribeUrl(sync), 'https://gist.githubusercontent.com/octo/g1/raw/home-maintenance.ics');
  assert.equal(webcalUrl(subscribeUrl(sync)), 'webcal://gist.githubusercontent.com/octo/g1/raw/home-maintenance.ics');
});

test('a deleted gist is made again', async () => {
  const gh = fakeGitHub();
  const sync = await publish({ token: 't', gistId: 'gone', login: 'octo' }, 'x', { fetchFn: gh.fetchFn });
  assert.deepEqual(gh.calls.map(c => c.method), ['PATCH', 'POST']);
  assert.equal(sync.gistId, 'g1');
});

test('errors are readable', async () => {
  await assert.rejects(publish({ token: 'bad' }, 'x', { fetchFn: fakeGitHub({ fail: 401 }).fetchFn }), /didn’t accept that token/);
  await assert.rejects(publish({ token: 'x' }, 'x', { fetchFn: async () => { throw new TypeError('offline'); } }), /Couldn’t reach GitHub/);
});

test('unpublish deletes the gist', async () => {
  const gh = fakeGitHub();
  const sync = await publish({ token: 't' }, 'x', { fetchFn: gh.fetchFn });
  await unpublish(sync, { fetchFn: gh.fetchFn });
  assert.equal(gh.gists.size, 0);
});

test('the token is stored apart from the data', () => {
  const m = new Map();
  const storage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) };
  assert.equal(loadSync(storage), null);
  saveSync({ token: 'abc', gistId: 'g', login: 'o', lastSync: '', error: '' }, storage);
  assert.equal(loadSync(storage).token, 'abc');
  assert.ok(m.has(SYNC_KEY));
  saveSync(null, storage);
  assert.equal(loadSync(storage), null);
});
