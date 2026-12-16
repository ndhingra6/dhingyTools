# Subscription Tracker

Keep every recurring charge in one place. It's a static web app with no build step, no server and no dependencies. Your list is saved in your browser.

- **Every recurring charge:** name, price, how often it bills (weekly, every 2 weeks, monthly, every 3 or 6 months, yearly, or any custom "every N days/weeks/months/years"), category, the card or account it's paid with, a manage/cancel link and notes.
- **Renewal dates:** enter the next payment date, or any past one, and the app works out every payment from then on. A plan that bills on the 31st lands on the last day of shorter months and comes back to the 31st after, the way card billing works.
- **Monthly and yearly totals:** what you spend a month and a year, with weekly, yearly and other plans converted to a monthly share. The overview also shows what's due in the next 7 to 90 days and where the money goes, by category or by subscription.
- **Cancel before the trial ends:** a free trial shows an alert from 7 days before it ends (you can choose 1 to 14 days in Settings), with a countdown that turns red when a day or less is left, a **Cancel it** button that opens the plan's cancel page, and **I cancelled it** / **Keep it** buttons. **Remind me** downloads a calendar event for the day before the trial ends, with alerts, so you're reminded even when the page is closed. The tab title shows how many trials, and cards about to expire, need attention.
- **Keep or cancel a yearly plan:** three weeks before a yearly (or longer) plan renews, the Overview asks **Keep or cancel?** with the renewal date, the price and, if you track use, how long since you used it. **Cancel it** opens the plan's cancel page, **I cancelled it** marks it cancelled, and **Keep it** quiets the question until the next renewal. The same question shows in Coming up on the home page.
- **Trials that slip by:** if a trial's end date passes without a decision, it asks "Did you cancel these?" and counts the plan as charging until you answer.
- **Find forgotten subscriptions in a bank statement:** import a CSV statement from your bank or card and the app lists the charges that repeat at a regular interval (weekly to yearly), with how often, how many payments, the next expected date and any price change. Tick the ones to add. Plans you already track are recognised, and if the statement shows a new price you can update it. Bills that vary, like utilities, are found too, and plans that stopped a while ago are listed separately. One-off and irregular spending (groceries, coffee) and money coming in are left out. The file is read in the browser and never uploaded. It copes with most bank formats: comma, semicolon or tab separated; one signed amount column or separate money-out and money-in columns; charges shown as minus or plus amounts; dates like 03/04/2026 (month or day first), 2026-04-03, 03.04.26 or "Apr 3, 2026"; and amounts like 1,234.56, 1.234,56, (12.99) or 12.99 DR. You can check and correct how each column was read.
- **Price change history:** when you change a plan's price you can record it as a price change (with the date) or as a correction. Each plan keeps its history, and the overview's **Price rises** card flags plans that went up in the last year ("Up 16% since March") and what the rises cost you a year. Past payments in the calendar use the price at the time.
- **Payment methods and card expiry:** the **Wallet** page lists your cards, bank accounts and other ways of paying (PayPal, an app store account), with each card's expiry month, the subscriptions charged to it and what they cost a month. When a card is within 30, 60 or 90 days of expiring (you choose in Settings) the overview says so: "Visa ending 4242 expires in May; 6 subscriptions use it". Payments due after a card expires are marked, and you can move all of a card's subscriptions to another one in one step.
- **Shared plans:** mark a plan as shared, say how many people it's split between (or enter your fixed share), and whether you pay the bill or someone else does. Totals count only your share. Upcoming payments show what's actually charged to you, and the **Shared plans** card shows what the others cover and what they owe you.
- **Budget cap and trend:** set a monthly limit for all your subscriptions (on the overview or in Settings) and a meter shows how much of it your plans use, turning amber near the limit and red over it. A bar chart shows what you paid each month over the last year and what's expected for the next six, with the limit drawn across it and months over the limit flagged. Hover or tab to a month for its total and biggest charges, or open it as a table. Adding or editing a plan tells you where it leaves your budget.
- **Worth it? check:** tap **Used today** when you use a plan, or set the day you last used it. The overview's **Worth it?** card lists your paid plans, least used first, with the cost per use, so plans you haven't touched in 30 days (amber) or 60 days (red, "one to cancel") stand out, with what they cost you together. The Subscriptions page can filter to "Not used lately" and sort by cost per use. Insurance, phone, home and finance plans aren't checked unless you mark a use, and any plan can be set to "Don't check".
- **Statuses:** Active, Free trial, Paused (left out of the totals) and Cancelled (shown as "saved by cancelling").
- **Bills from your other tools:** Vehicle Log (a car's insurance and registration, on its page) and Home Maintenance Calendar (a job you pay a service for, in its task dialog) open Subscription Tracker with a new subscription filled in: name, how often, next payment date, category and notes. Add the price and press Add; nothing is saved until you do. Other tools make that link with `public/js/prefill.js`.
- **Calendar:** a month grid of payments with daily totals, trial end dates flagged, and the month's total.
- **Exports:** a JSON backup you can restore, a spreadsheet (CSV, with your share, payment method and price changes), and all renewals as repeating calendar events (.ics) for Google Calendar, Apple Calendar or Outlook.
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
- **Shared plans** count your share: an equal split unless you entered a fixed amount. If you pay the whole bill, upcoming payments show the full charge (with your share beside it), because that's what leaves your account.
- **Price rises** compare today's price with the price before the first change in the last 12 months.
- **Statement import** groups charges by merchant, ignoring the reference numbers and dates banks add to descriptions. A plan needs at least 3 payments at a steady interval (2 for plans billed every 3 months or less often, and those must be for exactly the same amount). A missed month is allowed. Charges from one merchant at different amounts are treated as separate plans unless one follows on from the other, which is read as a price change.
- **Free trials** aren't in the totals until you keep them (or their end date passes). The app assumes the first charge is on the day the trial ends.
- **Due in the next N days** counts real payment dates in that window, so it can differ from the monthly average.
- **The budget meter** compares the monthly figure (the average, with yearly plans spread out) with your limit. **The trend chart** shows real payment dates instead, so a month with a yearly bill can go over even when the average doesn't.
- **Past months in the trend** assume each plan was running before the date you entered, back to its "Paying since" date if you set one (statement imports set it to the first payment found) or the end of its free trial. Recorded price changes and cancellations are applied. Plans still in a free trial are left out.
- **Cost per use** is what the plan cost you over the last 90 days (or since you started marking use, but at least 30 days), divided by the number of days you used it in that time. Using it twice in a day counts once.
- Past months in the calendar show payments as your plans are set up now. Cancelled plans keep their payments from before the day they were cancelled; paused plans show none.

## Your data

Everything is saved in your browser's localStorage under `subscription-tracker:v1`. Nothing is sent anywhere, including imported statements: they're read in the page and not kept. Lists saved by the first version, with "paid with" as free text, are turned into payment methods when you open the app. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it on another device or browser.

## Development

```sh
npm test             # unit tests: dates, billing maths, the data store, statement reading, the .ics and CSV files
```

Layout:

- `public/js/dates.js`: calendar-date maths on `YYYY-MM-DD` strings
- `public/js/billing.js`: billing cycles, payment dates, totals, upcoming payments, trial alerts, price history, shares and card expiry
- `public/js/detect.js`: reading bank statements (CSV) and finding the charges that repeat
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/files.js`: calendar (.ics) and spreadsheet (.csv) files
- `public/js/money.js`: currencies and formatting
- `public/js/views.js`, `wallet.js`, `forms.js`, `import.js`, `ui.js`: pages, dialogs and small DOM helpers
- `public/js/app.js`: routing and the page shell
