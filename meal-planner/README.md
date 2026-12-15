# Meal Planner

Plan the week and shop once. It's a static web app with no build step, no server and no dependencies. Everything is saved in your browser.

- **Week plan:** breakfast, lunch and dinner (and snacks, if you turn them on) for each day. Add a recipe or a note like "Leftovers" or "Eat out". Change the servings, move a meal to another day, or remove it (with undo). Copy last week in one tap, or clear the week.
- **Recipes:** a name, a picture, how many it makes, the time, tags, ingredients (one per line), steps and a link to the original. Search by name, tag or ingredient, filter by tag, star favourites. Reading a recipe scales its ingredients to any number of servings.
- **One shopping list:** every planned recipe's ingredients, scaled to the servings you planned, with the same ingredient added up across recipes and sorted by store aisle.
  - Reads ingredients the way recipes write them: `1 1/2 cups flour`, `1½ tbsp oil`, `2-3 cloves garlic, minced`, `2 (14 oz) cans tomatoes`, `200g spaghetti`, `Juice of 2 limes`, `Salt to taste`.
  - Adds cups, tablespoons and teaspoons together (and ml/l), and grams, kilos, ounces and pounds; counted things (cans, cloves, plain numbers) add to the same unit. Things you can only buy whole round up ("1 onion, uses ½").
  - Shows which meals each item is for. Tick things off as you shop, with a progress bar.
  - Move an item to another aisle and it's remembered for every list after. Put the aisles in your store's walking order in Settings.
  - "I already have this" moves an item to the cupboard section for this week; staples (salt, pepper, water to start) stay there always.
  - Add extras like paper towels. Copy the list as text, share it (on phones) or print it.
- **Looks:** four colour schemes, light and dark modes, and layouts for phones and desktops.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `meal-planner/public/`.

## Your data

Everything is saved in your browser's localStorage under `meal-planner:v1`. Nothing is sent anywhere. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it, for example on another device.

## Development

```sh
npm test             # unit tests: reading ingredients, adding up and aisles, the shopping list, the data store
```

Layout:

- `public/js/ingredients.js`: reading ingredient lines, units, adding amounts up and guessing aisles
- `public/js/grocery.js`: building the shopping list from a week of meals
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/dates.js`: weeks and dates
- `public/js/starter.js`: the sample recipes
- `public/js/ui.js`, `icons.js`: shared with the 3DP Cost Calculator
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
