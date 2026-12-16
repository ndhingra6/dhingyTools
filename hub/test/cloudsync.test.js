import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { isSecret, makeBackup } from '../js/backup.js';
import {
  CONFIG_KEY, FILE, loadConfig, saveConfig, fingerprint, isEmpty, deviceName, packFile, unpackFile, decide, syncOnce, hasLocalChanges, findGist,
} from '../js/cloudsync.js';

// A tiny in-memory GitHub gists API.
function fakeGitHub({ login = 'nik' } = {}) {
  const gists = new Map();
  let n = 0;
  const calls = [];
  const json = (status, body) => ({ status, ok: status < 300, json: async () => body, text: async () => JSON.stringify(body) });
  const view = g => ({ id: g.id, owner: { login }, updated_at: `t${g.rev}`, history: [{ version: `v${g.rev}` }], files: { [FILE]: { content: g.content, truncated: false, raw_url: `raw:${g.id}` } } });
  const fetchFn = async (url, opts = {}) => {
    calls.push({ url, method: opts.method, cache: opts.cache });
    if (opts.headers?.Authorization !== 'Bearer tok') return json(401, { message: 'Bad credentials' });
    const path = url.replace('https://api.github.com', '');
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (path === '/user') return json(200, { login });
    if (path.startsWith('/gists?')) return json(200, [...gists.values()].map(view));
    if (opts.method === 'POST' && path === '/gists') {
      const g = { id: `g${++n}`, rev: 1, content: body.files[FILE].content, public: body.public };
      gists.set(g.id, g);
      return json(201, view(g));
    }
    const id = decodeURIComponent(path.split('/')[2] || '');
    const g = gists.get(id);
    if (!g) return json(404, { message: 'Not Found' });
    if (opts.method === 'PATCH') { g.content = body.files[FILE].content; g.rev++; return json(200, view(g)); }
    if (opts.method === 'DELETE') { gists.delete(id); return json(204, null); }
    return json(200, view(g));
  };
  return { fetchFn, gists, calls };
}

const tools = () => ({
  'vehicle-log:v1': JSON.stringify({ vehicles: [{ id: 'cx50' }], entries: [] }),
  'pantry:v1': JSON.stringify({ items: [{ name: 'rice' }] }),
  'dt-palette': 'ocean',
});
const turnOn = (storage, extra = {}) => saveConfig({ token: 'tok', passphrase: 'pw-12345', ...extra }, storage);

test('the sync settings are a secret: never backed up or synced', () => {
  assert.ok(isSecret(CONFIG_KEY));
  const s = fakeStorage(tools());
  turnOn(s, { passphrase: 'pw' });
  assert.ok(!(CONFIG_KEY in makeBackup(s).data));
});

test('fingerprints ignore key order and notice any change', () => {
  assert.equal(fingerprint({ a: '1', b: '2' }), fingerprint({ b: '2', a: '1' }));
  assert.notEqual(fingerprint({ a: '1', b: '2' }), fingerprint({ a: '1', b: '3' }));
  assert.notEqual(fingerprint({ a: '1' }), fingerprint({}));
});

test('empty means no tool data (home page settings alone don’t count)', () => {
  assert.ok(isEmpty({}));
  assert.ok(isEmpty({ 'dt-palette': 'ocean' }));
  assert.ok(!isEmpty({ 'pantry:v1': '{}' }));
});

