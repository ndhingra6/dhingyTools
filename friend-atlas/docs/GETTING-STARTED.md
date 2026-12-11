# Getting started (no coding experience needed)

Friend Atlas has two parts:

- a small **server program** that stores your accounts and friends, and
- the **web page** you use in your browser.

When the server is running, you open the page in any browser. You don't need to write or change any code.

The steps below go in this order:

1. **Try it on your own computer** (about 15 minutes). Only you can see it, and only while your computer is on.
2. **Put it online** so you can use it from your phone or any computer, and so live locations can work. A hosting service runs the program for you, for about $7–8 a month.
3. **Link it to your existing website**, if you have one.

---

## Part 1: Run it on your computer

### Step 1: Install Node.js (one time)

Node.js is the free engine that runs the server program.

1. Go to **https://nodejs.org** and download the version marked **LTS**. Friend Atlas needs version 22.13 or newer; any current LTS version is fine.
2. Open the downloaded file and click through the installer, keeping the default choices.
3. Check that it worked:
   - **Mac:** press <kbd>⌘ Command</kbd> + <kbd>Space</kbd>, type **Terminal**, and press <kbd>Enter</kbd>.
   - **Windows:** open the Start menu, type **Command Prompt**, and press <kbd>Enter</kbd>. Use Command Prompt rather than PowerShell, which can block the `npm` command.

   In the window that opens, type the following and press <kbd>Enter</kbd>:

   ```
   node --version
   ```

   You should see a version number starting with `v22` or higher. If you see "command not found", close the window, open a new one, and try again.

### Step 2: Unzip Friend Atlas

Double-click `friend-atlas.zip` to unzip it, then move the **friend-atlas** folder somewhere easy to find, such as your Documents folder.

### Step 3: Open the terminal in that folder

- **Mac:** in Terminal, type `cd` followed by a space. Drag the **friend-atlas** folder from Finder into the Terminal window, then press <kbd>Enter</kbd>.
- **Windows:** open the **friend-atlas** folder in File Explorer, click the address bar at the top, type `cmd`, and press <kbd>Enter</kbd>. A Command Prompt opens already inside the folder.

### Step 4: Install and start

Type these two commands, pressing <kbd>Enter</kbd> after each one:

```
npm install --omit=dev
npm start
```

- The first command downloads the one library the server needs. It takes a few seconds.
- The second command starts the server. When you see **"Friend Atlas running at http://localhost:3000"**, it's ready. Messages such as ".env not found. Continuing without it." or "COOKIE_SECURE is off" are normal on your own computer.

Leave this window open while you use the app. To stop the server, click in the window and press <kbd>Ctrl</kbd> + <kbd>C</kbd>. To start it again later, repeat Step 3 and run `npm start`.

### Step 5: Open it

Go to **http://localhost:3000** in your browser and create your account. The first account created becomes the owner, and sign-ups close after that, so nobody else can make an account.

Everything you add is saved in the file `data/friend-atlas.db` inside the folder.

### A quick tour

- **Add a friend:** click **+ Add friend**, fill in what you know, and click **Find address** to drop the pin. If an address can't be found, choose **Place pin on map** and click where they live.
- **Sidebar:** friends who live near each other are grouped together. Change the distance with **within … mi**, or group by state or region instead. Click a friend to fly to their pin and see their details.
- **Map:**
  - Click a state, or pick a region from **Regions…**, to show only the friends there.
  - Zoom in to see city dots; click a city to see everyone within a set distance of it.
- **Layers** (top of the map):
  - **State colors:** **Gradient** (the default) shifts the color a little from each state to the next, so the country fades from west to east. **Patchwork** gives neighboring states clearly different colors instead.
    - Under **Gradient colors**, **Rainbow** fades from warm colors in the west to cool ones in the east.
    - **My colors** opens a hexagon color wheel. Pick 1 to 5 colors in the order you want them, from west to east, and the map blends them. The map changes as you pick, so you can try colors out. With one color, the map fades from a light shade of it to a deep one. Use the **Brightness** slider for darker colors, **⇄ Reverse** to swap west and east, and **Change colors…** to edit them later.
  - **Shade regions:** colors the states by U.S. Census region (4) or division (9), with thick outlines around each region. Click a region in the legend to filter your list.
  - **Time zones:** draws the time zone borders and the time difference across each border, and shows the current time in each zone. Open the **Time zones** panel at the bottom left to compare all zones against your own time, or against any zone you pick.
  - **Live locations** and **City dots** turn those on and off.
