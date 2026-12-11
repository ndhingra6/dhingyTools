// Server-side geocoding: tries the U.S. Census geocoder for street addresses,
// then Nominatim (with a city-level fallback). Results are cached in SQLite
// and Nominatim calls are spaced at least ~1 second apart, per its policy.
import {
  addressKey, hasAnyAddress, censusUrl, parseCensus, nominatimUrl, parseNominatim,
} from '../public/js/lib/geocoding.js';

export class GeocodeUnavailableError extends Error {}

export function createGeocoder({
  fetch = globalThis.fetch,
  cache = null,                // { get(key), put(key, value) }
  userAgent = 'FriendAtlas/1.0 (self-hosted)',
  contactEmail = '',
  nominatimBase,
  useCensus = true,
  minIntervalMs = 1100,
  timeoutMs = 8000,
} = {}) {
  let nominatimQueue = Promise.resolve();
  let lastNominatimAt = 0;

  async function getJson(url) {
    const res = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
    return res.json();
  }

  // Serialises Nominatim requests so they are never closer than minIntervalMs.
  function throttledNominatim(url) {
    const run = nominatimQueue.then(async () => {
      const wait = lastNominatimAt + minIntervalMs - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      try {
        return await getJson(url);
      } finally {
        lastNominatimAt = Date.now();
      }
    });
    nominatimQueue = run.catch(() => {});
    return run;
  }

  async function lookup(address) {
    let failures = 0;
    let attempts = 0;
    const attempt = async (fn) => {
      attempts++;
      try {
        return await fn();
      } catch (err) {
        failures++;
        console.warn(`[geocode] ${err.message}`);
        return null;
      }
    };

    if (useCensus && address.street) {
      const hit = await attempt(async () => parseCensus(await getJson(censusUrl(address))));
      if (hit) return hit;
    }
    const opts = { base: nominatimBase, email: contactEmail };
    let hit = await attempt(async () => parseNominatim(await throttledNominatim(nominatimUrl(address, opts))));
    if (hit) return hit;
    if (address.street && (address.city || address.zip)) {
      // Street not found: fall back to the city / ZIP so the friend still gets a pin.
      hit = await attempt(async () => parseNominatim(
        await throttledNominatim(nominatimUrl(address, { ...opts, includeStreet: false })),
      ));
      if (hit) return { ...hit, approximate: true };
    }
    if (failures === attempts) throw new GeocodeUnavailableError('Geocoding service unavailable');
    return null;
  }

  return {
    async geocode(address) {
      if (!hasAnyAddress(address)) return null;
      const key = addressKey(address);
      const cached = cache?.get(key);
      if (cached !== undefined) return cached;
      const result = await lookup(address);
      if (result) cache?.put(key, result); // misses are not cached, so typos can be retried
      return result;
    },
  };
}
