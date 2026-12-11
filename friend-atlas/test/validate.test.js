import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateFriend, formatAddress } from '../public/js/lib/validate.js';
import { normalizeStateCode, REGIONS, STATES } from '../public/js/lib/us.js';
import { parseCensus, parseNominatim, nominatimUrl, censusUrl } from '../public/js/lib/geocoding.js';

test('validateFriend requires a name and trims fields', () => {
  assert.equal(validateFriend({}).errors.name, 'Name is required');
  const { value, errors } = validateFriend({ name: '  Jane   Doe ', city: ' Austin ', state: 'texas', zip: '78701', notes: ' Met at\r\nwork ' });
  assert.deepEqual(errors, {});
  assert.equal(value.name, 'Jane Doe');
  assert.equal(value.city, 'Austin');
  assert.equal(value.state, 'TX');
  assert.equal(value.notes, 'Met at\nwork');
  assert.equal(value.lat, null);
});

test('validateFriend rejects bad state, ZIP, coordinates and long text', () => {
  const { errors } = validateFriend({ name: 'A', state: 'Narnia', zip: '123', lat: 200, lng: 0, notes: 'x'.repeat(5001) });
  assert.ok(errors.state && errors.zip && errors.location && errors.notes);
});

test('validateFriend keeps coordinates and location source', () => {
  const { value } = validateFriend({ name: 'A', lat: '32.7767', lng: -96.797, locationSource: 'geocoded' });
  assert.equal(value.lat, 32.7767);
  assert.equal(value.locationSource, 'geocoded');
  assert.equal(validateFriend({ name: 'A', lat: 1, lng: 1, locationSource: 'evil' }).value.locationSource, 'manual');
});

test('validateFriend drops unknown fields', () => {
  const { value } = validateFriend({ name: 'A', userId: 5, id: 'x', __proto__: { admin: true } });
  assert.equal('userId' in value, false);
  assert.equal('id' in value, false);
});

test('formatAddress', () => {
  assert.equal(formatAddress({ street: '1 Main St', city: 'Austin', state: 'TX', zip: '78701' }), '1 Main St, Austin, TX 78701');
  assert.equal(formatAddress({ city: 'Austin', state: 'TX' }), 'Austin, TX');
  assert.equal(formatAddress({}), '');
});

test('US data is consistent', () => {
  assert.equal(normalizeStateCode('ny'), 'NY');
  assert.equal(normalizeStateCode('New York'), 'NY');
  assert.equal(normalizeStateCode('XX'), '');
  const codes = new Set(STATES.map((s) => s.code));
  for (const r of REGIONS) for (const s of r.states) assert.ok(codes.has(s), `${r.name}: ${s}`);
  const census = REGIONS.filter((r) => r.kind === 'Census region').flatMap((r) => r.states);
  assert.equal(census.length, 51); // 50 states + DC, each in exactly one region
  assert.equal(new Set(census).size, 51);
});

test('geocoder response parsing', () => {
  const census = parseCensus({
    result: {
      addressMatches: [{
        coordinates: { x: -97.74, y: 30.27 },
        matchedAddress: '1100 CONGRESS AVE, AUSTIN, TX, 78701',
        addressComponents: { state: 'TX', city: 'AUSTIN', zip: '78701' },
      }],
    },
  });
  assert.deepEqual(census, { lat: 30.27, lng: -97.74, label: '1100 CONGRESS AVE, AUSTIN, TX, 78701', state: 'TX', city: 'Austin', zip: '78701', source: 'census' });
  assert.equal(parseCensus({ result: { addressMatches: [] } }), null);

  const nom = parseNominatim([{ lat: '30.27', lon: '-97.74', display_name: 'Austin, Texas', address: { city: 'Austin', 'ISO3166-2-lvl4': 'US-TX', postcode: '78701' } }]);
  assert.equal(nom.state, 'TX');
  assert.equal(nom.lat, 30.27);
  assert.equal(parseNominatim([]), null);

  const url = new URL(nominatimUrl({ street: '1 Main', city: 'Austin', state: 'TX' }, { includeStreet: false }));
  assert.equal(url.searchParams.get('street'), null);
  assert.equal(url.searchParams.get('countrycodes'), 'us');
  assert.match(censusUrl({ street: '1 Main', city: 'Austin', state: 'TX', zip: '78701' }), /address=1\+Main%2C\+Austin%2C\+TX\+78701/);
});
