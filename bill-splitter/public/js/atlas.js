// Friend Atlas link. Friend Atlas is served from the same site, so in the
// same browser Bill Splitter can read the friend list Friend Atlas keeps in
// localStorage. Read-only: Bill Splitter never writes to it. No DOM here.
export const ATLAS_KEY = 'friend-atlas:friends:v1';

const str = (v, max = 120) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/** Friend Atlas's friends in this browser as [{ id, name }], sorted; [] when there are none. */
export function readAtlas(storage = globalThis.localStorage) {
  let list;
  try { list = JSON.parse(storage?.getItem(ATLAS_KEY) || '[]'); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list
    .filter(f => f && typeof f === 'object' && str(f.id, 80) && str(f.name))
    .map(f => ({ id: str(f.id, 80), name: str(f.name) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
