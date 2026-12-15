# Document & ID Expiry Tracker

Every expiry date the family has to remember, in one list: passports, driver's licenses, state IDs, Global Entry and TSA PreCheck, car registration, car, home and renters insurance, and memberships like Costco or Sam's Club. It's a static web app with no build step, no server and no dependencies. Everything is saved in your browser.

**Dates only.** It keeps a name ("Passport", "CX-50 registration"), whose it is and the dates. There is no field for an ID, licence, plate, policy or member number, and anything typed into a name that looks like one (six or more digits in a row) is taken out before saving, with a warning.

- **Overview:** what needs attention (expired, or time to renew), renewals you've sent and are waiting on, what's coming up, and what still needs a date. Filter by person when you track more than one.
- **A start-renewing date for each:** every kind comes with a sensible lead time (about 9 months for a passport, since many countries want 6 months left on it; 6 months for Global Entry and TSA PreCheck; 2 months for a license; a month for registration and insurance; 2 weeks for memberships). Change it per item.
- **Renewed:** press the tick, enter the new expiry date (it suggests one from how often it usually renews) and the old date goes in its history. Undo is in the toast.
- **Renewal sent:** applied and waiting for the new passport or card? Mark it so the "time to renew" nudge stops; it still warns if the old one runs out first.
- **Renewal page:** an optional link to where you renew (your state's BMV, the insurer), shown on the row when it's time.
- **Timeline:** every expiry date, year by year.
- **Archive:** keep something you no longer renew without reminders.
- **Calendar:** download an .ics file with an all-day event on each expiry date and on the day to start renewing, with an optional reminder (on the day, the day before or a week before, at a time you pick). Events keep a stable `UID`, so re-importing updates them. Google Calendar ignores reminders in imported files and uses its own.
- **On the dhingyTools home page:** expired things, things that expire this week and renewal windows that open this week show in **Coming up** (an open renewal window stays listed until you mark it renewed or sent). The dates are in the home page's combined **Calendar** file, the one-file **Backup** and **Search**.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `expiry-tracker/public/`.

## Your data

Everything is saved in your browser's localStorage under `expiry-tracker:v1` (colours under `expiry-tracker:palette` and `expiry-tracker:mode`). Nothing is sent anywhere. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it.

## Development

```sh
npm test             # unit tests: the store, number scrubbing, statuses, Coming up and the .ics file
```

Layout:

- `public/js/kinds.js`: the kinds of document, their lead times and how often they usually renew
- `public/js/dates.js`: date maths and wording
- `public/js/store.js`: the data model and validation (and number scrubbing), statuses, and `comingUp()` for the home page
- `public/js/ics.js`: the calendar file (also used by the home page's combined calendar)
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/ui.js`, `icons.js`, `css/app.css`: copied from Home Maintenance Calendar
- `public/js/app.js`: routing and the page shell
