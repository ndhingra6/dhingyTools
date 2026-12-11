// Map layer controls: the dark mode switch, the "Layers" menu (state
// colors, region shading, time zones, live locations, city dots) and the
// legends that explain the region colours and time zone differences.
import {
  ZONES, ZONE_OF_TZID, zoneById, utcOffsetMinutes, formatUtcOffset, formatClock, describeDifference, localTimeZone,
} from './lib/timezones.js';
import { ZONE_COLORS, regionColor, regionScheme, stateColorSwatches } from './map.js';
import { h, setChildren } from './util.js';
import { pickGradientColors } from './color-picker.js';

const $ = (id) => document.getElementById(id);
const darkQuery = window.matchMedia?.('(prefers-color-scheme: dark)');

/** 'light' or 'dark': the saved choice, else the device setting. */
export function initialTheme(saved) {
  if (saved === 'light' || saved === 'dark') return saved;
  return darkQuery?.matches ? 'dark' : 'light';
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b1120' : '#f8fafc');
}

/** The IANA zone that "ahead/behind" is measured from. */
export function compareZone(choice) {
  return choice && choice !== 'local' ? zoneById(choice)?.tz || localTimeZone() : localTimeZone();
}

function yourZoneLabel() {
  const tz = localTimeZone();
  const zone = zoneById(ZONE_OF_TZID[tz]);
  return zone ? `Your time (${zone.name})` : `Your time (${tz.replace(/_/g, ' ')})`;
}

/**
 * @param ctx.mapView
 * @param ctx.state          app state; reads/writes theme, stateColors, gradientPalette, gradientColors,
 *                           regionMode, timeZones, tzCompare, liveVisible, citiesVisible
 * @param ctx.savePrefs()
 * @param ctx.stateOf(friend) state code for a friend
 * @param ctx.friends()      current friend list
 * @param ctx.onRegionClick(id)
 * @param ctx.liveSupported  show the "Live locations" switch
 * @param ctx.onLiveToggle(on)
 */
