// Reading slicer files: G-code from Bambu Studio, OrcaSlicer, PrusaSlicer,
// Cura and Simplify3D, and Bambu Studio's sliced project files (.gcode.3mf
// or a .3mf saved after slicing). Everything is read in the browser; nothing
// is uploaded. No DOM here, so it is unit-tested in Node.
import { parseDuration } from './cost.js';

/**
 * What a slicer file tells us. Each plate:
 * { index, minutes, filaments: [{ slot, type, colour, grams, costPerKg, name }], objects: [names] }
 */

const num = s => {
  const n = Number(String(s ?? '').trim());
  return Number.isFinite(n) ? n : null;
};
const list = (s, sep = /[;,]/) => String(s ?? '').split(sep).map(x => x.trim());
const colourOf = c => {
  const m = String(c || '').trim().match(/^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  return m ? `#${m[1].toLowerCase()}` : '';
};

/** Slicer filament types to this app's materials. */
export function materialOf(type) {
  const t = String(type || '').toUpperCase().replace(/\s+/g, '');
  if (/-CF|-GF|CF$|GF$/.test(t)) return 'CF blend';
  if (/^PLA\+|^PLA-?PLUS|^PLA\s*PRO/.test(t)) return 'PLA+';
  if (t.startsWith('PLA')) return 'PLA';
  if (t.startsWith('PETG') || t.startsWith('PET') || t === 'PCTG') return 'PETG';
  if (t.startsWith('ABS')) return 'ABS';
  if (t.startsWith('ASA')) return 'ASA';
  if (t.startsWith('TPU') || t.startsWith('TPE') || t === 'FLEX') return 'TPU';
  if (t.startsWith('PA') || t.startsWith('NYLON')) return 'Nylon';
  if (t.startsWith('PC')) return 'PC';
  return t ? 'Other' : 'PLA';
}

/** "Bambu PLA Basic @BBL X1C" -> "Bambu PLA Basic". */
const presetName = s => String(s || '').replace(/\s*@.*$/, '').trim();

// ---------- G-code ----------

/** Reads the `; key = value` and `; key: value` comments slicers write. */
function comments(text) {
  const out = new Map();
  const re = /^;\s*([A-Za-z][^=:\n]*?)\s*[=:]\s*(.*?)\s*$/gm;
  let m;
  while ((m = re.exec(text))) {
    const key = m[1].trim().toLowerCase();
    if (!out.has(key)) out.set(key, m[2]);
  }
  return out;
}

/** Grams from a filament length (mm) for a 1.75 mm (or given) filament. */
export function gramsFromLength(mm, density = 1.24, diameter = 1.75) {
  return (mm * Math.PI * (diameter / 2) ** 2 * density) / 1000;
}

/**
 * Reads a G-code file's text. Returns { slicer, plates: [plate] } or throws
 * an Error with a message to show.
 */
export function parseGcode(text) {
  const head = text.slice(0, 400_000);
  const tail = text.length > 400_000 ? text.slice(-2_000_000) : '';
  const c = comments(head + '\n' + tail);
  const cura = /^;FLAVOR:/m.test(head) || /^;Generated with Cura/m.test(head);
  const slicer = /BambuStudio/i.test(head) ? 'Bambu Studio'
    : /OrcaSlicer/i.test(head) ? 'OrcaSlicer'
      : /PrusaSlicer/i.test(head) ? 'PrusaSlicer'
        : /SuperSlicer/i.test(head) ? 'SuperSlicer'
          : cura ? 'Cura'
            : /Simplify3D/i.test(head) ? 'Simplify3D'
              : /Creality/i.test(head) ? 'Creality Print'
                : 'your slicer';

  // Print time
  let minutes = null;
  const bbl = head.match(/total estimated time:\s*([^;\n]+)/i);
  if (bbl) minutes = parseDuration(bbl[1]);
  if (minutes == null) {
    const t = c.get('estimated printing time (normal mode)') || c.get('estimated printing time') || c.get('build time') || c.get('print time');
    if (t) minutes = parseDuration(t);
  }
  if (minutes == null) {
    const s = head.match(/^;TIME:(\d+)/m) || tail.match(/^;TIME:(\d+)/m);
    if (s) minutes = Math.round(Number(s[1]) / 60);
  }

  // Filament per slot
  const types = list(c.get('filament_type'));
  const colours = list(c.get('filament_colour') || c.get('extruder_colour')).map(colourOf);
  const costs = list(c.get('filament_cost')).map(num);
  const densities = list(c.get('filament_density')).map(num);
  const presets = list(c.get('filament_settings_id'), /;/).map(s => presetName(s.replace(/^"|"$/g, '')));

  let grams = null;
  const g = c.get('filament used [g]') || c.get('total filament weight [g]');
  if (g) grams = list(g, ',').map(num).filter(x => x != null);
  if (!grams?.length) {
    const w = c.get('plastic weight') || c.get('plastic weights') || c.get('filament weight');
    const first = w && String(w).match(/\d+(?:\.\d+)?/);
    if (first) grams = [Number(first[0])];
  }
  if (!grams?.length) {
    // Cura writes metres; others write millimetres.
    const m = c.get('filament used');
    if (m) {
      const metres = /m\b/.test(m) && !/mm/.test(m);
      grams = list(m.replace(/[a-z]/gi, ''), ',').map(num).filter(x => x != null)
        .map((len, i) => gramsFromLength(metres ? len * 1000 : len, densities[i] || 1.24));
    }
  }
  if (!grams?.length && minutes == null) {
    throw new Error('This file has no print time or filament weight in it. Slice it first, then export the G-code.');
  }
  grams = grams || [];

  // Bambu Studio lists weights only for the slots it used, in slot order.
  // The tool changes in the file say which slots those were.
  let slots = grams.map((_, i) => i);
  if (grams.length && colours.length > grams.length) {
    const used = new Set();
    const re = /^(?:M620 S(\d+)A|T(\d+)\s*$)/gm;
    let m;
    while ((m = re.exec(text))) {
      const n = Number(m[1] ?? m[2]);
      if (n < colours.length) used.add(n);
    }
    const sorted = [...used].sort((a, b) => a - b);
    if (sorted.length === grams.length) slots = sorted;
  }

  const filaments = grams.map((gr, i) => {
    const s = slots[i];
    return { slot: s + 1, type: materialOf(types[s] || types[0]), rawType: types[s] || types[0] || '', colour: colours[s] || '', grams: Math.round(gr * 100) / 100, costPerKg: costs[s] || null, name: presets[s] || '' };
  }).filter(f => f.grams > 0);

  return { slicer, plates: [{ index: 1, minutes, filaments, objects: [] }] };
}

// ---------- Bambu Studio / OrcaSlicer project files (.3mf) ----------

/** The files in a zip, with a way to read each one's text. Supports stored and deflated entries. */
export async function readZip(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('This file isn’t a 3MF project (it isn’t a zip file).');
  let count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  // Zip64: big files keep the real values in another record.
  if (offset === 0xffffffff || count === 0xffff) {
    const loc = eocd - 20;
    if (loc >= 0 && view.getUint32(loc, true) === 0x07064b50) {
      const z = Number(view.getBigUint64(loc + 8, true));
      count = Number(view.getBigUint64(z + 32, true));
      offset = Number(view.getBigUint64(z + 48, true));
    }
  }
  const dec = new TextDecoder();
  const entries = new Map();
  for (let i = 0, p = offset; i < count && p + 46 <= bytes.length; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    let size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true);
    let local = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    // Zip64 sizes and offsets live in the extra field.
    if (size === 0xffffffff || local === 0xffffffff) {
      let e = p + 46 + nameLen;
      const end = e + extraLen;
      while (e + 4 <= end) {
        const id = view.getUint16(e, true), len = view.getUint16(e + 2, true);
        if (id === 1) {
          let q = e + 4;
          if (view.getUint32(p + 24, true) === 0xffffffff) q += 8; // uncompressed size
          if (size === 0xffffffff) { size = Number(view.getBigUint64(q, true)); q += 8; }
          if (local === 0xffffffff) local = Number(view.getBigUint64(q, true));
        }
        e += 4 + len;
      }
    }
    entries.set(name, { method, size, local });
    p += 46 + nameLen + extraLen + commentLen;
  }
  async function text(name) {
    const e = [...entries.entries()].find(([n]) => n.toLowerCase() === name.toLowerCase())?.[1];
    if (!e) return null;
    const start = e.local + 30 + view.getUint16(e.local + 26, true) + view.getUint16(e.local + 28, true);
    const data = bytes.subarray(start, start + e.size);
    if (e.method === 0) return dec.decode(data);
    if (e.method !== 8) throw new Error('This 3MF file is packed in a way this page can’t read.');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
  }
  return { names: [...entries.keys()], text };
}

