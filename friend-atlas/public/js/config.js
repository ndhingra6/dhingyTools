// Front-end settings. Edit these to change the base map or default view.
export const CONFIG = {
  // Base map tiles, one set per theme. CARTO "Positron" (light) and "Dark
  // Matter" (dark) keep pins and state outlines easy to see. Free for
  // low-traffic, non-commercial use; see https://carto.com/basemaps for terms.
  // For OpenStreetMap's own tiles (light only) use:
  //   url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
  tiles: {
    light: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png?key=cb1_5oya_1_27ccb48fa8db63075a526945',
    dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_5oya_1_27ccb48fa8db63075a526945',
    options: {
      subdomains: 'abcd',
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    },
  },

  // Initial view: the contiguous United States.
  defaultBounds: [[24.4, -125.0], [49.4, -66.9]],

  // Radius choices (miles) when a city is selected on the map.
  cityRadiusOptions: [10, 25, 50, 100],
  defaultCityRadius: 25,

  // Proximity grouping radius choices (miles) for the sidebar.
  groupRadiusOptions: [10, 25, 50, 100, 250],
  defaultGroupRadius: 50,

  // Used only in local mode (no server), where the browser calls Nominatim directly.
  nominatimUrl: 'https://nominatim.openstreetmap.org',

  // How often the map refreshes live (OwnTracks) positions, and when a
  // position counts as old.
  livePollSeconds: 30,
  liveStaleMinutes: 60,
};
