// Dialogs: a task, marking it done, the calendar export and settings.
import { store, today } from './ctx.js';
import { h, icon, button, toast, openDialog, dialogHead, confirmDialog, field, segmented, downloadFile } from './ui.js';
import { GROUPS, featureOf } from './catalog.js';
import { MONTHS, DAYS, describeEvery, shortDate, describeDue, isISO } from './schedule.js';
import { buildICS, calendarEvents, CALENDAR_NAME } from './ics.js';
import { PALETTES, getPref, setPref } from './theme.js';

/** Ticks a task off today, with undo. */
export function doneNow(t) {
  const before = store.markDone(t.id, today());
  if (!before) return;
  const next = store.task(t.id)?.nextDue;
  toast(`Done: ${t.title}. Next ${next ? shortDate(next, today()) : ''}`, { action: 'Undo', onAction: () => store.restoreTaskState(before) });
}

/** Moves a task on one repeat without recording it as done, with undo. */
export function skipNow(t) {
  const before = store.skip(t.id);
  if (!before) return;
  toast(`Skipped. ${t.title} is next due ${shortDate(store.task(t.id).nextDue, today())}`, { action: 'Undo', onAction: () => store.restoreTaskState(before) });
}

const numberBox = (value, opts = {}) => h('input', { type: 'number', inputmode: 'numeric', min: opts.min ?? 1, max: opts.max, step: 1, value: value ?? '', ...opts.attrs });

