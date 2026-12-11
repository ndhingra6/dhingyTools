// Main controller: loads data, wires the sidebar, map and dialogs together.
import { CONFIG } from './config.js';
import { STATES, REGIONS, stateByCode, regionById } from './lib/us.js';
import { groupFriends, friendsNear, NO_LOCATION_KEY } from './lib/grouping.js';
import { distanceMiles, hasLocation, makeStateLocator } from './lib/geo.js';
import { formatAddress } from './lib/validate.js';
import { hasAnyAddress } from './lib/geocoding.js';
import { STATE_COLOR_MODES, DEFAULT_STATE_COLORS, GRADIENT_PALETTES, normalizeColors } from './lib/shading.js';
import { detectBackend, ApiStore, LocalStore } from './store.js';
import { MapView } from './map.js';
import { FriendForm } from './friend-form.js';
import { showAuthScreen } from './auth-screen.js';
import { initialTheme, applyTheme, setupLayers } from './layers.js';
import { LiveController } from './live.js';
import {
  h, debounce, initials, formatPhone, telHref, pluralize, formatMiles, toast, confirmDialog,
  downloadJson, setChildren, COLOR_COUNT, NO_COLOR,
} from './util.js';

const $ = (id) => document.getElementById(id);
const PREFS_KEY = 'friend-atlas:prefs';

const state = {
  store: null,
  friends: [],
  visibleIds: new Set(),
  groups: [],
  colorOf: new Map(),
  selectedId: null,
  area: null, // { type: 'state'|'region'|'city', label, ... }
  search: '',
  groupMode: 'proximity',
  radius: CONFIG.defaultGroupRadius,
  cityRadius: CONFIG.defaultCityRadius,
  citiesVisible: true,
  collapsed: new Set(),
  // Map appearance
  theme: 'light',
  themeChosen: false, // false: follow the device's light/dark setting
  regionMode: 'off', // 'off' | 'regions' | 'divisions'
  stateColors: DEFAULT_STATE_COLORS, // 'gradient' | 'patchwork'
  gradientPalette: 'rainbow', // 'rainbow' | 'custom'
  gradientColors: [], // the person's own gradient colors, west to east (1 to 5)
  timeZones: false,
  tzCompare: 'local', // zone id, or 'local' for the viewer's own time
  liveVisible: true,
};

let mapView;
let friendForm;
let layers;
let live; // LiveController, server mode only
let cities = [];
let stateOf = (f) => f.state || '';

