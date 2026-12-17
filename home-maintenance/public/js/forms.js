// Dialogs: a task, marking it done, the calendar export and settings.
import { store, today, money } from './ctx.js';
import { h, icon, button, toast, openDialog, dialogHead, confirmDialog, field, segmented, downloadFile, plural } from './ui.js';
import { GROUPS, FEATURES, featureOf } from './catalog.js';
import { appliancesFor, amount } from './store.js';
import { REHIRE, prosFor } from './pros.js';
import { CURRENCIES, currencySymbol } from './money.js';
import { loadSync, saveSync, subscribeUrl, webcalUrl, unpublish, TOKEN_URL } from './sync.js';
import { syncNow, syncStatus } from './autosync.js';
import { MONTHS, DAYS, describeEvery, shortDate, describeDue, isISO } from './schedule.js';
import { buildICS, calendarEvents, warrantyEvents, CALENDAR_NAME } from './ics.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { billLink } from '../../../subscription-tracker/public/js/prefill.js';

/** Where Subscription Tracker is, from this page (home-maintenance/public/). */
const SUBS_URL = '../../subscription-tracker/public/';

/** A job you pay a service to do (lawn care, pest control), as a bill for Subscription Tracker. */
export const serviceBill = t => ({ name: t.title, every: t.every, unit: t.unit, next: t.nextDue, category: 'home', notes: 'A service from Home Maintenance Calendar', from: 'Home Maintenance Calendar' });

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
    const doneNote = h('input', { type: 'text', maxlength: 300, placeholder: 'Note (optional): who did it, what you used' });
    const moneyBox = (value, attrs = {}) => h('span', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(store.state.settings.currency)),
      h('input', { type: 'text', inputmode: 'decimal', value: value ?? '', placeholder: '0.00', ...attrs }));
    const doneCost = moneyBox('', { 'aria-label': 'Cost' });
    const spent = t.history.reduce((n, x) => n + (x.cost || 0), 0);
    const apps = isNew ? [] : appliancesFor(store.state, t);
    const pros = isNew ? [] : prosFor(store.state, { taskId: t.id });
    const prosNote = pros.length ? h('p', { class: 'muted small' }, icon('users'), ' Done by ', pros.map(({ pro }, i) => [i ? ', ' : '',
      h('a', { href: '#/pros', onclick: () => close() }, pro.name), pro.rehire ? ` (${REHIRE[pro.rehire].toLowerCase()})` : ''])) : null;

    const history = t.history.length ? h('section', { class: 'set' },
      h('h3', null, icon('history'), 'Done before', spent ? h('span', { class: 'muted small spent' }, `${money(spent)} spent in all`) : null),
      h('ul', { class: 'hist' }, t.history.slice(0, 12).map(x => h('li', null,
        h('span', { class: 'num hist-date' }, shortDate(x.date, now)),
        h('span', { class: 'grow muted' }, x.note || ''),
        h('span', { class: 'hist-cost' }, moneyBox(x.cost ?? '', {
          'aria-label': `Cost on ${x.date}`,
          onchange: e => { const v = amount(e.target.value); store.updateHistory(t.id, x.date, { cost: v }); e.target.value = v ?? ''; },
        })),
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
    apps.length ? h('div', { class: 'app-box' }, apps.map(a => h('p', null,
      h('span', { 'aria-hidden': 'true' }, featureOf(a.feature)?.emoji || '🔧'), ' ', h('strong', null, a.name), ': ',
      [[a.brand, a.model].filter(Boolean).join(' '), a.filter ? `filter or part ${a.filter}` : null, a.serial ? `serial ${a.serial}` : null].filter(Boolean).join(' · ') || 'no details yet',
      ' ', h('button', { type: 'button', class: 'linkish small', onclick: () => { close(); applianceDialog(a); } }, 'Edit')))) : null,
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
      !isNew ? h('p', { class: 'muted small' }, 'Paying a service for this on a schedule? ', h('a', { href: billLink(SUBS_URL, serviceBill(t)), target: '_blank', rel: 'noopener' }, 'Track it as a bill'), ' in Subscription Tracker.') : null,
      h('label', { class: 'check' }, paused, h('span', null, 'Paused (hidden from Up next and the calendar file)'))),
    field('Notes', notes),
    isNew ? null : h('section', { class: 'set' },
      h('h3', null, icon('check'), 'Mark done'),
      h('div', { class: 'done-on' }, doneDate, doneCost, doneNote,
        button('Done', {
          kind: 'soft', ico: 'check', onclick: () => {
            if (!isISO(doneDate.value)) { doneDate.reportValidity(); return; }
            const before = store.markDone(t.id, doneDate.value, doneNote.value, doneCost.querySelector('input').value);
            close();
            toast(`Done. Next ${shortDate(store.task(t.id).nextDue, now)}`, { action: 'Undo', onAction: () => store.restoreTaskState(before) });
          },
        })),
      h('p', { class: 'field-hint' }, 'Pick an earlier date if you did it a while ago. Add the cost (parts, a service call) to see yearly totals.')),
    history,
    prosNote,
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

/** The calendar link or file, and how to add it to Google or Apple Calendar. */
export function exportDialog({ mode } = {}) {
  return openDialog(close => {
    const st = store.state.settings;
    const n = calendarEvents(store.state).length;
    const w = warrantyEvents(store.state).length;
    let tab = mode || 'link';
    const body = h('div');
    const what = `${n === 1 ? 'your task' : `all ${n} tasks`} as repeating all-day events${w ? `, plus ${plural(w, 'warranty end date')}` : ''}`;

    const reminder = h('div', { class: 'grid2' },
      field('Reminder', h('select', { onchange: e => store.setSettings({ alarm: e.target.value }) },
        [['day', 'On the day'], ['before', 'The day before'], ['week', 'A week before'], ['none', 'No reminder']].map(([v, l]) => h('option', { value: v, selected: st.alarm === v }, l))),
      'Apple Calendar and Outlook use this. Google sets its own.'),
      field('Reminder time', h('select', { onchange: e => store.setSettings({ alarmHour: Number(e.target.value) }) },
        Array.from({ length: 24 }, (_, hr) => h('option', { value: hr, selected: st.alarmHour === hr }, `${(hr % 12) || 12}:00 ${hr < 12 ? 'AM' : 'PM'}`)))));

    const copy = async (text, label) => {
      try { await navigator.clipboard.writeText(text); toast(`${label} copied`); } catch { toast('Couldn’t copy. Select the link and copy it yourself.'); }
    };

    const linkTab = () => {
      const sync = loadSync();
      const url = subscribeUrl(sync);
      if (!sync || !url) {
        const token = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'ghp_…', 'aria-label': 'GitHub token' });
        const err = h('p', { class: 'field-hint warn', hidden: !sync?.error }, sync?.error || '');
        const connect = button('Make my link', {
          kind: 'primary', ico: 'calendarPlus', onclick: async () => {
            const v = token.value.trim();
            if (!v) { token.focus(); return; }
            saveSync({ token: v, gistId: '', login: '', lastSync: '', error: '' });
            connect.disabled = true;
            try { await syncNow(); draw(); toast('Your calendar link is ready'); } catch (e) { saveSync(null); err.textContent = e.message; err.hidden = false; connect.disabled = false; }
          },
        });
        return [
          h('p', { class: 'dlg-text' }, `A private web address for ${what}. Your calendar app checks it every few hours, so ticking a job off here moves it there too.`),
          h('p', { class: 'muted small' }, 'This site has no server of its own, so the calendar is kept as a secret gist (a hidden file) on your GitHub account. You need a GitHub token that can only make gists:'),
          h('ol', { class: 'steps' },
            h('li', null, h('a', { href: TOKEN_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Open GitHub’s new token page'), ' (it opens with the “gist” box already ticked).'),
            h('li', null, 'Pick an expiry (“No expiration” keeps the link working), scroll down and press Generate token.'),
            h('li', null, 'Copy the token and paste it here.')),
          field('GitHub token', token, 'It stays in this browser only and isn’t in backups.'),
          err,
          h('div', { class: 'row-actions' }, connect),
          reminder,
        ];
      }
      const status = syncStatus.state === 'saving' ? 'Updating…' : sync.error ? sync.error : sync.lastSync ? `Updated ${new Date(sync.lastSync).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : '';
      return [
        h('p', { class: 'dlg-text' }, `Your link has ${what}. It updates a few seconds after every change here; calendar apps re-check it every few hours (Google can take up to a day).`),
        h('div', { class: 'link-box' },
          h('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Calendar link', onfocus: e => e.target.select() }),
          button('Copy', { kind: 'primary', ico: 'copy', onclick: () => copy(url, 'Link') })),
        h('p', { class: `small ${sync.error ? 'warn-text' : 'muted'}` }, status, ' ', h('button', { type: 'button', class: 'linkish', onclick: async () => { try { await syncNow(); toast('Calendar link updated'); } catch (e) { toast(e.message); } draw(); } }, 'Update now')),
        h('section', { class: 'set how' },
          h('h3', null, h('span', { 'aria-hidden': 'true' }, '📅'), 'Google Calendar'),
          h('ol', null,
            h('li', null, 'On a computer, open calendar.google.com.'),
            h('li', null, 'Next to “Other calendars” press +, then From URL.'),
            h('li', null, 'Paste the link and press Add calendar. It shows on your phone too.'))),
        h('section', { class: 'set how' },
          h('h3', null, h('span', { 'aria-hidden': 'true' }, '🍎'), 'Apple Calendar'),
          h('ol', null,
            h('li', null, 'On an iPhone, iPad or Mac, ', h('a', { href: webcalUrl(url) }, 'open the link in Calendar'), ' and press Subscribe.'),
            h('li', null, 'Or on a Mac: File → New Calendar Subscription, and paste the link.'),
            h('li', null, 'Set Auto-refresh to every hour or every day.'))),
        reminder,
        h('section', { class: 'set' },
          h('h3', null, icon('alert'), 'Keep the link to yourself'),
          h('p', { class: 'muted small' }, 'Anyone who has the link can see the list of jobs (nothing else). To stop it, disconnect: the gist is deleted and the link stops working.'),
          h('div', { class: 'row-actions' }, button('Disconnect and delete the link', {
            kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
              if (!(await confirmDialog('The calendar link stops working and the subscribed calendar empties. You can make a new link any time.', { title: 'Delete the calendar link?', ok: 'Delete link' }))) return;
              try { await unpublish(loadSync()); } catch (e) { toast(e.message); return; }
              saveSync(null);
              draw();
              toast('Calendar link deleted');
            },
          }))),
      ];
    };

    const fileTab = () => [
      h('p', { class: 'dlg-text' }, `One .ics file with ${what}, starting on each task’s next date. Paused tasks are left out. It’s a copy: it won’t move when you tick things off here.`),
      reminder,
      h('div', { class: 'row-actions pad' }, button('Download calendar file', {
        kind: 'primary', ico: 'download', disabled: !n,
        onclick: () => { downloadFile(`home-maintenance-${today()}.ics`, buildICS(store.state), 'text/calendar'); toast('Calendar file downloaded'); },
      })),
      h('section', { class: 'set how' },
        h('h3', null, h('span', { 'aria-hidden': 'true' }, '📅'), 'Google Calendar'),
        h('ol', null,
          h('li', null, 'On a computer, open calendar.google.com.'),
          h('li', null, `Make a new calendar called “${CALENDAR_NAME}”: next to “Other calendars” press +, then Create new calendar.`),
          h('li', null, 'Open Settings (the gear), then Import & export. Pick the file, choose that calendar, and press Import.'))),
      h('section', { class: 'set how' },
        h('h3', null, h('span', { 'aria-hidden': 'true' }, '🍎'), 'Apple Calendar'),
        h('ol', null,
          h('li', null, 'On a Mac: open the file, or use File → Import in Calendar.'),
          h('li', null, 'On an iPhone or iPad: open the downloaded file from Files or Mail and tap Add All.'))),
    ];

    const draw = () => body.replaceChildren(
      h('div', { class: 'pad-tabs' }, segmented([['link', 'Link that updates itself'], ['file', 'Download a file']], tab, v => { tab = v; draw(); }, { label: 'How to add it' })),
      ...(tab === 'link' ? linkTab() : fileTab()));
    draw();
    const onSync = () => { if (body.isConnected && tab === 'link') draw(); };
    document.addEventListener('hm-sync', onSync);
    return h('div', { class: 'dlg-body' },
      dialogHead('Add to your calendar', () => { document.removeEventListener('hm-sync', onSync); close(); }, h('span', { class: 'dlg-ico', 'aria-hidden': 'true' }, icon('calendarPlus'))),
      body,
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Close', { onclick: () => { document.removeEventListener('hm-sync', onSync); close(); } })));
  }, { label: 'Add to your calendar' });
}

/** Adds or edits an appliance. preset: { feature, name } for a new one. */
export function applianceDialog(a, preset = {}) {
  const isNew = !a;
  const x = a || { name: preset.name || '', feature: preset.feature || '', brand: '', model: '', serial: '', filter: '', installed: '', warrantyUntil: '', notes: '' };
  return openDialog(close => {
    const text = (value, attrs = {}) => h('input', { type: 'text', value, maxlength: 120, ...attrs });
    const name = text(x.name, { required: true, autofocus: isNew, placeholder: 'e.g. Furnace' });
    const feature = h('select', null, h('option', { value: '' }, 'Something else'),
      Object.entries(GROUPS).filter(([k]) => k !== 'custom' && k !== 'general').map(([gk, g]) => h('optgroup', { label: g.label },
        FEATURES.filter(f => f.group === gk).map(f => h('option', { value: f.key, selected: f.key === x.feature }, f.label)))));
    feature.addEventListener('change', () => { if (!name.value.trim()) name.value = featureOf(feature.value)?.label || ''; });
    const brand = text(x.brand, { placeholder: 'e.g. Carrier' });
    const model = text(x.model, { placeholder: 'On the rating plate' });
    const serial = text(x.serial);
    const filter = text(x.filter, { placeholder: 'e.g. 16x25x1 MERV 8' });
    const installed = h('input', { type: 'date', value: x.installed });
    const warranty = h('input', { type: 'date', value: x.warrantyUntil });
    const notes = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'Who installed it, the service company’s number, where the manual is…' }, x.notes);
    const years = n => button(`${n} yr`, { kind: 'small ghost', onclick: () => {
      const from = installed.value || today();
      const [y, m, d] = from.split('-');
      warranty.value = `${Number(y) + n}-${m}-${d === '29' && m === '02' ? '28' : d}`;
    } });
    return h('form', {
      class: 'dlg-body', onsubmit: e => {
        e.preventDefault();
        const saved = store.saveAppliance({ ...x, name: name.value, feature: feature.value, brand: brand.value, model: model.value, serial: serial.value, filter: filter.value, installed: installed.value, warrantyUntil: warranty.value, notes: notes.value });
        close(saved);
        toast(isNew ? `Added ${saved.name}` : 'Saved');
      },
    },
    dialogHead(isNew ? 'Add an appliance' : x.name, close, h('span', { class: 'dlg-ico', 'aria-hidden': 'true' }, featureOf(x.feature)?.emoji || '🔧')),
    h('div', { class: 'grid2' }, field('Name', name), field('What it is', feature, 'Links it to the matching tasks.')),
    h('div', { class: 'grid2' }, field('Brand', brand), field('Model number', model)),
    h('div', { class: 'grid2' }, field('Serial number', serial), field('Filter, bulb or part size', filter)),
    h('div', { class: 'grid2' }, field('Installed or bought', installed),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Warranty until'), warranty,
        h('div', { class: 'row-actions' }, h('span', { class: 'field-hint' }, 'From the install date:'), years(1), years(5), years(10)))),
    field('Notes', notes),
    h('div', { class: 'dlg-actions' },
      isNew ? null : button('Delete', {
        kind: 'ghost danger-text', ico: 'trash', onclick: () => {
          const undo = store.removeAppliance(x.id);
          close();
          toast(`Deleted ${x.name}`, { action: 'Undo', onAction: () => store.restoreAppliance(undo) });
        },
      }),
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(isNew ? 'Add' : 'Save', { kind: 'primary', type: 'submit' })));
  }, { label: isNew ? 'Add an appliance' : x.name });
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
        h('h3', null, icon('calendar'), 'Scheduling and money'),
        field('Chore day', h('select', { onchange: e => store.setSettings({ choreDay: e.target.value === '' ? null : Number(e.target.value) }) },
          h('option', { value: '', selected: st.choreDay == null }, 'Any day'),
          DAYS.map((d, i) => h('option', { value: i, selected: st.choreDay === i }, d))),
        'New tasks and next dates land on this day of the week, so jobs bunch up on a day you’re home.'),
        field('Currency', h('select', { onchange: e => store.setSettings({ currency: e.target.value }) },
          Object.entries(CURRENCIES).map(([k, label]) => h('option', { value: k, selected: k === st.currency }, `${k} · ${label}`))))),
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

