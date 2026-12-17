# Home Maintenance Calendar

Upkeep for your home on a schedule. Pick your home type and what's in it, and it builds a recurring checklist. It's a static web app with no build step, no server and no dependencies. Everything is saved in your browser.

- **My home:** pick a house, townhouse, condo or apartment, or mobile home, then tick what you have: furnace, central air, heat pump, boiler, water heater (tank or tankless), softener, sump pump, septic, well, fridge, dishwasher, washer and dryer, gutters, roof, lawn, sprinklers, deck, pool, generator, smoke and CO alarms and more. Each home type starts with sensible things ticked. A "winters get below freezing" switch adds jobs like draining outdoor taps.
- **The checklist:** over 60 jobs, each with how often to do it, roughly how long it takes, whether it's usually a job for a pro, and a short how-to. Seasonal jobs start in the right month (gutters in May, furnace tune-up in September, smoke alarm batteries in November); the rest are spread over the first few weeks so they don't all land on one day.
- **Up next:** late jobs, this week, the next 30 days and the next three months, with how much time they'll take. Tick a job off and the next date counts on from that day (with undo). Skip moves a job on once without recording it as done.
- **Calendar:** a month view of every job and its repeats. On phones it adds a list of the month's jobs under the grid.
- **All tasks:** every job grouped by area, with when it was last done, a search box, and your own tasks. Each task can be changed: how often it repeats (weeks, months or years), the months it runs in (pools, window AC), notes, a pause switch, and its history with notes like the filter size or what it cost. You can mark a job done on an earlier date.
- **Chore day:** next dates land on the weekday you pick in Settings (Saturday to start with), or any day.
- **Costs:** add what a job cost when you mark it done (or later, in its history). Up next shows what you spent this year and last, by area, and the cost log downloads as a spreadsheet (CSV).
- **Paid services as bills:** a task's dialog has a link to track it as a bill in Subscription Tracker (for a lawn service or pest control you pay for), filled in with how often it repeats and its next date.
- **Appliances:** brand, model, serial number, filter or part size, install date, warranty end date and notes. Details show on the matching tasks (the furnace's filter size on "Replace the HVAC air filter"), warranties ending soon show on Up next, and warranty end dates go in your calendar with a reminder a month before.
- **Pros you've used:** the plumber, the lawn service or the handyman: how to reach them, whether you'd hire them again, and each job they did with the date and what they charged. A job can be linked to a task or a project, and that task's dialog then shows who did it; if the task or project is deleted, the job keeps its name. A pro's charge for a job that isn't linked counts in your yearly spending and the cost log; for a linked job, log the cost on the task or project so it isn't counted twice.
- **Sell the old one:** replacing an appliance? The tag button on it (Appliances page) opens Marketplace Pricer with the brand, model, age (from the install date) and filter size filled in.
- **Printable checklist:** the next 3 or 12 months by month, or every task by area, with tick boxes and spaces to write the date and cost. Filter sizes and models are printed next to the jobs.
- **A calendar link that updates itself:** the site has no server, so the calendar file is kept in a secret gist on your own GitHub account. Paste a GitHub token that can only make gists (Add to calendar → Link that updates itself); the app rewrites the gist a few seconds after every change (and once a day, so late jobs move to today), and Google or Apple Calendar subscribes to its link. The token stays in this browser (localStorage `home-maint:sync`) and isn't in backups. Anyone with the link can read the job list; Disconnect deletes the gist.
- **Google and Apple Calendar:** or download an .ics file with every task as a repeating all-day event, with an optional reminder (on the day, the day before or a week before, at a time you pick). The export dialog explains how to import it into Google Calendar and Apple Calendar.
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
npm test             # unit tests: date maths, the catalog, the store, costs, appliances, the .ics file, the gist sync
```

Layout:

- `public/js/catalog.js`: home types, features and the task templates (intervals, best months, how-tos)
- `public/js/schedule.js`: date maths (repeats, seasons, chore day, first due dates) and wording
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/ics.js`: the calendar file (tasks and warranty end dates)
- `public/js/sync.js`, `autosync.js`: the self-updating calendar link (GitHub Gist API) and when it's rewritten
- `public/js/files.js`: the cost log CSV
- `public/js/pros.js`, `views-pros.js`: pros you've used and their jobs
- `public/js/views-more.js`: Appliances, the printable checklist, spending and warranty cards
- `public/js/ui.js`, `icons.js`: shared with the 3DP Cost Calculator
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
