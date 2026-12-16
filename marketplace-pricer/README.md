# Marketplace Pricer

Price the things you're selling, mark them sold, and see what you've made. It's a static web app with no build step, no server and no dependencies. Everything is saved in your browser.

- **Items:** a name, category, condition, photo, asking price, the lowest you'll take (only you see it), where it's listed and a description. Filter by for sale, sold or all, and search.
- **Price helper:** enter what it cost new and how old it is, and it suggests a fair price, an asking price with room for offers, and a lowest price. It's a rule of thumb (see below), not a market lookup.
- **Sell from your other tools:** the 3DP Cost Calculator (a saved print's tag button) and Home Maintenance Calendar (an appliance's tag button, for when you replace it) open Marketplace Pricer with a new item filled in: name, category, condition, age or price and a short description. Check it and press Add item; nothing is saved until you do. Other tools make that link with `public/js/prefill.js`.
- **Pending and sold:** mark an item pending while someone's coming to look, or sold with the price, date, where it sold and any fees. Put it back on sale if a buyer falls through.
- **What you've made:** money kept after fees, what's still for sale, how close buyers came to your asking price, days to sell, and what you got back against what things cost new. The Sold & earnings page breaks it down by month and by site.
- **Price-drop nudges:** a listing with no price change for 14 days (you can change this) gets a "Drop to $X?" button, which never goes under your lowest price. Price drops show as "Was $X" on the item.
- **Listing text:** copy a ready-made title, price, condition and description to paste into a marketplace.
- **Sale page:** a "for sale" page to send to friends, as a link or a downloadable page with photos (more below).
- **Garage sale:** a Garage sale tab for selling in person. *Before the sale*: type many things at once (one per line, with the price after a $, comma or dash, like "Lamp $5" or "iPhone 12, 150"; a preview shows what will be added), tick which items are in the sale, and print price stickers on Avery label sheets (small 5167, medium 5160 or large 5163), with plain $1/$5 stickers too and a way to start part way down a used sheet. Each item gets a sticker number so two lamps can be told apart; numbers come from a saved counter, so one is never reused. *Sale day*: tap each thing as it sells (or enter what you agreed), add sales of things with no sticker, undo mistakes, and see the day's total. Garage sales count in Sold & earnings like any other sale.
- **Exports:** a JSON backup you can restore, and a spreadsheet (CSV) of every item.
- **Looks:** four colour schemes, light and dark modes, and layouts for phones and desktops.

## The sale page

There's no server, so the shareable page works in one of two ways:

1. **A link.** The page's text (title, note, and each item's name, price, condition, category and description) is compressed and packed into the link after the `#`. `share.html` reads it back and shows the page. Browsers never send the part after `#` to the website, so the list only goes where the link goes. The link is a snapshot: after changing prices or selling something, copy a fresh link. Photos would make the link far too long, so it shows category icons instead.
2. **A downloaded page.** "Download with photos" saves one self-contained `.html` file with the photos inside, to email, print or save as a PDF.

Sold prices and your lowest prices never go on the page.

## How the price helper works

- **Fair price** = cost new × a share for the condition (New 80%, Like new 65%, Good 50%, Fair 35%, For parts 15%) × 0.88 for each year of age, but never below 40% of the condition price.
- **Asking price** = fair × 1.15 (room to haggle). **Lowest** = fair × 0.85.
- Prices are rounded the way people write them ($7, $45, $120, $1,250).

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `marketplace-pricer/public/`.

## Your data

Everything is saved in your browser's localStorage under `mkt-pricer:v1`. Photos are shrunk to at most 640 px before saving. Nothing is sent anywhere. Use **Download a backup** to save a JSON file, and **Restore from file** in Settings to load it, for example on another device.

## Development

```sh
npm test             # unit tests: pricing maths, the data store, CSV export, the share link and page
```

Layout:

- `public/js/pricing.js`: conditions, categories, the price helper, totals and price-drop nudges
- `public/js/store.js`: the data model and validation, saved to localStorage
- `public/js/sharecode.js`: packing the sale page into a link and reading it back
- `public/js/salepage.js`: the sale page's HTML, shared by `share.html` and the download
- `public/js/files.js`: the spreadsheet (CSV) export; `photo.js`: shrinking photos
- `public/js/money.js`, `ui.js`, `icons.js`: shared with the 3DP Cost Calculator and Budget Sleuth
- `public/js/garage.js`: garage sale stickers, the quick list and the day's tally; `garage-view.js`: its page
- `public/js/views.js`, `forms.js`: pages and dialogs
- `public/js/app.js`: routing and the page shell
