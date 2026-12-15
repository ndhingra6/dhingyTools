import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeParty, applyReply } from '../public/js/store.js';
import { publicParty, cleanPublic, fromPublic, makeReply, readReply, pack, unpack, guestLink, replyLink, readReplyText } from '../public/js/link.js';
import { itemStatus, headcount } from '../public/js/plan.js';

const party = normalizeParty({
  id: 'party1', name: 'BBQ', date: '2026-12-20', time: '17:00', host: 'Nikhil', hostCount: 2, note: 'Bring chairs',
  share: { hostKey: 'k'.repeat(30) },
  items: [{ id: 'buns', name: 'Buns', per: 8, unit: 'packs' }, { id: 'chips', name: 'Chips', qty: 3 }],
  guests: [{ id: 'g1', name: 'Alex', adults: 2, note: 'allergic to nuts', updatedAt: '2026-12-14T00:00:00Z' }, { id: 'g2', name: 'Bo', rsvp: 'no' }],
  claims: [{ itemId: 'chips', guestId: 'g1', qty: 2 }],
});

test('the guest view leaves out private notes and keys, and rebuilds the same sums', () => {
  const pub = publicParty(party, '2026-12-15T00:00:00Z');
  const text = JSON.stringify(pub);
  assert.doesNotMatch(text, /allergic/);
  assert.doesNotMatch(text, /kkkk/);
  const back = fromPublic(JSON.parse(text));
  assert.equal(headcount(back).total, 4);
  assert.deepEqual(itemStatus(back).map(r => [r.item.id, r.need, r.left]), itemStatus(party).map(r => [r.item.id, r.need, r.left]));
});

test('cleanPublic survives junk', () => {
  const c = cleanPublic({ id: '../x', n: 5, it: [['ok', 'Name', 'bad', 'x', 999]], g: 'nope', cl: [[1, 2]] });
  assert.equal(c.id, '');
  assert.equal(c.it[0][2], 'dish');
  assert.equal(c.it[0][4], 100);
  assert.deepEqual(c.g, []);
  assert.deepEqual(c.cl, []);
});

test('links pack and unpack', async () => {
  const link = await guestLink(party, 'https://ndhingra6.github.io/dhingyTools/party-planner/public/');
  assert.match(link, /^https:\/\/ndhingra6\.github\.io\/dhingyTools\/party-planner\/public\/guest\.html#p=1\./);
  const pub = cleanPublic(await unpack(link.split('#p=')[1]));
  assert.equal(pub.n, 'BBQ');
  await assert.rejects(unpack('1.abc'));
  const server = await guestLink({ ...party, share: { serverId: 'abc123' } }, 'https://x.test/pp/');
  assert.equal(server, 'https://x.test/pp/guest.html#s=abc123');
});

test('a reply link goes back to the planner and applies', async () => {
  const reply = makeReply({ partyId: 'party1', guestId: 'g9', name: 'Cy', rsvp: 'yes', adults: 1, kids: 2, claims: [{ itemId: 'buns', qty: 1 }, { itemId: 'chips', qty: 0 }], extras: [{ name: 'Lemonade', kind: 'drink' }] }, '2026-12-15T12:00:00Z');
  const link = await replyLink(reply, 'https://x.test/pp/guest.html#p=whatever');
  assert.match(link, /^https:\/\/x\.test\/pp\/index\.html#reply=/);
  const read = await readReplyText(`Here's my answer! ${link}`);
  assert.equal(read.name, 'Cy');
  assert.deepEqual(read.claims, [{ itemId: 'buns', qty: 1 }]);
  const p = structuredClone(party);
  const res = applyReply(p, read);
  assert.equal(res.isNew, true);
  assert.equal(headcount(p).total, 7);
  assert.ok(p.items.some(i => i.name === 'Lemonade' && i.kind === 'drink'));
  assert.equal(await readReplyText('no link here'), null);
  assert.equal(readReply({ p: 'x' }), null);
});

test('pack falls back to plain text without compression', async () => {
  const CS = globalThis.CompressionStream;
  globalThis.CompressionStream = undefined;
  try {
    const code = await pack({ a: 1 });
    assert.match(code, /^0\./);
    assert.deepEqual(await unpack(code), { a: 1 });
  } finally { globalThis.CompressionStream = CS; }
});
