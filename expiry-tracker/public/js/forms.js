// Dialogs: add or change an item, mark it renewed, the calendar file and settings.
import { store, today } from './ctx.js';
import { h, icon, button, toast, openDialog, dialogHead, confirmDialog, field, segmented, downloadFile } from './ui.js';
import { KINDS, GROUPS, LEADS, kindOf } from './kinds.js';
import { isISO, longDate, describeEvery } from './dates.js';
import { hasNumber, suggestNext, nameOf, people, status } from './store.js';
import { buildICS, calendarEvents, CALENDAR_NAME } from './ics.js';
import { PALETTES, getPref, setPref } from './theme.js';

const NUMBER_NOTE = 'That looks like an ID or account number. Only names and dates are kept here, so it will be taken out.';

/** Add (item null) or change an item. preset: { kind } for a new one. */
export function itemDialog(item, preset = {}) {
  const isNew = !item;
  const d = item ? { ...item } : { kind: preset.kind || 'other', label: '', person: '', expires: '', link: '', renewing: false };
  const k0 = kindOf(d.kind);
  if (isNew) Object.assign(d, { lead: k0.lead, every: k0.every, unit: k0.unit, label: preset.kind ? k0.label : '' });
  const names = people(store.state);

  return openDialog(close => {
    const warn = h('p', { class: 'field-hint warn-text', hidden: true }, NUMBER_NOTE);
    const checkNumbers = () => { warn.hidden = !(hasNumber(labelIn.value) || hasNumber(personIn.value)); };

    const kindSel = h('select', {
      onchange: e => {
        const prev = kindOf(d.kind);
        const k = kindOf(e.target.value);
        // Follow the new kind's name and timings unless they were changed by hand.
        if (!labelIn.value.trim() || labelIn.value === prev.label) labelIn.value = k.label === 'Something else' ? '' : k.label;
        if (Number(leadSel.value) === prev.lead) leadSel.value = String(k.lead);
        if (Number(everyIn.value) === prev.every && unit === prev.unit) { everyIn.value = k.every || ''; unit = k.unit; drawUnit(); }
        d.kind = k.key;
        tipEl.textContent = k.tip;
        tipEl.hidden = !k.tip;
      },
    }, Object.entries(GROUPS).map(([g, info]) => h('optgroup', { label: info.label },
      KINDS.filter(k => k.group === g).map(k => h('option', { value: k.key, selected: k.key === d.kind }, `${k.emoji} ${k.label}`)))));
    const labelIn = h('input', { type: 'text', value: d.label, maxlength: 80, placeholder: k0.key === 'other' ? 'Library card, gym, warranty…' : k0.label, autofocus: isNew, oninput: checkNumbers, autocomplete: 'off' });
    const personIn = h('input', { type: 'text', value: d.person, maxlength: 40, list: 'et-people', placeholder: 'Whose is it? (optional)', oninput: checkNumbers, autocomplete: 'off' });
    const dateIn = h('input', { type: 'date', value: d.expires, required: true });
    const leadSel = h('select', null, LEADS.map(([v, l]) => h('option', { value: v, selected: v === d.lead }, l)),
      LEADS.some(([v]) => v === d.lead) ? null : h('option', { value: d.lead, selected: true }, `${d.lead} days before`));
    const everyIn = h('input', { type: 'number', min: 0, max: 120, step: 1, value: d.every || '', placeholder: '–', 'aria-label': 'Renews every' });
    let unit = d.unit;
    const unitBox = h('span');
    const drawUnit = () => unitBox.replaceChildren(segmented([['month', 'months'], ['year', 'years']], unit, v => { unit = v; }, { label: 'Months or years', small: true }));
    drawUnit();
    const linkIn = h('input', { type: 'url', value: d.link, placeholder: 'https://…', autocomplete: 'off' });
    const renewingIn = h('input', { type: 'checkbox', checked: d.renewing });
    const tipEl = h('p', { class: 'app-box', hidden: !k0.tip }, k0.tip);

    const submit = e => {
      e.preventDefault();
      if (!isISO(dateIn.value)) { dateIn.focus(); toast('Pick the expiry date'); return; }
      if (linkIn.value.trim() && !/^https?:\/\//i.test(linkIn.value.trim())) { linkIn.focus(); toast('The renewal page needs to start with https://'); return; }
      const saved = store.saveItem({
        id: item?.id, kind: d.kind, label: labelIn.value, person: personIn.value, expires: dateIn.value,
        lead: Number(leadSel.value), every: Number(everyIn.value) || 0, unit, link: linkIn.value, renewing: renewingIn.checked,
      });
      close();
      const removed = hasNumber(labelIn.value) || hasNumber(personIn.value);
      toast(removed ? `Saved ${nameOf(saved)}. A number was taken out.` : isNew ? `Added ${nameOf(saved)}` : 'Saved');
    };

    return h('form', { class: 'dlg-body', onsubmit: submit },
      dialogHead(isNew ? 'Add a renewal date' : `Edit ${item.label}`, close, h('span', { class: 'dlg-ico', 'aria-hidden': 'true' }, kindOf(d.kind).emoji)),
      field('What is it', kindSel),
      tipEl,
      h('div', { class: 'grid2' },
        field('Name', labelIn, 'Shows in your list and calendar.'),
        field('Whose', personIn, names.length ? null : 'Handy when you track a whole family.')),
      h('datalist', { id: 'et-people' }, names.map(n => h('option', { value: n }))),
      warn,
      h('div', { class: 'grid2' },
        field('Expires on', dateIn, 'The date printed on it, or the renewal date on the policy or card.'),
        field('Remind me', leadSel, 'When to start renewing.')),
      field('Usually renews every', h('div', { class: 'every' }, everyIn, unitBox), 'Used to suggest the next date when you mark it renewed. Leave empty if it varies.'),
      field('Renewal page (optional)', linkIn, 'A link to where you renew it, like your state’s BMV or the insurer’s site.'),
      h('label', { class: 'check' }, renewingIn, h('span', null, h('strong', null, 'Renewal sent'), h('span', { class: 'muted small block' }, 'You’ve applied and are waiting for the new one. Stops the “time to renew” nudge.'))),
      h('p', { class: 'muted small' }, icon('ban'), ' Dates only: don’t type ID, licence, plate, policy or member numbers.'),
      h('div', { class: 'dlg-actions' },
        isNew ? null : button('Delete', {
          kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
            if (!(await confirmDialog(`${nameOf(item)} and its renewal history will be deleted from this browser.`, { title: 'Delete it?' }))) return;
            const undo = store.removeItem(item.id);
            close();
            toast('Deleted', { action: 'Undo', onAction: () => store.restoreItem(undo) });
          },
        }),
        isNew ? null : button(item.archived ? 'Bring back' : 'Archive', {
          kind: 'small ghost', ico: item.archived ? 'undo' : 'pause', title: 'Archived things are kept but left out of reminders',
          onclick: () => { store.saveItem({ id: item.id, archived: !item.archived }); close(); toast(item.archived ? 'Brought back' : 'Archived'); },
        }),
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(isNew ? 'Add' : 'Save', { kind: 'primary', type: 'submit' })),
      !isNew && item.history.length ? h('section', { class: 'set' },
        h('h3', null, icon('history'), 'Renewal history'),
        h('ul', { class: 'hist' }, item.history.map(x => h('li', null,
          h('span', { class: 'hist-date num' }, longDate(x.on)),
          h('span', { class: 'muted small' }, x.from && x.to ? `${longDate(x.from)} → ${longDate(x.to)}` : x.to ? `Now ${longDate(x.to)}` : ''))))) : null);
  }, { label: isNew ? 'Add a renewal date' : 'Edit' });
}

