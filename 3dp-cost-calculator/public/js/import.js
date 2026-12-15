// Opening a slicer file: pick the plate, match each filament to one of
// yours (or add it), and fill in the calculator.
import { store, money, go } from './ctx.js';
import { h, icon, button, openDialog, dialogHead, field, toast } from './ui.js';
import { readSlicerFile, combinePlates, matchFilament, objectsLabel } from './slicer.js';
import { fmtDuration, fmtGrams } from './cost.js';

export const ACCEPT = '.gcode,.gco,.g,.3mf,.bgcode';

/** Reads the file and opens the dialog. */
export async function openSlicerFile(file) {
  if (!file) return;
  let result;
  try {
    toast(`Reading ${file.name}…`);
    result = await readSlicerFile(file);
  } catch (err) {
    console.error(err);
    toast(err?.message && !/^[A-Z]\w+Error/.test(String(err)) ? err.message : 'That file couldn’t be read. Export it from your slicer again and try once more.');
    return;
  }
  document.getElementById('toast')?.classList.remove('show');
  await importDialog(result);
}

/** A hidden file picker; call .click() on what this returns. */
export function filePicker() {
  return h('input', { type: 'file', accept: ACCEPT, hidden: true, onchange: e => { const f = e.target.files?.[0]; e.target.value = ''; openSlicerFile(f); } });
}

/** Makes an element accept dropped slicer files. */
export function acceptDrops(el) {
  let depth = 0;
  el.addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { depth++; el.classList.add('dropping'); e.preventDefault(); } });
  el.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  el.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) el.classList.remove('dropping'); });
  el.addEventListener('drop', e => {
    depth = 0;
    el.classList.remove('dropping');
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    openSlicerFile(f);
  });
  return el;
}

const NEW = '__new';

