# Friend Atlas

An interactive map of the USA for keeping track of where your friends live.

**New to this? Start with [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md).** It covers installing, running the app, putting it online, and linking it from your website, step by step and in plain language.

- **Map:** pan and zoom from the whole country down to street level. Click a **state** to select it, pick a **region** (Census regions and divisions, plus common ones like the Pacific Northwest), or click a **major city** dot and choose a radius (10–100 mi). Selecting an area filters the friends list to the people there.
- **Friends:** name, occupation, university, phone, address, and a "how you know them" notes field. Saving a friend looks up the address and drops a pin. If an address can't be found, you can place the pin by hand.
- **Sidebar:** friends are **grouped by proximity** ("Dallas, TX area", "New York, NY area") within a distance you choose (10–250 mi), or grouped by state or region. Click a friend to fly to their pin and see their details, including a list of other friends nearby. Pins and clusters on the map share their group's color.
- **Map layers** (the **Layers** menu):
  - **State colors:** *Gradient* (default) shifts the hue a little from state to state, so the country fades from west to east. *Patchwork* gives neighboring states clearly different tints. The gradient's colors are either *Rainbow* (warm in the west to cool in the east; green to violet in dark mode) or *My colors*: 1 to 5 colors picked on a hexagon color wheel, blended in OKLab from west to east, with a live preview on the map. A single color fades from a light to a deep shade of itself.
  - **Region shading:** colors states by the 4 Census regions or 9 divisions, with thick outlines around each region and a legend that filters your list.
  - **Time zones:** zone borders, a badge on each border showing the time difference across it, a live clock in every zone, and a table comparing all zones with your own time or any zone you choose. Daylight saving time is worked out live, so Arizona and Hawaii are always right.
- **Live locations (optional):** a friend who agrees can share their phone's location with you through the free [OwnTracks](https://owntracks.org) app. Only the latest position is kept, and only your account can see it. See [Live locations](#live-locations-owntracks).
- **Light and dark mode:** a switch at the top right. It follows the device setting until you choose. The base map, shapes, popups and panels all change with it.
- **Accounts:** each account's friends are private to that account. Passwords are hashed with scrypt, sessions use HttpOnly cookies, and failed sign-ins are throttled.
- **Backup:** export and import your friends as a JSON file.

The Apple Find My question is answered in [docs/find-my-investigation.md](docs/find-my-investigation.md).

## Quick start

