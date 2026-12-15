# Home Maintenance Calendar

Upkeep for your home on a schedule. Pick your home type and what's in it, and it builds a recurring checklist. It's a static web app with no build step, no server and no dependencies. Everything is saved in your browser.

- **My home:** pick a house, townhouse, condo or apartment, or mobile home, then tick what you have: furnace, central air, heat pump, boiler, water heater (tank or tankless), softener, sump pump, septic, well, fridge, dishwasher, washer and dryer, gutters, roof, lawn, sprinklers, deck, pool, generator, smoke and CO alarms and more. Each home type starts with sensible things ticked. A "winters get below freezing" switch adds jobs like draining outdoor taps.
- **The checklist:** over 60 jobs, each with how often to do it, roughly how long it takes, whether it's usually a job for a pro, and a short how-to. Seasonal jobs start in the right month (gutters in May, furnace tune-up in September, smoke alarm batteries in November); the rest are spread over the first few weeks so they don't all land on one day.
- **Up next:** late jobs, this week, the next 30 days and the next three months, with how much time they'll take. Tick a job off and the next date counts on from that day (with undo). Skip moves a job on once without recording it as done.
- **Calendar:** a month view of every job and its repeats. On phones it adds a list of the month's jobs under the grid.
- **All tasks:** every job grouped by area, with when it was last done, a search box, and your own tasks. Each task can be changed: how often it repeats (weeks, months or years), the months it runs in (pools, window AC), notes, a pause switch, and its history with notes like the filter size or what it cost. You can mark a job done on an earlier date.
- **Chore day:** next dates land on the weekday you pick in Settings (Saturday to start with), or any day.
- **Google and Apple Calendar:** download an .ics file with every task as a repeating all-day event, with an optional reminder (on the day, the day before or a week before, at a time you pick). The export dialog explains how to import it into Google Calendar and Apple Calendar.
- **Your data:** a JSON backup you can restore, four colour schemes, light and dark, and layouts for phones and desktops.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `home-maintenance/public/`.

## Notes on the calendar file

- Each task is one event with an `RRULE` (`FREQ=MONTHLY;INTERVAL=3`, `FREQ=WEEKLY;BYMONTH=5,6,7,8,9` and so on) starting on its next due date, or today if it's late. Paused tasks are left out.
- Events keep a stable `UID`, so calendars that support it update them on a re-import. The simplest way to refresh is to import into a calendar of its own ("Home maintenance") and delete and re-import it after big changes.
- Monthly tasks due on the 29th to 31st repeat on the 28th so short months aren't skipped.
- Google Calendar ignores reminders in imported files and uses its own defaults; Apple Calendar and Outlook use them.

## Your data

Everything is saved in your browser's localStorage under `home-maint:v1`. Nothing is sent anywhere. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it, for example on another device.

## Development

```sh
npm test             # unit tests: date maths and repeats, the catalog, the data store, the .ics file
```

Layout:

- `public/js/catalog.js`: home types, features and the task templates (intervals, best months, how-tos)
- `public/js/schedule.js`: date maths (repeats, seasons, chore day, first due dates) and wording
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/ics.js`: the calendar file
- `public/js/ui.js`, `icons.js`: shared with the 3DP Cost Calculator
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