/** Adds or edits a task. */
export function taskDialog(task) {
  const isNew = !task;
  const t = task || { title: '', notes: '', every: 3, unit: 'month', season: [], minutes: 0, pro: false, nextDue: today(), history: [], paused: false };
  const now = today();
  return openDialog(close => {
    let unit = t.unit;
    const season = new Set(t.season);
    const title = h('input', { type: 'text', required: true, maxlength: 120, value: t.title, autofocus: isNew, placeholder: 'e.g. Clean the bathroom fan' });
    const every = numberBox(t.every, { max: 60 });
    const due = h('input', { type: 'date', required: true, value: t.nextDue });
    const minutes = numberBox(t.minutes || '', { min: 0, max: 6000, attrs: { placeholder: 'Minutes' } });
    const notes = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'How to do it, part numbers, filter sizes…' }, t.notes);
    const pro = h('input', { type: 'checkbox', checked: t.pro });
    const paused = h('input', { type: 'checkbox', checked: t.paused });
    const preview = h('p', { class: 'preview' });
    const seasonBox = h('div', { class: 'months' });

    const readTask = () => ({
      ...t, title: title.value, notes: notes.value, every: Number(every.value) || 1, unit,
      season: unit === 'year' ? [] : [...season].sort((a, b) => a - b),
      minutes: Number(minutes.value) || 0, pro: pro.checked, paused: paused.checked,
      nextDue: isISO(due.value) ? due.value : t.nextDue,
    });
    const drawPreview = () => {
      const x = readTask();
      preview.textContent = `Next ${shortDate(x.nextDue, now)} (${describeDue(x.nextDue, now)}). After that, ${describeEvery(x).replace(/^Every/, 'every')}, counted from the day you tick it off.`;
      seasonBox.closest('.season-field')?.toggleAttribute('hidden', unit === 'year');
    };
    const drawSeason = () => seasonBox.replaceChildren(...MONTHS.map((name, i) => h('button', {
      type: 'button', class: `chip small${season.has(i + 1) ? ' on' : ''}`, 'aria-pressed': String(season.has(i + 1)), title: name,
      onclick: () => { if (season.has(i + 1)) season.delete(i + 1); else season.add(i + 1); drawSeason(); drawPreview(); },
    }, name.slice(0, 3))));
    drawSeason();
    for (const el of [every, due]) el.addEventListener('input', drawPreview);

    const doneDate = h('input', { type: 'date', value: now, max: now });
    const doneNote = h('input', { type: 'text', maxlength: 300, placeholder: 'Note (optional): cost, who did it, filter size' });

    const history = t.history.length ? h('section', { class: 'set' },
      h('h3', null, icon('history'), 'Done before'),
      h('ul', { class: 'hist' }, t.history.slice(0, 12).map(x => h('li', null,
        h('span', { class: 'num' }, shortDate(x.date, now)),
        h('span', { class: 'grow muted' }, x.note || ''),
        h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove from history', 'aria-label': `Remove ${x.date} from history`, onclick: () => { store.removeHistory(t.id, x.date); close(); taskDialog(store.task(t.id)); } }, icon('x'))))),
      t.history.length > 12 ? h('p', { class: 'muted small' }, `and ${t.history.length - 12} earlier`) : null) : null;

    const form = h('form', {
      class: 'dlg-body',
      onsubmit: e => {
        e.preventDefault();
        const saved = store.saveTask(readTask());
        close(saved);
        toast(isNew ? `Added ${saved.title}` : 'Saved');
      },
    },
    dialogHead(isNew ? 'Add a task' : 'Task', close, h('span', { class: 'dlg-ico', 'aria-hidden': 'true' }, (t.feature && featureOf(t.feature)?.emoji) || GROUPS[t.group || 'custom'].emoji)),
    field('What to do', title),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Repeats every'),
      h('div', { class: 'every' }, every, segmented([['week', 'Weeks'], ['month', 'Months'], ['year', 'Years']], unit, v => { unit = v; drawPreview(); }, { label: 'Repeat unit' }))),
    h('div', { class: 'grid2' },
      field('Next due', due),
      field('Takes about', h('span', { class: 'unit-in' }, minutes, h('span', { class: 'unit' }, 'min')))),
    h('div', { class: 'field season-field', hidden: unit === 'year' },
      h('span', { class: 'field-label' }, 'Only in these months'),
      seasonBox,
      h('span', { class: 'field-hint' }, 'Leave them all off for year-round. Useful for pools, window AC or lawn jobs.')),
    preview,
    h('div', { class: 'field options' },
      h('label', { class: 'check' }, pro, h('span', null, 'Usually a job for a pro')),
      h('label', { class: 'check' }, paused, h('span', null, 'Paused (hidden from Up next and the calendar file)'))),
    field('Notes', notes),
    isNew ? null : h('section', { class: 'set' },
      h('h3', null, icon('check'), 'Mark done'),
      h('div', { class: 'done-on' }, doneDate, doneNote,
        button('Done', {
          kind: 'soft', ico: 'check', onclick: () => {
            if (!isISO(doneDate.value)) { doneDate.reportValidity(); return; }
            const before = store.markDone(t.id, doneDate.value, doneNote.value);
            close();
            toast(`Done. Next ${shortDate(store.task(t.id).nextDue, now)}`, { action: 'Undo', onAction: () => store.restoreTaskState(before) });
          },
        })),
      h('p', { class: 'field-hint' }, 'Pick an earlier date if you did it a while ago. The next date counts on from the day you did it.')),
    history,
    h('div', { class: 'dlg-actions' },
      isNew ? null : button('Delete', {
        kind: 'ghost danger-text', ico: 'trash', onclick: () => {
          const undo = store.removeTask(t.id);
          close();
          toast(`Deleted ${t.title}`, { action: 'Undo', onAction: () => store.restoreTask(undo) });
        },
      }),
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(isNew ? 'Add task' : 'Save', { kind: 'primary', type: 'submit' })));
    drawPreview();
    return form;
  }, { label: isNew ? 'Add a task' : 'Task' });
}