Requires **Node.js 22.13 or newer** (it uses Node's built-in SQLite, so nothing needs compiling).

```bash
npm install --omit=dev
npm start
```

Open http://localhost:3000. The first visitor is asked to create an account; after that, sign-ups close (see `REGISTRATION` below).

## Two ways to host it

| | Node server (recommended) | Static files only |
|---|---|---|
| How | `npm start` on a server or app host | Upload the `public/` folder to any static host (GitHub Pages, Netlify, S3…) |
| Accounts and sign-in | Yes | No |
| Where friends are stored | SQLite database on the server, available from any device | That browser's `localStorage` only |
| Address lookup | Server-side: U.S. Census geocoder, then OpenStreetMap Nominatim, cached | The browser calls Nominatim directly |

The page detects which mode it's in. In static mode it shows a "Local mode" banner.

## Configuration

Set environment variables, or copy `.env.example` to `.env` (`npm start` loads it).

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATABASE_PATH` | `./data/friend-atlas.db` | SQLite file. Back it up; it holds everything. |
| `REGISTRATION` | `first-user` | `first-user`: sign-ups allowed only until the first account exists. `open`: anyone can sign up. `closed`: nobody can. |
| `COOKIE_SECURE` | `true` if `NODE_ENV=production` | Mark the session cookie HTTPS-only. Turn on whenever the site uses HTTPS. |
| `TRUST_PROXY` | `false` | Turn on behind nginx, Caddy, or a PaaS so throttling sees real client IPs. A number (e.g. `2`) trusts that many proxies. |
| `PUBLIC_URL` | (from the request) | The site's public address, e.g. `https://friends.example.com`, used in OwnTracks setup links |
| `ALLOW_EMBED_FROM` | (empty: no embedding) | Space-separated origins allowed to show the app in an `<iframe>`, e.g. `https://www.example.com`. Sign-in inside the frame works only when they share your domain. |
| `SESSION_DAYS` | `30` | How long a sign-in lasts |
| `GEOCODER_CONTACT_EMAIL` | (empty) | Sent to Nominatim, which asks apps to identify themselves |
| `GEOCODER_USE_CENSUS` | `true` | Try the U.S. Census geocoder first for street addresses |
| `NOMINATIM_URL` | public server | Use your own Nominatim instance |

Front-end settings (light and dark map tiles, default view, radius choices, live refresh interval) are in `public/js/config.js`.

## Putting it on a website

The app is a single Node process that serves both the page and the API, so any host that runs Node and keeps a **persistent disk** for the SQLite file will work.

**On a VPS (Ubuntu, etc.) with Caddy for HTTPS:**

```bash
git clone <your repo> friend-atlas && cd friend-atlas
npm install --omit=dev
cp .env.example .env   # set COOKIE_SECURE=true, TRUST_PROXY=true, GEOCODER_CONTACT_EMAIL=...
npm start              # run under systemd or pm2 so it restarts on reboot
```

`/etc/caddy/Caddyfile`:

```
friends.example.com {
    reverse_proxy localhost:3000
}
```

**On Render:** the included [`render.yaml`](render.yaml) Blueprint creates a Starter web service with a 1 GB disk and the right settings (**New → Blueprint** in the dashboard). [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md) walks through it, including the manual alternative and custom domains.

**On Railway or Fly.io:** create a Node service with start command `npm start`, attach a persistent volume, and set `DATABASE_PATH` to a file on that volume (for example `/data/friend-atlas.db`). Also set `COOKIE_SECURE=true` and `TRUST_PROXY=true`.

**Inside an existing website:** link to it, or give it a subdomain such as `friends.example.com`. To show it inside a page with an `<iframe>`, set `ALLOW_EMBED_FROM` to your site's origin. The frame can only keep you signed in when both are on the same domain, because the session cookie is `SameSite=Lax`.

**Before you share the link,** sign up yourself first. With the default `REGISTRATION=first-user`, nobody else can create an account after that. To give family members their own private lists, set `REGISTRATION=open` while they sign up, then switch back to `closed`.

## Live locations (OwnTracks)

Apple's Find My has no API (see [docs/find-my-investigation.md](docs/find-my-investigation.md)). Friend Atlas instead accepts locations from **OwnTracks**, a free, open-source app for iPhone and Android, in its HTTP mode.

1. In a friend's details, **Live location → Set up live location…** creates a device login (random username and password) for that friend alone. It shows a one-tap setup link (`owntracks:///config?inline=…`), a downloadable `.otrc` settings file, and the settings for typing in by hand. The password is shown only once; the server stores only its SHA-256 hash.
2. The friend installs OwnTracks and opens the link. Their phone then `POST`s location reports to `/api/owntracks` with HTTP Basic auth. The server:
   - checks the credentials in constant time and throttles failures per IP,
   - ignores empty bodies and any message that isn't a location,
   - validates the coordinates, and never lets an older queued report overwrite a newer one,
   - replies `[]`, as OwnTracks expects.
3. The map polls `/api/live` every 30 seconds while the tab is visible. Live friends get a pulsing dot with an accuracy circle and a **live** badge in the sidebar. Positions older than an hour turn grey ("last seen").

Only the latest position is stored, with no history. Only the account that created the share can read it. **Stop sharing**, **New setup link** and deleting the friend all cancel the old phone login immediately.

This needs the site on a public **HTTPS** address. The setup dialog warns if it's opened from `localhost` or plain `http`. In local (static) mode the feature is hidden.

## Privacy notes

This app holds other people's personal information (phone numbers and home addresses), so:

- Serve it over **HTTPS only**, with `COOKIE_SECURE=true`.
- Keep `REGISTRATION` at `first-user` or `closed` unless you mean to run it for others.
- Back up the database file and keep the backups private. Exported JSON files contain everything in plain text.
- Address lookups send the address to the U.S. Census Bureau and/or OpenStreetMap's Nominatim service. Nothing else leaves your server, apart from map tile requests to the tile provider.
- Live locations only start when the friend sets up OwnTracks on their own phone, and either of you can stop them at any time. Only set this up with the person's knowledge and permission.
- Every API query is scoped to the signed-in account. One account can never read or change another account's friends (this is covered by tests).

## Map tiles and data

- **Base map:** CARTO "Positron" (light) and "Dark Matter" (dark) tiles on OpenStreetMap data. They're free for light, non-commercial use; if your site gets heavy traffic, use your own tile provider in `public/js/config.js`. Attribution is shown on the map.
- **State boundaries:** U.S. Census Bureau cartographic boundaries, via [us-atlas](https://github.com/topojson/us-atlas). Region and division outlines are merged from the same shapes.
- **Time zones:** [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder) release 2026f, built from OpenStreetMap data (ODbL), simplified to about 250 KB. Clock times and offsets come from the browser's own time zone database.
- **Cities:** places with 50,000+ people (plus the largest city in every state) from [GeoNames](https://www.geonames.org/) (CC BY 4.0), via [all-the-cities](https://www.npmjs.com/package/all-the-cities). Dots appear progressively as you zoom in.
- **Geocoding:** [U.S. Census Geocoder](https://geocoding.geo.census.gov/) and [Nominatim](https://nominatim.org/). The server caches results and spaces Nominatim requests at least 1 second apart, as its [usage policy](https://operations.osmfoundation.org/policies/nominatim/) requires.

To regenerate the map data or update the bundled Leaflet files:

```bash
npm install            # includes the dev dependencies used by these scripts
npm run build:data     # rewrites us-states.geojson, us-regions.geojson and us-cities.json in public/data
npm run build:timezones -- path/to/combined.json   # rewrites us-timezones.geojson (see the script's header)
npm run vendor         # copies Leaflet + markercluster into public/vendor
```

## Development

```bash
npm install
npm run dev            # restarts on file changes
npm test               # unit and API tests (node:test)
```

```
server/
  index.js        entry point, reads configuration
  app.js          Express app: auth, friends API, geocode proxy, live-location API, security headers
  live.js         OwnTracks: device logins, report parsing, setup links
  auth.js         scrypt hashing, session cookies, sign-in throttling
  db.js           SQLite schema and queries (node:sqlite)
  geocode.js      Census + Nominatim lookups with caching and rate limiting
public/
  index.html, css/app.css
  js/app.js       main controller: sidebar, filters, details, import/export
  js/map.js       Leaflet map: states, cities, pins, clusters, area highlight, pin placing,
                  themes, state colors, region shading, time zone layer, live markers
  js/layers.js    dark mode switch, Layers menu, region and time zone legends
  js/live.js      live locations: polling, details section, setup dialog
  js/color-picker.js  hexagon color wheel for the custom gradient colors
  js/friend-form.js  add/edit dialog with address lookup
  js/store.js     API back end and localStorage back end
  js/lib/         shared with the server: US states/regions, time zones, state colors, color wheel,
                  grouping, validation, geocoder parsing
  data/           generated GeoJSON and city list
  vendor/         Leaflet 1.9.4, Leaflet.markercluster 1.5.3
scripts/          data build and vendoring scripts
test/             node:test suites
docs/             beginner's guide, Find My investigation
render.yaml       Render Blueprint
```

### How proximity grouping works

For the chosen radius *r*, the app repeatedly takes the ungrouped friend with the most ungrouped neighbors within *r* and forms a group of that friend plus those neighbors. Every member is within *r* of the group's anchor, so groups can't "chain" across a state the way simple linking would. Each group is named after the most prominent city near its center, weighted by population and distance: a group between Dallas and Fort Worth is called "Dallas, TX area", not "Irving, TX area". The algorithm is O(n²), which handles thousands of friends instantly.

## Licenses

App code: yours to use. Bundled: Leaflet (BSD-2-Clause) and Leaflet.markercluster (MIT); their license files are in `public/vendor/`. City data © GeoNames (CC BY 4.0). Map tiles © OpenStreetMap contributors, © CARTO. Time zone boundaries © OpenStreetMap contributors (ODbL), via timezone-boundary-builder.