const attrs = tag => {
  const out = {};
  for (const m of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) out[m[1]] = m[2].replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return out;
};

/** Reads Metadata/slice_info.config (and project_settings.config for prices and names). */
export function parseSliceInfo(xml, projectSettings = null) {
  const costs = Array.isArray(projectSettings?.filament_cost) ? projectSettings.filament_cost.map(num) : [];
  const presets = Array.isArray(projectSettings?.filament_settings_id) ? projectSettings.filament_settings_id.map(presetName) : [];
  const client = xml.match(/key="X-BBL-Client-Version"\s+value="([^"]*)"/);
  const plates = [];
  for (const m of xml.matchAll(/<plate>([\s\S]*?)<\/plate>/g)) {
    const body = m[1];
    const meta = {};
    for (const t of body.matchAll(/<metadata\b[^>]*>/g)) {
      const a = attrs(t[0]);
      if (a.key) meta[a.key] = a.value;
    }
    const filaments = [...body.matchAll(/<filament\b[^>]*>/g)].map(t => attrs(t[0])).map(a => {
      const slot = Number(a.id) || 1;
      return {
        slot, type: materialOf(a.type), rawType: a.type || '', colour: colourOf(a.color),
        grams: Math.round((num(a.used_g) || 0) * 100) / 100,
        costPerKg: costs[slot - 1] || null, name: presets[slot - 1] || '',
      };
    }).filter(f => f.grams > 0);
    const objects = [...body.matchAll(/<object\b[^>]*>/g)].map(t => attrs(t[0])).filter(a => a.skipped !== 'true').map(a => a.name || '');
    const seconds = num(meta.prediction);
    plates.push({ index: Number(meta.index) || plates.length + 1, minutes: seconds != null ? Math.round(seconds / 60) : null, filaments, objects });
  }
  return { slicer: client ? `Bambu Studio ${client[1]}` : 'Bambu Studio', plates: plates.filter(p => p.filaments.length || p.minutes) };
}

