# Barhop DC: notes for Claude

Read this before working on the repo. It is the handoff from the session that built the project. The README is for people; this file adds the decisions, constraints and history behind the code.

## What this is

A beta, tested with friends in Washington, DC: a map of bars where each pin shows a drink-category emoji and a price (🍺 $4).

- **Pin colors:** coral = happy hour on now, cream = a drink at its usual price, small grey dot = nothing to show (fainter when the bar is closed). Pins only show prices you can get at the chosen time: the founders asked (Dec 21, 2026) that happy hours never show unless they're on, so the old "happy hour later today" pin (dark with a coral outline) and list group were removed. Upcoming happy hours still appear on the bar page and in a usual-price card's "happy hour from 4 PM" note.
- **Map filters:** a compact "Happy hours only" switch (two-line label, so more drink chips fit) pinned at the start of the drink-type chip row; on, only bars in happy hour at the chosen time show, and a price slider ($2–$20, far right = any price) on its own row below. Drink types are multi-select: each chip toggles, "All drinks" clears them (`S.cats`, `[]` = all; picking all six resets to `[]`). Drink types, switch and slider persist in localStorage (`bh-cats`, which replaced the single-choice `bh-filter`; the old value is read once as a migration).
- **Vibe reports (Dec 2026):** testers at a bar share the crowd (1–10 slider), cover (price optional), line, music genre and a song, for 5 points plus 5 per extra detail (cover, line, music), up to 20 a report. Pins get a reaction-style badge: ❗ at a rounded average crowd of 8+, 💤 at 3 or less. Details are on the bar page. Hidden until `CONFIG.vibe.url`/`key` are set. See "Vibe reports" below and `docs/vibe-reports.md`.
- **New-user survey (Dec 2026):** on first open, four questions: drink types ranked, a favorite drink (free text, optional), the usual price range, and price/selection/vibe ranked. 20 points, once per phone. "Not now" defers it to the next DC day; a button at the bottom of the list stays until answered. See "Survey" below and `docs/survey.md`.
- **Bar details:** tapping a pin shows the bar: open status, the vibe right now, happy hour drinks with usual prices crossed out, usual prices (minus drinks whose happy hour is on now), the weekly schedule, opening hours, Directions (Apple Maps on iPhone) and a Reviews link (Google Maps search).

Testers install it on iPhone with Share › Add to Home Screen.

- App: https://bengerschwer.github.io/barhop-dc/ (team view with hidden bars: `?preview`)
- Data editor for the team: https://bengerschwer.github.io/barhop-dc/editor/
- Team guide with screenshots: `docs/adding-happy-hours.md`

The team enters prices and happy hours by hand, mostly in the editor. Bars don't have accounts yet.

## Product vision (from the founders)

The long-term goal is **dynamic pricing by bars**. A bar with a slow night drops prices in real time to draw customers in, and customers see nearby bars on a map with one category emoji and one price per pin. Details stay behind a tap (specific drink, bar name, reviews). Bars also schedule recurring happy hours that switch on and off automatically. Easy UX for both bar staff and customers is the top priority. The founders have more features planned beyond this.

An earlier interactive prototype covered the bar side: price steppers, one-tap "slow night" boosts with auto-expiry, a weekly happy hour calendar, and a customer/bar toggle for testing. It was a Claude artifact on the original account, not in this repo. Bar accounts with live pricing would need real auth and a database; nothing like that exists yet.

## How it works

