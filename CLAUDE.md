# Barhop DC: notes for Claude

Read this before working on the repo. It is the handoff from the session that built the project. The README is for people; this file adds the decisions, constraints and history behind the code.

## What this is

A beta, tested with friends in Washington, DC: a map of bars where each pin shows a drink-category emoji and a price (🍺 $4).

- **Pin colors:** coral = happy hour on now, cream = the bar's regular price, dark with a coral outline = happy hour later today, small grey dot = nothing to show (fainter when the bar is closed).
- **Map filters:** a "Happy hours only" switch pinned at the start of the drink-type chip row, and a price slider ($2–$20, far right = any price) on its own row below. The filter, switch and slider persist in localStorage.
- **Bar details:** tapping a pin shows the bar: happy hour drinks with usual prices crossed out, regular prices, the weekly schedule, Directions (Apple Maps on iPhone) and a Reviews link (Google Maps search).

Testers install it on iPhone with Share › Add to Home Screen.

- App: https://bengerschwer.github.io/barhop-dc/ (team view with hidden bars: `?preview`)
- Data editor for the team: https://bengerschwer.github.io/barhop-dc/editor/
- Team guide with screenshots: `docs/adding-happy-hours.md`

The team enters prices and happy hours by hand, mostly in the editor. Bars don't have accounts yet.

## Product vision (from the founders)

The long-term goal is **dynamic pricing by bars**. A bar with a slow night drops prices in real time to draw customers in, and customers see nearby bars on a map with one category emoji and one price per pin. Details stay behind a tap (specific drink, bar name, reviews). Bars also schedule recurring happy hours that switch on and off automatically. Easy UX for both bar staff and customers is the top priority. The founders have more features planned beyond this.

An earlier interactive prototype covered the bar side: price steppers, one-tap "slow night" boosts with auto-expiry, a weekly happy hour calendar, and a customer/bar toggle for testing. It was a Claude artifact on the original account, not in this repo. Bar accounts with live pricing would need real auth and a database; nothing like that exists yet.

## How it works

- **No backend and no build dependencies.** A static site on GitHub Pages: plain ES modules, Leaflet 1.9.4 vendored in `app/vendor/leaflet/`. Node 18+ only for the scripts. Keep it dependency-free unless there's a strong reason.
- **Data** is three CSV files, joined by `bar_id`. The column guide is in the README.
  - `data/bars.csv`: one row per bar, `lat`/`lng` required. `hours` is one cell, like `Mon-Thu 4pm-12am; Fri-Sat 11am-2am` (`parseHours` in `data.js`; am/pm required, days not listed are closed, blank = unknown). The editor edits it as rows of day chips and time selects (`x.hours`), or as plain text when a spreadsheet-typed cell can't be read.
  - `data/menu.csv`: regular prices, one row per drink, plain prices only. Added Dec 2026. The app, editor and validator treat a missing file as empty.
  - `data/happy_hours.csv`: one row per drink deal.
- **`app/js/data.js` is the single source of truth for data rules**: CSV parsing and writing, and lenient parsing of days ("Mon-Fri", "Sun-Thu", "Daily"), times ("4pm", "16:00", "close" = 2 AM, overnight windows), prices ("$5", "$2 off", "50% off", "half price") and categories (`normCategory`, with aliases). The app, the editor and `scripts/validate.mjs` (CI) all import it, so a rule change applies everywhere at once. Rows with errors are skipped by the app; CI fails on errors.
- **Which price a pin shows** is `pick(bar, t, {cat, hhOnly, max})` in `data.js`:
  1. the cheapest happy hour on now;
  2. else, unless `hhOnly`, the cheapest regular price;
  3. else the next happy hour later today.

  Steps 1 and 2 are skipped when the bar's hours say it's closed (`isOpen` is false; null when there are no hours). Regular prices come from `regulars(bar, t)`: `menu.csv` plus the usual price of every happy hour row that isn't on at `t`. That way the team's existing usual prices show outside happy hour without retyping them. The usual price of an `any` happy hour row only counts under the "All drinks" filter, since it isn't the price of every drink.

  `effPrice` turns "$2 off" or "50% off" into a real price when the usual price is known. With a price limit, deals with no computable price are left out. A happy hour row with an empty `regular_price` borrows the `menu.csv` price of the same drink name (case-insensitive), in `buildModel`.
