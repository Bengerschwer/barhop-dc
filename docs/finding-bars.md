# Finding bars and their happy hours automatically

Typing in hundreds of bars by hand is slow, so two GitHub buttons do the first draft:

1. **Find bars** adds DC bars from [OpenStreetMap](https://www.openstreetmap.org/), the free, open map that our map tiles already come from. Each bar gets its name, address, pin, neighborhood, website and, when OpenStreetMap has them, opening hours. Free.
2. **Read happy hours** opens each new bar's **own website** (web pages, PDF menus and menu pictures) and has Google's Gemini draft its drinks: happy hour prices and times, usual prices, and opening hours. It uses Gemini's **free tier** only, so it's free too.

Both add bars as **Hidden**, so testers see nothing new until someone on the team has checked a bar and switched it to **Live**. Websites go out of date and Gemini can misread a menu, so that check is what keeps the prices trustworthy.

```
Find bars ──► hidden bars (no prices) ──► Read happy hours ──► hidden bars with draft drinks
                                                                        │
                                     you check each one in the editor ◄─┘ ──► Live
```

## One-time setup: a free Gemini API key

The price reader needs a Gemini API key from Google AI Studio. Made the way below, the key can only use the free tier: Google can't charge for it, because the project it belongs to has no billing account.

1. Go to [Google AI Studio](https://aistudio.google.com) and sign in with a Google account.
2. Open **Dashboard › Projects** in the left panel. Pick a project whose **Billing Tier** column says **Set up billing**: that means it has no billing account, so it's on the free tier. New accounts get one automatically. **Don't click Set up billing**, on this project or later.
3. Open **API Keys**, click **Create API key**, choose that project, and copy the key.
4. In GitHub, open the repository's **Settings › Secrets and variables › Actions** and click **New repository secret**. Name: `GEMINI_API_KEY`. Secret: paste the key. Click **Add secret**.
5. If an `ANTHROPIC_API_KEY` secret is there from the earlier Claude version of the reader, delete it: nothing uses it anymore.

GitHub keeps the secret encrypted. Nobody, including you, can read it back, and it never appears in the code or in run logs. If it leaks or stops working, delete the key on AI Studio's **API Keys** page and repeat steps 3 and 4.

Two things to know about the free tier:

- **Google may use what the reader sends to improve its products** (on the paid tier it doesn't). The reader only sends public bar websites and menus, nothing about the team or testers.
- **It has daily and per-minute limits**, set by Google per project. See yours at [aistudio.google.com/rate-limit](https://aistudio.google.com/rate-limit). Each bar is one request. At the daily limit the reader stops and saves what it has; the next run carries on. The daily limit resets at midnight Pacific time.

The bar finder needs no setup.

## Find bars

1. In the repository on GitHub, open the **Actions** tab and pick **Find bars** in the list on the left.
2. Click **Run workflow** (on the right) and fill in:
   - **Neighborhood**: like `Dupont Circle`, `Adams Morgan` or `Navy Yard`, or a location like `38.9096,-77.0434` (copied from Google or Apple Maps). Leave it blank to add the bars closest to the ones you already have, growing out from there. If a name isn't found, the run lists names that work.
   - **How far from it, in km**: 1.5 covers a neighborhood. Ignored when the neighborhood is blank.
   - **Most new bars to add**: 25 is a good batch to check.
   - **Also add restaurants that list a website**: many happy hours are at restaurants, but there are a lot of them, so try it with a small area first.
   - **Dry run**: tick it to only see what it would add. Nothing is saved, so **Read happy hours** won't have these bars to read until you run it again with Dry run unticked.
3. Click the green **Run workflow**. After a minute, click the run to see the list of bars it added.

What it fills in: name, address, pin, the nearest OpenStreetMap neighborhood (check it, it's sometimes the next one over), website, and opening hours when OpenStreetMap's are simple enough to convert exactly (it leaves them blank rather than guess). Status is **Hidden** and **Prices last checked** is empty.

It skips bars that are already in your list (the same name nearby, like "Billy Hicks" next to "Billy Hicks Georgetown"), and bars an earlier run found, even if you deleted them since. To let a deleted bar come back, delete its line in `bot-log/found_bars.csv`.

## Read happy hours

1. **Actions › Read happy hours › Run workflow.**
2. Fill in:
   - **How many hidden bars to read**: 10 is a good batch to check; up to 100. If the free daily limit runs out first, the run stops early and the next run picks up the rest.
   - **Only these bars** (optional): bar ids from the first column of `data/bars.csv`, separated by commas, like `example-taproom, another-bar`. Use it to read a bar again, or to check a live bar's website against what you entered (for live bars and bars that already have drinks it only reports, never changes anything).
   - **Dry run**: shows the drafts without saving them. Gemini still reads the sites, so it uses some of the day's free requests.
3. Click **Run workflow**. It takes under a minute per bar: it waits a few seconds between Gemini requests to stay under the free per-minute limit. Open the run to see each bar's drafts; click a bar's name to expand it.

Which bars it reads: hidden bars that have a website and no drinks yet, oldest first. Each bar is read once. Bars whose website didn't answer, or that Gemini was too busy for, are tried again on the next run, and so are bars a run didn't reach because it hit the daily limit. Every read is listed in `bot-log/price_reads.csv`.

What each bar can come back as:

| Result | What it means | What to do |
|---|---|---|
| **N drink prices drafted** | Drinks saved to the bar, still hidden | Check them (below) |
| **no drink prices on the website** | The site was read but lists no drink prices | Ask the bar, or delete it |
| **the website blocks bots** | The site's robots.txt or firewall says no | Look at the site yourself |
| **the website needs JavaScript** | The page is blank without a browser | Look at the site yourself |
| **couldn't reach the website** | The site was down or slow | It's tried again next run |
| **the website address is broken** | The link from OpenStreetMap is dead | Fix the website in the editor, then use "Only these bars" |
| **no usable website** | No website, or only a Google Maps, Yelp, Boozy, Instagram or Facebook link, which the reader doesn't open | Add the bar's own website in the editor, or enter its drinks by hand |
| **Gemini was busy** | Google's servers were overloaded | It's tried again next run |
| **Gemini couldn't read it** | Gemini declined the site, or the menu was too long to answer in full | Enter its drinks by hand; the run says why |

### What it drafts

Gemini lists every drink it finds, one by one, with its type, name, brand, usual price and happy hour days, times and price. Then the reader's own code turns that list into rows the same way every time:

- **Drink types**: Beer, Cocktails, Wine, Seltzer, Shots & Spirits and Non-alcoholic, the app's six types. Drinks only: no food, and no bottles for the table, pitchers, buckets or bottomless deals.
- **More than two drinks of one type in the same happy hour** (same days and times) become one row named **Select Beer**, **Select Wine** and so on. It shows the lowest happy hour price with that same drink's usual price, and its **Note** lists every drink, brand and price, like `Miller Lite $5 (usually $6); Hazy IPA (Imaginary Ales) $5 (usually $8)`.
- **One or two drinks** get a row each.
- **Drinks with no happy hour** get a **usual price only** row (no days, times or happy hour price), grouped the same way. If that name is already taken by a happy hour row, it's called **Select Beer (no happy hour)**.
- **Nothing is guessed or worked out.** A price, time or day the site doesn't publish stays blank. A happy hour with no price or no times is left out; a usual price that isn't published stays empty. A happy hour price like "half price" or "$2 off" is kept as written.
- **Name, address and pin are never touched.** They come from OpenStreetMap or the team. Gemini can't search the web or look at maps: it only reads the pages the reader fetched.

### What gets saved

- Drinks go only to **hidden** bars that have **no drinks yet**. A bar someone already entered drinks for, or switched to Live, is never changed.
- **Usual prices** are filled in only when the website states them, for example on the regular drinks menu. Otherwise the card shows **Needs info** in the editor. Hidden bars can be saved without usual prices, but a bar can't go Live until every happy hour card has one.
- **Opening hours** are filled in only if the bar had none and the site states them.
- Drinks the app can't use (a day like "Funday", a price like "market price", a usual price lower than the happy hour price) are left out and listed under **Left out** in the run.

## Check the drafts before a bar goes live

This is the step that matters. In the editor, pick **Hidden** or **Needs info** in the menu above the bar list. For each bar:

1. **Open the bar's website** (the **Website** field) next to the editor. The run summary says which page or menu each drink came from (**From**).
2. **Compare every card**: days, start and end time, drink, price. For a **Select** row, check the drinks in its note too. Fix anything that's off; delete drinks that aren't there anymore. Cards marked **Usual price only** are drinks with no happy hour.
3. **Fill in missing usual prices.** Check the drinks menu, ask the bar, or look at a receipt next time you're there.
4. **Check the pin, address and neighborhood**, and the opening hours.
5. Read the run's **Check** note for the bar, if there is one (Gemini flags conflicting pages, seasonal drinks, all-drinks deals and menus that look old).
6. Set **Prices last checked** to today, switch the bar to **Live**, and **Publish to testers**.

Not a fit (closed for good, no drinks, a private club)? **Remove bar.** It won't be added again.

The team preview (`…/barhop-dc/?preview`) shows hidden bars and their drafts on the map, the way testers will see them.

## Cost

Both are free. The bar finder uses OpenStreetMap. The price reader uses Gemini's free tier only:

- The key comes from a project with no billing account, so Google has no way to charge it. If someone ever sets up billing on that project, Gemini starts answering with paid requests; make a new key in a project without billing instead (see the setup above).
- There is no paid fallback: no other AI service is set up, and the reader never retries a request that asks for payment. If Gemini asks for payment, the run stops and says so.
- The free tier's daily limit is the only cap on how much a run reads. Reading more bars just takes more days.

The model is `gemini-3.5-flash-lite`, set at the top of `scripts/bots/read-prices.mjs` (`PRICE_READER_MODEL`). Change it only to another model with a free tier; the [pricing page](https://aistudio.google.com/docs/pricing) lists which ones have one.

## Rules the bots follow

- **Only the bar's own website.** Not Google Maps, Yelp, Boozy, social media or ordering sites: the reader skips their links, and Gemini gets no web search or maps. Their terms don't allow copying their listings, and their information is often older than the bar's own.
- **Polite reading.** It follows each site's robots.txt, waits 1.5 seconds between requests, reads at most 6 pages and 4 menu files per bar, and says who it is (`BarhopDCBot`, with a link to this repository). It also waits between Gemini requests, to stay under the free per-minute limit.
- **OpenStreetMap credit.** Bar locations from OpenStreetMap are © OpenStreetMap contributors, under the [Open Database License](https://www.openstreetmap.org/copyright). The map in the app already shows the credit. The bar list has to stay open too, which it is: this repository is public.
- **A person checks every bar before testers see it.**

## When something goes wrong

The run turns red, or its summary says **stopped**. Click the run to read why:

- **Price reader: nothing to read**: the message says why. Usually there are no hidden bars to read yet, because **Find bars** hasn't been run with **Dry run** unticked.
- **Reached today's free Gemini limit**: not an error. What was read is saved, and the next run continues (the limit resets at midnight Pacific time).
- **Gemini's free per-minute limit kept being reached**: run it again later, or with fewer bars.
- **The Gemini API key was rejected**: the secret is missing a character or the key was deleted. Create a new key and replace the secret.
- **Gemini asked for payment**: the key's project has billing set up. Make a new key in a project with no billing and replace the secret.
- **This API key has no free quota (limit 0)**: the project can't use the free tier for this model, for example because Google wants the project verified. Try a key from the project AI Studio made for you.
- **Gemini was busy for two bars in a row**: Google's servers are overloaded. Try again later.
- **OpenStreetMap's Overpass service didn't answer**: it's a free, shared service that's sometimes overloaded. The bar finder already tries two servers three times over about two minutes before it gives up, so wait 10 to 15 minutes and run it again. The run's log lists each server's answer, like "answered 502" or "rate_limited".
- **Couldn't save: main kept changing**: lots of publishing at once. Run it again.

Bars a stopped run didn't reach are read on the next run.

## For developers

The code is in `scripts/bots/`:

```
find-bars.mjs     OpenStreetMap (Overpass API) → a plan of new hidden bars
osm-hours.mjs     OpenStreetMap opening_hours → our hours format, or blank if it can't be exact
read-prices.mjs   bar websites → Gemini (Interactions API, structured JSON output) → a plan of draft drinks
drinks.mjs        Gemini's drink list → happy_hours.csv rows: categories, "Select …" groups, usual-only rows
site.mjs          the polite website reader: robots.txt, skip list, page picking, HTML to text, PDFs and images
apply.mjs         applies a plan to data/ and bot-log/, re-checking against the latest data
commit.sh         apply, commit and push from the workflow, starting over if a teammate published meanwhile
lib.mjs           shared helpers (CSV in and out with the editor's column order, duplicate detection)
```

The workflows (`.github/workflows/find-bars.yml`, `read-prices.yml`) run a script that writes a plan, then `commit.sh` applies it to a fresh copy of `main` and pushes. A push made by a workflow doesn't start other workflows, so `commit.sh` starts **Publish app** itself.

To run them on your computer (Node 18 or later, nothing to install):

```bash
node scripts/bots/find-bars.mjs --area "Dupont Circle" --how-many 5 --plan plan.json
```

```bash
GEMINI_API_KEY=… node scripts/bots/read-prices.mjs --how-many 2 --plan plan.json
```

```bash
node scripts/bots/apply.mjs plan.json
```

Without `GEMINI_API_KEY`, the price reader only lists the pages it would send. Optional settings: `PRICE_READER_MODEL`, `PRICE_READER_THINKING` (`minimal`, the model's default, up to `high`), `PRICE_READER_GAP_SECONDS` (wait between Gemini requests, default 6) and `PRICE_READER_MINUTES` (stop and save after this long, default 100). `OVERPASS_URL`, `GEMINI_BASE_URL` and `CRAWL_GAP_MS` point the scripts at test servers.
