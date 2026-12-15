# Bill Splitter

A running tab with friends: who paid, who owes whom, and text ready to paste into Venmo when it's time to settle. It's a static web app with no build step, no server and no dependencies. Everything is saved in your browser, and **nothing is sent anywhere: it never requests or sends money, and it doesn't connect to Venmo or any payment service.** It only writes text for you to copy.

- **Balances:** what each friend owes you or you owe them, the totals, and what friends owe each other from bills someone else paid.
- **Split a bill** equally, by exact amounts, or by shares (2 shares pays twice as much as 1). Anyone can be the one who paid.
- **Split by item (Costco runs):** add items, tick who shares each one, and tax and tip are split by what each person's items came to. A coupon or instant saving is a negative price. **Paste a receipt** to turn its lines into items (item numbers and tax letters are dropped, `3.00-` becomes a saving, and the TAX line fills in the tax).
- **IOUs:** "Tazire owes me $34 for movie tickets" in one step, either direction.
- **Payments:** record when someone pays someone back (Venmo, cash, Zelle ...), with a preview of the balance afterwards.
- **Each friend's page:** the running balance after every entry, and Venmo-ready text: the amount, a short note for Venmo's "What's it for?" box (always under its 280-character limit) and a friendly message with the breakdown since you were last square. Add your Venmo username in Settings and it goes in "you owe me" messages.
- **Group chat summary:** copy any bill as text with the total, who paid and each person's share (with their items for a split by item).
- **Groups** like "Costco crew" pick everyone at once.
- **Friend Atlas:** bring friends in from Friend Atlas in the same browser (read only; same names are linked, not added twice).
- **Activity** by month, filtered by person, and a spreadsheet (CSV) download.
- **Looks:** four colour schemes, light and dark, and layouts for phones and desktops.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `bill-splitter/public/`.

## How the numbers work

- Money is kept in whole cents, so shares always add up to the bill exactly. Leftover cents go one at a time to whoever had the biggest fraction cut off.
- A bill means each person in it owes whoever paid their share. A payment cancels that much of what the payer owed. An IOU is one person owing the other a set amount.
- Balances are kept for every pair of people. Your balance with a friend is the sum of everything between the two of you.
- The message's breakdown lists the entries since your balance with that friend was last zero (or changed sides).

## Your data

Everything is saved in your browser's localStorage under `bill-splitter:v1`. Use **Download a backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it, for example on another device. The home page's Backup button includes it too.

## Development

```sh
npm test             # unit tests: splitting, receipts, balances, the message text and the store
```

Layout:

- `public/js/split.js`: cents, splitting a bill (equal, exact, shares, by item with tax) and reading a pasted receipt
- `public/js/ledger.js`: who owes whom, balances, running balance and what makes up the current balance
- `public/js/text.js`: the Venmo note, the message and the group chat summary
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/atlas.js`: reads Friend Atlas's friends (read only)
- `public/js/money.js`, `ui.js`, `icons.js`: shared with the other tools
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
