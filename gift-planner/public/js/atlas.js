// Friend Atlas link. Friend Atlas and Gift Planner are served from the same
// site, so in the same browser Gift Planner can read the Friend Atlas list
// that Friend Atlas keeps in localStorage (its "local mode"). Read-only:
// Gift Planner never writes to it. A linked person keeps a copy of the
// address, refreshed whenever Friend Atlas can be read, so it still shows
// where Friend Atlas can't be (an installed iPhone app, another device
// after restoring a backup). No DOM here, so it is unit-tested.

export const ATLAS_KEY = 'friend-atlas:friends:v1';

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/** Friend Atlas's friends in this browser, cleaned; [] when there are none. */
export function readAtlas(storage = globalThis.localStorage) {
  let list;
  try { list = JSON.parse(storage?.getItem(ATLAS_KEY) || '[]'); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list
    .filter(f => f && typeof f === 'object' && str(f.id, 80) && str(f.name, 120))
    .map(f => ({
      id: str(f.id, 80), name: str(f.name, 120), occupation: str(f.occupation, 120), phone: str(f.phone, 40),
      street: str(f.street), city: str(f.city, 100), state: str(f.state, 2).toUpperCase(), zip: str(f.zip, 10),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** "12 Elm St\nDallas, TX 75201", or '' when there is no address. */
export function formatAddress(f, { multiline = true } = {}) {
  if (!f) return '';
  const line2 = [f.city, [f.state, f.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return [f.street, line2].filter(Boolean).join(multiline ? '\n' : ', ');
}

/** Just the address fields, or null when there are none. */
export function addressOf(f) {
  if (!f) return null;
  const a = { street: str(f.street), city: str(f.city, 100), state: str(f.state, 2).toUpperCase(), zip: str(f.zip, 10) };
  return Object.values(a).some(Boolean) ? a : null;
}

/** "Dallas, TX" for a short label. */
export const shortPlace = f => (f ? [f.city, f.state].filter(Boolean).join(', ') : '');

const key = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/**
 * How each friend relates to your Gift Planner people:
 *   { friend, linked: person|null, sameName: person|null }
 * linked: already imported (person.atlasId === friend.id).
 * sameName: an unlinked person with the same name, who would be linked
 * rather than added twice.
 */
export function matchAtlas(people, friends) {
  const byId = new Map(people.filter(p => p.atlasId).map(p => [p.atlasId, p]));
  const used = new Set();
  return friends.map(friend => {
    const linked = byId.get(friend.id) || null;
    let sameName = null;
    if (!linked) {
      sameName = people.find(p => !p.atlasId && !used.has(p.id) && key(p.name) === key(friend.name)) || null;
      if (sameName) used.add(sameName.id);
    }
    return { friend, linked, sameName };
  });
}

/**
 * Where to post a person's gifts: their Friend Atlas friend when it can be
 * read, else the copy saved with the person. null when neither exists.
 */
export function friendFor(person, friends) {
  if (!person?.atlasId) return null;
  const live = friends.find(f => f.id === person.atlasId);
  if (live) return live;
  return person.address ? { id: person.atlasId, name: person.name, ...person.address } : null;
}