// ---------- Startup ----------
async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url}`);
  return res.json();
}

function loadPrefs() {
  let p = {};
  try {
    p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
  } catch { /* ignore */ }
  if (['proximity', 'state', 'region'].includes(p.groupMode)) state.groupMode = p.groupMode;
  if (CONFIG.groupRadiusOptions.includes(p.radius)) state.radius = p.radius;
  if (CONFIG.cityRadiusOptions.includes(p.cityRadius)) state.cityRadius = p.cityRadius;
  if (typeof p.citiesVisible === 'boolean') state.citiesVisible = p.citiesVisible;
  state.themeChosen = p.theme === 'light' || p.theme === 'dark';
  state.theme = initialTheme(p.theme);
  if (['off', 'regions', 'divisions'].includes(p.regionMode)) state.regionMode = p.regionMode;
  if (STATE_COLOR_MODES.includes(p.stateColors)) state.stateColors = p.stateColors;
  state.gradientColors = normalizeColors(p.gradientColors);
  if (GRADIENT_PALETTES.includes(p.gradientPalette) && (p.gradientPalette !== 'custom' || state.gradientColors.length)) {
    state.gradientPalette = p.gradientPalette;
  }
  if (typeof p.timeZones === 'boolean') state.timeZones = p.timeZones;
  if (typeof p.tzCompare === 'string') state.tzCompare = p.tzCompare;
  if (typeof p.liveVisible === 'boolean') state.liveVisible = p.liveVisible;
}

function savePrefs() {
  const {
    groupMode, radius, cityRadius, citiesVisible, regionMode, stateColors, gradientPalette, gradientColors, timeZones, tzCompare, liveVisible,
  } = state;
  const theme = state.themeChosen ? state.theme : undefined;
  localStorage.setItem(PREFS_KEY, JSON.stringify({
    groupMode, radius, cityRadius, citiesVisible, theme, regionMode, stateColors, gradientPalette, gradientColors,
    timeZones, tzCompare, liveVisible,
  }));
}

async function main() {
  if (!window.L || !L.markerClusterGroup) throw new Error('Map library failed to load');
  const [backend, statesGeo, cityList] = await Promise.all([
    detectBackend(),
    fetchJson('data/us-states.geojson'),
    fetchJson('data/us-cities.json'),
  ]);
  cities = cityList;
  loadPrefs();
  applyTheme(state.theme);

  // State for friends without one typed in (e.g. pins placed by hand).
  const locate = makeStateLocator(statesGeo);
  const located = new Map();
  stateOf = (f) => {
    if (f.state) return f.state;
    if (!hasLocation(f)) return '';
    const k = `${f.lat},${f.lng}`;
    if (!located.has(k)) located.set(k, locate(f.lat, f.lng));
    return located.get(k);
  };

  if (backend.mode === 'server') {
    state.store = new ApiStore();
    const user = backend.user || (await showAuthScreen(state.store, backend));
    $('account-name').textContent = user.username;
    $('account').hidden = false;
  } else {
    state.store = new LocalStore();
    $('local-banner').hidden = false;
  }

  $('app').hidden = false;
  mapView = new MapView($('map'), {
    statesGeo,
    cities,
    theme: state.theme,
    stateColors: state.stateColors,
    gradient: { palette: state.gradientPalette, colors: state.gradientColors },
    loadJson: fetchJson,
    onStateClick: selectState,
    onCityClick: selectCity,
    onFriendClick: (id) => selectFriend(id, { focusMap: false }),
    popupFor: popupContent,
    livePopupFor: (friend, position, stale) => live.popupFor(friend, position, stale),
  });
  mapView.setCitiesVisible(state.citiesVisible);

  friendForm = new FriendForm({ store: state.store, mapView, onSaved: onFriendSaved });
  bindUi();
  layers = setupLayers({
    mapView,
    state,
    savePrefs,
    stateOf,
    friends: () => state.friends,
    onRegionClick: (id) => { selectRegion(id); openSidebar(); },
    liveSupported: Boolean(state.store.supportsLive),
    onLiveToggle: () => live?.drawMap(),
    toast,
  });
  await reloadFriends();

  if (state.store.supportsLive) {
    live = new LiveController({
      store: state.store,
      mapView,
      state,
      friendById: (id) => state.friends.find((f) => f.id === id),
      colorOf: (id) => state.colorOf.get(id),
      selectFriend: (id) => { selectFriend(id, { focusMap: false }); openSidebar(); },
      setLiveVisible: (on) => layers.setLiveVisible(on),
      onChange: () => {
        renderDetails();
        renderGroups(state.groups, state.visibleIds.size);
      },
    });
    live.start();
  }
}

async function reloadFriends() {
  try {
    state.friends = await state.store.list();
  } catch (err) {
    if (err.status === 401) return location.reload();
    toast(`Could not load friends: ${err.message}`, { type: 'error', timeout: 0 });
    return;
  }
  render();
}

// ---------- Filtering & rendering ----------
function matchesSearch(f, q) {
  if (!q) return true;
  const hay = [
    f.name, f.occupation, f.university, f.phone, f.street, f.city, f.state,
    stateByCode(f.state)?.name, f.zip, f.notes,
  ].join(' ').toLowerCase();
  return q.split(/\s+/).every((t) => hay.includes(t));
}

function inArea(f, area) {
  if (!area) return true;
  if (area.type === 'state') return stateOf(f) === area.code;
  if (area.type === 'region') return area.states.includes(stateOf(f));
  if (area.type === 'city') return hasLocation(f) && distanceMiles(f, area.city) <= area.radius;
  return true;
}

function render() {
  const q = state.search.trim().toLowerCase();
  const visible = state.friends.filter((f) => matchesSearch(f, q) && inArea(f, state.area));
  state.visibleIds = new Set(visible.map((f) => f.id));

  const groups = groupFriends(visible, {
    mode: state.groupMode,
    radiusMiles: state.radius,
    cities,
    stateOf,
  });
  state.colorOf.clear();
  let i = 0;
  for (const g of groups) {
    g.colorClass = g.key === NO_LOCATION_KEY ? NO_COLOR : `c${i++ % COLOR_COUNT}`;
    for (const f of g.friends) state.colorOf.set(f.id, g.colorClass);
  }
  state.groups = groups;

  const counts = {};
  for (const f of state.friends) {
    const code = stateOf(f);
    if (code) counts[code] = (counts[code] || 0) + 1;
  }
  mapView.setStateCounts(counts);
  mapView.setFriends(
    visible.filter(hasLocation).map((friend) => ({ friend, colorClass: state.colorOf.get(friend.id) })),
    state.selectedId,
  );

  renderGroups(groups, visible.length);
  renderAreaChip(visible.length);
  renderDetails();
  layers?.refresh();
  live?.drawMap();
  const total = state.friends.length;
  $('friend-count').textContent = visible.length === total
    ? pluralize(total, 'friend')
    : `${visible.length} of ${pluralize(total, 'friend')}`;
}

function friendMeta(f) {
  const place = [f.city, f.state].filter(Boolean).join(', ');
  return [f.occupation, place].filter(Boolean).join(' · ');
}

function friendRow(f) {
  return h('button', {
    class: `friend-row${f.id === state.selectedId ? ' selected' : ''}`,
    type: 'button',
    dataset: { id: f.id },
    onclick: () => selectFriend(f.id, { focusMap: true }),
  },
  h('span', { class: `avatar ${state.colorOf.get(f.id) || NO_COLOR}`, 'aria-hidden': 'true' }, initials(f.name)),
  h('span', { class: 'row-text' },
    h('span', { class: 'row-name' }, f.name),
    h('span', { class: 'row-meta' }, friendMeta(f) || ' ')),
  live?.badge(f.id),
  hasLocation(f) ? null : h('span', { class: 'badge', title: 'Not on the map yet' }, 'no pin'));
}

function renderGroups(groups, visibleCount) {
  const list = $('friend-list');
  list.replaceChildren();

  if (!state.friends.length) {
    list.append(h('div', { class: 'empty' },
      h('div', { class: 'empty-icon', 'aria-hidden': 'true' }, '📍'),
      h('p', { class: 'empty-title' }, 'No friends yet'),
      h('p', {}, 'Add a friend with their address and a pin drops on the map. Friends who live near each other are grouped here automatically.'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => friendForm.open() }, 'Add your first friend')));
    return;
  }
  if (!visibleCount) {
    list.append(h('div', { class: 'empty' },
      h('p', { class: 'empty-title' }, 'No friends match'),
      h('p', {}, state.area ? `Nobody matches in ${state.area.label}.` : 'Try a different search.'),
      h('button', { class: 'btn', type: 'button', onclick: clearFilters }, 'Clear filters')));
    return;
  }

  for (const g of groups) {
    const collapsed = state.collapsed.has(g.key);
    const action = g.key === NO_LOCATION_KEY
      ? (g.friends.some((f) => !hasLocation(f) && hasAnyAddress(f))
        ? h('button', { class: 'btn small ghost', type: 'button', title: 'Look up the addresses of these friends', onclick: (e) => locateMissing(g.friends, e.currentTarget) }, 'Find pins')
        : null)
      : h('button', {
        class: 'icon-btn', type: 'button', title: 'Show this group on the map', 'aria-label': `Show ${g.label} on the map`,
        onclick: () => { mapView.fitFriends(g.friends); closeSidebarOnMobile(); },
      }, '⤢');
    list.append(h('section', { class: 'group' },
      h('div', { class: 'group-header' },
        h('button', {
          class: 'group-toggle', type: 'button', 'aria-expanded': String(!collapsed),
          onclick: () => {
            if (collapsed) state.collapsed.delete(g.key); else state.collapsed.add(g.key);
            renderGroups(state.groups, state.visibleIds.size);
          },
        },
        h('span', { class: 'chevron', 'aria-hidden': 'true' }),
        h('span', { class: `dot ${g.colorClass}`, 'aria-hidden': 'true' }),
        h('span', { class: 'group-label' }, g.label),
        h('span', { class: 'group-count' }, g.friends.length)),
        action),
      collapsed ? null : h('div', { class: 'group-body' }, g.friends.map(friendRow))));
  }
}

function renderAreaChip(visibleCount) {
  const chip = $('area-chip');
  const a = state.area;
  if (!a) {
    chip.hidden = true;
    chip.replaceChildren();
    return;
  }
  let extra = null;
  if (a.type === 'city') {
    const select = h('select', { 'aria-label': 'Radius around the city' },
      CONFIG.cityRadiusOptions.map((r) => h('option', { value: r, selected: r === a.radius }, `${r} mi`)));
    select.addEventListener('change', () => {
      state.cityRadius = Number(select.value);
      savePrefs();
      selectCity(a.city);
    });
    extra = h('span', { class: 'chip-radius' }, 'within ', select);
  } else if (a.type === 'region') {
    extra = h('span', { class: 'muted' }, a.kind);
  }
  setChildren(chip,
    h('span', { class: 'chip-text' },
      h('strong', {}, a.label), ' ', extra, ' · ', pluralize(visibleCount, 'friend')),
    h('button', { class: 'icon-btn', type: 'button', title: 'Clear area', 'aria-label': 'Clear area', onclick: () => setArea(null) }, '✕'),
  );
  chip.hidden = false;
}

// ---------- Friend details ----------
function mapsLinks(f) {
  const q = encodeURIComponent(formatAddress(f) || `${f.lat},${f.lng}`);
  return h('span', { class: 'maps-links' },
    h('a', { href: `https://maps.apple.com/?q=${q}`, target: '_blank', rel: 'noopener noreferrer' }, 'Apple Maps'),
    ' · ',
    h('a', { href: `https://www.google.com/maps/search/?api=1&query=${q}`, target: '_blank', rel: 'noopener noreferrer' }, 'Google Maps'));
}

