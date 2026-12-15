# Budget Tracker

A monthly budget by category. It's a static web app with no build step, no server and no dependencies. Your budget is saved in your browser.

- **Budgets by category:** set a monthly amount for each kind of spending (rent, groceries, eating out and so on). Each category has a bar showing what's spent, bills still to come this month and what's left. It turns amber when you've used 80% (or 70% / 90%, in Settings) and red when you go over, with the words "Over by $24" so colour is never the only clue. Leave a category's budget empty to track it without a limit.
- **Left to spend:** the overview shows what's left across your budgets this month and what that comes to **a day** for the rest of the month, after setting aside the bills that haven't come out yet. Income, spending and what you've saved sit beside it.
- **Rollover:** tick **Roll over** on a category to carry what's left (or what you overspent) into the next month. Good for things like travel and gifts that you save up for.
- **Recurring items:** rent, pay and bills that happen every month on the same day. Each one adds itself as a transaction when its day comes (an item on the 31st lands on the last day of shorter months). Give one a start date in the past and the months since then fill in.
- **Quick add:** amount, date, category and a note, for spending or income. Press **N** to add spending, **I** for income.
- **Bank statement import (CSV):** open a statement from your bank or card and every line is listed with a guessed category. Guesses come from words in the description ("WHOLE FOODS" is groceries) and from how you've categorised that merchant before. Lines you've already added, and transfers between your own accounts, are left unticked. The file is read in the browser and never uploaded. It uses the same statement reader as Subscription Tracker, so it copes with the same bank formats.
- **Charts:** the last 6 months of income and spending side by side (hover for amounts, or switch to a table), and the bars for each budget.
- **Months:** step back and forward a month on the overview and the transaction list.
- **Exports:** a JSON backup you can restore, and a spreadsheet (CSV) of every transaction.
- **Looks:** four colour schemes, light and dark modes, and layouts for phones and desktops.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `budget-tracker/public/`.

## How the numbers work

- **Left to spend** adds up what's left in each category that has a budget: its budget, plus any rollover, minus what's spent and minus its recurring bills still to come this month. A category that's overspent counts as nothing left; it doesn't take money from the others.
- **A day** divides that by the days left in the month, today included.
- **Rollover** starts in the month you turn it on. Each month after that carries the budget minus that month's spending, so a $100 travel budget with nothing spent for 3 months has $400 in the fourth.
- **Not budgeted yet** on the Budgets page is your regular income (from recurring income items, or last month's income if you have none) minus your budgets.

## Your data

Everything is saved in your browser's localStorage under `budget-tracker:v1`. Nothing is sent anywhere, including imported statements. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it, for example on another device.

## Development

```sh
npm test             # unit tests: budget maths, recurring items, rollover, the data store, statement reading, CSV export
```

Layout:

- `public/js/budget.js`: the budget maths (month summary, rollover, recurring dates, history)
- `public/js/store.js`: the data model and validation, saved to localStorage, and the sample budget
- `public/js/statement.js`: reading bank statements (CSV) and guessing categories
- `public/js/files.js`: the spreadsheet (CSV) export
- `public/js/dates.js`, `money.js`, `ui.js`, `icons.js`: shared with Subscription Tracker
- `public/js/views.js`, `forms.js`, `import.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
