import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { LINK_KEY, FILE, loadLink, saveLink, existingToken, subscribeUrl, webcalUrl, googleUrl, chosenIds, fingerprint, publish, unpublish, refresh } from '../js/calendar-link.js';
import { isSecret } from '../js/backup.js';

const now = new Date(2026, 11, 16, 12);
const json = o => JSON.stringify(o);
const data = () => ({
  'home-maint:v1': json({ home: { setUp: true }, tasks: [{ id: 't1', title: 'Clean gutters', every: 6, unit: 'month', nextDue: '2026-12-20' }] }),
  'subscription-tracker:v1': json({ subs: [{ id: 's1', name: 'Streamflix', amount: 15.49, every: 1, unit: 'month', anchor: '2026-12-20', status: 'active' }] }),
});

// A fake GitHub: keeps gists in a Map and records every call.
function fakeGitHub({ gists = new Map(), fail = null, message = 'Bad credentials' } = {}) {
  const calls = [];
  let n = 0;
  const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
  const fetchFn = async (url, opts) => {
    const path = url.replace('https://api.github.com', '');
    calls.push({ method: opts.method, path, body: opts.body ? JSON.parse(opts.body) : null });
    if (fail) return reply(fail, { message });
    if (opts.method === 'GET' && path.startsWith('/gists?')) return reply(200, [...gists.values()]);
    if (opts.method === 'POST') {
      const id = `g${++n}`;
      const g = { id, owner: { login: 'nik' }, files: JSON.parse(opts.body).files };
      gists.set(id, g);
      return reply(201, g);
    }
    const id = decodeURIComponent(path.split('/')[2] || '');
    if (!gists.has(id)) return reply(404, { message: 'Not Found' });
    if (opts.method === 'PATCH') { const g = gists.get(id); g.files = JSON.parse(opts.body).files; return reply(200, g); }
    if (opts.method === 'DELETE') { gists.delete(id); return reply(204, null); }
    return reply(405, null);
  };
  return { fetchFn, calls, gists };
}

test('the link record is loaded and saved, and is never backed up or synced', () => {
  const s = fakeStorage({ [LINK_KEY]: json({ token: 't', gistId: 'g', login: 'nik', skip: ['vehicle-log', 3] }) });
  assert.deepEqual(loadLink(s), { token: 't', gistId: 'g', login: 'nik', skip: ['vehicle-log'], fp: '', lastSync: '', error: '', stop: false });
  assert.equal(loadLink(fakeStorage({ [LINK_KEY]: 'not json' })), null);
  assert.equal(loadLink(fakeStorage({ [LINK_KEY]: json({ token: '' }) })), null);
  saveLink(null, s);
  assert.equal(s.getItem(LINK_KEY), null);
  assert.ok(isSecret(LINK_KEY));
});

test('an existing GitHub token in this browser can be reused', () => {
  assert.equal(existingToken(fakeStorage({ 'home-maint:sync': json({ token: 'hm' }) })), 'hm');
  assert.equal(existingToken(fakeStorage({ 'dt-cloud-sync': json({ token: 'sy' }), 'home-maint:sync': json({ token: 'hm' }) })), 'sy');
  assert.equal(existingToken(fakeStorage({})), '');
});

test('links for subscribing', () => {
  const url = subscribeUrl({ gistId: 'abc', login: 'nik' });
  assert.equal(url, `https://gist.githubusercontent.com/nik/abc/raw/${FILE}`);
  assert.equal(subscribeUrl({ gistId: '', login: 'nik' }), '');
  assert.equal(webcalUrl(url), `webcal://gist.githubusercontent.com/nik/abc/raw/${FILE}`);
  assert.equal(googleUrl(url), `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl(url))}`);
});

test('tools left out stay out; every other tool is in', () => {
  const ids = chosenIds({ skip: ['vehicle-log'] });
  assert.ok(!ids.includes('vehicle-log'));
  assert.ok(ids.includes('home-maint') && ids.includes('expiry-tracker'));
});

test('the fingerprint ignores DTSTAMP but not the dates', () => {
  const a = 'BEGIN:VEVENT\r\nDTSTAMP:20261216T120000Z\r\nDTSTART;VALUE=DATE:20261220\r\nEND:VEVENT';
  assert.equal(fingerprint(a), fingerprint(a.replace('120000Z', '130500Z')));
  assert.notEqual(fingerprint(a), fingerprint(a.replace('20261220', '20261221')));
});

test('turning on makes a secret gist; later changes rewrite it; no change, no write', async () => {
  const gh = fakeGitHub();
  const s = fakeStorage({ ...data(), [LINK_KEY]: json({ token: 'tok' }) });
  const first = await refresh(s, { fetchFn: gh.fetchFn, now });
  assert.equal(first.action, 'updated');
  const post = gh.calls.find(c => c.method === 'POST');
  assert.equal(post.body.public, false);
  const ics = post.body.files[FILE].content;
  assert.match(ics, /Clean gutters/);
  assert.match(ics, /Streamflix/);
  const link = loadLink(s);
  assert.equal(link.gistId, 'g1');
  assert.equal(link.login, 'nik');
  assert.equal(link.token, 'tok');

  const before = gh.calls.length;
  assert.equal((await refresh(s, { fetchFn: gh.fetchFn, now: new Date(now.getTime() + 60e3) })).action, 'same');
  assert.equal(gh.calls.length, before);

  s.setItem('home-maint:v1', json({ home: { setUp: true }, tasks: [{ id: 't1', title: 'Clean gutters', every: 6, unit: 'month', nextDue: '2026-12-28' }] }));
  assert.equal((await refresh(s, { fetchFn: gh.fetchFn, now })).action, 'updated');
  const patch = gh.calls.at(-1);
  assert.equal(patch.method, 'PATCH');
  assert.equal(patch.path, '/gists/g1');
  assert.match(patch.body.files[FILE].content, /20261228/);
});