/**
 * Reads a slicer file (a File or Blob with a name). Returns
 * { slicer, fileName, title, plates: [plate] }; throws an Error with a message to show.
 */
export async function readSlicerFile(file) {
  const name = file.name || 'file';
  const title = name.replace(/\.(gcode\.3mf|3mf|gcode|gco|g|bgcode)$/i, '').replace(/[_]+/g, ' ').trim();
  if (/\.bgcode$/i.test(name)) throw new Error('This is binary G-code. In PrusaSlicer, turn off Binary G-code (Printer Settings > General) and export again.');
  if (/\.(stl|obj|step|stp)$/i.test(name)) throw new Error('This is a 3D model, not a sliced file. Slice it first, then export the G-code (or in Bambu Studio, the sliced plate file).');
  if (/\.3mf$/i.test(name)) {
    const zip = await readZip(await file.arrayBuffer());
    const info = await zip.text('Metadata/slice_info.config');
    let settings = null;
    try { settings = JSON.parse(await zip.text('Metadata/project_settings.config') || 'null'); } catch { /* optional */ }
    let result = info ? parseSliceInfo(info, settings) : { plates: [] };
    if (!result.plates.length) {
      // Some exports carry only the G-code.
      const gcodeName = zip.names.find(n => /^Metadata\/plate_\d+\.gcode$/i.test(n));
      if (gcodeName) result = parseGcode(await zip.text(gcodeName));
    }
    if (!result.plates.length) throw new Error('This project hasn’t been sliced. In Bambu Studio, slice the plate, then use File > Export > Export plate sliced file, or save the project after slicing.');
    return { ...result, fileName: name, title };
  }
  const text = await file.text();
  return { ...parseGcode(text), fileName: name, title };
}

/** All plates together, for "Use every plate". */
export function combinePlates(plates) {
  const bySlot = new Map();
  for (const p of plates) {
    for (const f of p.filaments) {
      const prev = bySlot.get(f.slot);
      bySlot.set(f.slot, prev ? { ...prev, grams: Math.round((prev.grams + f.grams) * 100) / 100 } : { ...f });
    }
  }
  return {
    index: 0,
    minutes: plates.reduce((s, p) => s + (p.minutes || 0), 0) || null,
    filaments: [...bySlot.values()].sort((a, b) => a.slot - b.slot),
    objects: plates.flatMap(p => p.objects),
  };
}

/**
 * Picks the saved filament that best matches a slicer filament: same
 * material and colour, else same material and a close colour. null if none.
 */
export function matchFilament(sf, filaments) {
  const same = filaments.filter(f => f.material === sf.type);
  if (!same.length) return null;
  const exact = same.find(f => sf.colour && f.colour === sf.colour);
  if (exact) return exact;
  if (!sf.colour) return same[0];
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [r, g, b] = rgb(sf.colour);
  let best = null, bestD = Infinity;
  for (const f of same) {
    const [r2, g2, b2] = rgb(f.colour);
    const d = Math.hypot(r - r2, g - g2, b - b2);
    if (d < bestD) { best = f; bestD = d; }
  }
  return bestD < 90 ? best : null;
}

/** A short name for a plate's objects: "Cube", "Cube and 2 more". */
export function objectsLabel(objects) {
  const names = [...new Set(objects.filter(Boolean))];
  if (!names.length) return '';
  return names.length === 1 ? names[0] : `${names[0]} and ${names.length - 1} more`;
}