export function setupLayers(ctx) {
  const { mapView, state, savePrefs } = ctx;
  const legends = $('legends');
  let tzTimer = null;
  // The time zone table starts folded (the map labels already show each
  // zone's time); on phones the region list does too.
  const collapsed = new Set(window.matchMedia('(max-width: 760px)').matches ? ['tz', 'region'] : ['tz']);

  // ---------- Dark mode ----------
  const themeToggle = $('theme-toggle');
  themeToggle.checked = state.theme === 'dark';
  themeToggle.addEventListener('change', () => {
    state.theme = themeToggle.checked ? 'dark' : 'light';
    state.themeChosen = true;
    applyTheme(state.theme);
    mapView.setTheme(state.theme);
    savePrefs();
    renderLegends();
    updateStateColorsUi();
  });
  // Follow the device setting until the person picks one themselves.
  darkQuery?.addEventListener?.('change', (e) => {
    if (state.themeChosen) return;
    state.theme = e.matches ? 'dark' : 'light';
    themeToggle.checked = e.matches;
    applyTheme(state.theme);
    mapView.setTheme(state.theme);
    renderLegends();
    updateStateColorsUi();
  });

  // ---------- Layers menu ----------
  const btn = $('layers-btn');
  const panel = $('layers-panel');
  const setOpen = (open) => {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  };
  btn.addEventListener('click', () => setOpen(panel.hidden));
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) setOpen(false);
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { setOpen(false); btn.focus(); }
  });

  const updateCount = () => {
    // Live locations are on by default, so only the optional overlays count.
    const n = (state.regionMode !== 'off') + state.timeZones;
    $('layers-count').textContent = n;
    $('layers-count').hidden = !n;
  };

  // ---------- State colors ----------
  const gradientOf = () => ({ palette: state.gradientPalette, colors: state.gradientColors });
  for (const radio of panel.querySelectorAll('input[name="state-colors"]')) {
    radio.checked = radio.value === state.stateColors;
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      state.stateColors = radio.value;
      mapView.setStateColors(radio.value);
      savePrefs();
      updateStateColorsUi();
    });
  }

  // Rainbow, or the person's own 1 to 5 colors (picked on the hexagon wheel).
  for (const radio of panel.querySelectorAll('input[name="gradient-palette"]')) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      if (radio.value === 'custom' && !state.gradientColors.length) {
        chooseGradientColors(); // nothing picked yet
        return;
      }
      setGradient(radio.value, state.gradientColors);
    });
  }
  $('edit-gradient').addEventListener('click', () => chooseGradientColors());

  function setGradient(palette, colors) {
    state.gradientPalette = palette;
    state.gradientColors = colors;
    mapView.setGradient(gradientOf());
    savePrefs();
    updateStateColorsUi();
  }

  let picking = false;
  async function chooseGradientColors() {
    if (picking) return;
    picking = true;
    setOpen(false); // the picker opens beside the map, which previews each pick
    const before = gradientOf();
    const picked = await pickGradientColors({
      colors: state.gradientColors,
      theme: state.theme,
      onChange: (colors) => mapView.setGradient({ palette: 'custom', colors }),
    });
    picking = false;
    if (picked) setGradient('custom', picked);
    else {
      mapView.setGradient(before); // cancelled: put back what was there
      updateStateColorsUi();
    }
    setOpen(true); // back to the menu, where the choice is shown
    (state.gradientPalette === 'custom' ? $('edit-gradient') : btn).focus();
  }

  function updateStateColorsUi() {
    const swatches = stateColorSwatches(state.theme, gradientOf());
    for (const el of panel.querySelectorAll('[data-swatch]')) el.style.background = swatches[el.dataset.swatch];
    for (const r of panel.querySelectorAll('input[name="gradient-palette"]')) r.checked = r.value === state.gradientPalette;
    $('gradient-options').hidden = state.stateColors !== 'gradient';
    const custom = state.gradientPalette === 'custom';
    $('edit-gradient').hidden = !custom;
    $('custom-strip').style.background = custom ? stateColorSwatches(state.theme, gradientOf()).gradient : '';
    // Region and time zone colours cover the state colors, so say so.
    $('state-colors-note').hidden = state.regionMode === 'off' && !state.timeZones;
  }

  for (const radio of panel.querySelectorAll('input[name="region-shading"]')) {
    radio.checked = radio.value === state.regionMode;
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      setRegionMode(radio.value);
    });
  }

  const tzToggle = $('toggle-timezones');
  tzToggle.checked = state.timeZones;
  tzToggle.addEventListener('change', () => setTimeZones(tzToggle.checked));

  const cityToggle = $('toggle-cities');
  cityToggle.checked = state.citiesVisible;
  cityToggle.addEventListener('change', () => {
    state.citiesVisible = cityToggle.checked;
    mapView.setCitiesVisible(state.citiesVisible);
    savePrefs();
  });

  const liveToggle = $('toggle-live');
  $('live-layer-row').hidden = !ctx.liveSupported;
  liveToggle.checked = state.liveVisible;
  function setLiveVisible(on) {
    state.liveVisible = on;
    liveToggle.checked = on;
    savePrefs();
    updateCount();
    ctx.onLiveToggle?.(on);
  }
  liveToggle.addEventListener('change', () => setLiveVisible(liveToggle.checked));

  // ---------- Region shading ----------
  function setRegionMode(mode) {
    state.regionMode = mode;
    for (const r of panel.querySelectorAll('input[name="region-shading"]')) r.checked = r.value === mode;
    savePrefs();
    updateCount();
    mapView.setRegionMode(mode).catch(loadFailed);
    renderLegends();
    updateStateColorsUi();
  }

  function regionLegend() {
    const { regions, ofState } = regionScheme(state.regionMode);
    const counts = {};
    for (const f of ctx.friends()) {
      const r = ofState[ctx.stateOf(f)];
      if (r) counts[r] = (counts[r] || 0) + 1;
    }
    const title = state.regionMode === 'divisions' ? 'Census divisions' : 'Census regions';
    return legendBox('region', title, () => setRegionMode('off'),
      h('ul', { class: 'legend-list' }, regions.map((r) => h('li', {},
        h('button', {
          type: 'button', class: 'legend-row', title: `Show friends in the ${r.name}`,
          onclick: () => ctx.onRegionClick(r.id),
        },
        h('span', { class: 'swatch', style: `--sw:${regionColor(r.id, state.theme)}` }),
        h('span', { class: 'legend-name' }, r.name),
        h('span', { class: 'legend-count' }, counts[r.id] ? String(counts[r.id]) : '–'))))),
      h('p', { class: 'legend-note' }, 'Numbers are friends in each area. Click one to filter the list.'));
  }

  // ---------- Time zones ----------
  function setTimeZones(on) {
    state.timeZones = on;
    tzToggle.checked = on;
    savePrefs();
    updateCount();
    clearInterval(tzTimer);
    tzTimer = null;
    mapView.setTimeZones(on, compareZone(state.tzCompare)).catch(loadFailed);
    if (on) {
      // Clocks show minutes; refreshing every 15 s keeps them at most 15 s behind.
      tzTimer = setInterval(refreshClocks, 15000);
    }
    renderLegends();
    updateStateColorsUi();
  }

  function refreshClocks() {
    mapView.refreshTimeZones(compareZone(state.tzCompare));
    const body = legends.querySelector('[data-legend="tz"] .tz-rows');
    if (body) body.replaceWith(tzRows());
  }

  function tzRows(now = new Date()) {
    const ref = utcOffsetMinutes(compareZone(state.tzCompare), now);
    return h('div', { class: 'tz-rows', role: 'table', 'aria-label': 'Time in each zone' },
      ZONES.map((z) => {
        const offset = utcOffsetMinutes(z.tz, now);
        const diff = offset - ref;
        return h('div', { class: 'tz-row', role: 'row' },
          h('span', { class: 'swatch', style: `--sw:${ZONE_COLORS[z.id]}`, role: 'cell' }),
          h('span', { class: 'legend-name', role: 'cell', title: z.note || null }, z.name),
          h('span', { class: 'tz-clock', role: 'cell' }, formatClock(z.tz, now)),
          h('span', { class: 'tz-off muted', role: 'cell' }, formatUtcOffset(offset)),
          h('span', { class: `tz-rel ${diff ? '' : 'same'}`, role: 'cell' }, describeDifference(diff)));
      }));
  }

  function tzLegend() {
    const select = h('select', { 'aria-label': 'Compare time zones with' },
      h('option', { value: 'local' }, yourZoneLabel()),
      ZONES.map((z) => h('option', { value: z.id }, z.name)));
    select.value = state.tzCompare || 'local';
    select.addEventListener('change', () => {
      state.tzCompare = select.value;
      savePrefs();
      refreshClocks();
    });
    return legendBox('tz', 'Time zones', () => setTimeZones(false),
      h('label', { class: 'legend-compare' }, 'Ahead / behind ', select),
      tzRows(),
      h('p', { class: 'legend-note' }, 'Clocks update live. Daylight saving time is handled automatically.'));
  }

  // ---------- Legends ----------
  function legendBox(key, title, onClose, ...body) {
    const isCollapsed = collapsed.has(key);
    const box = h('section', { class: `legend${isCollapsed ? ' collapsed' : ''}`, dataset: { legend: key }, 'aria-label': title },
      h('header', { class: 'legend-head' },
        h('button', {
          type: 'button', class: 'legend-title', 'aria-expanded': String(!isCollapsed),
          onclick: () => {
            if (collapsed.has(key)) collapsed.delete(key); else collapsed.add(key);
            renderLegends();
          },
        }, h('span', { class: 'chevron', 'aria-hidden': 'true' }), title),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Turn off ${title.toLowerCase()}`, title: 'Turn off', onclick: onClose }, '✕')),
      isCollapsed ? null : h('div', { class: 'legend-body' }, ...body));
    return box;
  }

  function renderLegends() {
    setChildren(legends,
      state.regionMode !== 'off' ? regionLegend() : null,
      state.timeZones ? tzLegend() : null,
    );
    legends.hidden = !legends.children.length;
  }

  function loadFailed(err) {
    console.error(err);
    ctx.toast?.('Could not load that map layer. Check your connection and try again.', { type: 'error' });
  }

  // Apply saved choices.
  updateCount();
  if (state.regionMode !== 'off') mapView.setRegionMode(state.regionMode).catch(loadFailed);
  if (state.timeZones) setTimeZones(true);
  renderLegends();
  updateStateColorsUi();

  return {
    /** Call when the friend list changes (region counts). */
    refresh: () => { if (state.regionMode !== 'off') renderLegends(); },
    setLiveVisible,
  };
}
