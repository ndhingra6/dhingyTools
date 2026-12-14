# Subscription Tracker

Keep every recurring charge in one place. It's a static web app with no build step, no server and no dependencies. Your list is saved in your browser.

- **Every recurring charge:** name, price, how often it bills (weekly, every 2 weeks, monthly, every 3 or 6 months, yearly, or any custom "every N days/weeks/months/years"), category, what it's paid with, a manage/cancel link and notes.
- **Renewal dates:** enter the next payment date, or any past one, and the app works out every payment from then on. A plan that bills on the 31st lands on the last day of shorter months and comes back to the 31st after, the way card billing works.
- **Monthly and yearly totals:** what you spend a month and a year, with weekly, yearly and other plans converted to a monthly share. The overview also shows what's due in the next 7 to 90 days and where the money goes, by category or by subscription.
- **Cancel before the trial ends:** a free trial shows an alert from 7 days before it ends (you can choose 1 to 14 days in Settings), with a countdown that turns red when a day or less is left, a **Cancel it** button that opens the plan's cancel page, and **I cancelled it** / **Keep it** buttons. **Remind me** downloads a calendar event for the day before the trial ends, with alerts, so you're reminded even when the page is closed. The tab title shows how many trials need a decision.
- **Trials that slip by:** if a trial's end date passes without a decision, it asks "Did you cancel these?" and counts the plan as charging until you answer.
- **Statuses:** Active, Free trial, Paused (left out of the totals) and Cancelled (shown as "saved by cancelling").
- **Calendar:** a month grid of payments with daily totals, trial end dates flagged, and the month's total.
- **Exports:** a JSON backup you can restore, a spreadsheet (CSV), and all renewals as repeating calendar events (.ics) for Google Calendar, Apple Calendar or Outlook.
- **Looks:** four colour schemes, light and dark modes, and layouts for phones and desktops.

Shortcuts: **N** adds a subscription, **/** jumps to search.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `subscription-tracker/public/`.

## How the numbers work

- **Per month** adds up each paying plan's yearly cost divided by 12. A year counts as 52 weeks or 365 days, so $4 a week is about $17.33 a month.
- **Free trials** aren't in the totals until you keep them (or their end date passes). The app assumes the first charge is on the day the trial ends.
- **Due in the next N days** counts real payment dates in that window, so it can differ from the monthly average.
- Past months in the calendar show payments as your plans are set up now. Cancelled plans keep their payments from before the day they were cancelled; paused plans show none.

## Your data

Everything is saved in your browser's localStorage under `subscription-tracker:v1`. Nothing is sent anywhere. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it on another device or browser.

## Development

```sh
npm test             # unit tests: dates, billing maths, the data store, the .ics and CSV files
```

Layout:

- `public/js/dates.js`: calendar-date maths on `YYYY-MM-DD` strings
- `public/js/billing.js`: billing cycles, payment dates, totals, upcoming payments and trial alerts
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/files.js`: calendar (.ics) and spreadsheet (.csv) files
- `public/js/money.js`: currencies and formatting
- `public/js/views.js`, `forms.js`, `ui.js`: pages, dialogs and small DOM helpers
- `public/js/app.js`: routing and the page shell
