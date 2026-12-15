// guest.html: the page guests open. It shows the party, who's coming and
// what's still needed, and takes their answer.
//   guest.html#p=…  the party travels inside the link (no server). The answer
//                   becomes a reply link the guest sends back to the host.
//   guest.html#s=…  the party is on the optional server. The answer is saved
//                   there and the host sees it by themselves.
// The guest's own answer is kept in this browser so they can change it later.
import { h, icon, button, toast, field, group, segmented, stepper, copyText } from './ui.js';
import { KINDS, RSVP, applyReply, uid, str } from './store.js';
import { cleanPublic, fromPublic, makeReply, readReply, replyLink, unpack } from './link.js';
import { headcount, itemStatus, dateText, amountText } from './plan.js';
import { CONFIG } from './config.js';
import { createRemote, newKey } from './remote.js';

const view = document.getElementById('view');
const MINE = 'party-planner:answers';
const remote = createRemote(CONFIG.serverUrl);

function loadMine(key) {
  try { return JSON.parse(localStorage.getItem(MINE) || '{}')[key] || null; } catch { return null; }
}
function saveMine(key, value) {
  try {
    const all = JSON.parse(localStorage.getItem(MINE) || '{}');
    all[key] = value;
    // Keep the 50 newest answers.
    const keep = Object.entries(all).sort((a, b) => String(b[1]?.at).localeCompare(String(a[1]?.at))).slice(0, 50);
    localStorage.setItem(MINE, JSON.stringify(Object.fromEntries(keep)));
  } catch { /* storage blocked: the answer still goes out */ }
}

let mode = '';     // 'link' or 'server'
let partyKey = ''; // where this guest's answer is kept in this browser
let party = null;  // the party as a planner party (with everyone's answers applied)
let serverId = '';

function problem(title, text) {
  document.title = title;
  view.replaceChildren(h('section', { class: 'card empty' }, h('div', { class: 'art', 'aria-hidden': 'true', style: { fontSize: '2.2rem' } }, '🤔'), h('h1', null, title), h('p', { class: 'muted' }, text)));
}

async function load() {
  const hash = location.hash.slice(1);
  const p = /^p=(.+)$/.exec(hash);
  const s = /^s=([A-Za-z0-9_-]{1,80})$/.exec(hash);
  if (p) {
    mode = 'link';
    let pub;
    try { pub = cleanPublic(await unpack(p[1])); } catch { /* damaged */ }
    if (!pub?.id) return problem('This link isn’t complete', 'The invitation is stored inside the link itself, and part of it is missing. Ask the host to send it again, or copy the whole link this time.');
    party = fromPublic(pub);
    partyKey = `p:${pub.id}`;
  } else if (s) {
    mode = 'server';
    serverId = s[1];
    partyKey = `s:${serverId}`;
    if (!remote.enabled) return problem('This invitation can’t open here', 'It needs the party server, and this copy of Party Planner doesn’t have one set up. Ask the host for a new link.');
    try {
      const data = await remote.getParty(serverId);
      party = fromPublic(data.party);
      const replies = (data.replies || []).map(r => readReply(r, 'server')).filter(Boolean).sort((a, b) => a.at.localeCompare(b.at));
      for (const r of replies) applyReply(party, { ...r, partyId: party.id });
    } catch (e) {
      return problem('Couldn’t open the invitation', e.status === 404 ? 'This party isn’t on the server any more. It may have been deleted, or it ended a while ago.' : 'The party server didn’t answer. Check your connection and reload the page.');
    }
  } else {
    return problem('No invitation here', 'Open the link the host sent you.');
  }
  // Show this guest's own answer (it may not have reached the host's copy yet).
  const mine = loadMine(partyKey);
  if (mine?.reply) {
    const r = readReply({ ...mine.reply, p: party.id }, mode);
    if (r) applyReply(party, { ...r, at: mine.reply.t && mode === 'link' ? new Date().toISOString() : r.at });
  }
  document.title = `${party.name} · You’re invited`;
  if (mine?.sent && mode === 'link' && mine.link && !editing) showSent(mine);
  else showForm(mine);
}

let editing = false;

function hero() {
  const hc = headcount(party);
  return h('header', { class: 'card hero' },
    h('div', { class: 'art', 'aria-hidden': 'true' }, '🎉'),
    h('h1', null, party.name),
    h('div', { class: 'meta' }, [dateText(party, { year: true }), party.place].filter(Boolean).join(' · ')),
    party.host ? h('div', { class: 'meta' }, `Hosted by ${party.host}`) : null,
    h('div', { class: 'chips', style: { justifyContent: 'center', marginTop: '8px' } },
      h('span', { class: 'chip accent' }, icon('users'), `${hc.total} coming so far`), hc.maybe ? h('span', { class: 'chip' }, `${hc.maybe} maybe`) : null),
    party.note ? h('p', { class: 'note' }, party.note) : null);
}

