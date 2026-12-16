// The Mods & parts card on a vehicle's page and the dialog that adds or edits one.
import { store, today, money } from './ctx.js';
import { h, icon, button, openDialog, dialogHead, field, toast, plural, confirmDialog } from './ui.js';
import { MOD_KINDS, modSummary, findDuplicate } from './mods.js';
import { numberBox } from './forms.js';
import { quantity } from './store.js';

const fmtDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const read = (form, name) => form.elements[name]?.value ?? '';

export function modsCard(v) {
  const { list, total } = modSummary(v.mods);
  const rows = list.map(m => h('li', { class: 'mod' },
    h('div', { class: 'mod-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => modDialog(v, m) }, m.name),
      h('span', { class: 'muted small' }, [MOD_KINDS[m.kind], fmtDate(m.date), m.where].filter(Boolean).join(' · '))),
    h('span', { class: 'num' }, m.cost > 0 ? money(m.cost) : '')));
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('bolt'), 'Mods & parts'),
      list.length ? h('span', { class: 'muted small' }, `${plural(list.length, 'item')}${total > 0 ? `, ${money(total)}` : ''}`) : null),
    rows.length ? h('ul', { class: 'mods' }, rows)
      : h('p', { class: 'muted small' }, 'Keep track of what you’ve added or changed: lights, tint, printed parts, new wheels… with what each cost and when.'),
    h('div', { class: 'row-actions pad' }, button('Add mod or part', { kind: 'small ghost', ico: 'plus', onclick: () => modDialog(v) })));
}

/**
 * Adds or edits a mod. With no vehicle (a link from another tool), it asks
 * which one, out of the vehicles in use.
 */
export function modDialog(v, existing = null, prefill = null) {
  const live = store.state.vehicles.filter(x => !x.archived);
  if (!v && !live.length) { toast('Add a vehicle first, then add the mod to it.'); return null; }
  return openDialog(close => {
    const m = existing || { kind: 'part', date: today(), ...(prefill || {}) };
    const otherCurrency = !existing && prefill?.currency && prefill.cost > 0 && prefill.currency !== store.state.settings.currency ? prefill.currency : '';
    const form = h('form', { class: 'dlg-body', onsubmit: async e => {
      e.preventDefault();
      const vid = v ? v.id : read(form, 'vehicle');
      const data = { id: existing?.id, name: read(form, 'name'), kind: read(form, 'kind'), date: read(form, 'date'), cost: read(form, 'cost'), where: read(form, 'where'), note: read(form, 'note') };
      // A link pressed twice would add the same part twice: check first.
      const dup = !existing && findDuplicate(store.vehicle(vid)?.mods, { ...data, cost: quantity(data.cost, { digits: 2 }) || 0 });
      if (dup && !(await confirmDialog(`${store.vehicle(vid).name} already has “${dup.name}”, added ${fmtDate(dup.date)}.`, { title: 'Add it again?', ok: 'Add again', danger: false }))) return;
      store.saveMod(vid, data);
      toast(existing ? 'Saved' : `Added to ${store.vehicle(vid)?.name || 'the vehicle'}`);
      close(true);
    } },
    dialogHead(existing ? 'Edit mod or part' : 'Add a mod or part', close, h('span', { class: 'dlg-ico' }, icon('bolt'))),
    !v ? field('Vehicle', h('select', { name: 'vehicle' }, live.map(x => h('option', { value: x.id, selected: x.id === store.state.lastVehicleId }, x.name)))) : null,
    field('What', h('input', { type: 'text', name: 'name', required: true, maxlength: 80, value: m.name || '', placeholder: 'e.g. Fog lights, Front window tint, Phone mount', autocomplete: 'off', autofocus: true })),
    h('div', { class: 'grid2' },
      field('Kind', h('select', { name: 'kind' }, Object.entries(MOD_KINDS).map(([k, label]) => h('option', { value: k, selected: k === m.kind }, label)))),
      field('Date', h('input', { type: 'date', name: 'date', required: true, value: m.date || today() }))),
    h('div', { class: 'grid2' },
      field('Cost', numberBox('cost', m.cost > 0 ? m.cost : '', { isMoney: true, placeholder: '0.00' })),
      field('Shop or brand', h('input', { type: 'text', name: 'where', maxlength: 60, value: m.where || '', placeholder: 'e.g. Amazon, Tint shop', autocomplete: 'off' }))),
    otherCurrency ? h('p', { class: 'field-hint warn pad-x' }, `This cost is in ${otherCurrency} in the 3DP Cost Calculator, and Vehicle Log uses ${store.state.settings.currency}. Change the amount if it needs converting.`) : null,
    field('Notes', h('input', { type: 'text', name: 'note', maxlength: 300, value: m.note || '', placeholder: 'Part number, warranty, how it was fitted…', autocomplete: 'off' })),
    h('div', { class: 'dlg-actions' },
      existing ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => {
        const undo = store.removeMod(v.id, existing.id);
        close();
        if (undo) toast(`Deleted ${existing.name}`, { action: 'Undo', onAction: () => store.restoreMod(undo) });
      } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Mod or part' });
}
