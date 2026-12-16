# Trip Planner

Plan a trip in one place: a packing list from templates, a day-by-day itinerary, a shared cost split, and which friends from Friend Atlas live near where you're going. `public/` is a static site (no build step, no server); trips are saved in the browser's localStorage under `trip-planner:v1`.

## What it does
- **Trips**: where (searched in Friend Atlas's US city list, or anywhere through OpenStreetMap), the dates, the kind of trip (beach, ski, work, city, other) and who's going. Upcoming and past trips on the first page with nights, how much is packed, what's been spent and friends nearby.
- **Packing**: start a list from the Basics, Beach, Ski and Work trip templates. Clothes are counted for the nights away (socks and underwear a night plus one, tops a day, and so on, at most 10). Templates combine without doubling an item. Tick things off, filter to what's left, edit quantities, add your own items and save a list as your own template for next time.
- **Itinerary**: plans by day with a time, a kind (travel, stay, activity, food), a place that opens in Google Maps, a booking reference and notes. Plans without a day go under "Any day".
- **Costs**: add what each person paid and who it's split between (everyone by default). Shares are worked out in cents so they always add up. It shows each person's balance and the fewest payments to settle up; "Mark paid" records a payment. Copy the settle-up as text for a group chat.
- **Friends nearby**: friends from Friend Atlas within 10–250 miles of the destination, nearest first, with a call button and "Add to trip". If nobody is in range it names the nearest friend.
- **Share**: the whole trip packed into a link (after the `#`, so it is never sent to a website). Whoever opens it can save it to their own Trip Planner; the same trip opened again replaces the older copy. Travellers go into the link by name only; links to Friend Atlas entries and friends' details never do.

## How it uses Friend Atlas
Friend Atlas saves its friends in the same browser under `friend-atlas:friends:v1`, each with `lat`/`lng` once located. Trip Planner reads that list (it never writes to it or keeps a copy of addresses), uses Friend Atlas's own distance code (`friend-atlas/public/js/lib/geo.js`) and its city list (`friend-atlas/public/data/us-cities.json`). So the `friend-atlas` folder has to stay next to this one. The downloaded Friend Atlas with sign-in keeps friends on its server instead, so they only show here after an Export there and an Import into the browser version.

## Files
- `public/js/store.js` – trips, templates and settings; cleans everything that's saved, restored or opened from a link.
- `public/js/packing.js` – templates and quantities. `split.js` – the cost split. `nearby.js` – Friend Atlas and the destination search. `sharecode.js` – share links. `dates.js` – dates.
- `public/js/views.js`, `forms.js`, `app.js` – the pages, dialogs and routing (`#/`, `#/trip/ID/itinerary|packing|costs|friends`, `#/import/CODE`).

## Developing
```
cd trip-planner
npm test         # unit tests (Node 20+)
npm run serve    # http://localhost:8080/trip-planner/public/ (serves the whole repo, like GitHub Pages)
```
The home page's one-file backup includes Trip Planner (`hub/js/backup.js`).

## On the home page
Coming up (`hub/js/trips.js`) shows a trip starting within a week and a trip you're on. For trips in the next 6 months it checks the Document & ID Expiry Tracker: an ID that has expired or runs out before the trip ends, or a passport with under 6 months left after a trip abroad (a destination like "Austin, TX" counts as the US, so its passport check is skipped). A document with no name on it goes with a traveller called "Me"; a named one goes with the traveller of that name. Only labels, names and dates are read.
