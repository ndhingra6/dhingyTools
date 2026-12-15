# Group Availability

Find a time that works for everyone, then get a headcount. Send friends one link: they add their name and drag over the times they're free. You see when most people can make it, pick the time, and everyone answers Going, Maybe or Can't.

- **Make an event:** a name, where, a note, and the days to offer (click them on a calendar, or use Next 7 days, Next weekend or Next 4 weekends). Offer a time range on each day (every 15, 30 or 60 minutes) or just **whole days**, for questions like "which weekend works for the ski trip?". Times are in the organiser's time zone, and the page says so when a friend is somewhere else.
- **Mark when you're free:** press and drag over the grid to paint a block of times (start on a free time to clear instead). It works with a mouse, a finger or the keyboard (arrow keys, then Space). Add an optional note like "can only stay till 9", or say you're not free at any of them.
- **See everyone:** a heat map shades each time by how many people are free, with an outline where everyone is. Hover or tap a time to see who's free and who isn't. **Best times** lists the longest stretches when the most people are free, and who can't make each one.
- **Pick the time:** press Pick next to a best time, or choose any day and time. Everyone then sees "It's on" with Going / Maybe / Can't buttons and how many guests they're bringing, and you see the headcount and who said what. **Add to calendar** downloads an `.ics` file (Apple, Outlook, Google), and there's a Google Calendar link.
- **Organiser tools:** edit the details, stop taking new times while you decide, remove an answer, clear the chosen time, or delete the event.
- **Your events:** the home page lists the events you made or were invited to in this browser, upcoming first.

## Two ways to run it

| | Link mode (static files) | Server mode (like Friend Atlas's live mode) |
|---|---|---|
| How | Open `public/` from any static host, e.g. GitHub Pages | `npm start`, on your computer or an app host |
| Sharing | The invite link carries the event. Each friend sends you back a **reply link**, which you open (or paste) to add their answer | One link. Answers save to the server and show up for everyone within about 20 seconds |
| Where events are kept | The organiser's browser (`localStorage`) | A SQLite file on the server |
| Cost | Free | Free on your own computer; about $7–8/month to host online (e.g. Render Starter with a disk) |

The page finds out which mode it's in by itself: if a server answers at `api/info` (or at `SERVER_URL`, below), it uses it; otherwise it uses links and says so.

In link mode the invite link is a snapshot. After you add replies or pick a time, copy a fresh invite link so friends see the latest. Friends RSVP the same way: they open the new invite, answer, and send you a reply link.

## Running the server

Requires **Node.js 22.13 or newer** (it uses Node's built-in SQLite, so nothing needs compiling).

```bash
cd group-availability
npm install --omit=dev
npm start                 # http://localhost:3000
```

### Configuration

Set environment variables, or copy `.env.example` to `.env` (`npm start` loads it).

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATABASE_PATH` | `./data/group-availability.db` | SQLite file with every event and answer |
| `KEEP_DAYS` | `60` | Events and their answers are deleted this many days after the event's last day (or the chosen day, if later) |
| `TRUST_PROXY` | `false` | Turn on behind Render, nginx, Caddy and the like, so throttling sees real client IPs. A number trusts that many proxies |
| `ALLOW_ORIGINS` | (empty) | Other sites whose pages may use this server, space-separated, e.g. `https://ndhingra6.github.io` |
| `HSTS` | `true` if `NODE_ENV=production` | Send Strict-Transport-Security (only when served over HTTPS) |

Front-end settings are in `public/js/config.js`: `SERVER_URL` and how often an open event checks for new answers.

### Putting it online

It's one Node process with a small SQLite file, so any host that runs Node and keeps a **persistent disk** works, the same as Friend Atlas.

**On Render:** New → Blueprint, pick this repository and set the Blueprint path to `group-availability/render.yaml`. It creates a Starter web service (about $7/month) with a 1 GB disk, `rootDir: group-availability` and the right settings. Or create a Web Service by hand: root directory `group-availability`, build `npm install --omit=dev`, start `npm start`, a disk mounted at `/var/data`, and `DATABASE_PATH=/var/data/group-availability.db`, `NODE_ENV=production`, `TRUST_PROXY=true`.

**Using it from the dhingyTools site on GitHub Pages:** once the server is online, set `SERVER_URL` in `public/js/config.js` to its address (for example `https://group-availability.onrender.com`) and keep `ALLOW_ORIGINS=https://ndhingra6.github.io` on the server (the Blueprint sets it). The page on GitHub Pages then uses the server, and share links point at GitHub Pages. Or skip that and link the tile straight to the server's own address, which serves the page too.

## Privacy and safety

- There are no accounts. An event's link is a random 12-character ID, so only people you send it to can find it. Anyone with the link can see the event and everyone's names and times, and add an answer.
- Changing or deleting the event needs its **admin key**, which only the organiser's browser keeps. Changing an answer needs that answer's **edit key**, which only that friend's browser keeps (the organiser can also remove answers). The server stores only SHA-256 hashes of the keys, compares them in constant time and throttles wrong guesses. Two people can't answer with the same name.
- Nothing but names, optional notes, free times and RSVPs is collected. No emails, phone numbers or addresses.
- Events are deleted `KEEP_DAYS` after they're over.
- The server sends a strict Content-Security-Policy and doesn't use cookies, so other sites can only call the API when listed in `ALLOW_ORIGINS`.
- In link mode nothing is sent to any server: the event and answers travel after the `#` in links, which browsers never send to websites.

## Your data

This browser's events are saved in `localStorage` under `group-avail:v1` (with the organiser's admin keys and your own edit keys). The home page's **Backup** includes them, so restoring on another device gives you back organiser rights. In link mode that is the only copy of the answers you collected.

## Development

```bash
npm install
npm test               # model, link packing and API tests (node:test)
npm run dev            # server, restarting on changes
npm run serve          # link mode only: plain static server on http://localhost:8080
```

```
server/
  index.js        entry point, configuration, daily clean-up of old events
  app.js          Express app: events and answers API, CORS for ALLOW_ORIGINS, security headers
  db.js           SQLite schema and queries (node:sqlite), keys and hashes
  limiter.js      throttling (the same as Friend Atlas's)
public/
  index.html, css/app.css
  js/app.js       pages: your events, new/edit event, an event, reply links
  js/grid.js      the paint-to-select grid and the heat map
  js/store.js     server sessions and link-mode sessions, this browser's list of events
  js/config.js    SERVER_URL and refresh interval
  js/lib/event.js event model shared with the server: validation, slots, best times, RSVP totals, time zones, .ics
  js/lib/linkcode.js  packing invites and replies into links
test/             node:test suites
render.yaml       Render Blueprint
```
