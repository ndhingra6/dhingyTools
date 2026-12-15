# Vehicle Log

Oil changes, tire rotations, mileage and fuel for every car in the family. It's a static web app with no build step, no server and no dependencies. Everything is saved in your browser.

- **Any number of vehicles:** name, year, make, model, main driver, plate, colour, what it runs on (gas, diesel, hybrid, plug-in, electric) and notes like tire size or oil type. Sold or stored cars can be put aside, keeping their history.
- **Log three things:** fill-ups (fuel added, total paid, full tank or top-up, station), services (tick the reminders it covers and/or type what was done, cost, shop) and plain odometer readings.
- **Reminders by miles or months, whichever comes first.** Each vehicle starts with typical ones (oil change, tire rotation, air filters, brake check, wipers, registration) that you can change, delete or add to. A reminder counts from the last service that covered it, or from a "last done" date and reading you enter. From your readings it works out how far each car goes a day, so it can tell you which limit comes first and roughly when.
- **Coming up:** the overview lists everything overdue or due soon across all cars (500 mi or 30 days to start; change it in Settings), with a Done button that logs the service.
- **Fuel economy** from full tank to full tank (top-ups are counted, and a "missed a fill-up" tick keeps a gap from spoiling the numbers), with a chart and the average. Also cost per mile and what you spent this year.
- **History** of every entry, for one car or all of them and by year, with totals.
- **Units:** miles or kilometres, gallons or litres, mpg-style or per-100 economy. Switching converts what you've already logged.
- **Exports:** a calendar file (.ics) with every reminder's due date and an alert a week before, a JSON backup you can restore (or give to family), and a spreadsheet (CSV) of the log.
- **Looks:** four colour schemes, light and dark, and layouts for phones and desktops.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `vehicle-log/public/`.

## How the numbers work

- **Due** = last done + the distance and/or months on the reminder. Whichever is reached first wins.
- **Driving rate** = distance between the lowest and highest readings of the last year ÷ the days between them (needs readings at least 14 days apart). It turns "2,000 mi left" into an estimated date.
- **Fuel economy** for a full tank = distance since the previous full tank ÷ all the fuel bought since then. The average is total distance ÷ total fuel over those stretches.
- **Cost per mile** = fuel and service spending (leaving out the first fill-up, as fuel economy does) ÷ the distance between the lowest and highest readings.

## Your data

Everything is saved in your browser's localStorage under `vehicle-log:v1`. Nothing is sent anywhere. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it, for example on another device.

## Development

```sh
npm test             # unit tests: reminders, fuel economy, driving rate, the store, unit conversion, CSV and calendar export
```

Layout:

- `public/js/calc.js`: dates, units, fuel economy, driving rate and reminder status
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/files.js`: the spreadsheet (CSV) and calendar (.ics) exports
- `public/js/chart.js`: the fuel economy chart
- `public/js/money.js`, `ui.js`, `icons.js`: shared with the other tools
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
