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
- **Recalls and warranties:** look up safety recalls for each car's year, make and model in the US government's NHTSA database (only those three are sent), mark them fixed, and open NHTSA's own VIN check. Open recalls show on the overview. Warranties end at a date or a distance, whichever comes first, and show as "Ending" when close.
- **Mods and parts:** a list on each car's page of what you've added or changed (lights, tint, 3D-printed parts, accessories), with the cost, date and shop, and the total spent. The 3DP Cost Calculator's car button adds a saved print here, and Budget Sleuth's Vehicle Log link counts mod costs as spending (except 3D-printed parts, whose filament already counts). A part sent before any car exists waits until you add one, and the same part sent twice asks before adding it again.
- **Bills in Subscription Tracker:** each car's page has links to track its insurance and registration in Subscription Tracker, filled in with the car's name, the insurer and policy, and the registration's next due date.
- **Glovebox page:** insurance and claims phone, roadside help, tire pressure and size, oil type, fuel, the next services and open recalls on one printable page per vehicle.
- **Share with family:** each browser keeps its own copy, so share a link or a sync file and the other phone merges it in. New entries are added, the newer version of anything changed wins, deletions carry over, and units are converted. The log travels in the part of the link after #, which browsers never send to a server.
- **Yearly cost report:** fuel, service, distance, cost per mile, economy and fuel price for each car, which one costs most to run, and a chart of the average fuel price month by month.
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
npm test             # unit tests: reminders, fuel economy, the store, unit conversion, exports, merging and share links, recalls, warranties and the report
```

Layout:

- `public/js/calc.js`: dates, units, fuel economy, driving rate and reminder status
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/files.js`: the spreadsheet (CSV) and calendar (.ics) exports
- `public/js/chart.js`: the line charts (fuel economy, fuel price)
- `public/js/recalls.js`: the NHTSA recall lookup and warranty status
- `public/js/report.js`: the yearly cost report
- `public/js/sync.js`: merging, share links and sync files
- `public/js/mods.js`: mods and parts: the summary and the link other tools use to start one (`modsview.js` draws the card and dialog)
- `public/js/extras.js`: the recall, glovebox, report and sharing pages and dialogs
- `public/js/money.js`, `ui.js`, `icons.js`: shared with the other tools
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
