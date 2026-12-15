// Dialogs: adding or changing food, and settings.
import { store, today, rerender } from './ctx.js';
import { PLACES, UNITS, amount } from './store.js';
import { guessPlace, guessEmoji, emojiFor } from './stock.js';
import { addDays, addMonths, dateText } from './dates.js';
import { h, icon, button, plural, toast, openDialog, dialogHead, confirmDialog, field, segmented, downloadFile } from './ui.js';
import { PALETTES, getPref, setPref } from './theme.js';

const EMOJIS = ['🥫', '🥛', '🧀', '🥚', '🧈', '🍗', '🥩', '🥓', '🐟', '🍤', '🍞', '🍚', '🍝', '🫘', '🥔', '🧅', '🧄', '🥕', '🥦', '🥬', '🍅', '🍎', '🍌', '🫐', '🍓', '🍋', '🥣', '🍕', '🍨', '🧊', '🍱', '🥟', '☕', '🧃', '🍯', '🥜'];

/** Quick use-by picks: [label, date]. */
function datePicks(t) {
  return [['3 days', addDays(t, 3)], ['1 week', addDays(t, 7)], ['2 weeks', addDays(t, 14)], ['1 month', addMonths(t, 1)], ['3 months', addMonths(t, 3)], ['6 months', addMonths(t, 6)], ['1 year', addMonths(t, 12)]];
}

/**
 * Adds food, or changes it. `existing` may be a saved item, or a draft
 * (a saved item with changes, for "Freeze" and "Restocked").
 * opts: { title, focus: 'useBy' | 'qty', restock }.
 */
export function itemDialog(existing = null, opts = {}) {
  const saved = existing?.id ? store.item(existing.id) : null;
  const it = { place: 'pantry', unit: '', ...(existing || {}) };
  const t = today();
  let place = it.place;
  let emoji = it.emoji || '';
  let placeTouched = !!saved;

  return openDialog(close => {
    const name = h('input', { type: 'text', name: 'name', required: true, maxlength: 80, value: it.name || '', placeholder: 'e.g. Chicken thighs', autocomplete: 'off', autofocus: !opts.focus });
    const qty = h('input', { type: 'text', name: 'qty', inputmode: 'decimal', value: it.qty != null ? String(it.qty) : '', placeholder: 'Some', 'aria-label': 'How many', autofocus: opts.focus === 'qty' });
    const unit = h('select', { name: 'unit', 'aria-label': 'Unit' }, UNITS.map(([id, one, many]) => h('option', { value: id, selected: id === it.unit }, id ? many : 'items (count)')));
    const lowAt = h('input', { type: 'text', name: 'lowAt', inputmode: 'decimal', value: it.lowAt != null ? String(it.lowAt) : '', placeholder: 'Only when it runs out' });
    const useBy = h('input', { type: 'date', name: 'useBy', value: it.useBy || '', autofocus: opts.focus === 'useBy', oninput: () => drawPicks() });
    const notes = h('input', { type: 'text', name: 'notes', maxlength: 300, value: it.notes || '', placeholder: 'e.g. Opened Dec 12, top shelf, for Sunday chili', autocomplete: 'off' });

    const picks = h('div', { class: 'chips date-picks', role: 'group', 'aria-label': 'Quick use-by dates' });
    const drawPicks = () => picks.replaceChildren(
      ...datePicks(t).map(([label, d]) => h('button', { type: 'button', class: `chip small${useBy.value === d ? ' on' : ''}`, title: dateText(d, t), onclick: () => { useBy.value = d; drawPicks(); } }, label)),
      useBy.value ? h('button', { type: 'button', class: 'chip small ghost', onclick: () => { useBy.value = ''; drawPicks(); } }, 'No date') : null);
    drawPicks();

    const placePick = h('div');
    const drawPlace = () => placePick.replaceChildren(segmented(PLACES.map(p => [p.id, `${p.emoji} ${p.name}`]), place, v => { place = v; placeTouched = true; }, { label: 'Where it is' }));
    drawPlace();

    const emojiRow = h('div', { class: 'emojis', role: 'radiogroup', 'aria-label': 'Picture' });
    const drawEmojis = () => {
      const auto = guessEmoji(name.value);
      emojiRow.replaceChildren(...[...new Set([emoji || auto, ...EMOJIS].filter(Boolean))].slice(0, 30).map(e => h('button', {
        type: 'button', class: 'emoji-btn', role: 'radio', 'aria-checked': String(e === (emoji || auto)), 'aria-label': e,
        onclick: () => { emoji = e; drawEmojis(); },
      }, e)));
    };
    drawEmojis();
    name.addEventListener('input', () => {
      if (!placeTouched && name.value.trim()) { const g = guessPlace(name.value, place); if (g !== place) { place = g; drawPlace(); } }
      drawEmojis();
    });

    const data = () => ({
      ...(saved ? { id: saved.id } : {}),
      name: name.value, emoji: emoji || guessEmoji(name.value), place, qty: qty.value, unit: unit.value,
      useBy: useBy.value, lowAt: lowAt.value, notes: notes.value, addedOn: saved?.addedOn || t,
    });
    const save = (again = false) => {
      if (!name.value.trim()) { name.focus(); name.reportValidity?.(); return; }
      if (qty.value.trim() && amount(qty.value) == null) { qty.focus(); toast('How many should be a number, like 2 or 1.5. Leave it empty for “some”.'); return; }
      const out = store.saveItem(data());
      if (!out) { toast('That’s as many things as this can keep. Remove some first.'); return; }
      if (again) {
        close();
        toast(`Added ${out.name}`);
        itemDialog({ place: out.place });
        return;
      }
      close(out);
      toast(saved ? (opts.restock ? `Restocked ${out.name}` : `Saved ${out.name}`) : `Added ${out.name}`);
    };

    const title = opts.title || (saved ? 'Edit' : 'Add food');
    return h('form', { class: 'dlg-body', onsubmit: e => { e.preventDefault(); save(false); } },
      dialogHead(title, close, h('span', { class: 'dlg-ico emoji', 'aria-hidden': 'true' }, saved ? emojiFor(saved) : '🧺')),
      field('What', name),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Where'), placePick),
      h('div', { class: 'grid2' },
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'How many'), h('div', { class: 'qty-in' }, qty, unit),
          h('span', { class: 'field-hint' }, 'Leave empty for “some” (a bag of rice you don’t count).')),
        field('Running low at', lowAt, 'It goes on the Shopping List when you’re down to this many.')),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Use by'), useBy, picks,
        h('span', { class: 'field-hint' }, 'The date on the package, or when you’d like it used. It shows in “Use soon” and Coming up as it gets close.')),
      field('Notes', notes),
      h('details', { class: 'more' }, h('summary', null, 'Picture'), emojiRow),
      h('div', { class: 'dlg-actions' },
        saved ? button('', { kind: 'ghost danger-text', ico: 'trash', title: 'Remove', 'aria-label': `Remove ${saved.name}`, onclick: () => {
          const undo = store.remove(saved.id);
          close();
          toast(`Removed ${saved.name}`, { action: 'Undo', onAction: () => store.undoRemove(undo) });
        } }) : null,
        h('span', { class: 'spacer' }),
        !saved ? button('Save and add another', { kind: 'ghost', onclick: () => save(true) }) : button('Cancel', { onclick: () => close() }),
        button(saved ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
  }, { label: opts.title || (saved ? `Edit ${saved.name}` : 'Add food') });
}

