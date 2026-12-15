// Party Planner (the host's page): routing, the list of parties and one party.
import { store, today, go } from './ctx.js';
import { h, icon, button, linkButton, toast, plural, downloadFile, copyText } from './ui.js';
import { KINDS, RSVP } from './store.js';
import { headcount, itemStatus, summary, shoppingItems, sortParties, daysUntil, dateText, amountText, perText, partyText } from './plan.js';
import { guestLink, unpack, readReply } from './link.js';
import { partyDialog, itemDialog, deleteItem, guestDialog, deleteGuest, templateDialog, pasteReplyDialog, takeReply } from './forms.js';
import { serverOn, publish, pull, RemoteError } from './sync.js';
import { CONFIG } from './config.js';

const view = document.getElementById('view');
const SHOPPING_URL = '../../hub/shopping.html';

function route() {
  const [name, id] = location.hash.replace(/^#\/?/, '').split('/');
  if (name === 'p' && id) return { name: 'party', id };
  return { name: 'list' };
}

// ---------- All parties ----------

function welcome() {
  return h('section', { class: 'card empty welcome' },
    h('div', { class: 'art', 'aria-hidden': 'true' }, '🎉'),
    h('h1', null, 'Plan a party without the group-chat chaos'),
    h('p', { class: 'lead' }, 'Make a list of food and supplies, send one link, and guests say if they’re coming and pick what they’ll bring.'),
    h('ul', null,
      h('li', null, icon('users'), 'A headcount that adds up adults, kids and maybes'),
      h('li', null, icon('list'), 'Guests claim dishes and supplies, so you don’t end up with five bags of chips'),
      h('li', null, icon('cart'), 'Whatever nobody’s bringing goes on your Shopping List')),
    h('div', { class: 'row-actions center' }, button('Plan a party', { kind: 'primary big', ico: 'plus', onclick: () => partyDialog() })));
}

function partyCard(p) {
  const s = summary(p);
  const days = daysUntil(p, today());
  const d = p.date ? new Date(`${p.date}T12:00:00`) : null;
  return h('li', null, h('a', { class: 'card party-card', href: `#/p/${p.id}` },
    h('div', { class: 'when', 'aria-hidden': 'true' }, d
      ? [h('div', { class: 'm' }, d.toLocaleDateString(undefined, { month: 'short' })), h('div', { class: 'd' }, String(d.getDate()))]
      : h('div', { class: 'd' }, '🎉')),
    h('div', { class: 'main' },
      h('h2', null, p.name),
      h('div', { class: 'muted small' }, [dateText(p), p.place].filter(Boolean).join(' · ') || 'No date yet'),
      h('div', { class: 'chips' },
        days != null && days >= 0 ? h('span', { class: 'chip accent' }, days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`) : null,
        h('span', { class: 'chip' }, icon('users'), `${s.total} coming${s.maybe ? `, ${s.maybe} maybe` : ''}`),
        s.items ? h('span', { class: `chip ${s.open ? 'warn' : 'good'}` }, `${s.covered} of ${s.items} covered`) : null))));
}

function listView() {
  const { up, past } = sortParties(store.state.parties, today());
  if (!up.length && !past.length) return welcome();
  return h('div', null,
    h('div', { class: 'page-head' }, h('h1', null, 'Parties'),
      button('Add an answer', { ico: 'message', onclick: () => pasteReplyDialog(), title: 'Paste a reply link a guest sent you' }),
      button('Plan a party', { kind: 'primary', ico: 'plus', onclick: () => partyDialog() })),
    up.length ? h('ul', { class: 'party-list' }, up.map(partyCard)) : h('p', { class: 'card empty muted' }, 'No parties coming up.'),
    past.length ? h('details', { class: 'past' }, h('summary', null, `Past parties (${past.length})`), h('ul', { class: 'party-list' }, past.map(partyCard))) : null);
}

// ---------- One party ----------

function stat(label, value, sub, progress) {
  return h('div', { class: 'stat' }, h('span', { class: 'label' }, label), h('span', { class: 'val' }, value), sub ? h('span', { class: 'sub' }, sub) : null,
    progress != null ? h('div', { class: 'progress', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.round(progress * 100)}%` } })) : null);
}

let shareCache = { key: '', link: '' };
async function linkFor(party) {
  const key = JSON.stringify([party.share.serverId, party.items, party.guests.map(g => [g.id, g.name, g.rsvp, g.adults, g.kids]), party.claims, party.name, party.date, party.time, party.place, party.note, party.host, party.hostCount]);
  if (shareCache.key !== key) shareCache = { key, link: await guestLink(party) };
  return shareCache.link;
}
async function shareLink(party) {
  const link = await linkFor(party);
  const text = `${party.name}${party.date ? `, ${dateText(party)}` : ''}. Tell me if you can come and pick what you’ll bring:`;
  if (navigator.share) {
    try { await navigator.share({ title: party.name, text, url: link }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  copyText(`${text} ${link}`, 'Invitation copied. Paste it into a text or group chat.');
}

let syncing = false;
async function syncNow(party, { quiet = false } = {}) {
  if (syncing) return;
  syncing = true;
  try {
    if (!party.share.serverId) await publish(party.id);
    const n = await pull(party.id);
    if (!quiet) toast(n ? `${plural(n, 'new answer')} from guests` : 'Up to date');
  } catch (e) {
    if (!quiet) toast(e instanceof RemoteError ? e.message : 'Couldn’t reach the party server.');
  } finally { syncing = false; }
}

function shareCard(party) {
  const box = h('code', null, 'Making the link…');
  const card = h('section', { class: 'card share-card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('share'), 'Invite guests')));
  const online = serverOn();
  if (online && !party.share.serverId) {
    card.append(
      h('p', { class: 'lead' }, 'Put the party on your party server. Guests then answer on one link, see what the others are bringing, and their answers show up here by themselves.'),
      h('div', { class: 'row-actions' }, button('Make the guest link', { kind: 'primary', ico: 'link', onclick: async e => {
        e.currentTarget.disabled = true;
        try { await publish(party.id); toast('The guest link is ready'); } catch (err) { toast(err.message || 'Couldn’t reach the party server.'); e.currentTarget.disabled = false; }
      } })));
    return card;
  }
  linkFor(party).then(link => { box.textContent = link; }).catch(() => { box.textContent = 'Couldn’t make the link.'; });
  card.append(
    h('p', { class: 'lead' }, online
      ? 'Send this link to everyone. Guests say if they’re coming and pick what they’ll bring; their answers show up here by themselves.'
      : 'Send this link to everyone. Guests say if they’re coming, pick what they’ll bring and send you back a reply link. Tap it and their answer is added here.'),
    h('div', { class: 'share-box' }, box),
    h('div', { class: 'row-actions' },
      button('Share the invitation', { kind: 'primary', ico: 'share', onclick: () => shareLink(party) }),
      button('Copy link', { ico: 'copy', onclick: async () => copyText(await linkFor(party), 'Guest link copied') }),
      online
        ? button('Check for answers', { ico: 'refresh', onclick: () => syncNow(store.party(party.id)) })
        : button('Add an answer', { ico: 'message', onclick: () => pasteReplyDialog(), title: 'Paste a reply link a guest sent you' })),
    online
      ? h('p', { class: 'muted small' }, party.share.syncedAt ? `Checked ${new Date(party.share.syncedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}. Changes you make here reach guests by themselves.` : '')
      : h('p', { class: 'muted small' }, 'The list travels inside the link, so guests see who’s bringing what as of when you made it. After answers come in, send a fresh link to anyone who hasn’t answered yet.'));
  return card;
}

function claimText(r) {
  const who = r.claimers.map(c => (c.qty > 1 ? `${c.name} ×${c.qty}` : c.name));
  return who.length ? `Bringing: ${who.join(', ')}` : '';
}
function statusChip(r) {
  if (r.over) return h('span', { class: 'chip warn' }, `${r.claimed - r.need} extra`);
  if (r.left === 0) return h('span', { class: 'chip good' }, icon('check'), 'Covered');
  if (r.item.hostBrings) return h('span', { class: 'chip accent' }, icon('cart'), r.claimed ? `You get ${r.left}` : 'You’re getting it');
  return h('span', { class: 'chip bad' }, r.claimed ? `${r.left} still needed` : 'Needed');
}

function itemsCard(party) {
  const rows = itemStatus(party);
  const byKind = Object.keys(KINDS).map(k => [k, rows.filter(r => r.item.kind === k)]).filter(([, list]) => list.length);
  let form;
  form = h('form', { class: 'quick-add', onsubmit: e => {
    e.preventDefault();
    const name = form.elements.name.value.trim();
    if (!name) return;
    store.saveItem(party.id, { name, kind: form.elements.kind.value, qty: 1 });
    form.elements.name.value = '';
    toast(`Added ${name}`);
    view.querySelector('.quick-add input[name=name]')?.focus();
  } },
  h('input', { type: 'text', name: 'name', maxlength: 80, placeholder: 'Add something to bring…', 'aria-label': 'Add something to bring', autocomplete: 'off', 'data-key': 'quick-add' }),
  h('select', { name: 'kind', 'aria-label': 'Kind' }, Object.entries(KINDS).map(([k, v]) => h('option', { value: k }, `${v.emoji} ${v.label}`))),
  button('Add', { kind: 'primary', type: 'submit', ico: 'plus' }));

  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('list'), 'What to bring'),
      button('Starter lists', { kind: 'small', onclick: () => templateDialog(party.id) })),
    rows.length ? null : h('p', { class: 'muted' }, 'Nothing on the list yet. Add dishes, drinks and supplies, or start from a list.'),
    byKind.map(([k, list]) => [
      h('h3', { class: 'kind-title' }, `${KINDS[k].emoji} ${KINDS[k].plural}`),
      h('ul', { class: 'rows' }, list.map(r => h('li', { class: 'row' },
        h('div', { class: 'main' },
          h('span', { class: 'name' }, r.item.name), h('span', { class: 'amt' }, amountText(r.need, r.item)),
          h('span', { class: 'sub' }, [perText(r.item), r.item.addedBy ? 'Added by a guest' : '', claimText(r), r.item.note].filter(Boolean).join(' · ')),
          h('div', { class: 'chips' }, statusChip(r))),
        h('div', { class: 'acts' },
          h('button', { type: 'button', class: `icon-btn sm${r.item.hostBrings ? ' on' : ''}`, 'aria-pressed': String(r.item.hostBrings), title: r.item.hostBrings ? 'You’re getting this' : 'I’ll get this myself', 'aria-label': `I’ll get ${r.item.name} myself`,
            onclick: () => store.saveItem(party.id, { id: r.item.id, hostBrings: !r.item.hostBrings }) }, icon('cart')),
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Edit', 'aria-label': `Edit ${r.item.name}`, onclick: () => itemDialog(party.id, r.item) }, icon('edit')),
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove', 'aria-label': `Remove ${r.item.name}`, onclick: () => deleteItem(party.id, r.item) }, icon('trash'))))))]),
    form,
    h('p', { class: 'muted small' }, h('button', { type: 'button', class: 'linkish', onclick: () => itemDialog(party.id) }, 'More options'), ' for amounts that grow with the headcount, units and notes.'));
}

function guestsCard(party) {
  const rows = itemStatus(party);
  const bringing = id => rows.flatMap(r => r.claimers.filter(c => c.guestId === id).map(c => (c.qty > 1 ? `${r.item.name} ×${c.qty}` : r.item.name)));
  const order = { yes: 0, maybe: 1, no: 2 };
  const guests = [...party.guests].sort((a, b) => order[a.rsvp] - order[b.rsvp] || a.name.localeCompare(b.name));
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('users'), 'Guests'),
      button('Add a guest', { kind: 'small', ico: 'plus', onclick: () => guestDialog(party.id), title: 'For answers you got by phone or in person' })),
    guests.length ? null : h('p', { class: 'muted' }, 'Answers from the guest link show up here. Add people who told you in person, too.'),
    h('ul', { class: 'rows' }, guests.map(g => {
      const n = g.adults + g.kids;
      const what = bringing(g.id);
      return h('li', { class: `row${g.rsvp === 'no' ? ' off' : ''}` },
        h('div', { class: 'main' },
          h('span', { class: 'name' }, g.name),
          h('div', { class: 'chips' },
            h('span', { class: `chip ${g.rsvp === 'yes' ? 'good' : g.rsvp === 'maybe' ? 'warn' : ''}` }, RSVP[g.rsvp]),
            g.rsvp !== 'no' ? h('span', { class: 'chip' }, `${n} ${n === 1 ? 'person' : 'people'}${g.kids ? ` (${g.kids} ${g.kids === 1 ? 'kid' : 'kids'})` : ''}`) : null,
            g.source !== 'host' ? h('span', { class: 'chip', title: 'Answered through the guest link' }, icon('link'), 'Answered') : null),
          what.length ? h('span', { class: 'sub' }, `Bringing ${what.join(', ')}`) : null,
          g.note ? h('span', { class: 'sub' }, `Note: ${g.note}`) : null),
        h('div', { class: 'acts' },
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Edit', 'aria-label': `Edit ${g.name}`, onclick: () => guestDialog(party.id, g) }, icon('edit')),
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove', 'aria-label': `Remove ${g.name}`, onclick: () => deleteGuest(party.id, g) }, icon('trash'))));
    })));
}

function shoppingCard(party) {
  const list = shoppingItems(party);
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('cart'), 'Still to buy'),
      linkButton('Open Shopping List', SHOPPING_URL, { kind: 'small', external: true })),
    h('label', { class: 'switch' },
      h('input', { type: 'checkbox', checked: party.toShopping, onchange: e => { store.updateParty(party.id, { toShopping: e.target.checked }); toast(e.target.checked ? 'On your Shopping List' : 'Taken off your Shopping List'); } }),
      h('span', null, 'Put these on my Shopping List', h('span', { class: 'field-hint', style: { display: 'block' } }, 'Everything nobody has claimed yet, with what you said you’ll get first. It updates as guests answer.'))),
    list.length
      ? h('ul', { class: 'rows' }, list.map(x => h('li', { class: 'row' }, h('div', { class: 'main' },
        h('span', { class: 'name' }, x.item.name), h('span', { class: 'amt' }, amountText(x.left, x.item)),
        h('span', { class: 'sub' }, x.mine ? 'You said you’ll get this' : 'Nobody has claimed this yet')))))
      : h('p', { class: 'muted' }, party.items.length ? 'Everything is covered. Nice.' : 'Nothing yet.'));
}

function partyView(id) {
  const party = store.party(id);
  if (!party) {
    return h('section', { class: 'card empty' }, h('h1', null, 'Party not found'),
      h('p', { class: 'muted' }, 'It may have been deleted, or it was planned in another browser.'), linkButton('All parties', '#/', { kind: 'primary' }));
  }
  const s = summary(party);
  const hc = headcount(party);
  const days = daysUntil(party, today());
  return h('div', null,
    h('div', { class: 'party-head' },
      h('a', { class: 'back', href: '#/' }, icon('left'), 'All parties'),
      h('h1', null, party.name),
      h('div', { class: 'meta' }, [dateText(party, { year: true }), party.place, party.host ? `Hosted by ${party.host}` : ''].filter(Boolean).join(' · ') || 'No date yet',
        days != null && days >= 0 ? ` · ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}` : ''),
      party.note ? h('p', { class: 'note' }, party.note) : null,
      h('div', { class: 'row-actions', style: { marginTop: '10px' } },
        button('Edit details', { kind: 'small', ico: 'edit', onclick: () => partyDialog(party) }),
        button('Copy who’s bringing what', { kind: 'small', ico: 'copy', onclick: () => copyText(partyText(party), 'Copied. Paste it into the group chat.') }),
        button('Print', { kind: 'small', ico: 'printer', onclick: () => print() }))),
    h('div', { class: 'stats' },
      stat('Coming', String(hc.total), `${hc.adults} ${hc.adults === 1 ? 'adult' : 'adults'}${hc.kids ? `, ${hc.kids} ${hc.kids === 1 ? 'kid' : 'kids'}` : ''}, you included`),
      stat('Maybe', String(hc.maybe), hc.no ? `${hc.no} can’t come` : 'people'),
      stat('Answers', String(hc.replies), 'from guests'),
      stat('Covered', s.items ? `${s.covered}/${s.items}` : '0', s.open ? `${s.open} still needed` : s.items ? 'Everything has someone' : 'Nothing listed', s.items ? s.covered / s.items : null)),
    shareCard(party),
    itemsCard(party),
    guestsCard(party),
    shoppingCard(party));
}

// ---------- Shell ----------

let lastHash = null;
function render() {
  const r = route();
  const active = document.activeElement;
  const key = view.contains(active) ? active?.dataset?.key : null;
  let node;
  try {
    node = r.name === 'party' ? partyView(r.id) : listView();
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page couldn’t be shown. Your parties are safe.'), linkButton('All parties', '#/'));
  }
  view.replaceChildren(node);
  if (key) view.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  const party = r.name === 'party' ? store.party(r.id) : null;
  document.title = party ? `${party.name} · Party Planner` : 'Party Planner';
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    lastHash = location.hash;
    if (!first) { scrollTo({ top: 0 }); if (!key) view.focus({ preventScroll: true }); }
  }
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Download a backup.');
}

/** Opened from a guest's reply link (index.html#reply=…): add their answer. */
async function openReply() {
  const m = /^#reply=([01]\.[A-Za-z0-9_-]+)/.exec(location.hash);
  if (!m) return false;
  let reply = null;
  try { reply = readReply(await unpack(m[1])); } catch { /* damaged */ }
  history.replaceState(null, '', `${location.pathname}${location.search}#/`);
  if (!reply) { toast('That reply link is cut short. Ask the guest to send it again.'); render(); return true; }
  const id = takeReply(reply);
  if (id) go(`/p/${id}`); else render();
  return true;
}

// Check the server for answers while a party is open (only with a server).
setInterval(() => {
  const r = route();
  if (r.name !== 'party' || document.hidden || !serverOn()) return;
  const party = store.party(r.id);
  if (party?.share.serverId) syncNow(party, { quiet: true });
}, Math.max(10, CONFIG.pollSeconds) * 1000);

addEventListener('hashchange', async () => { if (!await openReply()) render(); });
document.addEventListener('pp-render', render);
store.subscribe(() => render());
addEventListener('storage', e => { if (e.key === 'party-planner:v1') store.reload(); });

document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`party-planner-${today()}.json`, store.exportJSON());
  toast('Backup downloaded');
});
document.getElementById('restore-btn').addEventListener('click', () => {
  const input = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const n = store.importJSON(await file.text());
      toast(`Restored ${plural(n, 'party', 'parties')}`);
      go('/');
    } catch (e) { toast(e.message || 'That file couldn’t be read.'); }
  } });
  input.click();
});

if (!await openReply()) render();
const opened = route();
if (opened.name === 'party' && serverOn()) { const p = store.party(opened.id); if (p?.share.serverId) syncNow(p, { quiet: true }); }
document.documentElement.classList.add('ready');