test('a tool left out is not in the link', async () => {
  const gh = fakeGitHub();
  const s = fakeStorage({ ...data(), [LINK_KEY]: json({ token: 'tok', skip: ['subscription-tracker'] }) });
  await refresh(s, { fetchFn: gh.fetchFn, now });
  const ics = gh.calls.find(c => c.method === 'POST').body.files[FILE].content;
  assert.match(ics, /Clean gutters/);
  assert.doesNotMatch(ics, /Streamflix/);
});

test('another device finds the same gist, so the link is the same', async () => {
  const gists = new Map([['g9', { id: 'g9', owner: { login: 'nik' }, files: { [FILE]: {} } }]]);
  const gh = fakeGitHub({ gists });
  const next = await publish({ token: 'tok', gistId: '', login: '', skip: [] }, 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', { fetchFn: gh.fetchFn, now });
  assert.equal(next.gistId, 'g9');
  assert.ok(!gh.calls.some(c => c.method === 'POST'));
});

test('turned off on another device: the gist is gone, so the link turns off here too', async () => {
  const gh = fakeGitHub();
  await assert.rejects(publish({ token: 'tok', gistId: 'gone', login: 'nik', skip: [] }, 'X', { fetchFn: gh.fetchFn, now }), e => e.gone === true);
  const s = fakeStorage({ ...data(), [LINK_KEY]: json({ token: 'tok', gistId: 'gone', login: 'nik', fp: 'old' }) });
  const r = await refresh(s, { fetchFn: gh.fetchFn, now });
  assert.equal(r.action, 'off');
  assert.equal(loadLink(s), null);
  assert.ok(!gh.calls.some(c => c.method === 'POST'), 'no new gist');
});

test('nothing is written until sync says this device has the newest data', async () => {
  const gh = fakeGitHub();
  const s = fakeStorage({ ...data(), [LINK_KEY]: json({ token: 'tok' }) });
  let asked = 0;
  const r = await refresh(s, { fetchFn: gh.fetchFn, now, ready: async () => { asked++; return false; } });
  assert.equal(r.action, 'waiting');
  assert.equal(asked, 1);
  assert.equal(gh.calls.length, 0);
  // Sync brought in newer data: the file is built from it.
  await refresh(s, { fetchFn: gh.fetchFn, now, ready: async () => {
    s.setItem('home-maint:v1', json({ home: { setUp: true }, tasks: [{ id: 't1', title: 'Paint fence', every: 12, unit: 'month', nextDue: '2026-12-22' }] }));
    return true;
  } });
  assert.match(gh.calls.find(c => c.method === 'POST').body.files[FILE].content, /Paint fence/);
  // Unchanged dates don't even ask sync.
  asked = 0;
  assert.equal((await refresh(s, { fetchFn: gh.fetchFn, now, ready: async () => { asked++; return true; } })).action, 'same');
  assert.equal(asked, 0);
});

test('a rate limit only delays; it does not stop updates', async () => {
  for (const [fail, message] of [[403, 'API rate limit exceeded for this token'], [429, 'Too many requests']]) {
    const s = fakeStorage({ ...data(), [LINK_KEY]: json({ token: 'tok' }) });
    await assert.rejects(refresh(s, { fetchFn: fakeGitHub({ fail, message }).fetchFn, now }), /short pause/);
    assert.equal(loadLink(s).stop, false);
  }
});

test('a refused token is saved as the error and thrown', async () => {
  const gh = fakeGitHub({ fail: 401 });
  const s = fakeStorage({ ...data(), [LINK_KEY]: json({ token: 'bad' }) });
  await assert.rejects(refresh(s, { fetchFn: gh.fetchFn, now }), /didn’t accept that token/);
  assert.match(loadLink(s).error, /token/);
  assert.equal(loadLink(s).stop, true);
  // A working token clears it.
  await refresh(s, { fetchFn: fakeGitHub().fetchFn, now, force: true });
  assert.equal(loadLink(s).stop, false);
  assert.equal(loadLink(s).error, '');
});

test('turning off deletes the gist', async () => {
  const gh = fakeGitHub();
  const link = await publish({ token: 'tok', gistId: '', login: '', skip: [] }, 'X', { fetchFn: gh.fetchFn, now });
  await unpublish(link, { fetchFn: gh.fetchFn });
  assert.equal(gh.gists.size, 0);
  assert.equal((await refresh(fakeStorage({}), { fetchFn: gh.fetchFn })).action, 'off');
});
