# Gift Planner

Plan gifts for everyone on your list, all year round. It's a static web app with no build step and no server. Your list is saved in your browser.

- **People:** name, relationship, birthday, interests, usual budget, notes (sizes, colours, things to avoid).
- **Occasions:** Christmas, Hanukkah, Diwali, Eid, Lunar New Year, Valentine's Day, Mother's and Father's Day, birthdays, anniversaries, weddings and more. Each person can have their own budget for each occasion. Use "Repeat next year" to copy an occasion to next year.
- **Ideas through the year:** jot an idea down when you hear it, then add it to an occasion later.
- **Status:** each gift moves through Idea → Ordered → Bought → Wrapped → Given. Use the board (drag and drop) or the button on each gift. Each occasion shows who still needs a gift, what's on its way, what's wrapped and how much you've spent against the budget. Bought something in a shop? Pick Bought in the gift's editor to skip Ordered.
- **Order-by dates:** an idea for an occasion shows the date to order it by: the occasion's date minus the days it takes to arrive (7 by default; change it in Settings, or on any gift). When you mark a gift ordered, add its expected arrival date. The Overview's **Order and delivery** panel lists ideas to order within the week and orders that will arrive after the occasion, on the day itself, or are overdue.
- **Find gifts:** turns each person's interests into gift ideas with typical prices and a budget-fit label. Every idea opens an Amazon or Google Shopping search with your budget as the price limit. Optional **live search** (below) brings back real products with prices and links.
- **Calendar reminders:** **Add to calendar** (on Occasions, or in Settings) downloads one `.ics` file with your upcoming occasions, every birthday (repeating yearly) and the order-by date for each idea, with reminders. Open it on an iPhone or Mac to add it to Apple Calendar, or import it in Google Calendar on a computer (Settings → Import & export). It's a snapshot, so download it again after adding new plans.
- **Install on your phone:** Gift Planner is a Progressive Web App. Add it to your home screen (Safari: Share → Add to Home Screen; Android Chrome: menu → Install app) and it opens full screen and works offline. On iPhone the installed app has its own storage, so move your list in with a backup file.
- **Friend Atlas:** Friend Atlas runs on the same site, so in the same browser Gift Planner can read its list (Friend Atlas's local mode, `friend-atlas:friends:v1`). **Import from Friend Atlas** (on People, or in Settings) adds friends as people, linking anyone with the same name instead of adding them twice. Tick **I need to post this** on a gift and it shows the friend's address with a Copy button. Gift Planner only reads Friend Atlas, never changes it, and keeps a copy of each linked address so it still shows on another device.
- **Gift history:** each person's page lists what you've given them, by year. Use **Add past gift** to fill in earlier years. When an idea is too close to something you've already given (say, a third pair of socks), Find gifts, the quick-idea box and the gift editor tell you which gift and which year.
- **Not for them:** hide a suggestion for one person. Hidden ideas stay hidden, a group you keep turning down moves to the bottom, and live search is told to skip them. **Review hidden ideas** at the bottom of Find gifts brings them back.
- **Ages for kids:** add an optional birth year. Find gifts then leads with ideas for that age (at the occasion you're shopping for), aims every store search at it ("for 9 year old"), and leaves out adults-only categories.
- **Spending:** total spent per year, by month and by person, next to last year, plus each occasion's total. Shared gifts count only your share.
- **Shared gifts:** in a gift's **Split the cost** section, add who's chipping in and how much (or split evenly), and who paid the shop. **Who owes what** on the Spending page shows the balances, with buttons to mark each share paid.
- **Secret Santa** (under More): list who's in, mark couples so they never draw each other, and draw. It can also avoid giving anyone the person they had in your previous exchange. Reveal names one at a time to pass the phone around.
- **Shopping list** (under More): ideas still to buy, grouped by store (set on each gift, or taken from its link), ready to print. Below it is what's waiting to be wrapped and a wrapping-supplies checklist (paper, tags, cards and your own items).
- **Thank-you notes** (under More): log gifts you receive and tick them off once you've said thank you, and how.
- **Looks:** a festive theme with soft string lights, light snow and a little greenery, in four colour schemes, with light and dark modes. You can turn the lights and snow off in Settings.

## Running it

Open `public/index.html` from any static web server, for example:

```sh
npm run serve        # http://localhost:8080
```

On GitHub Pages it's served from `gift-planner/public/`.

## Live search (optional)

Gift Planner can't call Amazon or Google from your browser: they don't allow it, and Google's search API is closed to new users. So the built-in suggestions come from a small library of gift ideas, matched to the interests you add. They work offline, and each one opens a store search with your budget filled in.

Live search is optional and **off unless you add a key**, because it costs money. For real products, add your own Anthropic API key in **Settings** (get one at console.anthropic.com → API keys). **Find gifts → Search the web** then asks Claude to search the web, looking at Amazon first, and return 6–8 products that are on sale now, within budget and suited to the person's interests. You can save any of them as an idea with one click.

- **Cost (it costs money):** each search is charged to your own Anthropic account, usually about 10–30¢. Without a key Gift Planner is free and never contacts Anthropic. The app shows an estimate after each search.
- **Privacy:** only the person's interests, relationship and budget, your store region, and any note you type are sent to Anthropic. Their name and private notes are not.
- **The key:** it's stored only in this browser (localStorage) and is never included in backups. Anyone using the same browser profile could use it, so only save it on your own device.
- **Safety fallback:** if the model's safety check declines a request, the API retries on a fallback model in the same call.
- **How it works:** the official `@anthropic-ai/sdk` is bundled into `public/vendor/anthropic-sdk.js`. It is only loaded when you run a live search, and calls the Messages API with the web search tool and a strict `suggest_gifts` tool that returns structured product data. Links are checked before they're shown (http/https only).

## Your data

Everything is saved in your browser's localStorage under `gift-planner:v1`. Use **Download backup** (in the footer or in Settings) to save a JSON file, and **Restore from file** to load it on another device or browser. The app reminds you to back up once your list grows.

## Development

```sh
npm install
npm test             # unit tests (dates, idea matching, data store, delivery dates, calendar, Friend Atlas)
npm run vendor       # rebuild public/vendor/ (Anthropic SDK bundle + Fraunces font)
```

Layout:

- `public/js/store.js`: data model, budgets, status summaries and order-by/delivery warnings, saved to localStorage
- `public/js/dates.js`: occasion types and date maths (next birthday, Mother's Day, …)
- `public/js/ideas.js`: the interest → gift idea library and matching
- `public/js/shop.js`: regions, currency, Amazon and Google Shopping search links
- `public/js/live.js`: optional live search with Claude
- `public/js/calendar.js`: the `.ics` calendar file
- `public/js/atlas.js`: reading Friend Atlas's list and matching it to your people
- `public/js/connect.js`: the calendar, install and Friend Atlas parts of the page
- `public/sw.js`, `public/manifest.webmanifest`, `public/icons/`: offline support and home-screen install (bump `VERSION` in `sw.js` when you add files)
- `public/js/views.js`, `forms.js`, `ui.js`: pages, dialogs, small DOM helpers
- `public/js/decor.js`: string lights and snow

Third-party files in `public/vendor/`: the Anthropic TypeScript SDK (Apache License 2.0, see `anthropic-sdk.LICENSE`) and the Fraunces font (SIL Open Font License, see `fonts/fraunces.LICENSE`).
