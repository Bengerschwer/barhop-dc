# Barhop DC (beta)

A live map of drink prices and happy hours in Washington, DC. Each pin shows a drink emoji and a price:

- **coral** pins are a happy hour on now
- **cream** pins are a drink at its usual price, outside happy hour
- a small **dot** means nothing to show right now (a fainter dot: the bar is closed)

Pins only show prices you can get at that moment. A happy hour that starts later shows on the bar's page, not the map; **Now › Plan ahead** shows the map at another day and time.

Bars with opening hours only show prices while they're open.

At the top of the map, testers pick one or more drink types (beer, cocktails, wine, seltzer, shots and spirits, non-alcoholic); tapping a type turns it on or off, and **All drinks** clears them. They can also switch on **Happy hours only** to see just the bars in happy hour right now (or at the time they picked), or slide the **price** down to see only drinks under, say, $8.

Testers at a bar can also **share the vibe**: how crowded it is (1–10), the cover, the line and the music, for points: 5 for the crowd and 5 more for each other detail, up to 20 a report. A **❗** on a pin means the bar is packed (8 or more); **💤** means it's quiet (3 or less). The details are on the bar's page. This needs a free Supabase database; see [docs/vibe-reports.md](docs/vibe-reports.md).

New testers get a **four-question survey** on first open: their favorite drink types (ranked), their favorite drink, what they like to pay and what matters most when picking a bar (price, selection or vibe). It's worth 20 points, can be put off until the next day, and the answers go to the same database. See [docs/survey.md](docs/survey.md).

Testers open one link and add the app to their iPhone Home Screen. When the team adds or changes a price, testers see it within a minute or two, with no app update.

- **The app** (for testers): `https://<your-github-name>.github.io/barhop-dc/`
- **Team preview** (also shows bars marked Hidden): `…/barhop-dc/?preview`
- **Data editor** (for the team): `…/barhop-dc/editor/`

## How it fits together

```
data/bars.csv            one row per bar: name, location, neighborhood, opening hours…
data/happy_hours.csv     one row per drink: bar, days, times, drink type, happy hour price, usual price
        │
        ▼  every push to main (or "Publish to testers" in the editor)
GitHub Actions: checks the data ──► builds the site ──► GitHub Pages
        │                                     │
        ▼  bad data stops here;               ▼
   testers keep the last good version    testers' phones check for new data
                                         when the app opens and every minute
```

The prices need no server or database: they live in two CSV files in this repository, so every change is saved in the history and can be undone. The one exception is what testers send from the app (vibe reports and survey answers), which is stored in a small Supabase database (`supabase/setup.sql`), because testers can't write to the repository.

## One-time setup

1. **Create the repository on GitHub.** Make it **Public**: GitHub Pages is free for public repositories. Everything in it is public, including the happy hour data; tokens are never stored in it.
2. **Push this folder to it** (see "Pushing for the first time" below).
3. **Turn on GitHub Pages:** in the repository go to **Settings › Pages**, and under **Build and deployment › Source** choose **GitHub Actions**.
4. **Start the first deploy:** go to the **Actions** tab, open **Publish app** and click **Run workflow** (or push any change). After about a minute the site is live at `https://<your-github-name>.github.io/barhop-dc/`.
5. **Remove the sample bars.** The repository ships with three "Example:" bars marked Hidden so you can see how everything works at `/?preview`. Remove them in the editor before you invite testers.

### Pushing for the first time

Create the empty repository on GitHub first (no README, no .gitignore), then from this folder:

```bash
git remote add origin https://github.com/<your-github-name>/barhop-dc.git
```

```bash
git push -u origin main
```

## Adding bars and prices

**Step-by-step guide with screenshots:** [docs/adding-happy-hours.md](docs/adding-happy-hours.md). It covers precise locations, opening hours, happy hour times, usual prices and full drink menus.

### With the editor (easiest, works on a phone)