/** Mark an item renewed with its new expiry date. */
export function renewDialog(item) {
  const t = today();
  const suggested = suggestNext(item, t);
  return openDialog(close => {
    const dateIn = h('input', { type: 'date', value: suggested, min: t, required: true, autofocus: true });
    const st = status(item, t);
    return h('form', {
      class: 'dlg-body', onsubmit: e => {
        e.preventDefault();
        if (!isISO(dateIn.value)) { dateIn.focus(); return; }
        const before = store.markRenewed(item.id, dateIn.value, t);
        close();
        toast(`${nameOf(item)} is good until ${longDate(dateIn.value)}`, { action: 'Undo', onAction: () => before && store.restoreItemState(before) });
      },
    },
    dialogHead(`Renewed ${item.label}?`, close, h('span', { class: 'dlg-ico', 'aria-hidden': 'true' }, icon('check'))),
    h('p', { class: 'dlg-text' }, item.expires ? `It ${st === 'expired' ? 'expired' : 'expires'} on ${longDate(item.expires)}. Enter the new expiry date from the new ${item.label.toLowerCase().includes('insurance') ? 'policy' : 'card or sticker'}.` : 'Enter the new expiry date.'),
    field('New expiry date', dateIn, suggested ? `Suggested because it usually renews ${describeEvery(item).toLowerCase()}. Check it against the new one.` : null),
    st !== 'renewing' && st !== 'ok' ? h('p', { class: 'muted small' }, 'Applied but still waiting for it? ',
      h('button', { type: 'button', class: 'linkish', onclick: () => { store.setRenewing(item.id, true); close(); toast('Marked as renewal sent'); } }, 'Mark the renewal as sent'), ' instead.') : null,
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button('Save new date', { kind: 'primary', type: 'submit' })));
  }, { label: 'Mark renewed' });
}