- **No backend and no build dependencies.** A static site on GitHub Pages: plain ES modules, Leaflet 1.9.4 vendored in `app/vendor/leaflet/`. Node 18+ only for the scripts. Keep it dependency-free unless there's a strong reason. There are no npm dependencies at all: the price reader calls Gemini's REST API with `fetch` (Google's JS SDK isn't needed for one request type).
- **Data** is two CSV files, joined by `bar_id`. The column guide is in the README.
  - `data/bars.csv`: one row per bar, `lat`/`lng` required. `hours` is one cell, like `Mon-Thu 4pm-12am; Fri-Sat 11am-2am` (`parseHours` in `data.js`; am/pm required, days not listed are closed, blank = unknown). The editor edits it as rows of day chips and time selects (`x.hours`), or as plain text when a spreadsheet-typed cell can't be read.
  - `data/happy_hours.csv`: one row per drink deal. **Usual-price-only rows** (Dec 21, 2026): a row with `days`, `start`, `end` and `price` all blank is a drink with no happy hour (`isUsualOnly` in `data.js`). It loads into `bar.usual` instead of `bar.hh`, must have a plain `regular_price` (an error otherwise, even on hidden bars), and its note shows under the bar's usual prices. A row with only some of those four cells filled is an error as before. The editor shows these as cards switched to **Usual price only** (`_usual` while editing). `regular_price` is the drink's **usual price** (the UI says "usual price"; the column keeps its old name) and is **required**: a missing or non-plain one is an error in `buildModel`, so CI fails and the editor blocks publishing. The app still shows such a row. It's required because usual prices are what pins show outside happy hour; the product is no longer happy-hour-only. Exception (Dec 21, 2026, for the price reader's drafts): on a **hidden** bar a missing usual price is a warning flagged `draft: true` (`validate.mjs` counts these instead of listing them), and the editor's `blocksPublish()` lets a hidden bar publish without it while still tagging it "Needs info". Switching such a bar to Live blocks publishing again.
  - History: a separate `data/menu.csv` of "regular prices" existed briefly in Dec 2026 and was removed at the founders' request in favor of the required usual price. Drinks with no happy hour came back later the same month as usual-price-only rows in `happy_hours.csv` (above), so there is still one file and one card type with a switch.
- **`app/js/data.js` is the single source of truth for data rules**: CSV parsing and writing, and lenient parsing of days ("Mon-Fri", "Sun-Thu", "Daily"), times ("4pm", "16:00", "close" = 2 AM, overnight windows), prices ("$5", "$2 off", "50% off", "half price") and categories (`normCategory`, with aliases). The app, the editor and `scripts/validate.mjs` (CI) all import it, so a rule change applies everywhere at once. Rows with errors are skipped by the app; CI fails on errors.
- **Which price a pin shows** is `pick(bar, t, {cats, hhOnly, max})` in `data.js` (`cats` = list of drink types, `[]` = all; `catList` also accepts a single type or `'all'`):
  1. the cheapest happy hour on now;
  2. else, unless `hhOnly`, the cheapest usual price (offer state `usual`, cream pin);
  3. else null.

  A bar whose hours say it's closed gets null (`isOpen` is false; null when there are no hours, treated as open). Usual prices come from `usualPrices(bar, t)`: one per drink (category + name), from the happy hour rows and the usual-price-only rows, leaving out drinks whose happy hour is on at `t`. The usual price of an `any` happy hour row only counts under the "All drinks" filter, since it isn't the price of every drink.

  `effPrice` turns "$2 off" or "50% off" into a real price from the usual price. With a price limit, deals with no computable price (BOGO) are left out.
- **Times are DC time** (`CONFIG.timeZone` = America/New_York in `app/js/config.js`), whatever the phone's zone.
- **Deploy:** every push to `main` runs `.github/workflows/publish.yml`: validate → `scripts/build.mjs` (copies `app/` and `data/` into `_site/`, writes `data/version.json`, stamps the commit into `sw.js`) → Pages. Bad data never deploys; testers keep the last good version.
- **Live updates:** the app polls `data/version.json` on open, on return to foreground and every 60 s, and reloads the CSVs when the sha changes. The service worker (`app/sw.js`) is network-first with a cache fallback, and skips `/editor/`.
- **Editor** (`app/editor/index.html`, `app/js/editor.js`):
  - **Auth:** talks to the GitHub REST API from the browser using the user's own token, stored in localStorage.
  - **Publish:** one atomic commit through the Git Data API: ref → commit → tree with the CSVs → commit → PATCH ref with `force: false`.
  - **Old drafts** from the `menu.csv` days may still hold `menu` rows: the editor names them in a notice on each load until the draft is published or discarded, and never publishes them.
  - **Concurrent edits:** before committing it refetches HEAD and applies only this user's changed bars on top (`merge()`, tracked in `S.dirty`). It retries on 422, so teammates editing different bars don't overwrite each other.
  - **Drafts:** unpublished edits survive reloads (localStorage `bh-ed-draft`).
  - **Startup diagnostics:** an inline script in `index.html` shows a reason, or a checklist after 12 s, if the module fails to start. GitHub calls time out after 20 s with a readable error.