/** The calendar file and how to add it to Google or Apple Calendar. */
export function exportDialog() {
  return openDialog(close => {
    const st = store.state.settings;
    const n = calendarEvents(store.state).length;
    const download = () => {
      downloadFile(`home-maintenance-${today()}.ics`, buildICS(store.state), 'text/calendar');
      toast('Calendar file downloaded');
    };
    return h('div', { class: 'dlg-body' },
      dialogHead('Add to your calendar', close, h('span', { class: 'dlg-ico', 'aria-hidden': 'true' }, icon('calendarPlus'))),
      h('p', { class: 'dlg-text' }, `One .ics file with ${n === 1 ? 'your task' : `all ${n} tasks`} as repeating all-day events, starting on each task’s next date. Paused tasks are left out.`),
      field('Reminder', h('select', { onchange: e => store.setSettings({ alarm: e.target.value }) },
        [['day', 'On the day'], ['before', 'The day before'], ['week', 'A week before'], ['none', 'No reminder']].map(([v, l]) => h('option', { value: v, selected: st.alarm === v }, l))),
      'Apple Calendar and Outlook use this. Google Calendar sets its own reminders for imported events.'),
      field('Reminder time', h('select', { onchange: e => store.setSettings({ alarmHour: Number(e.target.value) }) },
        Array.from({ length: 24 }, (_, hr) => h('option', { value: hr, selected: st.alarmHour === hr }, `${(hr % 12) || 12}:00 ${hr < 12 ? 'AM' : 'PM'}`)))),
      h('div', { class: 'row-actions pad' }, button('Download calendar file', { kind: 'primary', ico: 'download', onclick: download, disabled: !n })),
      h('section', { class: 'set how' },
        h('h3', null, h('span', { 'aria-hidden': 'true' }, '📅'), 'Google Calendar'),
        h('ol', null,
          h('li', null, 'On a computer, open calendar.google.com.'),
          h('li', null, `Make a new calendar called “${CALENDAR_NAME}”: next to “Other calendars” press +, then Create new calendar.`),
          h('li', null, 'Open Settings (the gear), then Import & export. Pick the file, choose that calendar, and press Import.'),
          h('li', null, 'It shows on your phone too once it syncs.'))),
      h('section', { class: 'set how' },
        h('h3', null, h('span', { 'aria-hidden': 'true' }, '🍎'), 'Apple Calendar'),
        h('ol', null,
          h('li', null, 'On a Mac: open the file, or use File → Import in Calendar. Pick a calendar (or make a new one) and press OK.'),
          h('li', null, 'On an iPhone or iPad: open the downloaded file from Files or Mail and tap Add All.'))),
      h('section', { class: 'set' },
        h('h3', null, icon('repeat'), 'When things change'),
        h('p', { class: 'muted small' }, 'The calendar file is a copy, so ticking a task off here doesn’t move it there. After big changes, delete the Home maintenance calendar and import a fresh file. Using its own calendar keeps that to one click.')),
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Close', { onclick: () => close() })));
  }, { label: 'Add to your calendar' });
}

export function settingsDialog() {
  return openDialog(close => {
    const st = store.state.settings;
    const t = today();
    const fileIn = h('input', {
      type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
          const text = await file.text();
          if (!(await confirmDialog('Restoring replaces your home and tasks in this browser with the ones in the file.', { title: 'Replace what’s here?', ok: 'Replace' }))) return;
          const n = store.importJSON(text);
          close();
          toast(`Restored ${n} task${n === 1 ? '' : 's'}`);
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
        h('h3', null, icon('calendar'), 'Scheduling'),
        field('Chore day', h('select', { onchange: e => store.setSettings({ choreDay: e.target.value === '' ? null : Number(e.target.value) }) },
          h('option', { value: '', selected: st.choreDay == null }, 'Any day'),
          DAYS.map((d, i) => h('option', { value: i, selected: st.choreDay === i }, d))),
        'New tasks and next dates land on this day of the week, so jobs bunch up on a day you’re home.')),
      h('section', { class: 'set' },
        h('h3', null, icon('sparkle'), 'Look'),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'), swatches),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
            segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => setPref('mode', v), { label: 'Light or dark' })))),
      h('section', { class: 'set' },
        h('h3', null, icon('download'), 'Your data'),
        h('p', { class: 'muted small' }, 'Everything is saved in this browser only. Download a backup now and then, and use it to move to another device.'),
        h('div', { class: 'row-actions' },
          button('Download backup', { kind: 'small', ico: 'download', onclick: () => { downloadFile(`home-maintenance-${t}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }),
          fileIn),
        h('div', { class: 'danger-zone' },
          button('Start over', {
            kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
              if (!(await confirmDialog('This deletes your home and every task and its history from this browser. Download a backup first if you might want them back.', { title: 'Start over?', ok: 'Delete everything' }))) return;
              store.clear();
              close();
              location.hash = '#/';
              toast('Everything was deleted');
            },
          }))),
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Done', { kind: 'primary', onclick: () => close() })));
  }, { label: 'Settings' });
}

