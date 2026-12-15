// Keeps a party in step with the optional server (config.js serverUrl):
// uploads the guest view when the party changes, and brings guests' answers
// in every few seconds while the party is open. Without a server this does nothing.
import { CONFIG } from './config.js';
import { createRemote, RemoteError } from './remote.js';
import { publicParty, readReply } from './link.js';
import { store } from './ctx.js';

export const remote = createRemote(CONFIG.serverUrl);
export const serverOn = () => remote.enabled;

const lastSent = new Map(); // party id -> the guest view last uploaded (without its time)
const viewOf = party => { const { at, ...rest } = publicParty(party, ''); return JSON.stringify(rest); };

/** Puts the party on the server, or uploads its newest version. */
export async function publish(partyId) {
  const party = store.party(partyId);
  if (!party || !remote.enabled) return;
  const view = viewOf(party);
  if (!party.share.serverId) {
    const { id, hostKey } = await remote.createParty(publicParty(party));
    store.setShare(partyId, { serverId: id, hostKey, syncedAt: new Date().toISOString() });
  } else {
    if (lastSent.get(partyId) === view) return;
    await remote.updateParty(party.share.serverId, party.share.hostKey, publicParty(party));
    store.setShare(partyId, { syncedAt: new Date().toISOString() });
  }
  lastSent.set(partyId, view);
}

/** Brings in guests' answers from the server. Returns how many were new or changed. */
export async function pull(partyId) {
  const party = store.party(partyId);
  if (!party?.share.serverId || !remote.enabled) return 0;
  const { replies } = await remote.getParty(party.share.serverId, party.share.hostKey);
  let changed = 0;
  for (const raw of replies || []) {
    // Answers on the server carry the server's party id; ours is the local one.
    const r = readReply({ ...raw, p: partyId }, 'server');
    if (!r) continue;
    const before = JSON.stringify(store.party(partyId).guests.find(g => g.id === r.guestId) || null);
    const res = store.applyReply(r);
    if (res && !res.stale && JSON.stringify(res.guest) !== before) changed++;
  }
  store.setShare(partyId, { syncedAt: new Date().toISOString() });
  return changed;
}

/** Removes a guest's answer from the server too (when the host deletes that guest). */
export async function forget(partyId, guestId) {
  const party = store.party(partyId);
  if (!party?.share.serverId || !remote.enabled) return;
  try { await remote.removeReply(party.share.serverId, guestId, party.share.hostKey); } catch { /* it's gone here anyway */ }
}

/** Takes the party off the server (when it's deleted here). */
export async function unpublish(party) {
  if (!party?.share.serverId || !remote.enabled) return;
  try { await remote.deleteParty(party.share.serverId, party.share.hostKey); } catch { /* expires on its own */ }
}

// Upload changes a moment after they're made, for parties already on the server.
let timer = 0;
store.subscribe(() => {
  if (!remote.enabled) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    for (const p of store.state.parties) {
      if (p.share.serverId && lastSent.get(p.id) !== viewOf(p)) publish(p.id).catch(() => {});
    }
  }, 1500);
});

export { RemoteError };
