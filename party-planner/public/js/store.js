// Parties, saved in this browser's localStorage. normalize* clean every save,
// every restored file and every guest reply, so a hand-edited link can't
// break anything. No DOM here, so it is unit-tested with an in-memory storage.

export const STORAGE_KEY = 'party-planner:v1';

/** What an item is. Dishes and drinks are food guests can bring; supplies are everything else. */
export const KINDS = {
  dish: { label: 'Food', plural: 'Food', emoji: '🍲' },
  drink: { label: 'Drink', plural: 'Drinks', emoji: '🥤' },
  supply: { label: 'Supplies', plural: 'Supplies', emoji: '🧻' },
};
export const RSVP = { yes: 'Coming', maybe: 'Maybe', no: 'Can’t come' };

export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export const str = (v, max = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const text = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
/** A whole number between min and max; `fallback` when it isn't one. */
export function int(v, min, max, fallback) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}
const id = v => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v) ? v : '');
const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isTime = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const stamp = v => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : '');

export const LIMITS = { items: 150, guests: 300, claims: 1000, parties: 200 };

/**
 * One thing to bring or buy. `qty` is how many are needed; when `per` is set
 * the number follows the headcount instead (one for every `per` people).
 * `unit` is what's counted ("bags", "packs"). `hostBrings`: you'll get it yourself.
 * `addedBy`: the guest who added it from their reply (they bring it).
 */
export function normalizeItem(raw) {
  const per = int(raw?.per, 1, 100, null);
  return {
    id: id(raw?.id) || uid(),
    name: str(raw?.name, 80) || 'Something',
    kind: KINDS[raw?.kind] ? raw.kind : 'dish',
    qty: int(raw?.qty, 1, 999, 1),
    per,
    unit: str(raw?.unit, 20),
    note: str(raw?.note, 200),
    hostBrings: !!raw?.hostBrings,
    addedBy: id(raw?.addedBy),
  };
}

/** A guest and their RSVP. `source`: added by hand, from a reply link, or from the server. */
export function normalizeGuest(raw) {
  return {
    id: id(raw?.id) || uid(),
    name: str(raw?.name, 60) || 'Guest',
    rsvp: RSVP[raw?.rsvp] ? raw.rsvp : 'yes',
    adults: int(raw?.adults, 0, 50, 1),
    kids: int(raw?.kids, 0, 50, 0),
    note: text(raw?.note, 300),
    source: ['host', 'link', 'server'].includes(raw?.source) ? raw.source : 'host',
    updatedAt: stamp(raw?.updatedAt) || new Date().toISOString(),
  };
}

export function normalizeClaim(raw) {
  return { itemId: id(raw?.itemId), guestId: id(raw?.guestId), qty: int(raw?.qty, 1, 999, 1) };
}

/** Where the guest link points: `server` is the party's id on the optional server. */
function normalizeShare(raw) {
  return {
    serverId: id(raw?.serverId),
    hostKey: typeof raw?.hostKey === 'string' && /^[A-Za-z0-9_-]{16,100}$/.test(raw.hostKey) ? raw.hostKey : '',
    syncedAt: stamp(raw?.syncedAt),
  };
}

export function normalizeParty(raw) {
  const items = [];
  const seenItems = new Set();
  for (const x of (Array.isArray(raw?.items) ? raw.items : []).slice(0, LIMITS.items)) {
    const it = normalizeItem(x);
    if (!seenItems.has(it.id)) { seenItems.add(it.id); items.push(it); }
  }
  const guests = [];
  const seenGuests = new Set();
  for (const x of (Array.isArray(raw?.guests) ? raw.guests : []).slice(0, LIMITS.guests)) {
    const g = normalizeGuest(x);
    if (!seenGuests.has(g.id)) { seenGuests.add(g.id); guests.push(g); }
  }
  // One claim per guest and item; claims on deleted items or guests are dropped.
  const claims = new Map();
  for (const x of (Array.isArray(raw?.claims) ? raw.claims : []).slice(0, LIMITS.claims)) {
    const c = normalizeClaim(x);
    if (seenItems.has(c.itemId) && seenGuests.has(c.guestId)) claims.set(`${c.itemId}|${c.guestId}`, c);
  }
  return {
    id: id(raw?.id) || uid(),
    name: str(raw?.name, 80) || 'Party',
    date: isISO(raw?.date) ? raw.date : '',
    time: isTime(raw?.time) ? raw.time : '',
    place: str(raw?.place, 120),
    note: text(raw?.note, 600),
    host: str(raw?.host, 60),
    hostCount: int(raw?.hostCount, 0, 50, 1),
    toShopping: raw?.toShopping !== false,
    items,
    guests,
    claims: [...claims.values()],
    share: normalizeShare(raw?.share),
    createdAt: stamp(raw?.createdAt) || new Date().toISOString(),
  };
}