- **Dark mode:** the ☀/☾ switch at the top right. By default it follows your device's setting.
- **Backups:** **Export** at the bottom of the sidebar saves everything to a file. **Import** loads it back.

---

## Part 2: Put it online

Your computer isn't reachable from the internet, so to use Friend Atlas from your phone (and for live locations to work) it needs to run on a hosting service. It needs two things from the host:

1. It must run a **Node.js program**.
2. It must keep a **permanent disk** for the database file.

Free plans usually don't include a permanent disk, so expect a small monthly cost.

| Option | Difficulty | Rough cost | Notes |
|---|---|---|---|
| **Render** (step-by-step below) | Easiest | about $7/month for the smallest paid server, plus $0.25/month for a 1 GB disk | Everything is done in a website dashboard, and HTTPS (the padlock) is automatic. |
| Railway | Easy | Usage-based, typically a few dollars a month | Similar to Render: add a "volume" for the disk. |
| A small virtual server (DigitalOcean, Hetzner, Linode…) | Harder | $4–6/month | More control, but you manage the server yourself. See the README. |

Prices change, so check each provider's pricing page before you sign up. The Render figures come from recent price write-ups (listed at the bottom); Render's own pricing page couldn't be opened while this guide was written.

There is also a free "static" option (GitHub Pages, Netlify and similar). It works without a server, but there are no accounts, friends are saved only in that one browser, and live locations don't work. To use it, upload just the `public` folder.

### Step A: Put the code on GitHub

Render gets the code from GitHub, a free site for storing code.

1. Create a free account at **https://github.com**.
2. Install **GitHub Desktop** from **https://desktop.github.com** and sign in.
3. In GitHub Desktop choose **File → Add local repository…** and pick the **friend-atlas** folder. When it says the folder isn't a repository yet, click **create a repository**, then **Create repository**.
4. Click **Publish repository**. Leave **Keep this code private** ticked: the code isn't secret, but there's no reason to publish it.

The `.gitignore` file in the folder keeps your local database and downloaded libraries out of GitHub, so your friends' details aren't uploaded.

### Step B: Create the service on Render