function detailItem(label, ...value) {
  return [h('dt', {}, label), h('dd', {}, ...value)];
}

function renderDetails() {
  const panel = $('friend-details');
  const f = state.friends.find((x) => x.id === state.selectedId);
  if (!f) {
    panel.hidden = true;
    $('list-view').hidden = false;
    return;
  }
  const color = state.colorOf.get(f.id) || NO_COLOR;
  const address = formatAddress(f, { multiline: true });
  const pin = !hasLocation(f)
    ? 'Not on the map yet'
    : f.locationSource === 'manual' ? 'Placed by hand' : 'From the address';
  const near = friendsNear(f, state.friends, state.radius).slice(0, 8);

  setChildren(panel,
    h('button', { class: 'back-btn', type: 'button', onclick: closeDetails }, '← All friends'),
    h('div', { class: 'details-head' },
      h('span', { class: `avatar large ${color}`, 'aria-hidden': 'true' }, initials(f.name)),
      h('div', {},
        h('h2', {}, f.name),
        f.occupation ? h('p', { class: 'muted' }, f.occupation) : null)),
    h('dl', { class: 'details-list' },
      f.university ? detailItem('University', f.university) : null,
      f.phone ? detailItem('Phone', h('a', { href: telHref(f.phone) }, formatPhone(f.phone))) : null,
      address ? detailItem('Address', h('span', { class: 'pre' }, address), h('br'), mapsLinks(f)) : null,
      detailItem('Map pin', pin)),
    f.notes ? h('div', { class: 'notes' }, h('h3', {}, 'How you know them'), h('p', { class: 'pre' }, f.notes)) : null,
    live ? live.detailsSection(f) : null,
    near.length ? h('div', { class: 'nearby' },
      h('h3', {}, `Friends within ${state.radius} mi`),
      near.map(({ friend, miles }) => h('button', {
        class: 'nearby-row', type: 'button', onclick: () => selectFriend(friend.id, { focusMap: true }),
      }, h('span', {}, friend.name), h('span', { class: 'muted' }, formatMiles(miles))))) : null,
    h('div', { class: 'details-actions' },
      hasLocation(f)
        ? h('button', { class: 'btn', type: 'button', onclick: () => { mapView.focusFriend(f.id); closeSidebarOnMobile(); } }, 'Show on map')
        : null,
      h('button', { class: 'btn', type: 'button', onclick: () => friendForm.open(f) }, 'Edit'),
      h('button', { class: 'btn danger-ghost', type: 'button', onclick: () => deleteFriend(f) }, 'Delete')),
  );
  $('list-view').hidden = true;
  panel.hidden = false;
}