export function emptyState() {
  return { version: 1, parties: [] };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const seen = new Set();
  const parties = (Array.isArray(raw.parties) ? raw.parties : []).slice(0, LIMITS.parties)
    .map(normalizeParty).filter(p => !seen.has(p.id) && seen.add(p.id));
  return { version: 1, parties };
}

/**
 * A guest's reply (from a reply link or the server) merged into a party: the
 * guest is added or updated, their claims replace their old ones, and things
 * they offered that weren't on the list are added as items they bring.
 * An older reply never overwrites a newer one. Returns what changed, or null.
 */
export function applyReply(party, reply) {
  if (!reply || reply.partyId !== party.id || !id(reply.guestId)) return null;
  const prev = party.guests.find(g => g.id === reply.guestId);
  const at = stamp(reply.at) || new Date().toISOString();
  if (prev && prev.updatedAt > at) return { guest: prev, stale: true, added: 0 };
  const guest = normalizeGuest({ id: reply.guestId, name: reply.name, rsvp: reply.rsvp, adults: reply.adults, kids: reply.kids, note: reply.note, source: reply.source || 'link', updatedAt: at });
  if (prev) party.guests[party.guests.indexOf(prev)] = guest;
  else if (party.guests.length < LIMITS.guests) party.guests.push(guest);
  else return null;

  party.claims = party.claims.filter(c => c.guestId !== guest.id);
  const known = new Set(party.items.map(i => i.id));
  for (const c of Array.isArray(reply.claims) ? reply.claims : []) {
    const claim = normalizeClaim({ ...c, guestId: guest.id });
    if (known.has(claim.itemId) && guest.rsvp !== 'no') party.claims.push(claim);
  }
  let added = 0;
  // Extras: items this guest added themselves. Their ids are fixed per guest and
  // name, so sending the same reply twice doesn't add them twice.
  const extras = (Array.isArray(reply.extras) ? reply.extras : []).slice(0, 10).map(x => ({ name: str(x?.name, 80), kind: KINDS[x?.kind] ? x.kind : 'dish' })).filter(x => x.name);
  const keep = new Set();
  for (const x of extras) {
    const itemId = `x-${guest.id.slice(0, 40)}-${slug(x.name)}`.slice(0, 80);
    keep.add(itemId);
    if (!known.has(itemId)) {
      if (party.items.length >= LIMITS.items) continue;
      party.items.push(normalizeItem({ id: itemId, name: x.name, kind: x.kind, qty: 1, addedBy: guest.id }));
      known.add(itemId);
      added++;
    }
    if (guest.rsvp !== 'no') party.claims.push(normalizeClaim({ itemId, guestId: guest.id, qty: 1 }));
  }
  // Extras this guest took back are removed (they were only ever theirs).
  party.items = party.items.filter(i => i.addedBy !== guest.id || keep.has(i.id));
  return { guest, stale: false, added, isNew: !prev };
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'item';

export function createStore(storage = globalThis.localStorage) {
  let state = emptyState();
  let saveError = null;
  try {
    const t = storage?.getItem(STORAGE_KEY);
    if (t) state = normalizeState(JSON.parse(t));
  } catch { /* unreadable: start fresh, keep the old text untouched */ }
  const listeners = new Set();

  function save() {
    try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); saveError = null; } catch (e) { saveError = e; }
  }
  function commit(fn) {
    const result = fn(state);
    save();
    listeners.forEach(l => l(state));
    return result;
  }
  const find = pid => state.parties.find(p => p.id === pid) || null;
  /** Changes one party; the result is cleaned again before it's saved. */
  function edit(pid, fn) {
    return commit(s => {
      const p = s.parties.find(x => x.id === pid);
      if (!p) return null;
      const result = fn(p);
      s.parties[s.parties.indexOf(p)] = normalizeParty(p);
      return result;
    });
  }

  return {
    get state() { return state; },
    get saveError() { return saveError; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    party: find,
    /** Re-reads storage (another tab saved). */
    reload() {
      try {
        const t = storage?.getItem(STORAGE_KEY);
        state = t ? normalizeState(JSON.parse(t)) : emptyState();
        listeners.forEach(l => l(state));
      } catch { /* keep what we have */ }
    },

    addParty(data) {
      return commit(s => {
        const p = normalizeParty({ ...data, id: uid(), share: null, createdAt: new Date().toISOString() });
        s.parties.unshift(p);
        return p;
      });
    },
    updateParty(pid, patch) {
      return edit(pid, p => { Object.assign(p, patch, { id: p.id, items: p.items, guests: p.guests, claims: p.claims, share: p.share }); return p; });
    },
    removeParty(pid) {
      return commit(s => {
        const index = s.parties.findIndex(p => p.id === pid);
        return index < 0 ? null : { party: s.parties.splice(index, 1)[0], index };
      });
    },
    restoreParty({ party, index }) {
      commit(s => { if (!s.parties.some(p => p.id === party.id)) s.parties.splice(Math.min(index, s.parties.length), 0, party); });
    },

    saveItem(pid, data) {
      return edit(pid, p => {
        const prev = p.items.find(i => i.id === data.id);
        const next = normalizeItem({ ...(prev || {}), ...data, id: prev?.id || uid() });
        if (prev) p.items[p.items.indexOf(prev)] = next;
        else if (p.items.length < LIMITS.items) p.items.push(next);
        return next;
      });
    },
    addItems(pid, list) {
      return edit(pid, p => {
        const have = new Set(p.items.map(i => i.name.toLowerCase()));
        const fresh = list.map(x => normalizeItem({ ...x, id: uid() })).filter(i => !have.has(i.name.toLowerCase()));
        p.items.push(...fresh.slice(0, LIMITS.items - p.items.length));
        return fresh.length;
      });
    },
    removeItem(pid, itemId) {
      return edit(pid, p => {
        const index = p.items.findIndex(i => i.id === itemId);
        if (index < 0) return null;
        const claims = p.claims.filter(c => c.itemId === itemId);
        p.claims = p.claims.filter(c => c.itemId !== itemId);
        return { item: p.items.splice(index, 1)[0], index, claims };
      });
    },
    restoreItem(pid, { item, index, claims }) {
      edit(pid, p => {
        if (p.items.some(i => i.id === item.id)) return;
        p.items.splice(Math.min(index, p.items.length), 0, item);
        p.claims.push(...claims);
      });
    },

    saveGuest(pid, data) {
      return edit(pid, p => {
        const prev = p.guests.find(g => g.id === data.id);
        const next = normalizeGuest({ ...(prev || {}), ...data, id: prev?.id || uid(), updatedAt: new Date().toISOString() });
        if (prev) p.guests[p.guests.indexOf(prev)] = next;
        else if (p.guests.length < LIMITS.guests) p.guests.push(next);
        if (next.rsvp === 'no') p.claims = p.claims.filter(c => c.guestId !== next.id);
        return next;
      });
    },
    removeGuest(pid, guestId) {
      return edit(pid, p => {
        const index = p.guests.findIndex(g => g.id === guestId);
        if (index < 0) return null;
        const claims = p.claims.filter(c => c.guestId === guestId);
        const items = p.items.filter(i => i.addedBy === guestId);
        p.claims = p.claims.filter(c => c.guestId !== guestId);
        p.items = p.items.filter(i => i.addedBy !== guestId);
        return { guest: p.guests.splice(index, 1)[0], index, claims, items };
      });
    },
    restoreGuest(pid, { guest, index, claims, items }) {
      edit(pid, p => {
        if (p.guests.some(g => g.id === guest.id)) return;
        p.guests.splice(Math.min(index, p.guests.length), 0, guest);
        p.items.push(...items.filter(i => !p.items.some(x => x.id === i.id)));
        p.claims.push(...claims);
      });
    },
    /** Sets how many of an item a guest brings (0 removes the claim). */
    setClaim(pid, itemId, guestId, qty) {
      return edit(pid, p => {
        p.claims = p.claims.filter(c => !(c.itemId === itemId && c.guestId === guestId));
        if (qty > 0) p.claims.push(normalizeClaim({ itemId, guestId, qty }));
      });
    },

    /** Merges a guest's reply. Returns what changed (see applyReply), or null when it isn't for a party here. */
    applyReply(reply) {
      if (!find(reply?.partyId)) return null;
      return edit(reply.partyId, p => applyReply(p, reply));
    },
    setShare(pid, share) {
      return edit(pid, p => { p.share = { ...p.share, ...share }; });
    },

    exportJSON() {
      return JSON.stringify({ app: 'party-planner', exportedAt: new Date().toISOString(), ...state }, null, 2);
    },
    importJSON(t) {
      const data = JSON.parse(t);
      if (!data || typeof data !== 'object' || !Array.isArray(data.parties)) throw new Error('This file is not a Party Planner backup.');
      const next = normalizeState(data);
      commit(s => Object.assign(s, next));
      return next.parties.length;
    },
  };
}