/** Download the calendar file. */
export function exportDialog() {
  return openDialog(close => {
    const st = store.state.settings;
    const body = h('div');
    const draw = () => {
      const n = calendarEvents(store.state).length;
      body.replaceChildren(
        h('p', { class: 'dlg-text' }, n
          ? `One .ics file with ${n === 1 ? 'one event' : `${n} all-day events`}: each expiry date, and the day to start renewing. Things already expired or archived are left out. It’s a copy, so download a new one after you add or renew something; events keep the same IDs, so a re-import updates them.`
          : 'Nothing to add yet: add an expiry date first.'),
        h('p', { class: 'muted small' }, 'Only names and dates go in the file.'),
        h('div', { class: 'grid2' },
          field('Reminder', h('select', { onchange: e => store.setSettings({ alarm: e.target.value }) },
            [['day', 'On the day'], ['before', 'The day before'], ['week', 'A week before'], ['none', 'No reminder']].map(([v, l]) => h('option', { value: v, selected: st.alarm === v }, l))),
          'Apple Calendar and Outlook use this. Google sets its own.'),
          field('Reminder time', h('select', { onchange: e => store.setSettings({ alarmHour: Number(e.target.value) }) },
            Array.from({ length: 24 }, (_, hr) => h('option', { value: hr, selected: st.alarmHour === hr }, `${(hr % 12) || 12}:00 ${hr < 12 ? 'AM' : 'PM'}`))))),
        h('div', { class: 'row-actions pad' }, button('Download calendar file', {
          kind: 'primary', ico: 'download', disabled: !n,
          onclick: () => { downloadFile(`renewals-${today()}.ics`, buildICS(store.state), 'text/calendar'); toast('Calendar file downloaded'); },
        })),
        h('section', { class: 'set how' },
          h('h3', null, h('span', { 'aria-hidden': 'true' }, '📅'), 'Google Calendar'),
          h('ol', null,
            h('li', null, 'On a computer, open calendar.google.com.'),
            h('li', null, `Make a calendar called “${CALENDAR_NAME}”: next to “Other calendars” press +, then Create new calendar.`),
            h('li', null, 'Open Settings (the gear), then Import & export. Pick the file, choose that calendar, and press Import.'))),
        h('section', { class: 'set how' },
          h('h3', null, h('span', { 'aria-hidden': 'true' }, '🍎'), 'Apple Calendar'),
          h('ol', null,
            h('li', null, 'On a Mac: open the file, or use File → Import in Calendar.'),
            h('li', null, 'On an iPhone or iPad: open the downloaded file from Files or Mail and tap Add All.'))),
        h('p', { class: 'muted small' }, 'The dhingyTools home page’s Calendar button can also put these dates in one file with your other tools.'));
    };
    draw();
    return h('div', { class: 'dlg-body' },
      dialogHead('Add to your calendar', close, h('span', { class: 'dlg-ico', 'aria-hidden': 'true' }, icon('calendarPlus'))),
      body,
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Close', { onclick: () => close() })));
  }, { label: 'Add to your calendar' });
}

export function settingsDialog() {
  return openDialog(close => {
    const t = today();
    const fileIn = h('input', {
      type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
          const text = await file.text();
          if (!(await confirmDialog('Restoring replaces the list in this browser with the one in the file.', { title: 'Replace what’s here?', ok: 'Replace' }))) return;
          const n = store.importJSON(text);
          close();
          toast(`Restored ${n} item${n === 1 ? '' : 's'}`);
        } catch (err) {
          toast(err instanceof SyntaxError ? 'That file isn’t a backup (it isn’t valid JSON).' : err.message);
        }
      },
    });
    const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour scheme' });
    const drawPalettes = () => swatches.replaceChildren(...Object.entries(PALETTES).map(([k, p]) => h('button', {
      type: 'button', class: 'swatch', role: 'radio', title: p.label, 'aria-label': p.label, 'aria-checked': String(getPref('palette') === k),
      style: { background: `linear-gradient(135deg, ${p.swatch[0]} 50%, ${p.swatch[1]} 50%)` },
      onclick: () => { setPref('palette', k); drawPalettes(); },
    })));
    drawPalettes();

    return h('div', { class: 'dlg-body' },
      dialogHead('Settings', close),
      h('section', { class: 'set' },
        h('h3', null, icon('sparkle'), 'Look'),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'), swatches),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
            segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => setPref('mode', v), { label: 'Light or dark' })))),
      h('section', { class: 'set' },
        h('h3', null, icon('download'), 'Your data'),
        h('p', { class: 'muted small' }, 'Everything is saved in this browser only, and it’s only names and dates. Download a backup now and then, and use it to move to another device. The home page’s Backup button includes it too.'),
        h('div', { class: 'row-actions' },
          button('Download backup', { kind: 'small', ico: 'download', onclick: () => { downloadFile(`expiry-tracker-${t}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }),
          fileIn),
        h('div', { class: 'danger-zone' },
          button('Start over', {
            kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
              if (!(await confirmDialog('This deletes every date and its renewal history from this browser. Download a backup first if you might want them back.', { title: 'Start over?', ok: 'Delete everything' }))) return;
              store.clear();
              close();
              location.hash = '#/';
              toast('Everything was deleted');
            },
          }))),
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Done', { kind: 'primary', onclick: () => close() })));
  }, { label: 'Settings' });
}