1. Open `…/barhop-dc/editor/`.
2. The first time on each device, connect a GitHub token. The editor walks you through it. In short: open [this pre-filled token page](https://github.com/settings/personal-access-tokens/new?name=Barhop+editor&description=Lets+the+Barhop+data+editor+publish+happy+hours&expires_in=90&contents=write), which sets **Contents: Read and write** for you. Under **Repository access**, pick **Only select repositories** and choose this repository, then click **Generate token**. Teammates who are collaborators (not the owner) use a classic token with only the **public_repo** scope instead. The token stays in that browser only.
3. Click **+ Add bar** and search for the bar by name or address (or tap the map).
4. Under **Opening hours**, add when the bar is open.
5. Under **Happy hour deals and usual prices**, add one card per drink, with its happy hour price and its **usual price**. The usual price is required: it's what testers see the rest of the time the bar is open. New cards copy the days and times of the card above, so a "$4 drafts, $6 wine, $7 cocktails, 4–7 PM" happy hour takes three quick cards. A drink with no happy hour gets a **Usual price only** card (**+ Add a drink with no happy hour**).
6. Press **Publish to testers.** That makes one commit to `data/`. GitHub checks it and redeploys, and testers see it about a minute later.

Unpublished edits are saved on your device, so closing the tab doesn't lose them. If two people publish at the same time, each person's bars are merged in; nobody overwrites the other.

Use **Hidden** for a bar you're still checking. It shows at `/?preview` for the team but not for testers.

### Finding bars and drafting their happy hours automatically

Two buttons in the **Actions** tab do the first draft for many bars at once: **Find bars** adds DC bars from OpenStreetMap (name, address, pin, neighborhood, website, opening hours), and **Read happy hours** has Google's Gemini read each new bar's own website (pages, PDF menus and menu pictures) and draft its drinks: happy hour and usual prices, and opening hours. Everything they add is **Hidden** until someone checks it in the editor (the list has a **Hidden** / **Needs info** filter) and switches it to Live. Both are free: the price reader uses Gemini's free tier, with a key from a project that has no billing, saved as the `GEMINI_API_KEY` repository secret. Guide: [docs/finding-bars.md](docs/finding-bars.md).

### By editing the CSV files

You can also edit `data/bars.csv` and `data/happy_hours.csv` directly on GitHub (pencil icon), or in Google Sheets or Excel and upload them back. Download them as CSV and keep the header row.

**data/bars.csv**

| column | required | example | notes |
|---|---|---|---|
| id | yes | `copper-tap` | a-z, 0-9 and dashes; never change it once testers use it |
| name | yes | `The Copper Tap` | |
| lat, lng | yes | `38.9170`, `-77.0320` | in Google Maps, right-click the bar and click the coordinates to copy them |
| address | | `1500 14th St NW` | |
| neighborhood | | `Logan Circle` | |
| hours | | `Mon-Thu 4pm-12am; Fri-Sat 11am-2am` | opening hours, one cell. Separate groups of days with `;`. Days not listed are closed (`Sun closed` is fine too). Times need am/pm; closing after midnight carries over. Blank means unknown, so prices show at any time. |
| website | | `https://…` | website or Instagram |
| notes | | `Bar seating only` | shown to testers |
| status | | `live` or `hidden` | blank means live |
| last_checked | | `2026-12-13` | when someone last confirmed the prices; shown to testers |

**data/happy_hours.csv** (one row per drink: a happy hour deal, or a drink at its usual price only)

| column | required | examples |
|---|---|---|
| bar_id | yes | the bar's `id` |
| days | yes* | `Mon-Fri`, `Daily`, `Weekends`, `Tue-Thu`, `Mon, Wed, Fri`, `Fri-Sun` |
| start | yes* | `4pm`, `4:30pm`, `16:00` (a bare `4` means 4 PM) |
| end | yes* | `7pm`, `1am`, `close` (close counts as 2 AM; times past midnight carry over to the next day) |
| category | yes | see the categories below |
| drink | | `Coors Light`, `Mojito`, `Rail drinks`; leave blank for the whole category |
| price | yes* | `$5`, `$5.50`, `$2 off`, `50% off`, `half price`: the happy hour price |
| regular_price | yes | `$8`: the drink's **usual price**, a plain price. Shown crossed out during happy hour, and on the map the rest of the time the bar is open. |
| notes | | `Drafts only` |

\* For a drink with **no happy hour**, leave `days`, `start`, `end` and `price` all blank and fill in `regular_price`: the row is a usual price only, like `example-taproom,,,,beer,Bottled beer,,$7,Bottles and cans` (a fictional bar). A row with only some of them filled in is an error.

**Categories** (the `category` column)

| category | shows as | also accepted |
|---|---|---|
| `beer` | 🍺 Beer | drafts, pints, cans, cider |
| `cocktail` | 🍸 Cocktails | mixed drinks, margaritas, martinis |
| `wine` | 🍷 Wine | red, white, rosé, prosecco |
| `seltzer` | 🫧 Seltzer | hard seltzer, White Claw, High Noon, Truly |
| `spirit` | 🥃 Shots & spirits | shots, rails, well, whiskey, tequila |
| `na` | 🥤 Non-alcoholic | non-alcoholic, NA beer, mocktail, zero proof, soda |
| `any` | 🍻 All drinks | all, everything. Matches every drink filter except non-alcoholic. |

All times are DC time, whatever time zone a tester's phone is set to.

**What a pin shows.** For each bar the app picks one price, in this order:
1. The cheapest happy hour drink on now (coral pin).
2. Otherwise the cheapest usual price (cream pin), unless **Happy hours only** is on.
3. Otherwise nothing: a happy hour that hasn't started yet never shows on the map.

A bar that's closed, by its opening hours, shows nothing. The usual price on an **All drinks** happy hour row only counts under the All drinks filter.

Only drinks matching the chosen drink types and under the price slider count. Under **All drinks**, non-alcoholic prices only show when a bar has nothing else listed. Deals like `$2 off` or `half price` count as the price you'd pay, worked out from the usual price.

If a row has a mistake, the **Publish app** run fails with a red ❌ on the commit. The **Actions** tab names the file, line and problem, and testers keep the last good version until it's fixed. To check before pushing, run `npm run check`.

## Sharing with testers

Send this (fill in your link):

> I'm testing a happy hour map for DC and would love your feedback.
> 1. On your iPhone, open **https://YOUR-NAME.github.io/barhop-dc/** in Safari.
> 2. Tap the **Share** button (the square with an arrow), scroll down and tap **Add to Home Screen**, then **Add**.
> 3. Open **Barhop** from your Home Screen. Allow location to sort bars by distance.

It opens full-screen like a regular app and shows a tip about adding it to the Home Screen when opened in Safari. Android works too: Chrome offers **Install app** or **Add to Home screen** from its menu.

## How testers get updates

- The app checks `data/version.json` when it opens, whenever it comes back to the foreground, and every minute while it's open. When the data changes, it reloads and shows "Prices updated".
- App code updates (anything in `app/`) reach testers the next time they open the app.
- It works offline with the last data it downloaded. Map tiles need a connection.

## Running it on your computer

You need Node.js 18 or newer. Nothing to install: the app, the scripts and the price reader use no packages.

```bash
npm run dev
```

Then open http://localhost:8080 (team view: http://localhost:8080/?preview). Edits to the CSV files show up in the open app within a minute. Other commands: `npm run check` checks the data; `npm run build` builds the site into `_site/`.

## What's where

```
app/                   the website (copied to GitHub Pages as-is)
  index.html           tester app
  editor/index.html    data editor for the team
  js/data.js           CSV, day, time, price and category rules, and which price a pin shows; shared by app, editor and checks
  js/app.js            map, filters, list, bar details, "when are you going" picker
  js/editor.js         editor and publish-to-GitHub logic
  js/db.js             talks to the Supabase database
  js/vibe.js           vibe reports
  js/survey.js         the new-user survey
  js/config.js         city, time zone, map center, repository, Supabase database
  sw.js, manifest.webmanifest, icons/   Home Screen app and offline support
  vendor/leaflet/      map library (Leaflet 1.9.4, BSD-2-Clause)
data/                  bars and drink prices (edit these)
bot-log/               what the bar finder and price reader have done (so they don't repeat themselves)
supabase/setup.sql     the database for vibe reports and the survey: tables, rules and functions (run in Supabase)
scripts/               validate.mjs (data check), build.mjs, serve.mjs (local preview)
scripts/bots/          the bar finder (OpenStreetMap) and price reader (bar websites + Gemini free tier)
.github/workflows/     publish.yml (check + deploy on push), check.yml (check pull requests),
                       find-bars.yml and read-prices.yml (run by hand from the Actions tab)
```

## Limits to know about

- **Map tiles** come from OpenStreetMap's own tile servers, which need no key and are fine for a beta with friends. Their [usage policy](https://operations.osmfoundation.org/policies/tiles/) asks heavier apps to use their own provider, so a public launch needs a tile provider account (for example CARTO, MapTiler, Stadia or Mapbox, which all require an API key); change the URL in `app/js/app.js` and `app/js/editor.js`.
- **Address search** in the editor uses OpenStreetMap's free Nominatim service, which allows light use (one search per click is fine). It doesn't know every bar by name; the street address or a tap on the map always works.
- **Everything in the repository is public**, including `data/`. Keep notes factual.
- **Bars found automatically** come from OpenStreetMap (© OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright)), and their draft prices from each bar's own website as read by Gemini. Websites go stale and menus get misread, so a person checks every bar before it goes live. See [docs/finding-bars.md](docs/finding-bars.md).
- **Vibe reports** are tied to a phone, not a person, and the "at the bar" check runs in the app. That's fine for friends, but a public launch with real rewards needs accounts. See [docs/vibe-reports.md](docs/vibe-reports.md#limits-of-this-beta-version).
- **Bar-side pricing** (bars changing their own prices live, flash deals) isn't part of this beta. The data is entered by the team. The next step for that would be bar accounts and a real database.
