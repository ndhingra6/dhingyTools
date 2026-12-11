// Leaflet map: clickable states, clickable major-city dots, clustered friend
// pins, area highlighting, a "click to place a pin" mode, and optional
// layers: region shading, time zones and live (OwnTracks) locations.
/* global L */
import { CONFIG } from './config.js';
import { milesToMeters } from './lib/geo.js';
import { REGIONS } from './lib/us.js';
import {
  STATE_COLOR_MODES, DEFAULT_STATE_COLORS, GRADIENT_PALETTES, normalizeColors, gradientPositions, gradientFill, gradientCss,
} from './lib/shading.js';
import {
  ZONES, zoneById, utcOffsetMinutes, formatUtcOffset, formatClock, describeDifference, gapLabel,
} from './lib/timezones.js';
import { initials, pluralize } from './util.js';

// City dots appear progressively as you zoom in.
function cityMinZoom(pop) {
  if (pop >= 1_000_000) return 3;
  if (pop >= 500_000) return 5;
  if (pop >= 250_000) return 6;
  if (pop >= 100_000) return 7;
  return 8;
}

// ---------- Colours ----------
// Region and time zone colours are shared by both themes; each theme sets
// how strongly they are applied.
export const REGION_COLORS = {
  // Census regions
  northeast: '#3b82f6', midwest: '#f59e0b', south: '#ef4444', west: '#10b981',
  // Census divisions (neighbouring divisions get clearly different hues)
  'new-england': '#8b5cf6', 'middle-atlantic': '#3b82f6', 'east-north-central': '#06b6d4',
  'west-north-central': '#f59e0b', 'south-atlantic': '#ef4444', 'east-south-central': '#84cc16',
  'west-south-central': '#d946ef', mountain: '#10b981', pacific: '#0ea5e9',
};

// Lighter versions for the dark theme, where darker hues turn muddy.
const REGION_COLORS_DARK = {
  northeast: '#60a5fa', midwest: '#fbbf24', south: '#f87171', west: '#34d399',
  'new-england': '#a78bfa', 'middle-atlantic': '#60a5fa', 'east-north-central': '#22d3ee',
  'west-north-central': '#fbbf24', 'south-atlantic': '#f87171', 'east-south-central': '#a3e635',
  'west-south-central': '#e879f9', mountain: '#34d399', pacific: '#38bdf8',
};

/** CSS backgrounds previewing each state color style, for the Layers menu. */
export function stateColorSwatches(theme, gradient) {
  const tints = THEMES[theme === 'dark' ? 'dark' : 'light'].tints.slice(0, 4);
  const step = 100 / tints.length;
  return {
    gradient: gradientCss(theme, gradient),
    patchwork: `linear-gradient(90deg, ${tints.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(', ')})`,
  };
}

export const regionColor = (id, theme) => (theme === 'dark' ? REGION_COLORS_DARK : REGION_COLORS)[id];

export const ZONE_COLORS = {
  eastern: '#3b82f6', central: '#10b981', mountain: '#f59e0b', arizona: '#f97316', pacific: '#8b5cf6',
  alaska: '#06b6d4', aleutian: '#14b8a6', hawaii: '#ec4899', atlantic: '#64748b',
};

