import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupFriends, proximityClusters, placeLabel, friendsNear, NO_LOCATION_KEY } from '../public/js/lib/grouping.js';
import { distanceMiles, makeStateLocator } from '../public/js/lib/geo.js';

const cities = JSON.parse(readFileSync(new URL('../public/data/us-cities.json', import.meta.url)));
const statesGeo = JSON.parse(readFileSync(new URL('../public/data/us-states.geojson', import.meta.url)));

const P = {
  dallas: { lat: 32.7767, lng: -96.797 },
  plano: { lat: 33.0198, lng: -96.6989 },
  fortWorth: { lat: 32.7555, lng: -97.3308 },
  austin: { lat: 30.2672, lng: -97.7431 },
  nyc: { lat: 40.7128, lng: -74.006 },
  brooklyn: { lat: 40.6782, lng: -73.9442 },
  hoboken: { lat: 40.7439, lng: -74.0324 },
  sf: { lat: 37.7749, lng: -122.4194 },
  oakland: { lat: 37.8044, lng: -122.2712 },
  billings: { lat: 45.7833, lng: -108.5007 },
};
let n = 0;
const friend = (name, place, extra = {}) => ({ id: String(++n), name, ...P[place], ...extra });

test('distanceMiles matches known distances', () => {
  const d = distanceMiles(P.nyc, { lat: 34.0522, lng: -118.2437 });
  assert.ok(d > 2440 && d < 2455, `NYC-LA was ${d}`);
  assert.equal(distanceMiles(P.dallas, P.dallas), 0);
});

test('proximity grouping puts nearby friends together and names groups after the main city', () => {
  const friends = [
    friend('Ann', 'dallas'), friend('Ben', 'plano'), friend('Cal', 'fortWorth'),
    friend('Dee', 'nyc'), friend('Eve', 'brooklyn'), friend('Fay', 'hoboken'),
    friend('Gus', 'sf'), friend('Hal', 'oakland'),
    friend('Ivy', 'austin'),
    friend('Jo', 'billings'),
    { id: 'x', name: 'Kim', city: 'Somewhere' }, // no coordinates
  ];
  const groups = groupFriends(friends, { mode: 'proximity', radiusMiles: 50, cities });
  const byLabel = Object.fromEntries(groups.map((g) => [g.label, g.friends.map((f) => f.name)]));

  assert.deepEqual(byLabel['Dallas, TX area'], ['Ann', 'Ben', 'Cal']);
  assert.deepEqual(byLabel['New York, NY area'], ['Dee', 'Eve', 'Fay']);
  assert.deepEqual(byLabel['San Francisco, CA area'], ['Gus', 'Hal']);
  assert.deepEqual(byLabel['Austin, TX area'], ['Ivy']);
  assert.deepEqual(byLabel['Billings, MT area'], ['Jo']);
  assert.equal(groups.at(-1).key, NO_LOCATION_KEY);
  assert.deepEqual(groups.at(-1).friends.map((f) => f.name), ['Kim']);
  // Bigger groups first.
  assert.equal(groups[0].friends.length, 3);
});

test('a larger radius merges nearby metros; a small one splits them', () => {
  const friends = [friend('Ann', 'dallas'), friend('Ivy', 'austin')];
  assert.equal(groupFriends(friends, { radiusMiles: 250, cities }).length, 1);
  assert.equal(groupFriends(friends, { radiusMiles: 50, cities }).length, 2);
  const dfw = [friend('Ann', 'dallas'), friend('Cal', 'fortWorth')];
  assert.equal(groupFriends(dfw, { radiusMiles: 10, cities }).length, 2);
});

test('every member of a proximity group is within the radius of its anchor', () => {
  const pts = [];
  for (let i = 0; i < 300; i++) {
    pts.push({ id: String(i), name: `F${i}`, lat: 30 + ((i * 7919) % 1500) / 100, lng: -120 + ((i * 104729) % 4500) / 100 });
  }
  const clusters = proximityClusters(pts, 100);
  assert.equal(clusters.reduce((s, c) => s + c.members.length, 0), pts.length);
  for (const c of clusters) for (const m of c.members) assert.ok(distanceMiles(c.anchor, m) <= 100);
});

test('grouping is independent of input order', () => {
  const a = [friend('Ann', 'dallas'), friend('Ben', 'plano'), friend('Cal', 'fortWorth'), friend('Ivy', 'austin')];
  const labels = (list) => groupFriends(list, { radiusMiles: 25, cities }).map((g) => `${g.label}:${g.friends.map((f) => f.name)}`);
  assert.deepEqual(labels(a), labels([...a].reverse()));
});

test('duplicate group labels are made unique', () => {
  const friends = [friend('Ann', 'dallas'), friend('Ben', 'plano')];
  const groups = groupFriends(friends, { radiusMiles: 5, cities });
  assert.equal(groups.length, 2);
  assert.notEqual(groups[0].label, groups[1].label);
});

test('state and region grouping', () => {
  const friends = [
    friend('Ann', 'dallas', { state: 'TX' }), friend('Ivy', 'austin', { state: 'TX' }),
    friend('Dee', 'nyc', { state: 'NY' }), friend('Fay', 'hoboken', { state: 'NJ' }),
    friend('Gus', 'sf', { state: 'CA' }), { id: 'z', name: 'Zed' },
  ];
  const states = groupFriends(friends, { mode: 'state' });
  assert.deepEqual(states.map((g) => g.label), ['Texas', 'California', 'New Jersey', 'New York', 'Unknown state']);

  const regions = groupFriends(friends, { mode: 'region' });
  assert.deepEqual(regions.map((g) => `${g.label}:${g.friends.length}`), ['Northeast:2', 'South:2', 'West:1', 'Unknown state:1']);
});

test('placeLabel prefers big nearby cities over tiny closer ones', () => {
  const between = { lat: 32.766, lng: -97.064 }; // between Dallas and Fort Worth, near Arlington
  assert.equal(placeLabel(between, cities).city.name, 'Dallas');
  assert.match(placeLabel({ lat: 44.0, lng: -114.0 }, cities).label, /^Near /);
});

test('friendsNear returns neighbours sorted by distance', () => {
  const me = friend('Ann', 'dallas');
  const others = [me, friend('Cal', 'fortWorth'), friend('Ben', 'plano'), friend('Dee', 'nyc')];
  assert.deepEqual(friendsNear(me, others, 50).map((x) => x.friend.name), ['Ben', 'Cal']);
});

test('state locator finds the state for a point', () => {
  const locate = makeStateLocator(statesGeo);
  assert.equal(locate(P.dallas.lat, P.dallas.lng), 'TX');
  assert.equal(locate(P.brooklyn.lat, P.brooklyn.lng), 'NY');
  assert.equal(locate(P.hoboken.lat, P.hoboken.lng), 'NJ');
  assert.equal(locate(21.3069, -157.8583), 'HI');
  assert.equal(locate(61.2181, -149.9003), 'AK');
  assert.equal(locate(38.8977, -77.0365), 'DC');
  assert.equal(locate(48.8566, 2.3522), ''); // Paris
});
