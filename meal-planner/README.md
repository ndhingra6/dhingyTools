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
  - If Pantry & Freezer (`../pantry/`) has food saved in the same browser, what's on hand is left off the list and shown in the cupboard section ("have 2 cans in the pantry"); if you have some but not enough, only the rest is listed. Amounts are compared when the units can be (cans with cans, cups with gallons, grams with pounds); when they can't (2 cups of rice against 1 bag), it stays on the list in full with a note that you have some, so you can check it's enough. Used-up food and food past its use-by date don't count. Tap an item in the cupboard section to buy it anyway, or turn this off in Settings. `public/js/pantry.js` reads Pantry & Freezer's data and never changes it.
  - Add extras like paper towels. Copy the list as text, share it (on phones) or print it.
- **Recipes from a link:** paste a recipe page's address and it fills in the name, servings, time, ingredients and steps from the recipe data most sites include. Most sites don't let other websites read their pages, so when that happens you copy the page and paste it in instead, or (on a computer) use the **+ Meal Planner** bookmark, which reads the recipe on the page you're on and sends it here.
- **Fill empty dinners:** picks recipes for the days from today that have nothing planned (dinners, or another meal), from your favourites, all recipes or a tag. No repeats until the choices run out, and recipes you've had in the last two weeks come last. Swap any pick or leave a day empty before adding them.
- **Cook from what I have:** the Cook page lists recipes that use food you have in Pantry & Freezer (same browser), with recipes that use food to eat soon (today or in the next few days) first, then the ones with the fewest things to buy. Each shows what you have (⏰ marks use-soon food) and what you'd still buy, and you can show only recipes with nothing to buy. Food to use soon that no recipe uses is listed at the bottom. Used-up food, food past its use-by date and staples like salt don't count.
- **What meals cost:** enter what you pay for ingredients ("3.49 for 1 lb", "1.09 for 1 can"), from a shopping-list item or the Prices list, and you get an estimate per serving on each recipe, per day and per week on the plan, and for the shopping list. A meal costs what it uses: 2 tbsp from a 500 ml bottle of oil counts as 2 tbsp. The sample recipes come with rough US prices to change. Ingredients without a usable price are listed so you can add them.
- **Gift Planner:** if you use Gift Planner in the same browser, its birthdays and occasions show on the days of the week plan, so you can plan the dinner. Tap one to open it in Gift Planner. Turn this off in Settings.
- **Budget Sleuth:** if you use Budget Sleuth in the same browser, its Budgets page shows this month's planned meal costs next to your groceries budget.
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
npm test             # unit tests: reading ingredients, adding up and aisles, the shopping list, costs, filling days, cooking from the pantry, recipe import, the data store
```

Layout:

- `public/js/ingredients.js`: reading ingredient lines, units, adding amounts up and guessing aisles
- `public/js/grocery.js`: building the shopping list from a week of meals
- `public/js/cost.js`: prices and what recipes, meals and list items cost (also used by Budget Sleuth)
- `public/js/pantry.js`: reading what Pantry & Freezer has on hand, for the shopping list (also used by the Shopping List on the home page)
- `public/js/cook.js`: choosing recipes from what's on hand, use-soon food first
- `public/js/fill.js`: choosing recipes for empty days
- `public/js/importer.js`: reading recipes from a page's recipe data or its text, and the bookmark
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/dates.js`: weeks and dates
- `public/js/starter.js`: the sample recipes
- `public/js/ui.js`, `icons.js`: shared with the 3DP Cost Calculator
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
