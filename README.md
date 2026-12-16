# dhingyTools
A personal landing page linking to my own tools. The whole site is one self-contained `index.html` at the repo root (plain HTML/CSS/JS, no build step).

## What's in the repo
- `index.html` – the landing page: a grid of tool cards with info pop-outs.
- `friend-atlas/` – source for the Friend Atlas app. `friend-atlas/public/` runs as a free static web app on GitHub Pages.
- `group-availability/` – Group Availability (one shared link where friends mark when they're free, a heat map and best times, then a simple RSVP with headcount and calendar files for the time you pick). `group-availability/public/` is the static site, which works by links; `npm start` there runs its small server (like Friend Atlas's live mode) so answers show up live. See `group-availability/README.md`.
- `gift-planner/` – the Gift Planner app (people, occasions, budgets, gift ideas and bought/wrapped status). `gift-planner/public/` is the static site. See `gift-planner/README.md`.
- `subscription-tracker/` – the Subscription Tracker app (recurring charges, renewal dates, monthly and yearly totals, cancel-before-the-trial-ends alerts, bank statement import, price rises, shared plans, card expiry, a monthly budget with a spending trend, and a "worth it?" cost-per-use check). `subscription-tracker/public/` is the static site. See `subscription-tracker/README.md`.
- `budget-sleuth/` – the Budget Sleuth app (monthly budgets by category, what's left to spend a day, savings goals, subscriptions from Subscription Tracker, a yearly view, rollover, recurring rent/pay/bills and bank statement import). `budget-sleuth/public/` is the static site. It uses Subscription Tracker's billing code and reads costs from Vehicle Log, Home Maintenance, Gift Planner and Marketplace Pricer with their own code, so keep those folders. See `budget-sleuth/README.md`.
- `3dp-cost-calculator/` – the 3DP Cost Calculator (cost per 3D print from filament grams, electricity and machine wear, plus a failed-print buffer, your time, extra parts and a selling price; reads G-code and Bambu Studio .3mf files; customer quotes; saved printers, filaments and prints). `3dp-cost-calculator/public/` is the static site. See `3dp-cost-calculator/README.md`.
- `marketplace-pricer/` – the Marketplace Pricer (items for sale with photos, a suggested price from what it cost new, pending and sold with fees, what you've made by month and by site, price-drop nudges and a shareable "for sale" page as a link or a downloadable page). `marketplace-pricer/public/` is the static site. See `marketplace-pricer/README.md`.
- `meal-planner/` – the Meal Planner (plan a week of meals from your recipes; one shopping list with ingredients added up, scaled to your servings and sorted by store aisle). `meal-planner/public/` is the static site. See `meal-planner/README.md`.
- `pantry/` – Pantry & Freezer (what food is on hand in the pantry, fridge and freezer, with amounts and use-by dates; use-soon and running-low lists; Meal Planner leaves out what you have). `pantry/public/` is the static site. See `pantry/README.md`.
- `home-maintenance/` – the Home Maintenance Calendar (pick your home type and appliances to get a recurring upkeep checklist, tick jobs off, a month calendar, your own tasks, and .ics export for Google or Apple Calendar). `home-maintenance/public/` is the static site. See `home-maintenance/README.md`.
- `vehicle-log/` – the Vehicle Log (oil changes, tire rotations, mileage and fuel for every car in the family; reminders by miles or months, whichever comes first; fuel economy, cost per mile and a calendar (.ics) export). `vehicle-log/public/` is the static site. See `vehicle-log/README.md`.
- `trip-planner/` – the Trip Planner (packing lists from templates for beach, ski and work trips, a day-by-day itinerary, a shared cost split with who-pays-whom, and which friends from Friend Atlas live near the destination; share a trip as a link). `trip-planner/public/` is the static site. It reads Friend Atlas's saved friends, map code and city list, so keep that folder. See `trip-planner/README.md`.
- `expiry-tracker/` – the Document & ID Expiry Tracker (expiry dates for passports, driver's licenses, car registration, insurance and memberships like Costco or Sam's Club, for the whole family; a "start renewing" date for each, renewal history and a calendar (.ics) export; dates and names only, never ID or policy numbers). `expiry-tracker/public/` is the static site. See `expiry-tracker/README.md`.
- `bill-splitter/` – the Bill Splitter (a running tab with friends: bills split equally, by exact amounts, by shares or by item for Costco runs with a pasted receipt, IOUs and paybacks; each friend's running balance and Venmo-ready text to copy; friends from Friend Atlas). It never sends or requests money. `bill-splitter/public/` is the static site. See `bill-splitter/README.md`.
- `party-planner/` – the Party Planner (a list of food, drinks and supplies with amounts that grow with the headcount; guests answer on one link, say how many are coming and claim what they'll bring; what nobody has claimed goes onto Shopping List). `party-planner/public/` is the static site. It works without a server: the party travels inside the guest link and each answer comes back as a reply link. `party-planner/server/` is an optional small server so answers show up by themselves; it isn't deployed by this repo. See `party-planner/README.md`.
- `hub/` – the Shopping List page (`hub/shopping.html`) and code the home page uses across all the tools (the one-file backup, Coming up and the combined calendar). `cd hub && npm test` runs its tests; `npm run serve` serves the whole site at http://localhost:8080/.
- `downloads/` – downloadable packages, e.g. `downloads/friend-atlas.zip` (the full Friend Atlas version).

## Adding or editing a tool
Open `index.html` and edit the `TOOLS` array near the top. Each entry has:
`name`, `icon` (emoji or inline `<svg>`), `description`, `cost`, `requirements`, `url`, optional `downloadUrl`, and optional `color` (hex) for the tool's gradient icon tile and hover glow.
Adding a tool means adding one entry. Leave `url` as `""` to show "Coming soon". Use relative paths so links work under `/dhingyTools/`.

## Colors
The header has six color palettes (Sage, Ocean, Lavender, Rose, Amber, Slate) and an Auto/Light/Dark switch; each visitor's choice is remembered in their browser. To add a palette, add an entry to the `PALETTES` object in `index.html`.

## Using the page
- Click a tool (or **Open**) to open it in a new tab; click **i** for details, cost and requirements.
- Right-click (or long-press on touch) a tool that has a `downloadUrl` to get **Open** / **Download**. The info pop-out also has a Download button.

## Resizing tiles and background photos
- **Resize tiles** (top right) shows a handle on each tile's corner: drag a tile's right edge to change its width, its bottom edge to change its height, or the corner for both, from 1 to 3 tiles in half-tile steps (or focus a handle and use the arrow keys; double-click resets it). **Page width** (up to Full) and **Side margin** sliders set how much of the screen the page uses. Bigger tiles show the tool's description. A **Tile size** slider changes the size of all tiles. Sizes are saved in the visitor's browser.
- **Background** opens the photo slideshow settings: add photos, choose how often they change, the transition (fade, fade with slow zoom, slide or none) and its speed, the order (as added or shuffled), fit (fill or whole photo), a tint and its strength, blur, and how see-through the tiles are. There are previous/pause/next buttons in the bottom-right corner.
- Uploaded photos are saved only in that browser (IndexedDB), shrunk to at most 2560 px. To show photos to **every** visitor, put them in a `backgrounds/` folder and list them in `SITE_PHOTOS` near the top of `index.html`.

## Coming up
Above the tiles, **Coming up** lists what needs doing this week across the tools, late things first: home jobs that are due or late (Home Maintenance), car services due (Vehicle Log), free trials ending and renewals (Subscription Tracker), gifts to order, birthdays and occasions (Gift Planner), tonight's dinner (Meal Planner), food to use up or past its use-by date (Pantry & Freezer), listings due a price drop (Marketplace Pricer) and IDs, insurance or memberships that have expired or are due for renewal (Expiry Tracker). Each line opens its tool. Tiles with something late or due today get a small badge. Click the heading to fold the panel away (remembered in the browser); it hides itself when nothing is coming up. It only reads each tool's saved data, using that tool's own code, so the dates match what the tool shows. The code is in `hub/js/upnext.js`.

## One calendar for everything
**Calendar** (top right) downloads one `.ics` file with the dates from Gift Planner (occasions, birthdays, order-by dates), Subscription Tracker (renewals, trials ending), Home Maintenance (every job, repeating, and warranties), Vehicle Log (services due) and Expiry Tracker (expiry dates and when to start renewing). Tick which tools to include. Each tool's own calendar code makes its events, so reminders and repeats match that tool's own export, and event IDs stay the same, so importing a newer file updates events instead of doubling them. The code is in `hub/js/calendar.js`.

## Shopping list
The **Shopping List** tile opens `hub/shopping.html`: one list with this week's groceries from Meal Planner (added up and sorted by aisle, by Meal Planner's own code, less what Pantry & Freezer says you have unless that's turned off in Meal Planner's settings), food running low in Pantry & Freezer, gift ideas still to buy from Gift Planner (grouped by store) the filters and parts for home jobs due in the next 30 days from Home Maintenance Calendar (from the filter sizes saved on appliances), and what nobody has claimed yet for upcoming parties in Party Planner (the host's own items first; a party can be kept off the list). Add anything else, tick things off, then copy, share or print. Ticks and added items are saved under `dt-shopping`; nothing is changed in the tools (items ticked in Meal Planner show as ticked). The code is in `hub/js/shopping.js`.

## Search
The search box at the top of the home page (press **/** to jump to it) finds things in every tool saved in this browser: friends (including Bill Splitter's, and its bills by name or item), people, occasions and gifts, subscriptions and cards, budgets and goals, saved prints, items for sale, recipes (by name, tag or ingredient), food in Pantry & Freezer, home jobs and appliances (by model or filter size), and cars (by name, make, plate or VIN). Results open the right page of the tool. Use the arrow keys and Enter, or click. The code is in `hub/js/search.js`.

## One backup for every tool
**Backup** (top right) lists what each tool has saved in this browser and downloads it all as one file (`dhingytools-backup-YYYY-MM-DD.json`). Open that file in the same dialog, on any device, to restore it: you see what's in it first and tick which tools to restore, and a copy of what's there now is downloaded first. Restoring a tool replaces what that browser has saved for it; tools you don't tick are left alone. The Gift Planner API key and the Home Maintenance GitHub token are never put in a backup, and uploaded background photos aren't included. The code is in `hub/js/backup.js` (tested with `cd hub && npm test`). When a new tool is added, add its storage prefix to `APPS` there.

## Sync between devices
**Backup** also has **Sync between devices**: everything that goes in a backup is kept in one file (`dhingytools-sync.json`) in a secret GitHub Gist in your own GitHub account, so another phone, computer or the installed iPhone app starts with your data instead of empty.
- **Turning it on:** in Backup, make a GitHub token with only the "gist" box ticked (the dialog links to the page), paste it, and add a passphrase (recommended: it encrypts the file with AES-GCM, so someone who only has the gist's link can't read it). Do the same on each device, with a token from the same GitHub account and the same passphrase. The first device makes the gist; the others find it.
- **What happens:** when any page opens or comes back to the screen, data synced from another device is brought in if nothing changed here meanwhile, and the page reloads to show it. Changes here are sent within about 15 seconds and when you leave the page. A device that already has different data when sync is turned on, or two devices that both changed things before syncing, aren't mixed: Backup asks which copy to keep (and downloads a copy of this device's data first if you pick the other one).
- **What stays on the device:** the token and passphrase (`dt-cloud-sync`, never backed up or synced), the Gift Planner and stock widget keys, the Home Maintenance token and background photos.
- A Google Drive file was left out because a static site would need its own registered Google app to sign in; a gist only needs a token.
- The code is in `hub/js/cloudsync.js` (tested with `cd hub && npm test`), `hub/js/cloudsync-auto.js` (runs on every page, loaded by `install.js` only when sync is on) and `hub/js/cloudsync-ui.js`.

## Icon colors and fonts
- In **Resize tiles** mode each tile has a paint-drop button: it opens a color wheel (with a brightness slider and a color code box) to recolor that tool's icon and glow. **Default** puts the tool's own color back, and **Reset all** resets every tile. Saved in the browser (`dt-icon-colors`, included in Backup).
- The **Aa** buttons in the header switch the page font: Default (the system font), Rounded (Nunito) or Serif (Lora). The last two load from Google Fonts only when picked. Add more in `FONTS` in `index.html`.

## Install as an app (works offline)
The site installs like an app: it gets its own icon on your home screen or dock, opens in its own window, and every tool works with no connection.
- **iPhone or iPad:** open the site in Safari, tap the Share button, then **Add to Home Screen**.
- **Android:** open the site in Chrome and press **Install app** at the top of the page (or the menu ⋮ > **Add to Home screen** / **Install app**).
- **Computer:** in Chrome or Edge, press **Install app** at the top of the page (or the install icon in the address bar). In Safari on a Mac, File > **Add to Dock**.

How it works:
- `manifest.webmanifest` and `icons/` describe the app. `hub/js/install.js` is loaded by the home page and every tool: it registers the service worker, adds the **Install app** button to the home page, and inside the installed app opens tools in the app window and gives each tool a small Home button (iPhones have no back button there).
- `sw.js` (the service worker) saves every file listed in `offline-files.js` when it installs. Online, pages and code always come from the network first (so a new version shows up straight away) and the saved copy is updated as you go; offline, or when the network takes more than 4 seconds, the saved copy is used. When the home page opens online it checks every saved file for updates in the background, at most every 12 hours.
- Only the site's own files are saved. Other sites (map tiles, Google Fonts, geocoding, the Gift Planner AI) and the optional Friend Atlas, Group Availability and Party Planner servers are never cached, so offline the map background, fonts and live answers aren't there but everything saved in the tools is. Your data stays in the browser exactly as before; installing doesn't move it. On iPhone the installed app has its own storage, separate from Safari: turn on **Sync between devices** in both (or use **Backup** in Safari and restore it in the app) to bring your data across.
- **When you add, rename or remove a file** in a tool's `public/` folder, `hub/js` or `icons/`, run `cd hub && npm run offline` to update `offline-files.js` (`npm test` in `hub` fails until you do). A new tool's `public/index.html` needs `<script type="module" src="../../hub/js/install.js"></script>` after its own script.

## Turning on GitHub Pages
Settings > Pages > Build and deployment > Source: **Deploy from a branch** > Branch: **main**, folder **/ (root)** > Save.
The site is then at https://ndhingra6.github.io/dhingyTools/
