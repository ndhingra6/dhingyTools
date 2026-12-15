// Secret Santa draw. Pure, with an injectable random source, so it is
// unit-tested. Everyone gives one gift and gets one gift; nobody draws
// themselves, a couple never draws each other, and (optionally) nobody
// gets the person they had last time.

const pairKey = (a, b) => `${a}>${b}`;

/** Fisher–Yates shuffle with a given random source. */
function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Who may draw whom. couples: [[idA, idB]] (both directions blocked).
 * avoid: [[giver, receiver]] pairs to skip, e.g. last year's draw.
 */
export function allowedPairs(ids, { couples = [], avoid = [] } = {}) {
  const blocked = new Set();
  for (const [a, b] of couples) { blocked.add(pairKey(a, b)); blocked.add(pairKey(b, a)); }
  for (const [a, b] of avoid) blocked.add(pairKey(a, b));
  const allowed = new Map();
  for (const g of ids) allowed.set(g, ids.filter(r => r !== g && !blocked.has(pairKey(g, r))));
  return allowed;
}

/**
 * Draws names. Returns { ok: true, pairs: { giverId: receiverId } } or
 * { ok: false, reason } when the rules leave no way to do it.
 * Tries the most constrained giver first, with backtracking, so a draw is
 * found whenever one exists.
 */
export function drawNames(ids, rules = {}, rng = Math.random) {
  const list = [...new Set(ids)];
  if (list.length < 3) return { ok: false, reason: 'Add at least three people to draw names.' };
  const allowed = allowedPairs(list, rules);
  const stuck = list.find(id => !allowed.get(id).length);
  if (stuck) return { ok: false, reason: 'stuck', who: stuck };
  const order = shuffle(list, rng).sort((a, b) => allowed.get(a).length - allowed.get(b).length);
  const pairs = {};
  const taken = new Set();
  let steps = 0;
  const place = i => {
    if (i === order.length) return true;
    if (++steps > 200000) return false;
    const giver = order[i];
    for (const r of shuffle(allowed.get(giver), rng)) {
      if (taken.has(r)) continue;
      pairs[giver] = r; taken.add(r);
      if (place(i + 1)) return true;
      taken.delete(r); delete pairs[giver];
    }
    return false;
  };
  return place(0) ? { ok: true, pairs } : { ok: false, reason: 'rules' };
}

/** Checks a finished draw against the rules (used by the tests and before saving). */
export function checkDraw(ids, pairs, rules = {}) {
  const allowed = allowedPairs(ids, rules);
  const receivers = new Set(Object.values(pairs));
  return ids.length === Object.keys(pairs).length && receivers.size === ids.length
    && ids.every(g => allowed.get(g).includes(pairs[g]));
}

/**
 * Last time's pairs, as [[giverId, receiverId]] in this exchange's ids,
 * matching people by name (so a new exchange with the same family works).
 */
export function previousPairs(current, previous) {
  if (!previous?.draw) return [];
  const nameOf = new Map(previous.participants.map(p => [p.id, p.name.trim().toLowerCase()]));
  const idOf = new Map(current.participants.map(p => [p.name.trim().toLowerCase(), p.id]));
  const out = [];
  for (const [g, r] of Object.entries(previous.draw)) {
    const a = idOf.get(nameOf.get(g)), b = idOf.get(nameOf.get(r));
    if (a && b) out.push([a, b]);
  }
  return out;
}
