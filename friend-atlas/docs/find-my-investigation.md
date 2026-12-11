# Can Friend Atlas show friends' live locations from Apple Find My?

*Researched December 2026.*

> **Update:** Option A below (OwnTracks) is now built into Friend Atlas. See "Live locations" in the [README](../README.md#live-locations-owntracks) and the setup steps in [GETTING-STARTED.md](GETTING-STARTED.md#live-locations-with-owntracks). It's built as described here: per-friend device logins that can be revoked, latest position only, visible only to your account, and HTTPS required.

## Short answer

**Not in a supported way, and the unsupported ways aren't worth it.** Apple offers no API, for websites or for iPhone apps, that reads the locations of people who share their location with you in Find My. Friend locations exist only inside Apple's own Find My app.

The goal itself (a friend's live location, visible only to you, tied to your account) **is achievable** if the friend opts in with an app that reports to *your* server instead of Apple's. The most practical option is the free, open-source **OwnTracks** app, which would take about **1–2 days** to add to Friend Atlas.

| Approach | Works? | Effort | Reliability | Main risks |
|---|---|---|---|---|
| Official Find My integration | **No.** No API exists. | n/a | n/a | n/a |
| Reverse-engineered iCloud access (pyicloud, etc.) | Sometimes, until Apple changes something | Days, then constant fixing | Poor | Your Apple ID password and 2FA session stored on a web server; breaks Apple's terms; account lockouts |
| **OwnTracks app → your server** (recommended) | Yes | ~1–2 days | Good | Friend has to install and configure an app |
| iOS Shortcuts automation → your server | Partly | ~1 day | Fair: runs only at trigger times, and may ask for confirmation | Gaps between updates; setup on each friend's phone |
| Your own iPhone companion app | Yes | 4–8+ weeks, plus upkeep | Good | $99/yr Apple Developer Program, App Review privacy rules |
| Web page using browser location | Only while the page is open | ~1 day | Poor | iOS doesn't give web pages background location |

## 1. Official Find My integration: not possible

- **No public API.** Apple's developer documentation has no interface for reading Find My people-sharing data. Community reports agree that Apple exposes no Find My information through any public API.
- **iCloud.com doesn't show friends.** Apple's iCloud guide says Find Devices on iCloud.com is for *your own devices* and Family Sharing members' devices. It also says you can't add a friend's device to it. People's shared locations are only in the Find My app on iPhone, iPad, Mac and Apple Watch.
- **The Find My "network" program is for hardware makers.** Apple's MFi Find My network program lets accessory makers build trackable items like AirTag alternatives. It gives no access to people's locations.
- **No iOS API either.** Core Location tells an app where *its own* device is. Nothing lets an app read another person's Find My location.

## 2. Unofficial workarounds: fragile and risky

These exist, but none fit a website you'd rely on:

- **Private iCloud web endpoints** (for example the `pyicloud` Python library). This requires keeping your Apple ID password and an active 2FA session on your server, so anyone who breaks into the server gets your Apple account. The "Find My Friends" part has been unreliable for years (other projects built on it, such as iCloud3, have open issues about it breaking). It also goes against Apple's terms and can get the account locked.
- **Reading the Find My cache on a Mac.** Tools like `findmy-api` read a local cache file. That only works on macOS 14.3.1 or earlier, because Apple has since locked the cache down. It would also need a Mac running permanently.
- **FindMy.py / OpenHaystack.** These decrypt Find My network reports for *accessories you hold the keys to* (AirTags, DIY trackers). They can't locate a friend's iPhone.

Each of these can stop working without warning, so I don't recommend building on them.

## 3. What would work: the friend opts in and reports to your server

### Option A (recommended): OwnTracks

[OwnTracks](https://owntracks.org/) is a free, open-source location-sharing app for iPhone and Android. Its **HTTP mode** sends the phone's location to a web address you choose whenever it moves significantly. This is what was proposed, and it is now built:

1. **"Invite to share live location"** on a friend's detail page. It creates a private endpoint and credentials just for that friend, which you send them.
2. The friend installs OwnTracks, switches it to HTTP mode, and enters those settings. They can pause or stop sharing at any time, and the app shows them that they're sharing.
3. A **server endpoint** that checks the credentials, validates the OwnTracks location message (latitude, longitude, timestamp, accuracy), and stores the **latest position** for that friend under *your* account.
4. **On the map,** a "live" dot next to the friend's home pin with "updated 5 min ago" and accuracy. You can revoke the invite at any time.

It fits the existing design: all data is already scoped to the signed-in account, so live locations are visible only to you. Rough effort is 1–2 days, including tests.

### Option B: iOS Shortcuts automation

The friend creates a personal automation in the Shortcuts app (for example "every hour" or "when I arrive at or leave a place") that runs *Get Current Location* and then *Get Contents of URL* to post it to your endpoint. There's no app to install. However, updates only arrive when the trigger fires, and some triggers still ask the friend to confirm each run, so it's less "live". The server side is the same as Option A.

### Option C: your own iPhone app

A purpose-built companion app using Core Location's background location updates. This gives the most control and the best experience, but it means joining the Apple Developer Program ($99/year) and either passing App Review or distributing through TestFlight. App Review's privacy rules (5.1.1 data collection and consent, 5.1.5 location services) require a clear purpose and real consent for background location. Expect weeks to months of work, plus updates for each new iOS version.

## 4. Privacy, consent and the law

Live location is the most sensitive data this app would hold. Any version should:

- **Require the friend's own action on their own phone** to start sharing, and let them stop at any time. Tracking someone's location without their knowledge is illegal in many places, and that is exactly what "stalkerware" laws target. The OwnTracks design makes covert use impractical, which is a feature.
- **Keep only the latest position,** or a short history that expires, rather than a permanent trail.
- **Show freshness** ("last seen 3 hours ago") so a stale location isn't mistaken for a current one.
- **Run over HTTPS only,** with per-friend credentials that can be revoked.

## Recommendation

Skip Find My. If live location matters to you, add **OwnTracks support (Option A)**: it's the only route that is reliable, free, consent-based, and quick to build. Options B and C are reasonable later if friends won't install OwnTracks, or if you want a polished app of your own.

## Sources

- Apple, iCloud User Guide, "Find Devices on iCloud.com": https://support.apple.com/guide/icloud/mmfc0f2442
- Apple Developer Forums, Find My network (MFi) program: https://developer.apple.com/forums/thread/679330
- findmy-api (macOS cache approach and its limits): https://github.com/zyx1121/findmy-api
- FindMy.py discussion (accessory reports): https://news.ycombinator.com/item?id=42479233
- iCloud3 issue tracker (Find-my-Friends method breaking): https://www.github.com/gcobb321/icloud3/issues
- OwnTracks HTTP mode: https://owntracks.org/booklet/tech/http/
- OwnTracks on the App Store: https://apps.apple.com/us/app/owntracks/id692424691
- OwnTracks Recorder (reference server): https://www.github.com/owntracks/recorder
- Apple, App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple, Shortcuts personal automations: https://support.apple.com/guide/shortcuts/apd602971e63/ios
- Example Shortcuts → webhook location automation (n8n): https://n8n.io/workflows/5285