1. Sign up at **https://render.com** using **Sign in with GitHub**, and allow Render to see your friend-atlas repository.
2. Choose **New → Blueprint** and pick the repository. Render reads the included `render.yaml` file, which sets up:
   - a **Starter** web service,
   - a **1 GB disk** mounted at `/var/data`,
   - the right settings (`DATABASE_PATH=/var/data/friend-atlas.db`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`).

   Confirm, and it builds and starts the app.

   **If the Blueprint option complains**, set it up by hand instead. Choose **New → Web Service**, pick the repository, and enter:

   - Language / runtime: **Node**
   - Build command: `npm install --omit=dev`
   - Start command: `npm start`
   - Instance type: **Starter** (the free type can't have a disk)
   - Environment variables:
     - `NODE_VERSION` = `22`
     - `NODE_ENV` = `production`
     - `DATABASE_PATH` = `/var/data/friend-atlas.db`
     - `COOKIE_SECURE` = `true`
     - `TRUST_PROXY` = `true`
   - Disk: add a disk with mount path `/var/data` and size **1 GB** (it's usually under "Advanced").

3. When the deploy finishes, Render shows your site's address, something like `https://friend-atlas-xxxx.onrender.com`.

   **Open it right away and create your account.** The first account becomes the owner, and sign-ups then close.

### Step C (optional): Use your own address

If you own a domain (for example `yourname.com`, around $10–20 a year from Namecheap, Cloudflare, Squarespace Domains and others), you can give the app an address like **friends.yourname.com**:

1. In Render, open the service, go to **Settings → Custom Domains**, and add `friends.yourname.com`.
2. Render shows a DNS record to add, usually a **CNAME** pointing to your `onrender.com` address. Add that record in your domain provider's DNS settings.
3. Wait for Render to verify it. That's usually minutes, but it can take a few hours. Render then sets up HTTPS for the new address automatically.

### Updating later

When you get a new version of Friend Atlas:

1. Replace the files in your folder, keeping your `data` folder.
2. In GitHub Desktop, write a short summary, click **Commit to main**, then **Push origin**.

Render redeploys automatically. Your friends are on the disk, so they're kept.

### Back up your data

Click **Export** now and then and keep the file somewhere private. It contains everyone's addresses and phone numbers, so treat it like a password.

---

## Part 3: Add it to your existing website

Pick whichever of these suits you:

1. **A link (simplest, always works).** Add a menu item or button such as "Friends map" that points to your Friend Atlas address. Squarespace, Wix, WordPress and similar builders all let you add a link to your navigation.

2. **Its own address on your domain (recommended).** Set up `friends.yourname.com` as in Step C, then link to it from your main site. It looks like part of your site, and sign-in works normally.

3. **Show it inside one of your pages (an iframe).** This works only if your website and Friend Atlas share the same domain, for example your site at `www.yourname.com` and the app at `friends.yourname.com`. If they don't, browsers block the sign-in cookie inside the embedded frame.

   1. In Render, add the environment variable `ALLOW_EMBED_FROM` = `https://www.yourname.com`, using your site's exact address, and save. The service restarts.
   2. On your website, add an HTML or "embed code" block (in Squarespace it's a **Code** block; in WordPress a **Custom HTML** block) containing:

      ```html
      <iframe src="https://friends.yourname.com" title="Friend Atlas"
              style="width:100%; height:80vh; border:0; border-radius:12px"></iframe>
      ```

   Some site builders put embedded code inside an extra frame of their own on a different address. If the embedded map shows a blank box or keeps asking you to sign in, use a link instead.

---

## Live locations with OwnTracks

Apple's Find My can't be connected to other websites (see [find-my-investigation.md](find-my-investigation.md)). Instead, a friend who **agrees** to share can install the free **OwnTracks** app, which sends their phone's location to *your* Friend Atlas. Only your account can see it.

You need the site **online with HTTPS** first (Part 2). A phone can't reach `localhost`.

1. Open a friend's details and, under **Live location**, click **Set up live location…**.
2. Send your friend the setup link privately (text or email). **Copy as a message** gives you a ready-to-send note. The link contains a password for their phone only, so don't post it anywhere public.
3. Your friend installs **OwnTracks** ([App Store](https://apps.apple.com/app/owntracks/id692424691) · [Google Play](https://play.google.com/store/apps/details?id=org.owntracks.android)), opens the link on their phone, accepts the settings, and allows location access **Always**.
4. Within a few minutes, their status changes from "Waiting…" to **Live**. A pulsing dot appears on your map, with how long ago it updated and how accurate it is. The map refreshes every 30 seconds.

Privacy and control:

- Only the **latest** position is stored. There is no location history.
- Your friend can pause or stop sharing at any time in OwnTracks.
- You can click **Stop sharing**, which immediately cancels their phone's login, or **New setup link**, which replaces the old link.
- Deleting the friend also deletes their live location.
- Positions older than an hour are greyed out as "last seen".

Only set this up with the person's knowledge and permission. Tracking someone without consent is illegal in many places.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `node` or `npm`: "command not found" / "not recognized" | Node.js isn't installed, or the window was opened before installing. Install it and open a new window. |
| "running scripts is disabled on this system" (Windows) | You're in PowerShell. Use **Command Prompt** instead. |
| "Friend Atlas needs Node.js 22.13 or newer" or "bad option: --env-file-if-exists" | Your Node.js is too old. Install the current LTS from nodejs.org. |
| "address already in use" / "EADDRINUSE" | Something else is using port 3000. Add a line `PORT=3001` to a file named `.env` in the folder (copy `.env.example` to start), then use http://localhost:3001. |
| Addresses aren't found | Try including the ZIP code, or use **Place pin on map**. Address lookups need an internet connection. |
| On Render, friends disappear after a deploy | The disk is missing, or `DATABASE_PATH` doesn't point into it. Check that the disk is mounted at `/var/data` and `DATABASE_PATH` is `/var/data/friend-atlas.db`. |
| Live location setup warns about "localhost" or "not using HTTPS" | Open Friend Atlas at its public `https://` address (Part 2) and make the setup link from there. |
| A friend's live status stays at "Waiting…" | On their phone, OwnTracks needs location permission set to **Always**, and the settings from the link. Opening OwnTracks and using its "publish now" (send location) button sends a position right away. |

### Sources for the hosting prices

Recent write-ups about Render's prices (render.com itself couldn't be opened while writing this, so confirm on its pricing page):

- [Render: cloud hosting costs for small businesses](https://render.com/articles/how-much-does-cloud-application-hosting-cost-for-small-businesses)
- [devshot.co Render review](https://devshot.co/reviews/render-review)
- [actualdatabase.com: Render disk and bandwidth cost](https://actualdatabase.com/render-disk-and-bandwidth-cost/)
- [computesphere.com: Render pricing](https://computesphere.com/compare/render-pricing)
- [temps.sh: Render pricing 2026](https://temps.sh/blog/render-pricing-2026)
