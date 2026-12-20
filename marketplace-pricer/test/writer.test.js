import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLines, itemLine, chunk, fitTitle, orderTiers, cleanListing, matchListings, toItem, ebayText, writeListings, WriterError, userPrompt, systemPrompt } from '../public/js/writer.js';

const raw = (ref, extra = {}) => ({
  ref, name: `Thing ${ref}`, category: 'electronics', condition: 'likenew',
  ebayTitle: `Thing ${ref} eBay title`, facebookTitle: `Thing ${ref}`, description: 'Works well.',
  quick: 40, market: 55, patient: 70, confidence: 'medium', pricingNote: 'Sold for 50–65.',
  comps: [{ title: 'Same thing', price: 52, sold: true, site: 'eBay', url: 'https://www.ebay.com/itm/1' }], ...extra,
});

test('pasted lines: bullets and blanks dropped, numbered from 1', () => {
  assert.deepEqual(parseLines('- Lamp\n\n2) Kids bike, 16 inch\n• Switch Lite  \n   '), [
    { ref: 1, text: 'Lamp', itemId: null },
    { ref: 2, text: 'Kids bike, 16 inch', itemId: null },
    { ref: 3, text: 'Switch Lite', itemId: null },
  ]);
  assert.equal(parseLines(Array.from({ length: 50 }, (_, i) => `Item ${i}`).join('\n')).length, 30);
  assert.deepEqual(chunk([1, 2, 3, 4, 5, 6, 7], 5), [[1, 2, 3, 4, 5], [6, 7]]);
});

test('a saved item becomes a line with its details', () => {
  assert.equal(itemLine({ name: 'Stand mixer', condition: 'likenew', years: 2, paid: 330, description: 'Red,\nwith bowl.' }), 'Stand mixer, Like new, 2 years old, cost 330 new. Red, with bowl.');
});

test('titles are cut at a word to fit the site', () => {
  const t = fitTitle('Apple iPhone 12 Pro Max 256GB Pacific Blue Unlocked Excellent Condition With Box And Charger Included', 80);
  assert.ok(t.length <= 80);
  assert.ok(!t.endsWith(' '));
  assert.ok('Apple iPhone 12 Pro Max 256GB Pacific Blue Unlocked Excellent Condition With Box'.startsWith(t));
  assert.equal(fitTitle('Short', 80), 'Short');
});

test('price tiers are ordered and rounded', () => {
  assert.deepEqual(orderTiers({ quick: 72, market: 54.3, patient: 41 }), { quick: 40, market: 55, patient: 70 });
  assert.deepEqual(orderTiers({ quick: 12, market: 0, patient: null }), { quick: 12, market: 12, patient: 12 });
  assert.equal(orderTiers({ quick: 0, market: -3, patient: 'x' }), null);
});

test('cleaning drops bad comps and unknown values', () => {
  const l = cleanListing(raw(1, { category: 'spaceships', condition: 'mint', confidence: 'certain', comps: [
    { title: 'ok', price: 10, sold: false, site: 'Mercari', url: 'https://mercari.com/1' },
    { title: 'dupe', price: 10, sold: false, site: 'Mercari', url: 'https://mercari.com/1' },
    { title: 'bad', price: 10, sold: true, site: 'x', url: 'javascript:alert(1)' },
    { title: '', price: 10, sold: true, site: 'x', url: 'https://x.com' },
  ] }));
  assert.equal(l.category, 'other');
  assert.equal(l.condition, 'good');
  assert.equal(l.confidence, 'low');
  assert.deepEqual(l.comps.map(c => c.title), ['ok']);
  assert.equal(cleanListing({ ...raw(1), quick: 0, market: 0, patient: 0 }), null);
});

test('answers are matched to lines; skipped lines come back', () => {
  const lines = parseLines('A\nB\nC');
  lines[1].itemId = 'item-b';
  const { listings, missing } = matchListings(lines, [raw(2), raw(1), raw(2), raw(9)]);
  assert.deepEqual(listings.map(l => [l.ref, l.line, l.itemId]), [[1, 'A', null], [2, 'B', 'item-b']]);
  assert.deepEqual(missing.map(l => l.text), ['C']);
});

