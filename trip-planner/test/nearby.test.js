import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFriends, friendsNear, nearestFriend, searchCities, parsePlaces, placeSearchUrl, milesLabel, FRIEND_ATLAS_KEY } from '../public/js/nearby.js';

const cities = JSON.parse(readFileSync(new URL('../../friend-atlas/public/data/us-cities.json', import.meta.url)));
const mem = v => ({ getItem: k => (k === FRIEND_ATLAS_KEY ? v : null) });

test('reads Friend Atlas friends from this browser, and copes with nothing there', () => {
  assert.deepEqual(readFriends(mem(null)), []);
  assert.deepEqual(readFriends(mem('not json')), []);
  assert.deepEqual(readFriends(mem('{"a":1}')), []);
  assert.equal(readFriends(mem(JSON.stringify([{ name: 'Sam', lat: 1, lng: 2 }, null, { nope: 1 }]))).length, 1);
});

test('friends near the destination, nearest first; friends without a pin are skipped', () => {
  const denver = { lat: 39.7392, lng: -104.9903 };
  const friends = [
    { name: 'Boulder', lat: 40.015, lng: -105.2705 },
    { name: 'Aurora', lat: 39.7294, lng: -104.8319 },
    { name: 'Chicago', lat: 41.85, lng: -87.65 },
    { name: 'No pin', lat: null, lng: null },
  ];
  const near = friendsNear(friends, denver, 50);
  assert.deepEqual(near.map(x => x.friend.name), ['Aurora', 'Boulder']);
  assert.ok(near[0].miles > 8 && near[0].miles < 10);
  assert.equal(friendsNear(friends, { lat: null, lng: null }, 50).length, 0);
  assert.equal(nearestFriend(friends, { lat: 41.9, lng: -87.6 }).friend.name, 'Chicago');
  assert.equal(milesLabel(0.42), '0.4 mi');
  assert.equal(milesLabel(1234.4), '1,234 mi');
});

test('destination search over Friend Atlas’s US city list', () => {
  const port = searchCities(cities, 'portland');
  assert.ok(port.some(c => c.label === 'Portland, OR') && port.some(c => c.label === 'Portland, ME'));
  assert.equal(searchCities(cities, 'portland, me')[0].label, 'Portland, ME');
  assert.equal(searchCities(cities, 'indianapolis')[0].label, 'Indianapolis, IN');
  assert.ok(Number.isFinite(searchCities(cities, 'denver')[0].lat));
  assert.deepEqual(searchCities(cities, 'x'), []);
});

test('worldwide place search request and its answer', () => {
  assert.match(placeSearchUrl('Lisbon'), /^https:\/\/nominatim\.openstreetmap\.org\/search\?q=Lisbon&/);
  const places = parsePlaces([{ display_name: 'Lisboa, Grande Lisboa, Portugal', lat: '38.72', lon: '-9.14' }, { display_name: '', lat: 'x' }]);
  assert.deepEqual(places, [{ label: 'Lisboa, Portugal', lat: 38.72, lng: -9.14 }]);
  assert.deepEqual(parsePlaces(null), []);
});