function popupContent(f) {
  const address = formatAddress(f);
  return h('div', { class: 'popup' },
    h('div', { class: 'popup-name' }, f.name),
    f.occupation ? h('div', { class: 'popup-line' }, f.occupation) : null,
    f.university ? h('div', { class: 'popup-line muted' }, f.university) : null,
    f.phone ? h('div', { class: 'popup-line' }, h('a', { href: telHref(f.phone) }, formatPhone(f.phone))) : null,
    address ? h('div', { class: 'popup-line muted' }, address) : null,
    h('button', {
      class: 'btn small', type: 'button',
      onclick: () => { selectFriend(f.id, { focusMap: false }); openSidebar(); },
    }, 'View details'));
}

function selectFriend(id, { focusMap = false } = {}) {
  const f = state.friends.find((x) => x.id === id);
  if (!f) return;
  if (!state.visibleIds.has(id)) clearFilters();
  state.selectedId = id;
  mapView.setSelectedFriend(id);
  renderDetails();
  if (focusMap) {
    if (hasLocation(f)) mapView.focusFriend(id);
    else toast(`${f.name} has no pin yet. Edit them to add an address.`);
  }
}

function closeDetails() {
  state.selectedId = null;
  mapView.setSelectedFriend(null);
  mapView.map.closePopup();
  renderDetails();
  renderGroups(state.groups, state.visibleIds.size);
}

