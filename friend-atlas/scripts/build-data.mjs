// Regenerates public/data/us-states.geojson, us-regions.geojson and us-cities.json.
//
//   npm install          (installs the devDependencies used here)
//   npm run build:data
//
// Sources:
//   - State boundaries: us-atlas (US Census Bureau cartographic boundary files, 1:10m)
//   - Cities: all-the-cities (GeoNames, CC BY 4.0)
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { STATES, REGIONS } from '../public/js/lib/us.js';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'data');
mkdirSync(outDir, { recursive: true });

// ---------- States ----------
const topology = require('us-atlas/states-10m.json');
const { feature, neighbors } = require('topojson-client');
const byFips = new Map(STATES.map((s) => [s.fips, s]));

const round = (n) => Math.round(n * 1e4) / 1e4; // ~11 m precision

function mapCoords(coords, fn) {
  return typeof coords[0] === 'number' ? fn(coords) : coords.map((c) => mapCoords(c, fn));
}

// Give each state one of a few soft tints so that no two neighbours share
// one (greedy colouring, most-connected states first). The map uses these
// for its default shading.
const TINTS = 5;
const geoms = topology.objects.states.geometries;
const adjacency = neighbors(geoms);
const tintOf = new Map();
for (const i of geoms.map((_, i) => i).sort((a, b) => adjacency[b].length - adjacency[a].length)) {
  const used = new Set(adjacency[i].map((j) => tintOf.get(geoms[j].id)));
  let t = 0;
  while (used.has(t)) t++;
  if (t >= TINTS) throw new Error('Not enough tints');
  tintOf.set(geoms[i].id, t);
}

const states = feature(topology, topology.objects.states);
const features = [];
for (const f of states.features) {
  const s = byFips.get(f.id);
  if (!s) continue; // drops small territories (GU, AS, MP, VI)
  if (s.name !== f.properties.name) throw new Error(`FIPS mismatch: ${f.id} ${f.properties.name}`);
  const geometry = {
    type: f.geometry.type,
    coordinates: mapCoords(f.geometry.coordinates, ([lng, lat]) => [
      // Alaska's western Aleutians sit past the antimeridian; keep them next to the rest of the state.
      round(s.code === 'AK' && lng > 0 ? lng - 360 : lng),
      round(lat),
    ]),
  };
  features.push({ type: 'Feature', id: s.code, properties: { code: s.code, name: s.name, tint: tintOf.get(f.id) }, geometry });
}
features.sort((a, b) => a.id.localeCompare(b.id));
if (features.length !== STATES.length) throw new Error(`Expected ${STATES.length} states, got ${features.length}`);
writeFileSync(
  path.join(outDir, 'us-states.geojson'),
  JSON.stringify({ type: 'FeatureCollection', features }),
);

// ---------- Census regions and divisions (dissolved outlines) ----------
// topojson's merge() unions states along their shared borders, giving one
// outline per region for the "shade regions" map layer.
const { merge } = require('topojson-client');
const fipsOf = new Map(STATES.map((s) => [s.code, s.fips]));
const regionFeatures = [];
for (const r of REGIONS.filter((x) => x.kind === 'Census region' || x.kind === 'Census division')) {
  const fips = new Set(r.states.map((c) => fipsOf.get(c)));
  const geoms = topology.objects.states.geometries.filter((g) => fips.has(g.id));
  const merged = merge(topology, geoms);
  regionFeatures.push({
    type: 'Feature',
    id: r.id,
    properties: { id: r.id, name: r.name, level: r.kind === 'Census region' ? 'region' : 'division' },
    geometry: {
      type: merged.type,
      coordinates: mapCoords(merged.coordinates, ([lng, lat]) => [round(lng > 0 ? lng - 360 : lng), round(lat)]),
    },
  });
}
writeFileSync(
  path.join(outDir, 'us-regions.geojson'),
  JSON.stringify({ type: 'FeatureCollection', features: regionFeatures }),
);

// ---------- Cities ----------
const MIN_POP = 50000;
const NYC = [40.71427, -74.00597];
// GeoNames lists neighborhoods, boroughs and a few bad population figures as
// separate places. These are excluded so the map shows real cities only.
const EXCLUDE = new Set([
  'AZ|Maryvale', 'AZ|Deer Valley', 'AZ|Tempe Junction', 'AZ|Alhambra', 'AZ|Ahwatukee Foothills',
  'TN|East Chattanooga', 'KY|Ironville', 'KY|Meads', 'KY|Lexington-Fayette',
  'MO|East Independence', 'IL|North Peoria', 'NY|West Albany', 'VA|East Hampton',
  'VA|Portsmouth Heights', 'VA|South Suffolk', 'VA|West Lynchburg', 'MA|Framingham Center',
  'MA|North Chicopee', 'MA|South Peabody', 'NJ|South Vineland', 'CT|City of Milford (balance)',
  'CT|North Stamford', 'CT|East Norwalk', 'MS|West Gulfport', 'LA|Metairie Terrace',
  'FL|East Pensacola Heights', 'WI|North La Crosse', 'MN|West Coon Rapids', 'MN|Minnetonka Mills',
  'FL|Allapattah', 'FL|Flagami', 'FL|Tamiami', 'FL|Fountainebleau', 'FL|Carol City',
]);

const R = 3958.8;
const rad = (d) => (d * Math.PI) / 180;
function miles(lat1, lng1, lat2, lng2) {
  const h = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const all = require('all-the-cities')
  .filter((c) => (c.country === 'US' || c.country === 'PR') && c.featureCode !== 'PPLX')
  .map((c) => ({
    name: c.name === 'Washington, D.C.' ? 'Washington' : c.name,
    state: c.country === 'PR' ? 'PR' : c.adminCode,
    lat: round(c.loc.coordinates[1]),
    lng: round(c.loc.coordinates[0]),
    pop: c.population,
  }))
  .filter((c) => STATES.some((s) => s.code === c.state))
  .filter((c) => !EXCLUDE.has(`${c.state}|${c.name}`))
  // New York City's boroughs and neighborhoods are listed separately in GeoNames.
  .filter((c) => !(c.state === 'NY' && c.name !== 'New York City'
    && miles(c.lat, c.lng, NYC[0], NYC[1]) < 14 && c.name !== 'Mount Vernon'))
  .sort((a, b) => b.pop - a.pop);

const cities = all.filter((c) => c.pop >= MIN_POP);
// Make sure every state has at least its largest city (e.g. Burlington, VT).
for (const s of STATES) {
  if (!cities.some((c) => c.state === s.code)) {
    const largest = all.find((c) => c.state === s.code);
    if (largest) cities.push(largest);
  }
}
cities.sort((a, b) => b.pop - a.pop);
const out = cities.map((c) => ({ ...c, name: c.name === 'New York City' ? 'New York' : c.name }));
writeFileSync(path.join(outDir, 'us-cities.json'), JSON.stringify(out));

console.log(`Wrote ${features.length} states and ${out.length} cities to ${path.relative(root, outDir)}/`);