function importDialog(result) {
  return openDialog(close => {
    const plates = result.plates;
    let choice = plates[0].index; // 0 means all plates
    const plateOf = () => (choice === 0 ? combinePlates(plates) : plates.find(p => p.index === choice));
    const picks = new Map(); // slot -> filament id or NEW
    let nameTouched = false;
    const nameIn = h('input', { type: 'text', maxlength: 80, autocomplete: 'off', oninput: () => { nameTouched = true; } });
    const body = h('div');
    const piecesBox = h('input', { type: 'checkbox' });

    const draw = () => {
      const plate = plateOf();
      if (!nameTouched) nameIn.value = objectsLabel(plate.objects) || result.title;
      const objects = plate.objects.filter(Boolean);
      const same = objects.length > 1 && new Set(objects).size === 1;
      piecesBox.checked = same;
      const rows = plate.filaments.map(sf => {
        if (!picks.has(sf.slot)) picks.set(sf.slot, matchFilament(sf, store.state.filaments)?.id || NEW);
        const sel = h('select', { 'aria-label': `Filament for slot ${sf.slot}`, onchange: e => picks.set(sf.slot, e.target.value) },
          h('option', { value: NEW }, `New filament${sf.costPerKg ? ` (${money(sf.costPerKg)}/kg)` : ''}`),
          store.state.filaments.map(f => h('option', { value: f.id }, `${f.material} · ${f.name}`)));
        sel.value = picks.get(sf.slot);
        return h('li', { class: 'imp-fil' },
          h('span', { class: 'fil-dot', vars: { '--c': sf.colour || '#8a8a8a' }, 'aria-hidden': 'true' }),
          h('div', { class: 'imp-fil-main' },
            h('strong', null, `${sf.name || sf.rawType || sf.type}`),
            h('span', { class: 'muted small' }, `Slot ${sf.slot} · ${sf.rawType || sf.type} · ${fmtGrams(sf.grams)}`)),
          sel);
      });
      body.replaceChildren(
        h('div', { class: 'imp-figs' },
          h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Print time'), h('span', { class: 'stat-val num' }, plate.minutes ? fmtDuration(plate.minutes) : '—')),
          h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Filament'), h('span', { class: 'stat-val num' }, fmtGrams(plate.filaments.reduce((s, f) => s + f.grams, 0))))),
        rows.length ? h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Match each filament to one of yours'), h('ul', { class: 'imp-fils' }, rows),
          h('span', { class: 'field-hint' }, 'New filaments use the slicer’s price if it has one. Check them on the Printers & filaments page.'))
          : h('p', { class: 'muted' }, 'This file has no filament weights, so only the print time will be filled in.'),
        objects.length > 1 ? h('label', { class: 'check field' }, piecesBox, h('span', null, `Count the ${objects.length} objects on the plate as ${objects.length} pieces`)) : null);
    };

    const platePick = plates.length > 1 ? h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Which plate?'),
      h('div', { class: 'plates', role: 'radiogroup', 'aria-label': 'Plate' },
        [...plates, { index: 0 }].map(p => {
          const q = p.index === 0 ? combinePlates(plates) : p;
          const label = p.index === 0 ? `All ${plates.length} plates` : `Plate ${p.index}`;
          const btn = h('button', { type: 'button', role: 'radio', class: 'plate-btn', 'aria-checked': String(p.index === choice), onclick: () => {
            choice = p.index;
            for (const b of btn.parentNode.children) b.setAttribute('aria-checked', String(b === btn));
            draw();
          } },
          h('strong', null, label),
          h('span', { class: 'muted small' }, [q.minutes ? fmtDuration(q.minutes) : null, fmtGrams(q.filaments.reduce((s, f) => s + f.grams, 0))].filter(Boolean).join(' · ')),
          p.index ? h('span', { class: 'muted small ellip' }, objectsLabel(p.objects) || '') : null);
          return btn;
        }))) : null;

    draw();

    const apply = e => {
      e.preventDefault();
      const plate = plateOf();
      const items = plate.filaments.map(sf => {
        let id = picks.get(sf.slot);
        if (id === NEW || !store.filament(id)) {
          const sameMat = store.state.filaments.find(f => f.material === sf.type);
          const perKg = sf.costPerKg || (sameMat ? (sameMat.spoolPrice / sameMat.spoolGrams) * 1000 : 20);
          id = store.saveFilament({ name: sf.name || `${sf.rawType || sf.type} slot ${sf.slot}`, material: sf.type, colour: sf.colour || '#8a8a8a', spoolPrice: Math.round(perKg * 100) / 100, spoolGrams: 1000 }).id;
        }
        return { filamentId: id, grams: sf.grams };
      });
      const patch = { name: nameIn.value.trim() || result.title };
      if (items.length) patch.items = items;
      if (plate.minutes) patch.minutes = plate.minutes;
      if (piecesBox.checked && plate.objects.length > 1) patch.pieces = plate.objects.length;
      store.setDraft(patch);
      close(true);
      go('/');
      toast(`Filled in from ${result.fileName}`);
    };

    return h('form', { class: 'dlg-body', onsubmit: apply },
      dialogHead('From your slicer', close, h('span', { class: 'dlg-ico' }, icon('file'))),
      h('p', { class: 'imp-file' }, icon('file'), h('span', { class: 'grow' }, result.fileName), h('span', { class: 'muted small' }, result.slicer)),
      platePick,
      field('Print name', nameIn),
      body,
      h('div', { class: 'dlg-actions' },
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button('Fill in the calculator', { kind: 'primary', type: 'submit', autofocus: true })));
  }, { label: 'From your slicer' });
}

/** The strip at the top of the calculator. */
export function slicerStrip() {
  const picker = filePicker();
  return h('div', { class: 'slicer-strip' },
    icon('upload'),
    h('div', { class: 'grow' },
      h('strong', null, 'Have a sliced file?'),
      h('span', { class: 'muted small' }, ' Drop a G-code or Bambu Studio .gcode.3mf file here to fill in the grams, colours and time.'),
      h('details', { class: 'how-to' }, h('summary', null, 'Where do I find it?'),
        h('ul', null,
          h('li', null, h('strong', null, 'Bambu Studio: '), 'slice the plate, then File › Export › Export plate sliced file (.gcode.3mf). A project saved after slicing (.3mf) works too, with every plate.'),
          h('li', null, h('strong', null, 'OrcaSlicer, PrusaSlicer, Cura: '), 'slice, then Export G-code. In PrusaSlicer, turn off binary G-code first.'),
          h('li', null, 'The file is read in this browser and never uploaded.')))),
    button('Open file', { kind: 'small', ico: 'file', onclick: () => picker.click() }),
    picker);
}

