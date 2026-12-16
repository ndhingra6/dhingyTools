// Mods and parts: what's been added to or changed on a vehicle (lights,
// tint, 3D-printed parts…), with what each cost and when. Another tool can
// start a new one with its details in the link (the 3DP Cost Calculator's
// "Add to a car" button):
//   vehicle-log/public/#/add-mod?name=Cup%20holder&kind=printed&cost=2.4
// and the Add a mod dialog opens with them filled in; nothing is saved until
// you press Add. No DOM here, so it is unit-tested.

export const MOD_KINDS = { part: 'Part', lights: 'Lights', tint: 'Tint', printed: '3D printed', accessory: 'Accessory', other: 'Other' };

const FIELDS = ['name', 'kind', 'cost', 'currency', 'where', 'note'];

/** The link that opens Vehicle Log (at `base`) with a new mod's details filled in. */
export function modLink(base, item) {
  const q = new URLSearchParams();
  for (const k of FIELDS) {
    const v = item?.[k];
    if (v == null || v === '') continue;
    q.set(k, typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v));
  }
  return `${base}#/add-mod?${q}`;
}

/** Reads a "#/add-mod?..." link: the details for a new mod, or null if it isn't one. */
export function readModPrefill(hash) {
  const m = /^#\/add-mod\?(.*)$/.exec(hash || '');
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const cost = Number(q.get('cost'));
  const out = {
    name: (q.get('name') || '').trim().slice(0, 80),
    kind: MOD_KINDS[q.get('kind')] ? q.get('kind') : 'part',
    cost: q.get('cost') && Number.isFinite(cost) && cost >= 0 && cost < 1e9 ? Math.round(cost * 100) / 100 : null,
    // The currency the cost is in, so a mismatch with Vehicle Log's can be flagged.
    currency: /^[A-Z]{3}$/.test(q.get('currency') || '') ? q.get('currency') : '',
    where: (q.get('where') || '').trim().slice(0, 60),
    note: (q.get('note') || '').trim().slice(0, 300),
  };
  return out.name ? out : null;
}

/** A vehicle's mods, newest first, with the total spent and the count of each kind. */
export function modSummary(mods) {
  const list = [...(mods || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const total = Math.round(list.reduce((t, m) => t + (m.cost || 0), 0) * 100) / 100;
  const kinds = {};
  for (const m of list) kinds[m.kind] = (kinds[m.kind] || 0) + 1;
  return { list, total, kinds };
}

/** An existing mod that looks like the same one (same name, kind and cost), so a link pressed twice doesn't add it twice. */
export function findDuplicate(mods, item) {
  const name = (item?.name || '').trim().toLowerCase();
  if (!name) return null;
  const cost = item.cost || 0;
  return (mods || []).find(m => m.name.trim().toLowerCase() === name && m.kind === (item.kind || 'part') && Math.abs((m.cost || 0) - cost) < 0.005) || null;
}
