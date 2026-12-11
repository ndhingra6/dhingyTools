// Regenerates public/data/us-timezones.geojson from timezone-boundary-builder
// (https://github.com/evansiroky/timezone-boundary-builder, data © OpenStreetMap
// contributors, ODbL). Only needed if time zone boundaries change.
//
//   1. Download timezones.geojson.zip from the project's latest release and unzip it
//      (it contains combined.json, ~170 MB).
//   2. npm install          (installs mapshaper, a dev dependency)
//   3. node scripts/build-timezones.mjs path/to/combined.json
//
// Output: one dissolved polygon per US time zone group, plus the boundary
// lines between neighbouring zones (tagged with the two zones they separate
// and a point where the map shows the time difference).
import { writeFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mapshaper from 'mapshaper';
import { ZONE_OF_TZID, BOUNDARY_PAIRS } from '../public/js/lib/timezones.js';

const input = process.argv[2];
if (!input) {
  console.error('Usage: node scripts/build-timezones.mjs path/to/combined.json');
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'data', 'us-timezones.geojson');
const work = mkdtempSync(path.join(tmpdir(), 'tz-'));

const ids = Object.keys(ZONE_OF_TZID).join(',');
const lookup = JSON.stringify(ZONE_OF_TZID).replace(/"/g, "'");
const cmds = [
  `-i "${input}" name=zones`,
  `-filter "'${ids}'.split(',').indexOf(tzid) > -1"`,
  `-each "zone = (${lookup})[tzid]"`,
  '-dissolve zone',
  '-simplify 4% keep-shapes',
  '-filter-slivers min-area=20km2',
];
const lineLayers = [];
for (const [a, b] of BOUNDARY_PAIRS) {
  const name = `${a}_${b}`;
  lineLayers.push(name);
  cmds.push(`-innerlines target=zones where="(A.zone=='${a}' && B.zone=='${b}') || (A.zone=='${b}' && B.zone=='${a}')" + name=${name}`);
  cmds.push(`-each target=${name} "a='${a}', b='${b}'"`);
}
cmds.push(`-merge-layers target=${lineLayers.join(',')} name=lines force`);
cmds.push(`-o target=zones,lines combine-layers format=geojson precision=0.0001 "${path.join(work, 'tz.json')}"`);

await mapshaper.runCommands(cmds.join(' '));
const data = JSON.parse(readFileSync(path.join(work, 'tz.json'), 'utf8'));
rmSync(work, { recursive: true, force: true });

// Keep the far-western Aleutians next to the rest of Alaska (as in us-states).
const shift = (c) => (typeof c[0] === 'number' ? [c[0] > 0 ? c[0] - 360 : c[0], c[1]] : c.map(shift));
const features = [];
for (const f of data.features) {
  if (!f.geometry) continue;
  f.geometry.coordinates = shift(f.geometry.coordinates);
  if (f.properties.zone) {
    features.push({ type: 'Feature', properties: { kind: 'zone', zone: f.properties.zone }, geometry: f.geometry });
  } else {
    features.push({ type: 'Feature', properties: { kind: 'boundary', a: f.properties.a, b: f.properties.b }, geometry: f.geometry });
  }
}
writeFileSync(out, JSON.stringify({ type: 'FeatureCollection', features }));
console.log(`Wrote ${features.length} features to ${path.relative(root, out)}`);