function onFriendSaved(friend, { isNew }) {
  const i = state.friends.findIndex((f) => f.id === friend.id);
  if (i >= 0) state.friends[i] = friend; else state.friends.push(friend);
  state.selectedId = friend.id;
  if (!inArea(friend, state.area) || !matchesSearch(friend, state.search.trim().toLowerCase())) {
    clearFilters({ render: false });
  }
  render();
  if (hasLocation(friend)) mapView.focusFriend(friend.id);
  toast(isNew ? `Added ${friend.name}` : `Saved ${friend.name}`, { type: 'success' });
}

async function deleteFriend(f) {
  const ok = await confirmDialog(`Delete ${f.name} and everything saved about them? This can't be undone.`, {
    title: 'Delete friend', confirmText: 'Delete', danger: true,
  });
  if (!ok) return;
  try {
    await state.store.remove(f.id);
    state.friends = state.friends.filter((x) => x.id !== f.id);
    state.selectedId = null;
    render();
    toast(`Deleted ${f.name}`);
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function locateMissing(friends, button) {
  const todo = friends.filter((f) => !hasLocation(f) && hasAnyAddress(f));
  button.disabled = true;
  let found = 0;
  for (const [i, f] of todo.entries()) {
    toast(`Looking up addresses… ${i + 1} of ${todo.length}`, { timeout: 0 });
    try {
      const r = await state.store.geocode(f);
      if (!r) continue;
      const updated = await state.store.update(f.id, {
        ...f, lat: r.lat, lng: r.lng, locationSource: 'geocoded', state: f.state || r.state,
      });
      const k = state.friends.findIndex((x) => x.id === f.id);
      if (k >= 0) state.friends[k] = updated;
      found++;
    } catch (err) {
      toast(err.message, { type: 'error' });
      break;
    }
  }
  render();
  toast(`Placed ${found} of ${pluralize(todo.length, 'pin')}`, { type: found ? 'success' : 'info' });
}

// ---------- Areas ----------
function setArea(area) {
  state.area = area;
  state.selectedId = null;
  mapView.showArea(area);
  $('region-select').value = area?.type === 'region' ? area.id : '';
  render();
}

function selectState(code) {
  if (state.area?.type === 'state' && state.area.code === code) return setArea(null);
  const s = stateByCode(code);
  setArea({ type: 'state', code, label: s.name });
}

function selectRegion(id) {
  const r = regionById(id);
  if (r) setArea({ type: 'region', id, label: r.name, kind: r.kind, states: r.states });
}

function selectCity(city) {
  setArea({ type: 'city', city, radius: state.cityRadius, label: `${city.name}, ${city.state}` });
}

function clearFilters({ render: rerender = true } = {}) {
  state.search = '';
  $('friend-search').value = '';
  state.area = null;
  mapView.showArea(null);
  $('region-select').value = '';
  if (rerender) render();
}

// Search box for states, regions and cities.
function buildAreaIndex() {
  const norm = (s) => s.toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
  return [
    ...STATES.map((s) => ({ type: 'state', order: 0, label: s.name, sub: 'State', key: norm(s.name), alt: s.code.toLowerCase(), code: s.code })),
    ...REGIONS.map((r) => ({ type: 'region', order: 1, label: r.name, sub: r.kind, key: norm(r.name), id: r.id })),
    ...cities.map((c) => ({
      type: 'city', order: 2, label: `${c.name}, ${c.state}`, sub: `City · pop. ${c.pop.toLocaleString()}`,
      key: norm(`${c.name} ${c.state}`), city: c, pop: c.pop,
    })),
  ];
}

function searchAreas(index, query) {
  const q = query.toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
  if (!q) return [];
  const scored = [];
  for (const item of index) {
    let score;
    if (item.alt === q) score = 0;
    else if (item.key.startsWith(q)) score = 1;
    else if (item.key.includes(` ${q}`)) score = 2;
    else if (item.key.includes(q)) score = 3;
    else continue;
    scored.push({ item, score });
  }
  scored.sort((a, b) => a.score - b.score || a.item.order - b.item.order || (b.item.pop || 0) - (a.item.pop || 0));
  return scored.slice(0, 8).map((s) => s.item);
}

function bindAreaSearch() {
  const input = $('area-search');
  const list = $('area-results');
  const index = buildAreaIndex();
  let results = [];
  let active = -1;

  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const choose = (item) => {
    if (!item) return;
    input.value = '';
    close();
    input.blur();
    if (item.type === 'state') selectState(item.code);
    else if (item.type === 'region') selectRegion(item.id);
    else selectCity(item.city);
  };
  const draw = () => {
    list.replaceChildren(...results.map((item, i) => h('li', {
      id: `area-opt-${i}`, role: 'option', class: i === active ? 'active' : '', 'aria-selected': String(i === active),
      onpointerdown: (e) => { e.preventDefault(); choose(item); },
    }, h('span', {}, item.label), h('span', { class: 'muted' }, item.sub))));
    if (!results.length && input.value.trim()) list.append(h('li', { class: 'no-results' }, 'No matching state, region or city'));
    list.hidden = !input.value.trim();
    input.setAttribute('aria-expanded', String(!list.hidden));
    if (active >= 0) input.setAttribute('aria-activedescendant', `area-opt-${active}`);
  };

  input.addEventListener('input', () => {
    results = searchAreas(index, input.value);
    active = results.length ? 0 : -1;
    draw();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!results.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
      draw();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[active] || results[0]);
    } else if (e.key === 'Escape') {
      input.value = '';
      close();
    }
  });
  input.addEventListener('blur', close);
}

