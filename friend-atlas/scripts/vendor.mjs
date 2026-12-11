// Copies the browser libraries from node_modules into public/vendor so the
// public/ folder is a complete, self-contained static site.
//
//   npm install && npm run vendor
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nm = (...p) => path.join(root, 'node_modules', ...p);
const vendor = (...p) => path.join(root, 'public', 'vendor', ...p);

rmSync(vendor(), { recursive: true, force: true });
mkdirSync(vendor('leaflet'), { recursive: true });
mkdirSync(vendor('leaflet.markercluster'), { recursive: true });

for (const f of ['leaflet.js', 'leaflet.css']) cpSync(nm('leaflet', 'dist', f), vendor('leaflet', f));
cpSync(nm('leaflet', 'dist', 'images'), vendor('leaflet', 'images'), { recursive: true });
cpSync(nm('leaflet', 'LICENSE'), vendor('leaflet', 'LICENSE'));

for (const f of ['leaflet.markercluster.js', 'MarkerCluster.css']) {
  cpSync(nm('leaflet.markercluster', 'dist', f), vendor('leaflet.markercluster', f));
}
cpSync(nm('leaflet.markercluster', 'MIT-LICENCE.txt'), vendor('leaflet.markercluster', 'LICENSE'));

console.log('Copied Leaflet and Leaflet.markercluster into public/vendor/');
