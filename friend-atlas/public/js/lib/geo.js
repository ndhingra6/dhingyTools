// Small geography helpers with no dependencies.

const EARTH_RADIUS_MILES = 3958.8;
const toRad = (deg) => (deg * Math.PI) / 180;

/** Great-circle distance in miles between two {lat, lng} points. */
export function distanceMiles(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const milesToMeters = (mi) => mi * 1609.344;

export function hasLocation(f) {
  return f != null && Number.isFinite(f.lat) && Number.isFinite(f.lng);
}

export function centroid(points) {
  let lat = 0;
  let lng = 0;
  for (const p of points) {
    lat += p.lat;
    lng += p.lng;
  }
  return { lat: lat / points.length, lng: lng / points.length };
}

// Ray casting on one ring of [lng, lat] pairs.
function inRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(lng, lat, rings) {
  if (!inRing(lng, lat, rings[0])) return false;
  for (let k = 1; k < rings.length; k++) if (inRing(lng, lat, rings[k])) return false; // holes
  return true;
}

/** True if the point lies inside a GeoJSON Polygon or MultiPolygon geometry. */
export function geometryContains(geometry, lat, lng) {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') return inPolygon(lng, lat, geometry.coordinates);
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.some((p) => inPolygon(lng, lat, p));
  return false;
}

/**
 * Builds a point -> state code lookup from the states GeoJSON. Used for
 * friends whose state was not entered (for example, pins placed by hand).
 */
export function makeStateLocator(statesGeoJson) {
  const items = statesGeoJson.features.map((f) => {
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    const visit = (c) => {
      if (typeof c[0] === 'number') {
        minLng = Math.min(minLng, c[0]); maxLng = Math.max(maxLng, c[0]);
        minLat = Math.min(minLat, c[1]); maxLat = Math.max(maxLat, c[1]);
      } else c.forEach(visit);
    };
    visit(f.geometry.coordinates);
    return { code: f.properties.code, geometry: f.geometry, box: [minLat, maxLat, minLng, maxLng] };
  });
  return (lat, lng) => {
    for (const it of items) {
      const [a, b, c, d] = it.box;
      if (lat < a || lat > b || lng < c || lng > d) continue;
      if (geometryContains(it.geometry, lat, lng)) return it.code;
    }
    return '';
  };
}