function showForm(mine) {
  const prev = mine?.reply ? readReply({ ...mine.reply, p: party.id }) : null;
  const me = prev?.guestId || mine?.guestId || uid();
  let rsvp = prev?.rsvp || 'yes';
  let adults = prev?.adults ?? 1;
  let kids = prev?.kids ?? 0;
  const claims = new Map((prev?.claims || []).map(c => [c.itemId, c.qty]));
  const extras = (prev?.extras || []).map(x => ({ ...x }));
  const rows = itemStatus(party).filter(r => !r.item.addedBy || r.item.addedBy === me);

  const itemsList = h('div');
  const drawItems = () => {
    const byKind = Object.keys(KINDS).map(k => [k, rows.filter(r => r.item.kind === k && !r.item.addedBy)]).filter(([, l]) => l.length);
    itemsList.replaceChildren(...byKind.flatMap(([k, list]) => [
      h('h3', { class: 'kind-title' }, `${KINDS[k].emoji} ${KINDS[k].plural}`),
      h('ul', { class: 'rows' }, list.map(r => {
        const have = claims.get(r.item.id) || 0;
        const othersClaimed = r.claimed - (r.claimers.find(c => c.guestId === me)?.qty || 0);
        const leftForMe = Math.max(0, r.need - othersClaimed);
        const others = r.claimers.filter(c => c.guestId !== me).map(c => (c.qty > 1 ? `${c.name} ×${c.qty}` : c.name));
        const status = leftForMe > 0 ? `${leftForMe} of ${amountText(r.need, r.item)} still needed` : 'Covered';
        return h('li', { class: `row claim-row${have ? ' mine' : ''}` },
          h('div', { class: 'main' },
            h('span', { class: 'name' }, r.item.name),
            h('span', { class: 'sub' }, [status, others.length ? `${others.join(', ')} ${others.length === 1 && !others[0].includes('×') ? 'is' : 'are'} bringing some` : '',
              r.item.hostBrings && party.host ? `${party.host} plans to get this` : '', r.item.note].filter(Boolean).join(' · '))),
          stepper(have, { max: Math.max(have, leftForMe, 1) + (leftForMe ? 2 : 0), label: r.item.name, onChange: n => { if (n) claims.set(r.item.id, n); else claims.delete(r.item.id); drawItems(); } }));
      }))]));
    if (!byKind.length) itemsList.append(h('p', { class: 'muted' }, 'The host hasn’t listed anything yet. You can still offer something below.'));
  };
  drawItems();

  const extraList = h('ul', { class: 'rows' });
  const drawExtras = () => extraList.replaceChildren(...extras.map((x, i) => h('li', { class: 'row claim-row mine' },
    h('div', { class: 'main' }, h('span', { class: 'name' }, `${KINDS[x.kind].emoji} ${x.name}`)),
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Remove ${x.name}`, onclick: () => { extras.splice(i, 1); drawExtras(); } }, icon('x')))));
  drawExtras();
  const extraName = h('input', { type: 'text', maxlength: 80, placeholder: 'Something else, like a salad', 'aria-label': 'Something else you’ll bring' });
  const extraKind = h('select', { 'aria-label': 'Kind' }, Object.entries(KINDS).map(([k, v]) => h('option', { value: k }, `${v.emoji} ${v.label}`)));
  const addExtra = () => {
    const name = str(extraName.value, 80);
    if (!name) return;
    if (extras.length >= 10) { toast('That’s plenty. Thank you!'); return; }
    extras.push({ name, kind: extraKind.value });
    extraName.value = '';
    drawExtras();
  };
  extraName.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addExtra(); } });

  const bringBlock = h('div', null,
    h('h2', null, 'What can you bring?'),
    h('p', { class: 'lead' }, 'Pick anything that’s still needed. Leave it all at 0 if you’re just coming.'),
    itemsList,
    h('h3', { class: 'kind-title' }, 'Bringing something else?'),
    extraList,
    h('div', { class: 'quick-add' }, extraName, extraKind, button('Add', { ico: 'plus', onclick: addExtra })));

  let form;
  const nameIn = h('input', { type: 'text', name: 'name', maxlength: 60, required: true, value: prev?.name || '', autocomplete: 'name', placeholder: 'Your name' });
  form = h('form', { class: 'card', onsubmit: async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await send({ guestId: me, name: nameIn.value, rsvp, adults, kids, note: form.elements.note.value, claims: [...claims].map(([itemId, qty]) => ({ itemId, qty })), extras: rsvp === 'no' ? [] : extras }, mine);
    } finally { btn.disabled = false; }
  } },
  h('h2', null, prev ? 'Change your answer' : 'Can you make it?'),
  h('div', { class: 'dlg-body', style: { padding: '8px 0 0' } },
    field('Your name', nameIn),
    group('Coming?', segmented(Object.entries(RSVP), rsvp, v => { rsvp = v; bringBlock.hidden = v === 'no'; }, { label: 'Coming?' })),
    h('div', { class: 'grid2' },
      group('Adults (you included)', stepper(adults, { max: 50, label: 'Adults', onChange: n => { adults = n; } })),
      group('Kids', stepper(kids, { max: 50, label: 'Kids', onChange: n => { kids = n; } }))),
    bringBlock,
    field(`Note to ${party.host || 'the host'} (optional)`, h('textarea', { name: 'note', maxlength: 300, rows: 2, placeholder: 'Allergies, running late, anything else' }, prev?.note || '')),
    mode === 'link' ? h('p', { class: 'muted small' }, 'Next you’ll get a link to send back to the host, so they get your answer.') : null,
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button(mode === 'link' ? 'Next: send my answer' : 'Send my answer', { kind: 'primary big', type: 'submit', ico: 'check' }))));
  bringBlock.hidden = rsvp === 'no';

  view.replaceChildren(...[hero(),
    mode === 'link' ? h('p', { class: 'notice' }, 'Who’s bringing what is shown as of when the host made this link.') : null,
    form].filter(Boolean));
}

async function send(answer, mine) {
  if (!str(answer.name, 60)) { toast('Add your name so the host knows who it’s from.'); return; }
  const reply = makeReply({ ...answer, partyId: party.id });
  if (mode === 'server') {
    const editKey = mine?.editKey || newKey();
    try {
      const res = await remote.sendReply(serverId, answer.guestId, editKey, reply);
      saveMine(partyKey, { guestId: answer.guestId, editKey, reply: res.reply, sent: true, at: res.reply.t });
    } catch (e) {
      toast(e.message || 'Couldn’t send your answer. Try again.');
      return;
    }
    editing = false;
    toast('Sent. Thank you!');
    await load();
    view.prepend(h('section', { class: 'card done-card' }, h('div', { class: 'big-ico', 'aria-hidden': 'true' }, answer.rsvp === 'no' ? '💌' : '🎉'),
      h('h2', null, answer.rsvp === 'no' ? 'Thanks for letting them know' : 'You’re on the list'),
      h('p', { class: 'muted' }, `${party.host || 'The host'} can see your answer now. Come back to this link any time to change it.`)));
    scrollTo({ top: 0 });
    return;
  }
  const link = await replyLink(reply);
  const record = { guestId: answer.guestId, reply, link, sent: true, at: reply.t };
  saveMine(partyKey, record);
  editing = false;
  showSent(record);
  scrollTo({ top: 0 });
}

function showSent(record) {
  const r = readReply(record.reply);
  const host = party.host || 'the host';
  const message = `${r.name} ${r.rsvp === 'no' ? 'can’t make it to' : r.rsvp === 'maybe' ? 'might come to' : 'is coming to'} ${party.name}. Tap to add my answer: ${record.link}`;
  view.replaceChildren(hero(),
    h('section', { class: 'card done-card' },
      h('div', { class: 'big-ico', 'aria-hidden': 'true' }, '📨'),
      h('h2', null, `Last step: send this to ${host}`),
      h('p', { class: 'muted' }, `Your answer goes back as a link. When ${host} taps it, you’re on their list${r.claims.length || r.extras.length ? ' with what you’re bringing' : ''}.`),
      h('div', { class: 'row-actions center' },
        navigator.share ? button(`Send to ${party.host || 'the host'}`, { kind: 'primary big', ico: 'share', onclick: async () => {
          try { await navigator.share({ title: party.name, text: message.replace(record.link, '').trim(), url: record.link }); } catch (e) { if (e?.name !== 'AbortError') copyText(message, 'Copied. Paste it into a text to the host.'); }
        } }) : null,
        h('a', { class: `btn ${navigator.share ? '' : 'primary big'}`.trim(), href: `sms:?&body=${encodeURIComponent(message)}` }, icon('message'), h('span', null, 'Text it')),
        button('Copy message', { ico: 'copy', onclick: () => copyText(message, 'Copied. Paste it into a text to the host.') })),
      h('p', { class: 'muted small' }, summaryLine(r)),
      h('p', null, h('button', { type: 'button', class: 'linkish', onclick: () => { editing = true; showForm(loadMine(partyKey)); } }, 'Change my answer'))));
}

function summaryLine(r) {
  if (r.rsvp === 'no') return 'You said you can’t come.';
  const names = new Map(party.items.map(i => [i.id, i.name]));
  const what = [...r.claims.map(c => `${names.get(c.itemId) || 'something'}${c.qty > 1 ? ` ×${c.qty}` : ''}`), ...r.extras.map(x => x.name)];
  const n = r.adults + r.kids;
  return `${RSVP[r.rsvp]}, ${n} ${n === 1 ? 'person' : 'people'}${what.length ? `, bringing ${what.join(', ')}` : ''}.`;
}

addEventListener('hashchange', () => { editing = false; load(); });
load();
