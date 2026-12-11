// Groups friends for the sidebar: by proximity, by state, or by region.
// Pure functions, no DOM: unit-tested in test/grouping.test.js.
import { distanceMiles, hasLocation, centroid } from './geo.js';
import { stateByCode, censusRegionOf } from './us.js';

export const NO_LOCATION_KEY = 'no-location';

/**
 * Names a spot after the most prominent nearby city. Bigger cities win over
 * slightly closer small ones, so a group centred between Dallas and Fort
 * Worth is called "Dallas, TX area" rather than "Irving, TX area".
 */
export function placeLabel(point, cities, { preferNearest = false } = {}) {
  let best = null;
  let bestScore = -Infinity;
  for (const c of cities) {
    const d = distanceMiles(point, c);
    const score = preferNearest ? -d : c.pop / (1 + (d / 12) ** 2);
    if (score > bestScore) {
      bestScore = score;
      best = { city: c, miles: d };
    }
  }
  if (!best) return { label: 'Unnamed area', city: null };
  const name = `${best.city.name}, ${best.city.state}`;
  return { label: best.miles <= 30 ? `${name} area` : `Near ${name}`, city: best.city };
}

/**
 * Proximity groups: repeatedly takes the friend with the most ungrouped
 * neighbours within `radiusMiles` and groups them together. Every member is
 * within `radiusMiles` of the group's anchor friend. O(n^2), fine for
 * thousands of friends.
 */
export function proximityClusters(located, radiusMiles) {
  const n = located.length;
  const neighbors = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (distanceMiles(located[i], located[j]) <= radiusMiles) {
        neighbors[i].push(j);
        neighbors[j].push(i);
      }
    }
  }
  const count = neighbors.map((list) => list.length);
  const taken = new Array(n).fill(false);
  const clusters = [];
  let remaining = n;
  while (remaining > 0) {
    let anchor = -1;
    for (let i = 0; i < n; i++) {
      if (!taken[i] && (anchor === -1 || count[i] > count[anchor])) anchor = i;
    }
    const members = [anchor, ...neighbors[anchor].filter((j) => !taken[j])];
    for (const m of members) {
      taken[m] = true;
      remaining--;
      for (const k of neighbors[m]) count[k]--;
    }
    clusters.push({ anchor: located[anchor], members: members.map((m) => located[m]) });
  }
  return clusters;
}

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
const bySizeThenLabel = (a, b) => b.friends.length - a.friends.length || a.label.localeCompare(b.label);

/**
 * @param friends   array of friend objects ({ name, lat, lng, state, ... })
 * @param options.mode         'proximity' | 'state' | 'region'
 * @param options.radiusMiles  proximity radius
 * @param options.cities       city list used to name proximity groups
 * @param options.stateOf      (friend) => state code; defaults to friend.state
 * @returns [{ key, label, sublabel, friends, center }]
 */
export function groupFriends(friends, options = {}) {
  const {
    mode = 'proximity',
    radiusMiles = 50,
    cities = [],
    stateOf = (f) => f.state || '',
  } = options;

  let groups = [];
  const leftovers = [];

  if (mode === 'proximity') {
    const located = [];
    for (const f of friends) (hasLocation(f) ? located : leftovers).push(f);
    // Sort first so results don't depend on the order friends were added.
    located.sort((a, b) => byName(a, b) || String(a.id).localeCompare(String(b.id)));
    const usedLabels = new Set();
    for (const { members } of proximityClusters(located, radiusMiles)) {
      const center = centroid(members);
      let { label } = placeLabel(center, cities);
      if (usedLabels.has(label)) label = placeLabel(center, cities, { preferNearest: true }).label;
      if (usedLabels.has(label)) {
        let i = 2;
        while (usedLabels.has(`${label} (${i})`)) i++;
        label = `${label} (${i})`;
      }
      usedLabels.add(label);
      groups.push({ key: `near:${label}`, label, sublabel: `within ${radiusMiles} mi`, friends: members.sort(byName), center });
    }
  } else if (mode === 'state' || mode === 'region') {
    const map = new Map();
    for (const f of friends) {
      const code = stateOf(f);
      let key;
      let label;
      if (mode === 'state') {
        const s = stateByCode(code);
        if (!s) { leftovers.push(f); continue; }
        key = `state:${s.code}`;
        label = s.name;
      } else {
        const r = censusRegionOf(code);
        if (!r) {
          if (code === 'PR') { key = 'region:territories'; label = 'Puerto Rico'; } else { leftovers.push(f); continue; }
        } else {
          key = `region:${r.id}`;
          label = r.name;
        }
      }
      if (!map.has(key)) map.set(key, { key, label, sublabel: '', friends: [] });
      map.get(key).friends.push(f);
    }
    groups = [...map.values()];
    for (const g of groups) {
      g.friends.sort(byName);
      const located = g.friends.filter(hasLocation);
      g.center = located.length ? centroid(located) : null;
    }
  } else {
    throw new Error(`Unknown grouping mode: ${mode}`);
  }

  groups.sort(bySizeThenLabel);
  if (leftovers.length) {
    groups.push({
      key: NO_LOCATION_KEY,
      label: mode === 'proximity' ? 'No location yet' : 'Unknown state',
      sublabel: '',
      friends: leftovers.sort(byName),
      center: null,
    });
  }
  return groups;
}

/** Other friends within `radiusMiles` of `friend`, nearest first. */
export function friendsNear(friend, friends, radiusMiles) {
  if (!hasLocation(friend)) return [];
  return friends
    .filter((f) => f.id !== friend.id && hasLocation(f))
    .map((f) => ({ friend: f, miles: distanceMiles(friend, f) }))
    .filter((x) => x.miles <= radiusMiles)
    .sort((a, b) => a.miles - b.miles);
}
