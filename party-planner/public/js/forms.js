// Dialogs: a party's details, an item, a guest (with what they're bringing),
// starter lists, and adding a guest's reply by pasting it.
import { store, go } from './ctx.js';
import { h, button, openDialog, dialogHead, confirmDialog, field, group, segmented, toast, stepper } from './ui.js';
import { KINDS, RSVP, int } from './store.js';
import { TEMPLATES, itemStatus } from './plan.js';
import { readReplyText } from './link.js';
import { unpublish, forget } from './sync.js';

const LAST_HOST = 'party-planner:host';
const lastHost = () => { try { return JSON.parse(localStorage.getItem(LAST_HOST) || 'null') || {}; } catch { return {}; } };
const read = (form, name) => form.elements[name]?.value ?? '';

function kindSelect(value) {
  return h('select', { name: 'kind' }, Object.entries(KINDS).map(([k, v]) => h('option', { value: k, selected: k === value }, `${v.emoji} ${v.label}`)));
}

function templatePicker(value, onPick) {
  const wrap = h('div', { class: 'tpl-grid', role: 'radiogroup', 'aria-label': 'Starter list' });
  const draw = v => wrap.replaceChildren(...Object.entries(TEMPLATES).map(([k, t]) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(k === v), class: `tpl${k === v ? ' on' : ''}`,
    onclick: () => { draw(k); onPick(k); },
  }, h('span', { class: 'e', 'aria-hidden': 'true' }, t.emoji), t.label, t.items.length ? h('span', { class: 'muted small', style: { display: 'block' } }, `${t.items.length} things`) : null)));
  draw(value);
  return wrap;
}

// ---------- A party's details ----------