const THEMES = {
  light: {
    stateStroke: '#64748b', stateOpacity: 0.6,
    // "Patchwork" tints; neighbouring states never share one (see scripts/build-data.mjs).
    tints: ['#93c5fd', '#fcd34d', '#86efac', '#f9a8d4', '#c4b5fd'], tintOpacity: 0.22,
    gradientOpacity: 0.28, // the "Gradient" colours come from lib/shading.js
    neutralFill: '#94a3b8', neutralOpacity: 0.06,
    hoverBoost: 0.16,
    selected: '#2563eb', selectedFill: '#3b82f6', selectedOpacity: 0.26,
    cityStroke: '#334155', cityFill: '#ffffff',
    regionOpacity: 0.3, regionOutline: '#1e293b',
    zoneOpacity: 0.14, tzLine: '#6d28d9', tzHalo: '#ffffff',
    area: '#2563eb',
  },
  dark: {
    stateStroke: '#94a3b8', stateOpacity: 0.45,
    tints: ['#3b82f6', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6'], tintOpacity: 0.17,
    gradientOpacity: 0.24,
    neutralFill: '#94a3b8', neutralOpacity: 0.05,
    hoverBoost: 0.16,
    selected: '#60a5fa', selectedFill: '#3b82f6', selectedOpacity: 0.32,
    cityStroke: '#e2e8f0', cityFill: '#0f172a',
    regionOpacity: 0.26, regionOutline: '#e2e8f0',
    zoneOpacity: 0.18, tzLine: '#c4b5fd', tzHalo: '#0f172a',
    area: '#60a5fa',
  },
};

// Where region names are written on the map (lower 48).
const REGION_LABELS = {
  northeast: [42.9, -74.8], midwest: [42.6, -94.2], south: [33.2, -88.6], west: [40.4, -114.8],
  'new-england': [44.6, -70.4], 'middle-atlantic': [41.6, -77.2], 'east-north-central': [40.6, -86.0],
  'west-north-central': [43.6, -97.6], 'south-atlantic': [32.4, -81.6], 'east-south-central': [36.3, -87.4],
  'west-south-central': [31.4, -97.8], mountain: [41.2, -109.6], pacific: [41.8, -121.4],
};

const regionLevel = (mode) => (mode === 'divisions' ? 'Census division' : 'Census region');

/** For 'regions' or 'divisions': the regions shown and a state → region id lookup. */
export function regionScheme(mode) {
  const regions = REGIONS.filter((r) => r.kind === regionLevel(mode));
  const ofState = {};
  for (const r of regions) for (const code of r.states) ofState[code] = r.id;
  return { regions, ofState };
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** A point halfway along the longest part of a (Multi)LineString. */
function lineMidpoint(geometry) {
  const parts = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
  let best = null;
  let bestLen = -1;
  for (const part of parts) {
    let len = 0;
    for (let i = 1; i < part.length; i++) len += Math.hypot(part[i][0] - part[i - 1][0], part[i][1] - part[i - 1][1]);
    if (len > bestLen) { bestLen = len; best = part; }
  }
  let half = bestLen / 2;
  for (let i = 1; i < best.length; i++) {
    const d = Math.hypot(best[i][0] - best[i - 1][0], best[i][1] - best[i - 1][1]);
    if (d >= half) {
      const t = d ? half / d : 0;
      return [best[i - 1][1] + t * (best[i][1] - best[i - 1][1]), best[i - 1][0] + t * (best[i][0] - best[i - 1][0])];
    }
    half -= d;
  }
  return [best[0][1], best[0][0]];
}

export class MapView {
  /**
   * @param el        map container element
   * @param opts.statesGeo  GeoJSON FeatureCollection of states
   * @param opts.cities     [{ name, state, lat, lng, pop }]
   * @param opts.theme      'light' | 'dark'
   * @param opts.stateColors 'gradient' | 'patchwork' (the default state shading)
   * @param opts.gradient    { palette: 'rainbow' | 'custom', colors: ['#rrggbb', …] }
   * @param opts.loadJson(url) -> Promise of parsed JSON (for the optional layers)
   * @param opts.onStateClick(code), opts.onCityClick(city), opts.onFriendClick(id)
   * @param opts.popupFor(friend) -> HTMLElement for the pin popup
   * @param opts.livePopupFor(friend, position, stale) -> HTMLElement for a live marker's popup
   */
  constructor(container, opts) {
    this.opts = opts;
    this.theme = opts.theme === 'dark' ? 'dark' : 'light';
    this.selectedStates = new Set();
    this.stateCounts = {};
    this.markers = new Map();
    this.liveMarkers = new Map();
    this.pickCallback = null;
    this.regionMode = 'off';
    this.timeZonesOn = false;
    this.stateColors = STATE_COLOR_MODES.includes(opts.stateColors) ? opts.stateColors : DEFAULT_STATE_COLORS;
    this.gradientAt = gradientPositions(opts.statesGeo.features);
    this.gradient = MapView.#cleanGradient(opts.gradient);

    const map = L.map(container, { zoomControl: false, minZoom: 2, maxZoom: 19, zoomSnap: 0.5, worldCopyJump: false });
    this.map = map;
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: true, metric: false }).addTo(map);
    this.tiles = L.tileLayer(CONFIG.tiles[this.theme], CONFIG.tiles.options).addTo(map);
    map.attributionControl.addAttribution('Cities: <a href="https://www.geonames.org/">GeoNames</a>');
    this.resetView({ animate: false });

    // Drawing order, bottom to top. Panes listed in app.css let clicks
    // through to the states, which stay clickable under every layer.
    const pane = (name, z) => { map.createPane(name).style.zIndex = z; };
    pane('zones', 390); // time zone colour fills, under the states
    // states: Leaflet's overlay pane, 400
    pane('regions', 410); // thick region outlines
    pane('area', 420); // city radius circle, live accuracy circles
    pane('tzlines', 430);
    pane('cities', 450);
    pane('maplabels', 590); // region names and time zone clocks, under the pins (600)

    this.#buildStates();
    this.#buildCities();
    this.#buildFriendLayer();

    map.on('click', (e) => this.#handlePick(e));
    map.on('zoomend', () => {
      this.#updateCityVisibility();
      this.#updateLabelDetail();
    });
    this.#updateLabelDetail();
  }

  get palette() {
    return THEMES[this.theme];
  }

  // ---------- Theme ----------
  setTheme(theme) {
    this.theme = theme === 'dark' ? 'dark' : 'light';
    this.tiles.setUrl(CONFIG.tiles[this.theme]);
    this.#restyleStates();
    for (const m of this.cityMarkers) m.setStyle({ color: this.palette.cityStroke, fillColor: this.palette.cityFill });
    this.areaCircle?.setStyle({ color: this.palette.area, fillColor: this.palette.area });
    this.regionOutlines?.setStyle(this.#regionOutlineStyle());
    this.zoneFills?.setStyle((f) => this.#zoneFillStyle(f));
    this.#restyleZoneLines();
    for (const { circle } of this.liveMarkers.values()) circle.setStyle({ color: this.palette.area, fillColor: this.palette.area });
  }

  // ---------- States ----------
  #buildStates() {
    this.statesLayer = L.geoJSON(this.opts.statesGeo, {
      style: (feature) => this.#stateStyle(feature),
      onEachFeature: (feature, layer) => {
        const { code } = feature.properties;
        layer.bindTooltip(() => this.#stateTooltip(feature), { sticky: true, direction: 'top', className: 'state-tip', opacity: 1 });
        layer.on({
          mouseover: () => {
            if (this.selectedStates.has(code)) return;
            const base = this.#stateStyle(feature);
            layer.setStyle({ weight: 2, opacity: 0.95, fillOpacity: base.fillOpacity + this.palette.hoverBoost });
          },
          mouseout: () => layer.setStyle(this.#stateStyle(feature)),
          click: (e) => {
            L.DomEvent.stopPropagation(e);
            if (this.#handlePick(e)) return;
            this.opts.onStateClick?.(code);
          },
        });
      },
    }).addTo(this.map);
    this.stateLayers = new Map();
    this.statesLayer.eachLayer((l) => this.stateLayers.set(l.feature.properties.code, l));
  }

  #stateStyle(feature) {
    const p = this.palette;
    const { code, tint = 0 } = feature.properties;
    if (this.selectedStates.has(code)) {
      return { color: p.selected, weight: 2.5, opacity: 1, fillColor: p.selectedFill, fillOpacity: p.selectedOpacity };
    }
    let fillColor;
    let fillOpacity;
    if (this.stateColors === 'patchwork') {
      fillColor = p.tints[tint % p.tints.length];
      fillOpacity = p.tintOpacity;
    } else {
      fillColor = gradientFill(this.gradientAt.get(code) ?? 0.5, this.theme, this.gradient);
      fillOpacity = p.gradientOpacity;
    }
    if (this.regionMode !== 'off') {
      fillColor = regionColor(this.regionScheme.ofState[code], this.theme) || p.neutralFill;
      fillOpacity = this.regionScheme.ofState[code] ? p.regionOpacity : p.neutralOpacity;
    } else if (this.timeZonesOn) {
      // The time zone colours show through instead.
      fillColor = p.neutralFill;
      fillOpacity = p.neutralOpacity;
    }
    return { color: p.stateStroke, weight: 1, opacity: p.stateOpacity, fillColor, fillOpacity };
  }

  /** 'gradient' (colours shift slowly across the country) or 'patchwork'. */
  setStateColors(mode) {
    this.stateColors = STATE_COLOR_MODES.includes(mode) ? mode : DEFAULT_STATE_COLORS;
    this.#restyleStates();
  }

  /** The gradient's colors: { palette: 'rainbow' } or { palette: 'custom', colors: [1 to 5 colors] }. */
  setGradient(gradient) {
    this.gradient = MapView.#cleanGradient(gradient);
    if (this.stateColors === 'gradient') this.#restyleStates();
  }

  static #cleanGradient(g) {
    return {
      palette: GRADIENT_PALETTES.includes(g?.palette) ? g.palette : 'rainbow',
      colors: normalizeColors(g?.colors),
    };
  }

  #restyleStates() {
    for (const layer of this.stateLayers.values()) layer.setStyle(this.#stateStyle(layer.feature));
  }

  #stateTooltip(feature) {
    const n = this.stateCounts[feature.properties.code] || 0;
    const div = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = feature.properties.name;
    div.append(strong, document.createElement('br'), n ? pluralize(n, 'friend') : 'No friends yet');
    return div;
  }

  setStateCounts(counts) {
    this.stateCounts = counts;
  }

  stateBounds(codes) {
    let bounds = null;
    for (const code of codes) {
      const layer = this.stateLayers.get(code);
      if (!layer) continue;
      bounds = bounds ? bounds.extend(layer.getBounds()) : L.latLngBounds(layer.getBounds().getSouthWest(), layer.getBounds().getNorthEast());
    }
    return bounds;
  }

  // ---------- Cities ----------
  #buildCities() {
    // SVG rather than canvas: a canvas covering the map would swallow the
    // hover/click events meant for the state shapes underneath. The pane's
    // <svg> root is made click-through in app.css; the dots stay clickable.
    const renderer = L.svg({ pane: 'cities', padding: 0.3 });
    this.citiesLayer = L.layerGroup();
    this.cityMarkers = this.opts.cities.map((city) => {
      const big = city.pop >= 1_000_000;
      const m = L.circleMarker([city.lat, city.lng], {
        renderer,
        radius: big ? 5 : city.pop >= 250_000 ? 4 : 3,
        color: this.palette.cityStroke,
        weight: 1.5,
        fillColor: this.palette.cityFill,
        fillOpacity: 1,
      });
      m.bindTooltip(`${city.name}, ${city.state}`, { direction: 'top', offset: [0, -4], className: 'city-tip' });
      m.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (this.#handlePick(e)) return;
        this.opts.onCityClick?.(city);
      });
      m.minZoom = cityMinZoom(city.pop);
      return m;
    });
    this.citiesVisible = true;
    this.citiesLayer.addTo(this.map);
    this.#updateCityVisibility();
  }

  #updateCityVisibility() {
    const z = this.map.getZoom();
    for (const m of this.cityMarkers) {
      const show = this.citiesVisible && z >= m.minZoom;
      const shown = this.citiesLayer.hasLayer(m);
      if (show && !shown) this.citiesLayer.addLayer(m);
      else if (!show && shown) this.citiesLayer.removeLayer(m);
    }
  }

  setCitiesVisible(visible) {
    this.citiesVisible = visible;
    this.#updateCityVisibility();
  }

  // Labels get smaller (fewer lines) when zoomed far out so they don't collide.
  #updateLabelDetail() {
    const z = this.map.getZoom();
    const c = this.map.getContainer().classList;
    c.toggle('labels-compact', z < 4.5);
    c.toggle('labels-tiny', z < 3.5); // phone-sized views of the whole country
    c.toggle('labels-far', z < 6); // Puerto Rico's label sits in the corner of the national view
  }

  // ---------- Region shading ----------
  /** mode: 'off' | 'regions' | 'divisions' */
  async setRegionMode(mode) {
    mode = ['regions', 'divisions'].includes(mode) ? mode : 'off';
    this.regionMode = mode;
    this.regionOutlines?.remove();
    this.regionLabels?.remove();
    this.regionOutlines = this.regionLabels = null;
    this.regionScheme = mode === 'off' ? null : regionScheme(mode);
    this.#restyleStates();
    this.zoneFills?.setStyle((f) => this.#zoneFillStyle(f));
    if (mode === 'off') return;

    const geo = await this.opts.loadJson('data/us-regions.geojson');
    if (this.regionMode !== mode) return; // changed again while loading
    const level = mode === 'divisions' ? 'division' : 'region';
    this.regionOutlines = L.geoJSON(geo, {
      filter: (f) => f.properties.level === level,
      style: () => this.#regionOutlineStyle(),
      pane: 'regions',
      interactive: false,
    }).addTo(this.map);
    this.regionLabels = L.layerGroup(this.regionScheme.regions.filter((r) => REGION_LABELS[r.id]).map((r) => L.marker(REGION_LABELS[r.id], {
      pane: 'maplabels',
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: 'region-label', html: el('span', '', r.name).outerHTML, iconSize: null }),
    }))).addTo(this.map);
  }

  #regionOutlineStyle() {
    return { color: this.palette.regionOutline, weight: 3.5, opacity: 0.85, fill: false, lineJoin: 'round' };
  }

  // ---------- Time zones ----------
  /**
   * Shows or hides the time zone layer. compareTz is the IANA zone that the
   * "ahead/behind" figures are measured against.
   */
  async setTimeZones(on, compareTz) {
    this.timeZonesOn = on;
    this.compareTz = compareTz;
    this.#restyleStates();
    if (!on) {
      this.tzLayer?.remove();
      return;
    }
    if (!this.tzLayer) {
      const geo = await this.opts.loadJson('data/us-timezones.geojson');
      this.#buildTimeZones(geo);
    }
    if (!this.timeZonesOn) return; // switched off while loading
    this.tzLayer.addTo(this.map);
    this.refreshTimeZones(compareTz);
  }

  #buildTimeZones(geo) {
    const zones = geo.features.filter((f) => f.properties.kind === 'zone');
    const lines = geo.features.filter((f) => f.properties.kind === 'boundary');
    this.zoneFills = L.geoJSON({ type: 'FeatureCollection', features: zones }, {
      pane: 'zones', interactive: false, style: (f) => this.#zoneFillStyle(f),
    });
    this.zoneHalos = L.geoJSON({ type: 'FeatureCollection', features: lines }, { pane: 'tzlines', interactive: false });
    this.zoneLines = L.geoJSON({ type: 'FeatureCollection', features: lines }, { pane: 'tzlines', interactive: false });
    this.#restyleZoneLines();

    this.zoneLabels = new Map();
    for (const z of ZONES) {
      this.zoneLabels.set(z.id, L.marker(z.label, {
        pane: 'maplabels', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'tz-label', html: '', iconSize: null }),
      }));
    }
    this.gapBadges = lines.map((f) => ({
      a: f.properties.a,
      b: f.properties.b,
      marker: L.marker(lineMidpoint(f.geometry), {
        pane: 'maplabels', interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'tz-gap', html: '', iconSize: null }),
      }),
    }));

    this.tzLayer = L.layerGroup([
      this.zoneFills, this.zoneHalos, this.zoneLines,
      ...this.zoneLabels.values(), ...this.gapBadges.map((g) => g.marker),
    ], {
      // The tiles already credit OpenStreetMap, whose data the zones come from (ODbL).
      attribution: 'Time zones: <a href="https://github.com/evansiroky/timezone-boundary-builder">timezone-boundary-builder</a> (ODbL)',
    });
  }

  #zoneFillStyle(feature) {
    // With region shading on, the zones are shown by their borders only.
    const show = this.regionMode === 'off';
    return { stroke: false, fillColor: ZONE_COLORS[feature.properties.zone] || '#64748b', fillOpacity: show ? this.palette.zoneOpacity : 0 };
  }

  #restyleZoneLines() {
    this.zoneHalos?.setStyle({ color: this.palette.tzHalo, weight: 6, opacity: 0.55, lineCap: 'round' });
    this.zoneLines?.setStyle({ color: this.palette.tzLine, weight: 2.75, opacity: 0.95, dashArray: '9 6', lineCap: 'round' });
  }

  /** Updates the clocks and differences; call every 30 seconds or so while shown. */
  refreshTimeZones(compareTz = this.compareTz, now = new Date()) {
    this.compareTz = compareTz;
    if (!this.tzLayer || !this.timeZonesOn) return;
    const ref = utcOffsetMinutes(compareTz, now);
    for (const z of ZONES) {
      const offset = utcOffsetMinutes(z.tz, now);
      const box = el('div', 'tz-box');
      box.dataset.zone = z.id;
      box.style.setProperty('--zc', ZONE_COLORS[z.id]);
      box.append(
        el('div', 'tz-name', z.name),
        el('div', 'tz-time', formatClock(z.tz, now)),
        el('div', 'tz-diff', `${formatUtcOffset(offset)} · ${describeDifference(offset - ref)}`),
      );
      this.zoneLabels.get(z.id).setIcon(L.divIcon({ className: 'tz-label', html: box.outerHTML, iconSize: null }));
    }
    for (const g of this.gapBadges) {
      const label = gapLabel(zoneById(g.a).tz, zoneById(g.b).tz, now);
      const badge = el('span', label === 'same time' ? 'same' : '', label === 'same time' ? '= same time' : `⇆ ${label}`);
      g.marker.setIcon(L.divIcon({ className: 'tz-gap', html: badge.outerHTML, iconSize: null }));
    }
  }

  // ---------- Friends ----------
  #buildFriendLayer() {
    this.cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 40,
      spiderfyDistanceMultiplier: 1.6,
      iconCreateFunction: (c) => {
        const n = c.getChildCount();
        const size = n < 10 ? 34 : n < 100 ? 40 : 46;
        // Same colour as the sidebar group when every pin in the cluster shares one.
        const colors = new Set(c.getAllChildMarkers().map((m) => m.colorClass));
        const color = colors.size === 1 ? [...colors][0] : 'mixed';
        return L.divIcon({ html: `<span>${n}</span>`, className: `friend-cluster ${color}`, iconSize: [size, size] });
      },
    });
    this.map.addLayer(this.cluster);
  }

  #icon(friend, colorClass, selected) {
    const span = el('span', `pin ${colorClass}${selected ? ' selected' : ''}`);
    span.append(el('span', 'pin-label', initials(friend.name)));
    return L.divIcon({
      html: span.outerHTML, // built with textContent, so the name is escaped
      className: 'friend-pin',
      iconSize: [34, 42],
      iconAnchor: [17, 40], // the pin's tip renders at y ≈ 39.6
      popupAnchor: [0, -38],
    });
  }

  /** @param items [{ friend, colorClass }] for friends that have coordinates */
  setFriends(items, selectedId) {
    this.cluster.clearLayers();
    this.markers.clear();
    const markers = items.map(({ friend, colorClass }) => {
      const m = L.marker([friend.lat, friend.lng], {
        icon: this.#icon(friend, colorClass, friend.id === selectedId),
        title: friend.name,
        riseOnHover: true,
        zIndexOffset: friend.id === selectedId ? 1000 : 0,
      });
      m.friend = friend;
      m.colorClass = colorClass;
      m.bindPopup(() => this.opts.popupFor(m.friend), { maxWidth: 280, minWidth: 220, className: 'friend-popup' });
      m.on('click', (e) => {
        if (this.#handlePick(e)) {
          this.map.closePopup(); // placing a pin on top of another friend's pin
          return;
        }
        this.opts.onFriendClick?.(friend.id);
      });
      this.markers.set(friend.id, m);
      return m;
    });
    this.cluster.addLayers(markers);
  }

  setSelectedFriend(id) {
    for (const [fid, m] of this.markers) {
      m.setIcon(this.#icon(m.friend, m.colorClass, fid === id));
      m.setZIndexOffset(fid === id ? 1000 : 0);
    }
  }

  /** Zooms until the friend's pin is out of its cluster, then opens the popup. */
  focusFriend(id) {
    const m = this.markers.get(id);
    if (!m) return false;
    this.map.closePopup();
    const open = () => m.openPopup();
    if (this.map.getZoom() < 11) {
      this.map.flyTo(m.getLatLng(), 12, { duration: 0.8 });
      this.map.once('moveend', () => this.cluster.zoomToShowLayer(m, open));
    } else {
      this.cluster.zoomToShowLayer(m, open);
    }
    return true;
  }

  fitFriends(friends, { maxZoom = 12 } = {}) {
    const pts = friends.filter((f) => Number.isFinite(f.lat)).map((f) => [f.lat, f.lng]);
    if (!pts.length) return false;
    this.map.flyToBounds(L.latLngBounds(pts).pad(0.15), { maxZoom, duration: 0.8, paddingTopLeft: [0, 60] });
    return true;
  }

  // ---------- Live locations ----------
  #liveIcon(friend, colorClass, stale) {
    const dot = el('span', `live-dot ${colorClass}${stale ? ' stale' : ''}`);
    dot.append(el('span', 'live-pulse'), el('span', 'live-core', initials(friend.name)));
    return L.divIcon({ html: dot.outerHTML, className: 'live-marker', iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] });
  }

  /** @param items [{ friend, colorClass, position: { lat, lng, accuracy }, stale }] */
  setLive(items) {
    const seen = new Set();
    for (const item of items) {
      const { friend, colorClass, position, stale } = item;
      seen.add(friend.id);
      const latlng = [position.lat, position.lng];
      const radius = Math.max(position.accuracy || 0, 1);
      let entry = this.liveMarkers.get(friend.id);
      if (!entry) {
        const marker = L.marker(latlng, { zIndexOffset: 2000, title: `${friend.name} (live)` });
        marker.bindPopup(() => this.opts.livePopupFor(entry.item.friend, entry.item.position, entry.item.stale), { className: 'friend-popup', minWidth: 200 });
        const circle = L.circle(latlng, {
          radius, pane: 'area', interactive: false, weight: 1, color: this.palette.area, fillColor: this.palette.area, fillOpacity: 0.1, opacity: 0.5,
        });
        entry = { marker, circle };
        this.liveMarkers.set(friend.id, entry);
        circle.addTo(this.map);
        marker.addTo(this.map);
      }
      entry.item = item;
      entry.marker.setLatLng(latlng);
      entry.marker.setIcon(this.#liveIcon(friend, colorClass, stale));
      entry.circle.setLatLng(latlng);
      entry.circle.setRadius(radius);
      if (entry.marker.isPopupOpen()) entry.marker.getPopup().setContent(this.opts.livePopupFor(friend, position, stale));
    }
    for (const [id, entry] of this.liveMarkers) {
      if (seen.has(id)) continue;
      entry.marker.remove();
      entry.circle.remove();
      this.liveMarkers.delete(id);
    }
  }

  focusLive(friendId) {
    const entry = this.liveMarkers.get(friendId);
    if (!entry) return false;
    this.map.closePopup();
    this.map.flyTo(entry.marker.getLatLng(), Math.max(this.map.getZoom(), 14), { duration: 0.8 });
    this.map.once('moveend', () => entry.marker.openPopup());
    return true;
  }

  // ---------- Areas ----------
  /** area: { type: 'state', code } | { type: 'region', states } | { type: 'city', city, radius } | null */
  showArea(area, { fly = true } = {}) {
    const previous = [...this.selectedStates];
    this.selectedStates.clear();
    for (const code of previous) this.#restyleState(code);
    if (this.areaCircle) {
      this.areaCircle.remove();
      this.areaCircle = null;
    }
    if (!area) return;

    if (area.type === 'state' || area.type === 'region') {
      const codes = area.type === 'state' ? [area.code] : area.states;
      for (const code of codes) {
        this.selectedStates.add(code);
        this.#restyleState(code);
      }
      const b = this.stateBounds(codes);
      if (fly && b) this.map.flyToBounds(b, { padding: [30, 30], paddingTopLeft: [30, 70], duration: 0.8 });
    } else if (area.type === 'city') {
      this.areaCircle = L.circle([area.city.lat, area.city.lng], {
        radius: milesToMeters(area.radius),
        pane: 'area',
        color: this.palette.area,
        weight: 2,
        dashArray: '6 6',
        fillColor: this.palette.area,
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(this.map);
      if (fly) this.map.flyToBounds(this.areaCircle.getBounds(), { padding: [20, 20], paddingTopLeft: [20, 70], duration: 0.8 });
    }
  }

  #restyleState(code) {
    const layer = this.stateLayers.get(code);
    if (layer) layer.setStyle(this.#stateStyle(layer.feature));
  }

  resetView({ animate = true } = {}) {
    const b = L.latLngBounds(CONFIG.defaultBounds);
    if (animate) this.map.flyToBounds(b, { duration: 0.8 });
    else this.map.fitBounds(b);
  }

  // ---------- Pin placement ----------
  /** Next click on the map calls cb({ lat, lng }). Returns a cancel function. */
  startPick(cb, { center } = {}) {
    this.pickCallback = cb;
    this.map.getContainer().classList.add('picking');
    this.map.closePopup();
    if (center) this.map.flyTo([center.lat, center.lng], Math.max(this.map.getZoom(), 13), { duration: 0.6 });
    return () => this.stopPick();
  }

  stopPick() {
    this.pickCallback = null;
    this.map.getContainer().classList.remove('picking');
  }

  #handlePick(e) {
    if (!this.pickCallback) return false;
    const cb = this.pickCallback;
    this.stopPick();
    let { lat, lng } = e.latlng;
    if (lng > 180 || lng < -200) lng = e.latlng.wrap().lng;
    cb({ lat, lng });
    return true;
  }

  invalidateSize() {
    this.map.invalidateSize();
  }
}
