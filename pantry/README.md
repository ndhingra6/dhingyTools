# Pantry & Freezer

Know what food you have at home and what to use first. It's a static web app with no build step, no server and no dependencies. Everything is saved in your browser.

- **On hand:** everything in the pantry, fridge and freezer, with how much you have and its use-by date. Search, filter by place, and sort by use-by date, name or newest.
- **Quick add:** type a few things at once, separated by commas (`2 cans black beans, chicken thighs, 1 gallon milk`). It reads the amounts and guesses whether each goes in the pantry, fridge or freezer (you can pick the place instead).
- **Use-by dates in one tap:** 3 days, a week, 2 weeks, a month, 3 months, 6 months or a year from today, or pick a date.
- **Use soon:** food past its use-by date, food to use in the next few days (3 by default, set in Settings) and what's coming up in the next two weeks. **Used it** takes one off; **Freeze** moves leftovers to the freezer with a fresh date.
- **Running low:** set "Running low at" on an item (say 2 cans) and it shows up here when you get down to it, and when you run out. **Restocked** sets the new amount and date.
- **Copy list:** what's on hand, as text, for a message or notes app.
- **Looks:** four colour schemes, light and dark modes, and layouts for phones and desktops.

## With the other tools

All the tools read each other's data in the same browser; Pantry & Freezer's data is never changed by them.

- **Meal Planner:** the shopping list leaves out what you already have, and lists only the rest when you have some but not enough. Used-up food and food past its use-by date don't count. Turn this off in Meal Planner's Settings.
- **Shopping List** (home page): the same groceries, plus a "Running low at home" section.
- **Coming up** (home page): food to use in the next few days and food past its use-by date.
- **Backup** and **Search** on the home page include it.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `pantry/public/`.

## Your data

Everything is saved in your browser's localStorage under `pantry:v1` (and the colour scheme under `pantry:palette` and `pantry:mode`). Nothing is sent anywhere. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it, for example on another device.

## Development

```sh
npm test             # unit tests: the data store, use-by dates, running low, quick add and guessing places
```

Layout:

- `public/js/store.js`: the data model and validation, saved to localStorage (also read by Meal Planner and the home page)
- `public/js/stock.js`: use-by levels, running low, amounts as text, quick add and guessing places and emoji
- `public/js/dates.js`: dates
- `public/js/ui.js`, `icons.js`: shared with Meal Planner
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