// ---------- Settings ----------

export function settingsDialog() {
  return openDialog(close => {
    const st = store.state.settings;
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        if (!(await confirmDialog('Restoring replaces everything saved here with what’s in the file.', { title: 'Replace what’s here?', ok: 'Replace' }))) return;
        const n = store.importJSON(text);
        close();
        toast(`Restored ${plural(n, 'thing')}`);
      } catch (err) {
        toast(err instanceof SyntaxError ? 'That file isn’t a backup (it isn’t valid JSON).' : err.message);
      }
    } });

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
        h('h3', null, icon('clock'), 'Use soon'),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Show food as “use soon” this many days before its date'),
          segmented([[1, '1 day'], [2, '2'], [3, '3'], [5, '5'], [7, '7 days']], st.soonDays, v => store.setSettings({ soonDays: v }), { label: 'Days before the use-by date', small: true }),
          h('span', { class: 'field-hint' }, 'Coming up on the home page uses the same number.'))),
      h('section', { class: 'set' },
        h('h3', null, icon('sparkle'), 'Look'),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'), swatches),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
            segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => setPref('mode', v), { label: 'Light or dark' })))),
      h('section', { class: 'set' },
        h('h3', null, icon('download'), 'Your data'),
        h('p', { class: 'muted small' }, 'Everything is saved in this browser only. Download a backup now and then, and use it to move to another device. The Backup button on the dhingyTools home page includes this too.'),
        h('div', { class: 'row-actions' },
          button('Download backup', { kind: 'small', ico: 'download', onclick: () => { downloadFile(`pantry-${today()}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }),
          fileIn),
        h('div', { class: 'row-actions danger-zone' },
          button('Delete everything', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
            if (await confirmDialog('This removes everything you’ve added from this browser. Download a backup first if you might want it back.', { title: 'Delete everything?', ok: 'Delete everything' })) {
              store.clear(); close(); toast('Everything deleted');
            }
          } }))));
  }, { label: 'Settings' }).then(() => rerender());
}