- **Vibe reports** and the survey are the only data testers write, so they live in a Supabase project (hosted Postgres, free plan), not the repo. `app/js/db.js` holds what both share: `dbOn()` (is `CONFIG.vibe` filled in; the key kept its name when the survey arrived), the device id and `rpc()`, plus `myPoints()`.
  - **Database** (`supabase/setup.sql`, rerunnable; called `vibe.sql` until the survey was added): table `vibe_reports` has RLS on with no policies and grants revoked from anon/authenticated, so the API can't touch it directly (the same goes for `surveys`). The app calls `security definer` functions over PostgREST (`POST /rest/v1/rpc/...`); for vibe reports:
    - `submit_vibe`: rate limits of 1 per bar per 20 min and 6 per hour per device. Computes the points (5 + 5 each for cover, line, music = genre or song) and stores them in the row's `points`. Returns `{ok, earned, points}` or `{ok:false, error:'too_soon'|'too_many'}`.
    - `vibe_now`: windows of crowd average 90 min, line 60 min, cover 3 h, genre 90 min, songs 60 min (last 3). Cover is the latest answer (`cover` true/false); when it's a cover with no price, `cover_cents` is the latest price given since the last "no cover".
    - `vibe_points`: the device's total, its reports' `points` plus its survey's. Reports from before Dec 21, 2026 were backfilled with the flat 10 they earned.

    Cover columns: `cover` (true/false/null) plus `cover_cents` (price, 0 for no cover, null if not given), tied by a check. Check constraints validate everything, including a genre allowlist and no links in songs. Grants are explicit because Supabase is moving to opt-in grants for new objects.
  - **Changing the schema:** the team runs `setup.sql` against a live database with reports, so every change must upgrade in place and stay rerunnable: `add column if not exists` plus a backfill, `drop constraint if exists` before `add constraint`, `drop function if exists` with the old argument list when a signature changes (an overload would make PostgREST calls ambiguous) or before recreating a function whose result columns change. It ends with `notify pgrst, 'reload schema'`. Test by loading the previous version from git, adding reports, then running the new file twice. Tell the team to re-run it; the deployed app has to keep working until they do.
  - **Client:** `rpc()` in `app/js/db.js` sends the publishable key in the `apikey` header only. A legacy `eyJ…` anon key also goes in `Authorization: Bearer`. Supabase docs say publishable keys must not go in Authorization. `POINTS`/`pointsFor` duplicate the SQL's points rule for the form's live total (the toast uses the database's `earned`). `sendVibe` sends `p_cover` only for a cover with no price, so every other report still works on a database that predates it.
  - **Identity:** a random 32-hex device id in localStorage (`bh-device`). There are no accounts, so points are per device; `bh-points` caches the total.
  - **At-the-bar check:** client-side, a fresh GPS fix (`maximumAge: 0`; a cached fix let a just-arrived tester fail) within `CONFIG.vibe.radiusM` (200 m) plus accuracy (capped at 100). Skipped in `?preview`.
  - **Display:** `liveVibe()` shows vibes only for "Now" and while the bar isn't closed. Badges use the rounded average (`crowdBadge`). Vibes are fetched with the 60 s refresh and on foreground; if the database is unreachable, the app quietly shows none.
  - **Known limits before public launch:** device ids can be faked, the location check is client-side, and songs aren't profanity-filtered. Real rewards need Supabase Auth or similar.
- **Survey** (`app/js/survey.js`, the `#surveyDlg` form, `checkSurvey()` and friends in `app.js`; team guide `docs/survey.md`):
  - **Table** `surveys`: one row per device (primary key), RLS on with no policies like `vibe_reports`. `drinks text[]` (category keys, favorite first, 1–6), `favorite_drink` (optional, 1–100 chars, no links), `price_range` (`under6`, `6-9`, `9-12`, `12-15`, `15plus`), `priorities text[]` (`price`, `selection`, `vibe`, most important first, 1–3) and `points` (20). Array contents are checked with `<@`; duplicates are rejected in the function.
  - **Functions:** `submit_survey(p_device, p_drinks, p_price_range, p_priorities, p_favorite_drink)` upserts; it earns 20 only the first time and returns `{ok, earned, points}`. `survey_done(p_device)` tells the app whether to ask.
  - **When it shows:** after start-up (1.2 s), only if `bh-survey` isn't `done`, and only if `survey_done` answers. So it stays hidden offline or on a database without the survey functions. It pops up unless "Not now" was tapped today (`bh-survey-later` = DC date), or iPhone Safari is still showing the Add to Home Screen tip: Safari and the Home Screen app have separate storage, so it waits for the installed app. `S.surveyDue` shows the footer button either way.
  - **Ranking UI:** tap order ranks (`.rank` chips with a numbered `.rk` badge, updated in place so focus stays). With two of three priorities ranked, the third is appended.
- **Locations:** coordinates are what place pins; the address is only a label. The editor sets them three ways:
  - "Use my current location" (GPS)
  - pasting coordinates: decimal, Apple Maps `38.9° N, 77.0° W`, or a full Google Maps link (prefers the `!3d…!4d…` place pin)
  - OpenStreetMap Nominatim search, one request per click, which reverse-fills address and neighborhood

  Degrees-minutes-seconds isn't supported yet.

- **Bar finder and price reader** (Dec 21, 2026; team guide `docs/finding-bars.md`, code in `scripts/bots/`): two `workflow_dispatch` workflows the team runs from the Actions tab.
  - **Bar finder** (`find-bars.yml`, `find-bars.mjs`): one Overpass query for `amenity=bar|pub|biergarten` (optionally restaurants with a website) inside `area["ISO3166-2"="US-DC"]`, plus `place=neighbourhood|suburb|quarter` nodes for the neighborhood column (nearest within 1.5 km) and for matching the area input by name. Blank area = sorted by distance from the centroid of existing bars. OSM `opening_hours` is converted by `osm-hours.mjs` only when it round-trips exactly through `parseHours`; otherwise blank. New bars are `hidden` with `last_checked` empty. Duplicates: `sameBar()` in `lib.mjs` (same significant name words within 400 m, or 60% of them within 100 m). Every OSM id ever added goes in `bot-log/found_bars.csv`, so bars the team deletes don't come back.
  - **Price reader** (`read-prices.yml`, `read-prices.mjs`, `site.mjs`, `drinks.mjs`): for hidden bars with a website, no drinks and no earlier read (except `unreachable`, `ai-busy` and the old `claude-error`, which retry), it reads the bar's own site politely (robots.txt for our UA token `BarhopDCBot` or `*`, 1.5 s per host, up to 6 HTML pages scored by link text and path, plus up to 4 PDF or image menus, 12 MB of files at most, off-site only for files such as Squarespace CDN PDFs). `SKIP_HOSTS` in `site.mjs` keeps it off Google Maps, Yelp, Boozy, social media and ordering sites, both as a bar's website and as links. Then one Gemini request per bar:
    - **Gemini, free tier only** (Dec 21, 2026, replacing the Claude reader at the founders' request: "nothing can bill me"). Model `gemini-3.5-flash-lite` (`PRICE_READER_MODEL`), key in the `GEMINI_API_KEY` secret from an AI Studio project with **no billing account** (Billing Tier column says "Set up billing"); that is what keeps it free, since the code can't tell a free key from a paid one. There is no fallback to any other API. A 402 `payment_required` stops the run with a message to make a key in a project without billing.
    - **Interactions API v1** (`POST /v1/interactions`), not `generateContent`: Google's docs call `generateContent` legacy and the Interactions API the default. Body: `model`, `system_instruction` (string), `input` (content blocks: `text`, `document` for PDFs, `image`, inline base64; the whole request must stay under 20 MB), `response_format: {type:'text', mime_type:'application/json', schema}`, `generation_config: {max_output_tokens, thinking_level?}` (`PRICE_READER_THINKING`; the model's default is `minimal`; temperature etc. are deprecated for Gemini 3+), `store: false`. No `tools`, so Gemini can't search or use Google Maps. The answer is the text of `steps[]` of type `model_output`; `status` `incomplete` means cut off. Usage is `usage.total_input_tokens` / `total_output_tokens` / `total_thought_tokens`.
    - **Limits:** free-tier limits are per project and only shown in AI Studio (aistudio.google.com/rate-limit), not in the docs. The reader waits `PRICE_READER_GAP_SECONDS` (6) between requests. Errors are `{error: {code, message}}` with snake_case codes: 429 `rate_limit_exceeded`/`too_many_requests` (per minute: retried 3 times after `Retry-After`, else 20/40/80 s), 429 `quota_exceeded` (daily: stop cleanly, exit 0; daily limits reset at midnight Pacific), "limit: 0" in the message (no free quota for this model: stop, exit 1), `authentication`, `permission_denied`, `model_not_found`, `failed_precondition`, 5xx (retried twice; two busy bars in a row stop the run), and blocked codes like `safety` (that bar only). google.rpc-style 429 details (QuotaFailure, RetryInfo) are still parsed in case they appear. A stopped bar isn't logged, so the next run picks it up; the run also stops itself after `PRICE_READER_MINUTES` (100) so it can save.
    - **What Gemini returns** (`SCHEMA` in `read-prices.mjs`): every drink separately (category as one of Beer, Cocktails, Wine, Seltzer, Shots & Spirits, Non-alcoholic; name; brand; usual price; happy hour windows with days, 24-hour times, price as written and conditions; source URL), opening hours and doubts. Never name, address or location: those stay from the bar finder or the team. The prompt says drinks only, single servings, copy prices as published, leave anything unpublished blank.
    - **Grouping in code** (`drinks.mjs`): categories map to the app's (`CATEGORIES`). More than `GROUP_OVER` (2) drinks of one category in the same window (days, start, end, conditions) become one `Select Beer`-style row with the lowest price (by `effPrice`, compared only), that drink's usual price, and every drink, brand and price in `notes`; one or two drinks get a row each. Drinks with only a usual price become usual-only rows, grouped the same way (`Select X (no happy hour)` if the name collides with a happy hour row, since `usualPrices` dedupes by name). Times need a colon or am/pm (a bare "4" is dropped); a usual price not above a fixed happy hour price is blanked on that row; every row is re-checked with `buildModel` and dropped (and listed) if unreadable. Nothing is computed: "half price" stays "half price".
    - Drafts are only written to bars that are still hidden with no drinks; for any other bar named in "Only these bars" it reports without writing. Reads are logged in `bot-log/price_reads.csv`.
  - **Saving:** each script writes a plan JSON; `commit.sh` resets to `origin/main`, runs `apply.mjs` (which re-checks everything against the latest data), commits as `github-actions[bot]` and pushes, retrying four times if a teammate's editor commit lands in between. Pushes made with `GITHUB_TOKEN` don't trigger `on: push` workflows, so `commit.sh` runs `gh workflow run publish.yml` (hence `actions: write`).
  - **Sources:** only OpenStreetMap and each bar's own website. Google Places and Yelp terms forbid storing their data; Boozy (a DMV happy hour app launched in 2026) also gets its data from restaurant websites, but we don't copy its listings. OSM data is ODbL: credited in the README and on the map; the public repo covers share-alike.
  - **Testing:** done against local mocks only: fake Overpass, fictional bar sites (with a fictional PDF menu, wine list PDF, PNG and JPEG menu boards), and a fake `/v1/interactions` that checks each request against the v1 reference (fields, content blocks, schema keywords, `store: false`, no tools, under 20 MB) and returns Google's error codes on demand. This container has no Gemini key and can't reach overpass-api.de, and the `gh` token here had expired, so no live workflow run was possible. The first real runs (start with a dry run) are the live test of the Overpass query and the Gemini call.
  - **Gemini docs** moved from ai.google.dev to aistudio.google.com/docs (ai.google.dev redirects). Plain-text pages: `https://aistudio.google.com/docs/<page>.md.txt`; the API reference is `https://aistudio.google.com/api-reference/interactions-api/create-interaction.md?api-version=v1`; `https://aistudio.google.com/docs/llms.txt` lists everything. Both hosts were added to this environment's allowed hosts.

## Decisions and gotchas

- **Map tiles: OpenStreetMap standard tiles**, darkened with a CSS filter on `.leaflet-tile` in `app/css/app.css`. The editor uses plain OSM. We switched from CARTO because since 2026 CARTO basemaps need an API key and otherwise stamp "API KEY REQUIRED" on every tile. OSM's tile policy suits a small beta only: a public launch needs a provider key (CARTO, MapTiler, Stadia or Mapbox).
- **GitHub tokens:** the repo owner can use a fine-grained token with Contents: Read and write. The editor links to a pre-filled form (`?name=…&expires_in=90&contents=write&target_name=<owner>`). Repository permissions only show after choosing "Only select repositories". **Collaborators can't use fine-grained tokens on another user's personal repo** (a documented GitHub limitation), so they use a classic token with only `public_repo`. If the repo moves to an organization, fine-grained tokens work for everyone.
- **The repo is public** (free Pages), so everything in `data/` is public. Never commit tokens. Keep personal details out of commits and docs.
- **Don't invent real-world data.** Never add made-up happy hours for real bars. Examples must be obviously fictional ("Example: …", status `hidden`).
- **Categories:** `beer`, `cocktail`, `wine`, `seltzer`, `spirit`, `na` (non-alcoholic) and `any`. Seltzer and non-alcoholic were added in Dec 2026.
  - **`any`** ("All drinks", a deal on everything) matches every drink filter except non-alcoholic.
  - **`na` under the "All drinks" filter:** non-alcoholic prices only headline a pin when the bar has nothing else, so a $3 soda never looks like the bar's drink price. When a tester picks drink types explicitly (including non-alcoholic), the cheapest matching drink wins.
- **Fixed clocks freeze Leaflet animations.** Playwright's `clock.setFixedTime` stops `Date` advancing, so Leaflet's pan animation (fitBounds) never finishes and pins look off-center in screenshots. Use `clock.setSystemTime` for map screenshots.
- **The service worker bypasses `page.route`.** After a reload, the app's service worker fetches the CSVs itself, so mocked data routes stop applying. Create test contexts with `serviceWorkers: 'block'` when mocking data.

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
  - vibe reports were tested against a local Postgres 16 with Supabase-like roles (`anon`, `authenticated`, `authenticator`, default privileges), with PostgREST 12 in front. `page.route` forwarded `https://<fake>.supabase.co/rest/v1/*` to it, adding `access-control-allow-origin`. supabase.com itself isn't reachable from the cloud container; its docs source on raw.githubusercontent.com is.

  Adding these as `scripts/test/` would be a good next step.
- **Guide screenshots** in `docs/images/` are iPhone-sized (deviceScaleFactor 2) and were taken against the mocked API with a fictional bar. Retake them if the editor UI changes noticeably.
- **The team pushes data through the editor all the time.** Fetch and rebase before pushing code. Code changes touch `app/`, and data commits touch only `data/`, so conflicts are rare.
- **Commit style:** short imperative subject, wrapped body explaining why.

## Status at handoff (Dec 2026)

- **Vibe reports and survey:** the team created the Supabase project and set `app/js/config.js` themselves on Dec 20. On Dec 21 the vibe points became per detail, the cover price optional, and the survey was added (and `vibe.sql` became `setup.sql`). All of that needs `supabase/setup.sql` run in their SQL Editor; whether they have isn't known here. Until then, reports earn the old flat 10, "there's a cover" with no price fails to send, and the survey stays hidden. supabase.co isn't on this container's network allowlist, so checking their project from here needs the host allowed.
- **Bar finder and price reader:** built Dec 21 and tested against mocks only (see "How it works"); the price reader moved from Claude to Gemini's free tier the same day. The team still needs to add the `GEMINI_API_KEY` repository secret (and delete `ANTHROPIC_API_KEY` if they had added it) and do the first runs; whether they have isn't known here.
- **Live:** 4 Georgetown bars entered by the team through the editor, all 13 happy hour rows with usual prices. The sample bars have been removed. No opening hours entered yet, so prices show at any time of day.
- **Open report:** once, the editor stuck on "Loading"; the cause couldn't be reproduced. The diagnostics above were added so the page now says what's wrong.
- **Ideas not built yet:**
  - degrees-minutes-seconds coordinates
  - food specials (currently they go in notes)
  - a "report a wrong price" path for testers
  - for the price reader: rendering JavaScript-only sites in a headless browser, and a scheduled re-read of live bars' websites that reports changes
  - automated tests in the repo
  - a tile provider key before public launch
  - bar accounts with live price changes and timed boosts (the core long-term feature)