test('device names', () => {
  assert.equal(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'iPhone');
  assert.equal(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'iPad');
  assert.equal(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'Mac');
  assert.equal(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows PC');
});

test('the file round-trips, plain and encrypted; the wrong passphrase is refused', async () => {
  const s = fakeStorage(tools());
  const plain = await unpackFile(await packFile(s, { device: 'Mac' }));
  assert.deepEqual(plain.data, tools());
  assert.equal(plain.device, 'Mac');

  const text = await packFile(s, { passphrase: 'correct horse' });
  assert.ok(!text.includes('cx50'), 'encrypted file must not contain the data');
  assert.deepEqual((await unpackFile(text, 'correct horse')).data, tools());
  await assert.rejects(unpackFile(text, ''), e => e.needsPassphrase);
  await assert.rejects(unpackFile(text, 'wrong'), e => e.needsPassphrase && /doesn’t unlock/.test(e.message));
  await assert.rejects(unpackFile('{"format":"other"}'), /isn’t one this page can read/);
});

test('decide: the safe action for each case', () => {
  assert.equal(decide({ same: true, first: true }), 'adopt');
  assert.equal(decide({ first: true, localEmpty: true }), 'pull');
  assert.equal(decide({ first: true, localEmpty: false }), 'conflict');
  assert.equal(decide({ localChanged: true, remoteChanged: true }), 'conflict');
  assert.equal(decide({ remoteChanged: true }), 'pull');
  assert.equal(decide({ localChanged: true }), 'push');
  assert.equal(decide({}), 'none');
});

test('first device makes a secret gist; a new empty device (the iPhone app) gets its data', async () => {
  const gh = fakeGitHub();
  const computer = fakeStorage(tools());
  turnOn(computer, { passphrase: 'pw' });
  const r1 = await syncOnce(computer, { fetchFn: gh.fetchFn, device: 'Mac' });
  assert.equal(r1.action, 'pushed');
  assert.equal(gh.gists.size, 1);
  assert.equal([...gh.gists.values()][0].public, false);
  assert.ok(gh.calls.every(c => c.url.startsWith('raw:') || c.cache === 'no-store'));

  const phone = fakeStorage({ 'dt-mode': 'dark' });
  turnOn(phone, { passphrase: 'pw' });
  const r2 = await syncOnce(phone, { fetchFn: gh.fetchFn, device: 'iPhone' });
  assert.equal(r2.action, 'pulled');
  assert.equal(phone.getItem('pantry:v1'), tools()['pantry:v1']);
  assert.equal(loadConfig(phone).lastDevice, 'Mac');
  assert.equal(loadConfig(phone).token, 'tok', 'the token survives the restore');
  assert.equal((await syncOnce(phone, { fetchFn: gh.fetchFn })).action, 'none');
});

test('changes go both ways; nothing is pulled while this page has unsaved-to-sync changes', async () => {
  const gh = fakeGitHub();
  const a = fakeStorage(tools()); turnOn(a);
  const b = fakeStorage(); turnOn(b);
  await syncOnce(a, { fetchFn: gh.fetchFn });
  await syncOnce(b, { fetchFn: gh.fetchFn });

  b.setItem('pantry:v1', JSON.stringify({ items: [] }));
  assert.ok(hasLocalChanges(b));
  assert.equal((await syncOnce(b, { fetchFn: gh.fetchFn })).action, 'pushed');
  assert.ok(!hasLocalChanges(b));

  // Something saved here while the sync was reading the gist: not replaced.
  const sneaky = async (url, opts) => {
    const res = await gh.fetchFn(url, opts);
    if (!opts.method || opts.method === 'GET') a.setItem('pantry:v1', '{"items":[{"name":"typed meanwhile"}]}');
    return res;
  };
  assert.equal((await syncOnce(a, { fetchFn: sneaky })).action, 'conflict');
  assert.equal(a.getItem('pantry:v1'), '{"items":[{"name":"typed meanwhile"}]}');
  assert.equal((await syncOnce(a, { fetchFn: gh.fetchFn, mode: 'pull' })).action, 'pulled');
  assert.equal(a.getItem('pantry:v1'), JSON.stringify({ items: [] }));
});

test('a deleted tool is deleted on the other device too', async () => {
  const gh = fakeGitHub();
  const a = fakeStorage(tools()); turnOn(a);
  const b = fakeStorage(); turnOn(b);
  await syncOnce(a, { fetchFn: gh.fetchFn });
  await syncOnce(b, { fetchFn: gh.fetchFn });
  a.removeItem('vehicle-log:v1');
  await syncOnce(a, { fetchFn: gh.fetchFn });
  await syncOnce(b, { fetchFn: gh.fetchFn });
  assert.equal(b.getItem('vehicle-log:v1'), null);
});

test('both changed: a conflict, then the user picks a side', async () => {
  const gh = fakeGitHub();
  const a = fakeStorage(tools()); turnOn(a);
  const b = fakeStorage(); turnOn(b);
  await syncOnce(a, { fetchFn: gh.fetchFn });
  await syncOnce(b, { fetchFn: gh.fetchFn });
  a.setItem('pantry:v1', '{"items":[{"name":"A"}]}');
  b.setItem('pantry:v1', '{"items":[{"name":"B"}]}');
  await syncOnce(a, { fetchFn: gh.fetchFn });

  const r = await syncOnce(b, { fetchFn: gh.fetchFn });
  assert.equal(r.action, 'conflict');
  assert.ok(loadConfig(b).conflict);
  assert.equal(b.getItem('pantry:v1'), '{"items":[{"name":"B"}]}', 'nothing replaced on a conflict');
  assert.equal(gh.gists.values().next().value.content.includes('"B"'), false, 'nothing pushed on a conflict');

  assert.equal((await syncOnce(b, { fetchFn: gh.fetchFn, mode: 'pull' })).action, 'pulled');
  assert.equal(b.getItem('pantry:v1'), '{"items":[{"name":"A"}]}');
  assert.ok(!loadConfig(b).conflict);
});

test('a device that already has data asks before mixing with the synced copy', async () => {
  const gh = fakeGitHub();
  const a = fakeStorage(tools()); turnOn(a);
  await syncOnce(a, { fetchFn: gh.fetchFn });
  const b = fakeStorage({ 'gift-planner:v1': '{"people":[]}' }); turnOn(b);
  assert.equal((await syncOnce(b, { fetchFn: gh.fetchFn })).action, 'conflict');
  const same = fakeStorage(tools()); turnOn(same);
  assert.equal((await syncOnce(same, { fetchFn: gh.fetchFn })).action, 'adopted');
});

test('the gist is found again on a new device; a deleted gist is made again', async () => {
  const gh = fakeGitHub();
  const a = fakeStorage(tools()); turnOn(a);
  await syncOnce(a, { fetchFn: gh.fetchFn });
  const id = loadConfig(a).gistId;
  assert.equal(await findGist('tok', { fetchFn: gh.fetchFn }), id);
  gh.gists.clear();
  assert.equal((await syncOnce(a, { fetchFn: gh.fetchFn })).action, 'pushed');
  assert.notEqual(loadConfig(a).gistId, id);
});

test('errors are readable and saved; a wrong passphrase never overwrites the gist', async () => {
  const gh = fakeGitHub();
  const a = fakeStorage(tools()); turnOn(a, { passphrase: 'pw' });
  await syncOnce(a, { fetchFn: gh.fetchFn });
  const before = [...gh.gists.values()][0].content;

  const b = fakeStorage(tools()); turnOn(b, { passphrase: 'nope' });
  b.setItem('pantry:v1', '{}');
  await assert.rejects(syncOnce(b, { fetchFn: gh.fetchFn }), e => e.needsPassphrase);
  assert.match(loadConfig(b).error, /passphrase/);
  assert.equal([...gh.gists.values()][0].content, before);

  const bad = fakeStorage(tools()); turnOn(bad, { token: 'expired' });
  await assert.rejects(syncOnce(bad, { fetchFn: gh.fetchFn }), /didn’t accept that token/);
  const offline = fakeStorage(tools()); turnOn(offline);
  await assert.rejects(syncOnce(offline, { fetchFn: async () => { throw new TypeError('fetch failed'); } }), e => e.offline);
  assert.deepEqual(await syncOnce(fakeStorage(), { fetchFn: gh.fetchFn }), { action: 'off', cfg: null });
});

test('a passphrase is required: nothing is ever sent unencrypted', async () => {
  const gh = fakeGitHub();
  const s = fakeStorage(tools()); turnOn(s, { passphrase: '' });
  await assert.rejects(syncOnce(s, { fetchFn: gh.fetchFn }), /needs a passphrase/);
  assert.equal(gh.gists.size, 0);
  turnOn(s);
  await syncOnce(s, { fetchFn: gh.fetchFn });
  const content = [...gh.gists.values()][0].content;
  assert.equal(JSON.parse(content).encrypted, true);
  assert.ok(!content.includes('cx50'));
});

test('turning sync off, or typing a passphrase, while a sync runs is kept', async () => {
  const gh = fakeGitHub();
  const s = fakeStorage(tools()); turnOn(s);
  const offMidway = async (url, opts) => { const r = await gh.fetchFn(url, opts); saveConfig(null, s); return r; };
  await syncOnce(s, { fetchFn: offMidway });
  assert.equal(loadConfig(s), null, 'still off');

  const u = fakeStorage(tools()); turnOn(u);
  await syncOnce(u, { fetchFn: gh.fetchFn });
  const t = fakeStorage(tools()); turnOn(t, { passphrase: 'wrong-one' });
  const typed = async (url, opts) => { const r = await gh.fetchFn(url, opts); saveConfig({ ...loadConfig(t), passphrase: 'new-pass-1' }, t); return r; };
  await syncOnce(t, { fetchFn: typed }).catch(() => {});
  assert.equal(loadConfig(t).passphrase, 'new-pass-1');
  assert.equal(loadConfig(t).error, '', 'the old passphrase’s error is cleared');
});
