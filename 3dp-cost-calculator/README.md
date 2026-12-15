# 3DP Cost Calculator

What a 3D print really costs. It's a static web app with no build step, no server and no dependencies. Everything is saved in your browser.

- **Cost of a print:** enter the grams and print time from your slicer. It adds up the **filament** (grams × spool price ÷ spool weight), the **electricity** (printer watts × hours × your price per kWh) and **machine wear** (the printer's price spread over its expected life in hours, plus upkeep per hour for nozzles, belts and so on). A bar and a table show what each part costs and its share.
- **Print time the way you'd type it:** `3h 25m`, `3:25`, `205m` or `2.5` (hours) all work.
- **Failed-print buffer:** adds a share (10% to start) of the filament, power and wear to cover prints that fail.
- **Your time and extra parts:** finishing time (supports, sanding, packing) at your hourly rate, and parts added afterwards like magnets or inserts.
- **Plates of several pieces:** enter how many pieces are on the plate to get the cost of each.
- **Selling price:** a markup gives the price to charge (for the plate and each piece) and the profit. Set it to 0% for prints that are just for you.
- **Printers and filaments:** enter them once and pick them in the calculator. A print can use several filaments (multi-colour).
- **Saved prints:** save a calculation with a name. Saved prints keep the prices they were saved with, so changing a spool price later doesn't rewrite your history. Open one to change it, copy it as a new print, or delete it (with undo). Totals for cost, filament and printing time sit on top.
- **Exports:** a JSON backup you can restore, and a spreadsheet (CSV) of saved prints with the cost broken down.
- **Looks:** four colour schemes, light and dark modes, and layouts for phones (with the total pinned to the bottom of the screen) and desktops.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `3dp-cost-calculator/public/`.

## How the numbers work

- **Filament** = Σ grams × (spool price ÷ grams on the spool).
- **Electricity** = watts ÷ 1000 × print hours × price per kWh.
- **Machine wear** = print hours × (printer price ÷ expected life in hours + upkeep per hour).
- **Failed-print buffer** = (filament + electricity + wear) × buffer %. Your time and extra parts aren't included, since a failed print doesn't use them.
- **Your time** = finishing minutes ÷ 60 × hourly rate.
- **Total** = all of the above plus extra parts. **Each piece** = total ÷ pieces.
- **Price** = total × (1 + markup %). **Profit** = price − total.

## Your data

Everything is saved in your browser's localStorage under `3dp-cost:v1`. Nothing is sent anywhere. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it, for example on another device.

## Development

```sh
npm test             # unit tests: the cost maths, reading print times, the data store, CSV export
```

Layout:

- `public/js/cost.js`: the cost maths and reading print times
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/files.js`: the spreadsheet (CSV) export
- `public/js/money.js`, `ui.js`, `icons.js`: shared with Budget Tracker
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