test('adding to items uses the chosen tier and the quick price as the lowest', () => {
  const l = cleanListing(raw(1));
  assert.deepEqual(toItem(l, 'patient', 'eBay'), { name: 'Thing 1', category: 'electronics', condition: 'likenew', price: 70, floor: 40, description: 'Works well.', where: 'eBay' });
  assert.equal(toItem(l, 'quick').floor, 40);
  assert.match(ebayText(l, n => `$${n}`), /^Thing 1 eBay title\n\nWorks well\.\n\nCondition: Like new\nPrice: \$55$/);
});

test('prompts carry the lines, sites, area and currency', () => {
  assert.match(userPrompt(parseLines('Lamp\nBike'), { area: 'Austin, TX' }), /near Austin, TX[\s\S]*1\. Lamp\n2\. Bike$/);
  assert.match(systemPrompt({ sites: ['ebay'], currency: 'CAD' }), /resell their used things on eBay\./);
  assert.match(systemPrompt({ sites: ['ebay', 'facebook'], currency: 'CAD' }), /Prices are in CAD/);
});

function fakeClient(replies) {
  const calls = [];
  return {
    calls,
    beta: { messages: { create: async body => { calls.push(structuredClone(body)); const r = replies.shift(); if (r instanceof Error) throw r; return r; } } },
  };
}
const toolReply = listings => ({ stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 200, server_tool_use: { web_search_requests: 3 } }, content: [{ type: 'tool_use', name: 'write_listings', input: { listings } }] });

test('writes in batches of 5, resumes paused turns, adds up usage', async () => {
  const lines = parseLines(Array.from({ length: 7 }, (_, i) => `Item ${i + 1}`).join('\n'));
  const client = fakeClient([
    { stop_reason: 'pause_turn', usage: { input_tokens: 500, output_tokens: 10 }, content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }], container: { id: 'c1' } },
    toolReply([1, 2, 3, 4, 5].map(n => raw(n))),
    toolReply([raw(6)]),
  ]);
  const batches = [];
  const res = await writeListings({ client, lines, onBatch: b => batches.push(b.length) });
  assert.deepEqual(batches, [5, 1]);
  assert.equal(res.listings.length, 6);
  assert.deepEqual(res.missing.map(l => l.text), ['Item 7']);
  assert.deepEqual(res.usage, { input: 2500, output: 410, searches: 6 });
  assert.equal(client.calls.length, 3);
  assert.equal(client.calls[1].container, 'c1');
  assert.equal(client.calls[1].messages.length, 2);
  assert.equal(client.calls[0].model, 'claude-opus-5-5');
  assert.ok(client.calls[0].tools.some(t => t.type === 'web_search_20260318'));
});

test('a text reply gets one nudge; a later failure keeps earlier batches', async () => {
  const lines = parseLines(Array.from({ length: 6 }, (_, i) => `Item ${i + 1}`).join('\n'));
  const client = fakeClient([
    { stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: 'Here you go' }] },
    toolReply([1, 2, 3, 4, 5].map(n => raw(n))),
    new Error('network down'),
  ]);
  const res = await writeListings({ client, lines });
  assert.equal(client.calls[1].messages.at(-1).content, 'Please call write_listings now with a listing for every line.');
  assert.equal(res.listings.length, 5);
  assert.deepEqual(res.missing.map(l => l.text), ['Item 6']);
  assert.equal(res.error, 'network down');
});

test('refusals and empty input give plain errors', async () => {
  await assert.rejects(writeListings({ client: fakeClient([]), lines: [] }), WriterError);
  await assert.rejects(writeListings({ client: fakeClient([]), lines: parseLines('x'), sites: [] }), /Pick eBay/);
  await assert.rejects(writeListings({ client: fakeClient([{ stop_reason: 'refusal', usage: {}, content: [] }]), lines: parseLines('x') }), /declined/);
  await assert.rejects(writeListings({ lines: parseLines('x') }), /API key/);
});
