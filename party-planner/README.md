# Party Planner

Plan a party and let guests sort out who brings what. You make a list of food, drinks and supplies, send guests one link, and they say if they're coming, how many of them there are, and what they'll bring. You see the headcount, who's bringing what and what's still needed, and anything nobody has claimed goes onto the home page's Shopping List. `public/` is a static site (no build step); parties are saved in the browser's localStorage under `party-planner:v1`.

## What it does
- **Parties**: name, date, time, place, a note for guests, and who's hosting (you, plus anyone hosting with you, count toward the headcount). Upcoming parties first, past ones after.
- **What to bring**: start from a list (Potluck, BBQ, Birthday, Game night, Holiday dinner) or from scratch. Each item is food, a drink or a supply, with either a set number ("2 bags of ice") or an amount that grows with the headcount ("1 for every 8 people"). Mark items you'll get yourself, and add notes like "vegetarian please".
- **Guests**: each answer has a name, Coming / Maybe / Can't come, adults and kids, what they're bringing and a note for you. You can also add or edit a guest yourself, for someone who answered by text.
- **Status**: how many are coming, how many maybe, how many answered, and each item as covered, partly covered or still needed, with who's bringing it. "Copy who's bringing what" gives a plain-text summary for a group chat, and the page prints cleanly.
- **Shopping List**: everything still needed for upcoming parties shows on the home page's Shopping List (`hub/shopping.html`), your own items first. Turn it off for a party with the switch on its page.

## Sharing with guests
There are two ways, and the site works with the first one as it is.

**Without a server (the default).** The guest link carries the party inside it, after the `#`, so it is never sent to a website. A guest opens it, answers, and gets a reply link to send back to you (Share, Text it or Copy). When you tap the reply link, or paste it into "Add an answer", their answer is added to your party. Guests see who's bringing what as of when you made their link, so send a fresh link to anyone who hasn't answered yet. Each guest's own answer is kept in their browser, so they can open the link again and change it.

**With the optional party server.** The guest link is short (`guest.html#s=…`). Guests see everyone's latest answers, their answer is saved on the server, and your page picks up new answers by itself (every 30 seconds while it's open, and when you press "Check for answers"). Changes you make to the list reach guests by themselves.

What goes into a guest link or onto the server: the party's details, the list, and each guest's name, answer, numbers and what they're bringing. Guests' notes to you are not shown to other guests: in link mode they travel only in the reply link you receive, and the server only gives them back to the host.

## Turning on the party server (optional)
The server is in `server/`. It uses only Node's own modules (Node 22.13 or newer, for `node:sqlite`), so there is nothing to install. Nothing in this repo deploys it, and it costs money to host. On Render, like Friend Atlas's live mode:

1. In the Render dashboard choose **New → Blueprint**, pick this repository and set the Blueprint file to `party-planner/render.yaml`. It creates a Starter web service (a paid plan, needed for the disk) with a 1 GB disk for the database.
2. When it's running, open `https://YOUR-SERVICE.onrender.com/api/health`; it should show `{"ok":true}`.
3. Put that address in `public/js/config.js` as `serverUrl` (for example `serverUrl: 'https://party-planner-xxxx.onrender.com'`), commit and publish the site.
4. If the site isn't served from `https://ndhingra6.github.io`, change `ALLOWED_ORIGINS` on the service to the site's origin (several can be separated by spaces or commas).

Parties you already shared by link keep working; press "Make the guest link" on a party to put it on the server. Settings, all optional: `PORT` (default 3100), `DATABASE_PATH` (default `data/party-planner.db`), `ALLOWED_ORIGINS` (default `*`) and `TRUST_PROXY` (`true` behind Render's proxy, so rate limits see the real address; a number when there's more than one proxy). See `.env.example`.

How the server keeps things private: there are no accounts. Making a party returns a host key that stays in your browser (and in your backups); only that key can change or delete the party or read guests' notes. Each guest gets their own key in their browser for changing their answer. Keys are stored as SHA-256 hashes. Parties are deleted 30 days after their date, or 180 days after they were last changed if they have no date. Requests are rate-limited and capped at 256 KB.

## Files
- `public/js/store.js` – parties, items, guests and claims; cleans everything that's saved, restored or comes back from a guest.
- `public/js/plan.js` – headcount, how much of each item is needed, what's covered, the starter lists and the shopping items.
- `public/js/link.js` – what guests see, guests' answers and packing them into links. `remote.js` and `sync.js` – talking to the optional server. `config.js` – the server address.
- `public/js/app.js`, `forms.js` – the host's pages and dialogs (`#/`, `#/p/ID`, `#reply=…`). `public/js/guest.js` – the guest page (`guest.html#p=…` or `#s=…`).
- `server/` – the optional server (`app.js` routes, `db.js` SQLite, `index.js` start-up). `render.yaml` – the Render Blueprint.

## Developing
```
cd party-planner
npm test         # unit and server tests (Node 22.13+)
npm run serve    # http://localhost:8080/party-planner/public/ (serves the whole repo, like GitHub Pages)
npm start        # the optional server on http://localhost:3100
```
To try server mode locally, run `npm start`, set `serverUrl: 'http://localhost:3100'` in `public/js/config.js`, and put it back to `''` before committing.

The home page's one-file backup includes Party Planner (`hub/js/backup.js`), and Shopping List reads it (`hub/js/shopping.js`).
