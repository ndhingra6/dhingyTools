# Budget Sleuth

Track down where your money goes: a monthly budget by category. (It was called Budget Tracker at first; anything saved under that name is picked up automatically.) It's a static web app with no build step, no server and no dependencies. Your budget is saved in your browser.

- **Budgets by category:** set a monthly amount for each kind of spending (rent, groceries, eating out and so on). Each category has a bar showing what's spent, bills still to come this month and what's left. It turns amber when you've used 80% (or 70% / 90%, in Settings) and red when you go over, with the words "Over by $24" so colour is never the only clue. Leave a category's budget empty to track it without a limit.
- **Left to spend:** the overview shows what's left across your budgets this month and what that comes to **a day** for the rest of the month, after setting aside the bills that haven't come out yet. Income, spending and what you've saved sit beside it.
- **Rollover:** tick **Roll over** on a category to carry what's left (or what you overspent) into the next month. Good for things like travel and gifts that you save up for.
- **Recurring items:** rent, pay and bills that happen every month on the same day. Each one adds itself as a transaction when its day comes (an item on the 31st lands on the last day of shorter months). Give one a start date in the past and the months since then fill in.
- **Savings goals:** give a goal a target and, if you like, a month to reach it by. Add money (or take some out) as you go, and each goal shows how far along it is and when you'll get there at your recent pace: "Holiday: $600 of $2,000, on track for June", or "Behind: save $250 a month to make August". Money put into goals isn't counted as spending.
- **Subscriptions from Subscription Tracker:** if you use Subscription Tracker in the same browser, tick **Count them in my budget** on the Budgets page. Each subscription charge is then added as spending on its day (from the start of the month you turn it on), in the category you choose, and charges still to come this month are set aside in "left to spend". Charges use Subscription Tracker's own billing maths, so shared plans count what's charged to you, and free trials count only once they're kept or have ended.
- **Costs and sales from your other tools:** the Budgets page's **Your other tools** card links Vehicle Log (fuel and services), Home Maintenance Calendar (what each job cost), Gift Planner (gifts marked ordered or bought, your share only) and Marketplace Pricer (things sold, after fees, as income). Tick a tool, pick the category, and choose to start from this month, this year or everything. Each cost becomes a transaction marked with the tool's name, and it stays in step: a new fill-up is added, a corrected price is updated, and something deleted there is taken off here. Delete one here and it isn't added again. A tool set to another currency is left out.
- **Split bills from Bill Splitter:** the **Your other tools** card also links Bill Splitter. Your share of each split bill counts as spending on the bill's day, whoever paid (a $90 dinner you paid for three counts $30, and so does one a friend paid), and so does what you owe on an "I owe" IOU. Money paid back to you is never counted as income, and paying a friend back isn't spending, since your share already counted. When you import a bank statement with the link on, lines that match something recorded there are left unticked, with the reason shown: a payback or paying a friend back (same amount as a recorded payment or IOU, through Venmo, Zelle, Cash App or PayPal or naming the friend), the whole charge for a bill you paid and split, or something you bought for a friend who owes you for it on an IOU. A payment app line that matches nothing in Bill Splitter is ticked as usual.
- **Meals from Meal Planner:** if you plan meals in Meal Planner in the same browser, the Budgets page shows what this month's planned meals should cost (from the prices you entered there), how much of that is still to come, and whether buying for them fits what's left of your Groceries budget. It only reads the plan; your grocery shops are what count as spending.
- **Year view:** income, spending and savings for each month of the year, each category's total, monthly average and budget so far, and the best month for saving.
- **Biggest changes vs last month:** the categories whose spending moved most. For the current month it compares like with like: this month so far against the same days of last month.
- **Quick add:** amount, date, category and a note, for spending or income. Press **N** to add spending, **I** for income.
- **Bank statement import (CSV):** open a statement from your bank or card and every line is listed with a guessed category. Guesses come from words in the description ("WHOLE FOODS" is groceries) and from how you've categorised that merchant before. Lines you've already added, and transfers between your own accounts, are left unticked. The file is read in the browser and never uploaded. It uses the same statement reader as Subscription Tracker, so it copes with the same bank formats.
- **Charts:** the last 6 months of income and spending side by side (hover for amounts, or switch to a table), and the bars for each budget.
- **Months:** step back and forward a month on the overview and the transaction list.
- **Exports:** a JSON backup you can restore, and a spreadsheet (CSV) of every transaction.
- **Looks:** four colour schemes, light and dark modes, and layouts for phones and desktops.

## Running it

Serve the whole dhingyTools folder from a static web server (Budget Sleuth loads Subscription Tracker's billing code from `../../subscription-tracker/`, Meal Planner's cost code from `../../meal-planner/`, and Vehicle Log's, Home Maintenance's, Gift Planner's, Marketplace Pricer's and Bill Splitter's data code for the links), for example:

```sh
npm run serve        # http://localhost:8080/budget-sleuth/public/
```

On GitHub Pages it's served from `budget-sleuth/public/`.

## How the numbers work

- **Left to spend** adds up what's left in each category that has a budget: its budget, plus any rollover, minus what's spent and minus its recurring bills still to come this month. A category that's overspent counts as nothing left; it doesn't take money from the others.
- **A day** divides that by the days left in the month, today included.
- **Rollover** starts in the month you turn it on. Each month after that carries the budget minus that month's spending, so a $100 travel budget with nothing spent for 3 months has $400 in the fourth.
- **Goal forecasts** use what went into the goal over the last 90 days (or since its first money, if newer) as a monthly pace. "On track" means that pace reaches the target by the month you chose.
- **Not budgeted yet** on the Budgets page is your regular income (from recurring income items, or last month's income if you have none) minus your budgets.

## Your data

Everything is saved in your browser's localStorage under `budget-sleuth:v1`. Nothing is sent anywhere, including imported statements. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it, for example on another device.

## Development

```sh
npm test             # unit tests: budget maths, recurring items, rollover, goals, the year view, changes, the subscription link, the data store, statement reading, CSV export
```

Layout:

- `public/js/budget.js`: the budget maths (month summary, rollover, recurring dates, history)
- `public/js/store.js`: the data model and validation, saved to localStorage, and the sample budget
- `public/js/goals.js`: savings goal progress and forecasts
- `public/js/links.js`: the links with Vehicle Log, Home Maintenance Calendar, Gift Planner, Marketplace Pricer and Bill Splitter (reads their saved data with their own code), and spotting Bill Splitter paybacks in a statement
- `public/js/subs.js`: the link with Subscription Tracker (reads its saved list; uses its `billing.js` and `store.js`)
- `public/js/statement.js`: reading bank statements (CSV) and guessing categories
- `public/js/files.js`: the spreadsheet (CSV) export
- `public/js/dates.js`, `money.js`, `ui.js`, `icons.js`: shared with Subscription Tracker
- `public/js/views.js`, `forms.js`, `import.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