- **Times are DC time** (`CONFIG.timeZone` = America/New_York in `app/js/config.js`), whatever the phone's zone.
- **Deploy:** every push to `main` runs `.github/workflows/publish.yml`: validate → `scripts/build.mjs` (copies `app/` and `data/` into `_site/`, writes `data/version.json`, stamps the commit into `sw.js`) → Pages. Bad data never deploys; testers keep the last good version.
- **Live updates:** the app polls `data/version.json` on open, on return to foreground and every 60 s, and reloads the CSVs when the sha changes. The service worker (`app/sw.js`) is network-first with a cache fallback, and skips `/editor/`.
- **Editor** (`app/editor/index.html`, `app/js/editor.js`):
  - **Auth:** talks to the GitHub REST API from the browser using the user's own token, stored in localStorage.
  - **Publish:** one atomic commit through the Git Data API: ref → commit → tree with the CSVs → commit → PATCH ref with `force: false`. `menu.csv` is only written when it changes, so it isn't created just for a header.
  - **Concurrent edits:** before committing it refetches HEAD and applies only this user's changed bars on top (`merge()`, tracked in `S.dirty`). It retries on 422, so teammates editing different bars don't overwrite each other.
  - **Drafts:** unpublished edits survive reloads (localStorage `bh-ed-draft`).
  - **Startup diagnostics:** an inline script in `index.html` shows a reason, or a checklist after 12 s, if the module fails to start. GitHub calls time out after 20 s with a readable error.
- **Locations:** coordinates are what place pins; the address is only a label. The editor sets them three ways:
  - "Use my current location" (GPS)
  - pasting coordinates: decimal, Apple Maps `38.9° N, 77.0° W`, or a full Google Maps link (prefers the `!3d…!4d…` place pin)
  - OpenStreetMap Nominatim search, one request per click, which reverse-fills address and neighborhood

  Degrees-minutes-seconds isn't supported yet.

## Decisions and gotchas

- **Map tiles: OpenStreetMap standard tiles**, darkened with a CSS filter on `.leaflet-tile` in `app/css/app.css`. The editor uses plain OSM. We switched from CARTO because since 2026 CARTO basemaps need an API key and otherwise stamp "API KEY REQUIRED" on every tile. OSM's tile policy suits a small beta only: a public launch needs a provider key (CARTO, MapTiler, Stadia or Mapbox).
- **GitHub tokens:** the repo owner can use a fine-grained token with Contents: Read and write. The editor links to a pre-filled form (`?name=…&expires_in=90&contents=write&target_name=<owner>`). Repository permissions only show after choosing "Only select repositories". **Collaborators can't use fine-grained tokens on another user's personal repo** (a documented GitHub limitation), so they use a classic token with only `public_repo`. If the repo moves to an organization, fine-grained tokens work for everyone.
- **The repo is public** (free Pages), so everything in `data/` is public. Never commit tokens. Keep personal details out of commits and docs.
- **Don't invent real-world data.** Never add made-up happy hours for real bars. Examples must be obviously fictional ("Example: …", status `hidden`).
- **Categories:** `beer`, `cocktail`, `wine`, `seltzer`, `spirit`, `na` (non-alcoholic) and `any`. Seltzer and non-alcoholic were added in Dec 2026.
  - **`any`** ("All drinks", a deal on everything) matches every drink filter except non-alcoholic.
  - **`na` under the "All drinks" filter:** non-alcoholic prices only headline a pin when the bar has nothing else, so a $3 soda never looks like the bar's drink price.
- **Fixed clocks freeze Leaflet animations.** Playwright's `clock.setFixedTime` stops `Date` advancing, so Leaflet's pan animation (fitBounds) never finishes and pins look off-center in screenshots. Use `clock.setSystemTime` for map screenshots.

## Working on it

```bash
npm run dev     # http://localhost:8080, serves app/ plus live data/ (dev version.json comes from file mtimes)
npm run check   # validate the CSVs, same as CI
npm run build   # build _site/ (gitignored)
```

- **Testing:** there are no automated tests in the repo yet. Changes were verified with Playwright (Chromium) scripts:
  - mock `api.github.com` (ref, contents, commits, trees, refs) with `page.route`, including a simulated concurrent teammate commit
  - mock Nominatim
  - abort tile requests
  - serve the built `_site/` at the real `https://bengerschwer.github.io/barhop-dc/` URL to exercise the service worker and repo auto-detection
  - fix the clock with `page.clock.setFixedTime`, e.g. a Friday 5:30 PM in DC

  Adding these as `scripts/test/` would be a good next step.
- **Guide screenshots** in `docs/images/` are iPhone-sized (deviceScaleFactor 2) and were taken against the mocked API with a fictional bar. Retake them if the editor UI changes noticeably.
- **The team pushes data through the editor all the time.** Fetch and rebase before pushing code. Code changes touch `app/`, and data commits touch only `data/`, so conflicts are rare.
- **Commit style:** short imperative subject, wrapped body explaining why.

## Status at handoff (Dec 2026)

- **Live:** 4 Georgetown bars entered by the team through the editor. The sample bars have been removed. No `menu.csv` prices or opening hours entered yet; outside happy hour the pins show the usual prices from the happy hour rows. Billy Hicks' "High Noons" deal is filed as `any` and would fit the new `seltzer` category; that's the team's call.
- **Open report:** once, the editor stuck on "Loading"; the cause couldn't be reproduced. The diagnostics above were added so the page now says what's wrong.
- **Ideas not built yet:**
  - degrees-minutes-seconds coordinates
  - food specials (currently they go in notes)
  - a "report a wrong price" path for testers
  - automated tests in the repo
  - a tile provider key before public launch
  - bar accounts with live price changes and timed boosts (the core long-term feature)