// ---------- Sidebar on small screens ----------
const isMobile = () => window.matchMedia('(max-width: 760px)').matches;
function openSidebar() {
  $('app').classList.add('sidebar-open');
}
function closeSidebarOnMobile() {
  if (isMobile()) $('app').classList.remove('sidebar-open');
}

// ---------- Import / export ----------
function exportFriends() {
  const date = new Date().toISOString().slice(0, 10);
  downloadJson(`friend-atlas-${date}.json`, {
    format: 'friend-atlas',
    version: 1,
    exportedAt: new Date().toISOString(),
    friends: state.friends,
  });
}

async function importFriends(file) {
  let list;
  try {
    const data = JSON.parse(await file.text());
    list = Array.isArray(data) ? data : data?.friends;
    if (!Array.isArray(list)) throw new Error();
  } catch {
    toast('That file is not a Friend Atlas export (JSON).', { type: 'error' });
    return;
  }
  const ok = await confirmDialog(`Add ${pluralize(list.length, 'friend')} from "${file.name}" to your list?`, {
    title: 'Import friends', confirmText: 'Import',
  });
  if (!ok) return;
  try {
    const { imported, skipped } = await state.store.import(list);
    await reloadFriends();
    toast(`Imported ${pluralize(imported, 'friend')}${skipped ? `, skipped ${skipped} invalid` : ''}`, { type: 'success' });
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

// ---------- Wiring ----------
function bindUi() {
  $('add-friend-btn').addEventListener('click', () => friendForm.open());

  const search = $('friend-search');
  search.addEventListener('input', debounce(() => {
    state.search = search.value;
    render();
  }, 120));

  const mode = $('group-mode');
  const radius = $('group-radius');
  radius.append(...CONFIG.groupRadiusOptions.map((r) => h('option', { value: r }, `${r} mi`)));
  mode.value = state.groupMode;
  radius.value = String(state.radius);
  $('radius-wrap').hidden = state.groupMode !== 'proximity';
  mode.addEventListener('change', () => {
    state.groupMode = mode.value;
    state.collapsed.clear();
    $('radius-wrap').hidden = state.groupMode !== 'proximity';
    savePrefs();
    render();
  });
  radius.addEventListener('change', () => {
    state.radius = Number(radius.value);
    state.collapsed.clear();
    savePrefs();
    render();
  });

  const regionSelect = $('region-select');
  for (const kind of ['Census region', 'Census division', 'Common region']) {
    regionSelect.append(h('optgroup', { label: `${kind}s` },
      REGIONS.filter((r) => r.kind === kind).map((r) => h('option', { value: r.id }, r.name))));
  }
  regionSelect.addEventListener('change', () => (regionSelect.value ? selectRegion(regionSelect.value) : setArea(null)));

  bindAreaSearch();

  $('reset-view').addEventListener('click', () => {
    if (state.area) setArea(null);
    mapView.resetView();
  });
  $('fit-friends').addEventListener('click', () => {
    const visible = state.friends.filter((f) => state.visibleIds.has(f.id));
    if (!mapView.fitFriends(visible, { maxZoom: 10 })) toast('No friends with pins to show yet.');
  });

  $('sidebar-toggle').addEventListener('click', () => $('app').classList.toggle('sidebar-open'));
  $('sidebar-close').addEventListener('click', () => $('app').classList.remove('sidebar-open'));

  $('export-btn').addEventListener('click', exportFriends);
  const fileInput = $('import-file');
  $('import-btn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (file) importFriends(file);
  });

  $('logout-btn').addEventListener('click', async () => {
    try { await state.store.logout(); } finally { location.reload(); }
  });

  document.getElementById('confirm-dialog').querySelector('[data-cancel]')
    .addEventListener('click', () => document.getElementById('confirm-dialog').close('cancel'));

  window.addEventListener('resize', debounce(() => mapView.invalidateSize(), 150));
}

main().catch((err) => {
  console.error(err);
  const box = $('fatal');
  box.textContent = `Friend Atlas could not start: ${err.message}`;
  box.hidden = false;
});