export function partyDialog(existing = null) {
  return openDialog(close => {
    const host = lastHost();
    const p = existing || { name: '', date: '', time: '', place: '', note: '', host: host.name || '', hostCount: host.count ?? 1, toShopping: true };
    let template = 'potluck';
    let form;
    form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const data = {
        name: read(form, 'name'), date: read(form, 'date'), time: read(form, 'time'), place: read(form, 'place'),
        note: read(form, 'note'), host: read(form, 'host'), hostCount: int(read(form, 'hostCount'), 0, 50, 1),
      };
      try { localStorage.setItem(LAST_HOST, JSON.stringify({ name: data.host.trim(), count: data.hostCount })); } catch { /* storage blocked */ }
      if (existing) {
        store.updateParty(existing.id, data);
        toast('Saved');
        close(existing.id);
      } else {
        const party = store.addParty(data);
        const n = store.addItems(party.id, TEMPLATES[template].items);
        toast(n ? `Party added with ${n} things to bring. Change anything you like.` : 'Party added');
        close(party.id);
        go(`/p/${party.id}`);
      }
    } },
    dialogHead(existing ? 'Party details' : 'Plan a party', close),
    field('What’s the party?', h('input', { type: 'text', name: 'name', value: p.name, maxlength: 80, required: true, autofocus: true, placeholder: 'Holiday potluck' })),
    h('div', { class: 'grid2' },
      field('Date', h('input', { type: 'date', name: 'date', value: p.date })),
      field('Time', h('input', { type: 'time', name: 'time', value: p.time }))),
    field('Where', h('input', { type: 'text', name: 'place', value: p.place, maxlength: 120, placeholder: 'Our place' }), 'Guests see this. Leave the full address out if you’d rather send it yourself.'),
    h('div', { class: 'grid2' },
      field('Your name', h('input', { type: 'text', name: 'host', value: p.host, maxlength: 60, placeholder: 'Nikhil' }), 'Guests see who’s hosting.'),
      field('People in your household', h('input', { type: 'number', name: 'hostCount', value: p.hostCount, min: 0, max: 50, inputmode: 'numeric' }), 'Counted in the headcount.')),
    field('Note to guests', h('textarea', { name: 'note', maxlength: 600, rows: 3, placeholder: 'Bring a chair! Parking on the street.' }, p.note)),
    existing ? null : group('Start with a list', templatePicker(template, k => { template = k; }), 'Amounts like “1 for every 8 people” grow as people say they’re coming.'),
    h('div', { class: 'dlg-actions' },
      existing ? button('Delete party', { kind: 'ghost', ico: 'trash', onclick: async () => { close(); await deleteParty(existing); } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Create party', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: existing ? 'Party details' : 'Plan a party' });
}

export async function deleteParty(party) {
  const msg = party.share.serverId
    ? `Delete ${party.name}? Its guest link stops working and the answers on the party server are deleted too.`
    : `Delete ${party.name} and everyone’s answers?`;
  if (!await confirmDialog(msg, { title: 'Delete this party?' })) return;
  const undo = store.removeParty(party.id);
  go('/');
  if (party.share.serverId) {
    await unpublish(party);
    toast(`Deleted ${party.name}`);
  } else if (undo) {
    toast(`Deleted ${party.name}`, { action: 'Undo', onAction: () => store.restoreParty(undo) });
  }
}

// ---------- One item ----------

export function itemDialog(partyId, existing = null) {
  return openDialog(close => {
    const it = existing || { name: '', kind: 'dish', qty: 1, per: null, unit: '', note: '', hostBrings: false };
    let mode = it.per ? 'per' : 'fixed';
    let form;
    const qtyBox = h('div');
    const drawQty = () => qtyBox.replaceChildren(mode === 'fixed'
      ? field('How many', h('input', { type: 'number', name: 'qty', value: it.qty, min: 1, max: 999, inputmode: 'numeric' }))
      : field('One for every … people', h('input', { type: 'number', name: 'per', value: it.per || 8, min: 1, max: 100, inputmode: 'numeric' }), 'The number goes up as people say they’re coming.'));
    drawQty();
    form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      store.saveItem(partyId, {
        id: existing?.id, name: read(form, 'name'), kind: read(form, 'kind'), unit: read(form, 'unit'), note: read(form, 'note'),
        qty: mode === 'fixed' ? int(read(form, 'qty'), 1, 999, 1) : it.qty, per: mode === 'per' ? int(read(form, 'per'), 1, 100, 8) : null,
        hostBrings: form.elements.hostBrings.checked,
      });
      toast(existing ? 'Saved' : 'Added');
      close(true);
    } },
    dialogHead(existing ? 'Edit item' : 'Add something to bring', close),
    h('div', { class: 'grid2' },
      field('What', h('input', { type: 'text', name: 'name', value: it.name, maxlength: 80, required: true, autofocus: true, placeholder: 'Mac and cheese' })),
      field('Kind', kindSelect(it.kind))),
    group('Amount', segmented([['fixed', 'A set number'], ['per', 'Goes with the headcount']], mode, v => { mode = v; drawQty(); }, { label: 'Amount', small: true })),
    h('div', { class: 'grid2' }, qtyBox,
      field('Counted in (optional)', h('input', { type: 'text', name: 'unit', value: it.unit, maxlength: 20, placeholder: 'bags, packs, trays' }))),
    field('Note for guests (optional)', h('input', { type: 'text', name: 'note', value: it.note, maxlength: 200, placeholder: 'Vegetarian please' })),
    h('label', { class: 'switch' }, h('input', { type: 'checkbox', name: 'hostBrings', checked: it.hostBrings }),
      h('span', null, 'I’ll get this myself', h('span', { class: 'field-hint', style: { display: 'block' } }, 'Guests can still offer to bring it. Whatever’s left goes on your shopping list either way.'))),
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Item' });
}

export function deleteItem(partyId, item) {
  const undo = store.removeItem(partyId, item.id);
  if (undo) toast(`Removed ${item.name}`, { action: 'Undo', onAction: () => store.restoreItem(partyId, undo) });
}

// ---------- A guest (an answer you took by phone or in person) ----------

export function guestDialog(partyId, existing = null) {
  return openDialog(close => {
    const party = store.party(partyId);
    const g = existing || { name: '', rsvp: 'yes', adults: 1, kids: 0, note: '' };
    let rsvp = g.rsvp;
    let adults = g.adults;
    let kids = g.kids;
    const mine = new Map(party.claims.filter(c => existing && c.guestId === existing.id).map(c => [c.itemId, c.qty]));
    let form;
    const claimList = h('ul', { class: 'rows' }, itemStatus(party).filter(r => !r.item.addedBy || r.item.addedBy === existing?.id).map(r => {
      const have = mine.get(r.item.id) || 0;
      return h('li', { class: 'row' },
        h('div', { class: 'main' }, h('span', { class: 'name' }, `${KINDS[r.item.kind].emoji} ${r.item.name}`),
          h('span', { class: 'sub' }, r.left > 0 ? `${r.left} still needed` : 'Covered')),
        stepper(have, { max: Math.max(have, r.left + have, 1) + 5, label: r.item.name, onChange: n => mine.set(r.item.id, n) }));
    }));
    form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const saved = store.saveGuest(partyId, { id: existing?.id, name: read(form, 'name'), rsvp, adults, kids, note: read(form, 'note'), source: existing?.source || 'host' });
      if (rsvp !== 'no') for (const [itemId, qty] of mine) store.setClaim(partyId, itemId, saved.id, qty);
      toast(existing ? 'Saved' : `Added ${saved.name}`);
      close(true);
    } },
    dialogHead(existing ? `Edit ${existing.name}` : 'Add a guest', close),
    existing?.source === 'server' || existing?.source === 'link'
      ? h('p', { class: 'notice' }, `${existing.name} answered through the guest link. Your changes here win over that answer unless they send a new one.`) : null,
    field('Name', h('input', { type: 'text', name: 'name', value: g.name, maxlength: 60, required: true, autofocus: !existing })),
    group('Coming?', segmented(Object.entries(RSVP), rsvp, v => { rsvp = v; }, { label: 'Coming?' })),
    h('div', { class: 'grid2' },
      group('Adults', stepper(adults, { max: 50, label: 'Adults', onChange: n => { adults = n; } })),
      group('Kids', stepper(kids, { max: 50, label: 'Kids', onChange: n => { kids = n; } }))),
    party.items.length ? group('Bringing', claimList) : null,
    field('Private note (only you see it)', h('textarea', { name: 'note', maxlength: 300, rows: 2, placeholder: 'Allergies, arriving late…' }, g.note)),
    h('div', { class: 'dlg-actions' },
      existing ? button('Remove guest', { kind: 'ghost', ico: 'trash', onclick: () => { close(); deleteGuest(partyId, existing); } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Add guest', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Guest', wide: true });
}

export function deleteGuest(partyId, guest) {
  const undo = store.removeGuest(partyId, guest.id);
  if (!undo) return;
  if (guest.source === 'server') {
    forget(partyId, guest.id);
    toast(`Removed ${guest.name} and their answer on the party server`);
  } else {
    toast(`Removed ${guest.name}`, { action: 'Undo', onAction: () => store.restoreGuest(partyId, undo) });
  }
}

// ---------- Starter lists ----------

export function templateDialog(partyId) {
  return openDialog(close => {
    let template = 'potluck';
    return h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const n = store.addItems(partyId, TEMPLATES[template].items);
      toast(n ? `Added ${n} things` : 'Everything on that list is already here');
      close(true);
    } },
    dialogHead('Add from a starter list', close),
    h('p', { class: 'dlg-text muted' }, 'Things already on your list aren’t added twice.'),
    templatePicker(template, k => { template = k; }),
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Cancel', { onclick: () => close() }), button('Add these', { kind: 'primary', type: 'submit' })));
  }, { label: 'Starter lists' });
}

// ---------- A guest's reply, pasted ----------

/** Applies a reply (from a reply link) and says what happened. Returns the party id, or null. */
export function takeReply(reply) {
  if (!reply) { toast('That isn’t a reply link from a guest.'); return null; }
  const res = store.applyReply(reply);
  if (!res) { toast('That answer is for a party that isn’t saved in this browser. Open it in the browser where you planned the party.'); return null; }
  if (res.stale) toast(`You already have a newer answer from ${res.guest.name}.`);
  else {
    const what = res.guest.rsvp === 'no' ? 'can’t come' : res.guest.rsvp === 'maybe' ? 'might come' : `is coming${res.guest.adults + res.guest.kids > 1 ? ` (${res.guest.adults + res.guest.kids} people)` : ''}`;
    toast(`${res.isNew ? 'Added' : 'Updated'} ${res.guest.name}’s answer: ${what}`);
  }
  return reply.partyId;
}

export function pasteReplyDialog() {
  return openDialog(close => {
    let form;
    form = h('form', { class: 'dlg-body', onsubmit: async e => {
      e.preventDefault();
      let reply = null;
      try { reply = await readReplyText(read(form, 'text')); } catch { toast('That link is cut short. Ask the guest to send it again.'); return; }
      const id = takeReply(reply);
      if (id) { close(true); go(`/p/${id}`); }
    } },
    dialogHead('Add a guest’s answer', close),
    h('p', { class: 'dlg-text muted' }, 'Tapping the reply link a guest sent you adds their answer by itself. If it opened somewhere else, paste the link (or their whole message) here.'),
    h('textarea', { name: 'text', rows: 4, required: true, autofocus: true, placeholder: 'https://…/party-planner/public/index.html#reply=…', 'aria-label': 'Reply link' }),
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Cancel', { onclick: () => close() }), button('Add answer', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Add a guest’s answer' });
}

