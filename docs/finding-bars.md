# Finding bars and their happy hours automatically

Typing in hundreds of bars by hand is slow, so two GitHub buttons do the first draft:

1. **Find bars** adds DC bars from [OpenStreetMap](https://www.openstreetmap.org/), the free, open map that our map tiles already come from. Each bar gets its name, address, pin, neighborhood, website and, when OpenStreetMap has them, opening hours. Free.
2. **Read happy hours** opens each new bar's **own website** (happy hour page, drinks menu, PDF or picture menus) and has Claude draft its happy hour deals, the usual prices when the site lists them, and opening hours. It costs a few cents per bar.

Both add bars as **Hidden**, so testers see nothing new until someone on the team has checked a bar and switched it to **Live**. Websites go out of date and Claude can misread a menu, so that check is what keeps the prices trustworthy.

```
Find bars ──► hidden bars (no prices) ──► Read happy hours ──► hidden bars with draft deals
                                                                        │
                                     you check each one in the editor ◄─┘ ──► Live
```

## One-time setup: the Claude API key

The price reader needs an API key for Claude. It's separate from a claude.ai subscription and billed by use.

1. Go to the Claude Console at [platform.claude.com](https://platform.claude.com) and sign in or create an account.
2. Add credit under **Billing**. Start small: $10 covers dozens of bars (see [Cost](#cost)). If the Console offers a spend limit, set one too, so a mistake can't run up a bill.
3. Under **API keys**, click **Create key**, name it `barhop price reader`, and copy it. You only see it once.
4. In GitHub, open the repository's **Settings › Secrets and variables › Actions** and click **New repository secret**. Name: `ANTHROPIC_API_KEY`. Secret: paste the key. Click **Add secret**.

GitHub keeps the secret encrypted. Nobody, including you, can read it back, and it never appears in the code or in run logs. If it leaks or stops working, delete the key in the Console and repeat steps 3 and 4.

The bar finder needs no setup.

## Find bars

1. In the repository on GitHub, open the **Actions** tab and pick **Find bars** in the list on the left.
2. Click **Run workflow** (on the right) and fill in:
   - **Neighborhood**: like `Dupont Circle`, `Adams Morgan` or `Navy Yard`, or a location like `38.9096,-77.0434` (copied from Google or Apple Maps). Leave it blank to add the bars closest to the ones you already have, growing out from there. If a name isn't found, the run lists names that work.
   - **How far from it, in km**: 1.5 covers a neighborhood. Ignored when the neighborhood is blank.
   - **Most new bars to add**: 25 is a good batch to check.
   - **Also add restaurants that list a website**: many happy hours are at restaurants, but there are a lot of them, so try it with a small area first.
   - **Dry run**: tick it to only see what it would add.
3. Click the green **Run workflow**. After a minute, click the run to see the list of bars it added.

What it fills in: name, address, pin, the nearest OpenStreetMap neighborhood (check it, it's sometimes the next one over), website, and opening hours when OpenStreetMap's are simple enough to convert exactly (it leaves them blank rather than guess). Status is **Hidden** and **Prices last checked** is empty.

It skips bars that are already in your list (the same name nearby, like "Billy Hicks" next to "Billy Hicks Georgetown"), and bars an earlier run found, even if you deleted them since. To let a deleted bar come back, delete its line in `bot-log/found_bars.csv`.

## Read happy hours

1. **Actions › Read happy hours › Run workflow.**
2. Fill in:
   - **How many hidden bars to read**: 10 is a good batch. Each bar costs a few cents.
   - **Only these bars** (optional): bar ids from the first column of `data/bars.csv`, separated by commas, like `example-taproom, another-bar`. Use it to read a bar again, or to check a live bar's website against what you entered (for live bars and bars that already have deals it only reports, never changes anything).
   - **Dry run**: shows the drafts without saving them. Claude still runs, so it still costs.
3. Click **Run workflow**. It takes about a minute per bar. Open the run to see each bar's drafts; click a bar's name to expand it.

Which bars it reads: hidden bars that have a website and no deals yet, oldest first. Each bar is read once. Bars whose website didn't answer are tried again on the next run. Every read is listed in `bot-log/price_reads.csv`.

What each bar can come back as:

| Result | What it means | What to do |
|---|---|---|
| **N deals drafted** | Deals saved to the bar, still hidden | Check them (below) |
| **no happy hour on the website** | The site was read but lists no drink deals | Ask the bar, or delete it |
| **the website blocks bots** | The site's robots.txt or firewall says no | Look at the site yourself |
| **the website needs JavaScript** | The page is blank without a browser | Look at the site yourself |
| **couldn't reach the website** | The site was down or slow | It's tried again next run |
| **the website address is broken** | The link from OpenStreetMap is dead | Fix the website in the editor, then use "Only these bars" |
| **no usable website** | No website, or only Instagram or Facebook (they need a login) | Enter its deals by hand |

### What gets saved

- Deals go only to **hidden** bars that have **no deals yet**. A bar someone already entered deals for, or switched to Live, is never changed.
- **Usual prices** are filled in only when the website states them, for example on the regular drinks menu. Otherwise the card shows **Needs info** in the editor. Hidden bars can be saved without usual prices, but a bar can't go Live until every card has one.
- **Opening hours** are filled in only if the bar had none.
- Rows Claude returned that the app can't read (a day like "Funday", a usual price lower than the happy hour price) are left out and listed under **Left out** in the run.

## Check the drafts before a bar goes live

This is the step that matters. In the editor, pick **Hidden** or **Needs info** in the menu above the bar list. For each bar:

1. **Open the bar's website** (the **Website** field) next to the editor. The run summary says which page each deal came from (**From**).
2. **Compare every happy hour card**: days, start and end time, drink, price. Fix anything that's off; delete deals that aren't there anymore.
3. **Fill in missing usual prices.** Check the drinks menu, ask the bar, or look at a receipt next time you're there.
4. **Check the pin, address and neighborhood**, and the opening hours.
5. Read the run's **Check** note for the bar, if there is one (Claude flags conflicting pages, seasonal deals and menus that look old).
6. Set **Prices last checked** to today, switch the bar to **Live**, and **Publish to testers**.

Not a fit (closed for good, no drinks, a private club)? **Remove bar.** It won't be added again.

The team preview (`…/barhop-dc/?preview`) shows hidden bars and their drafts on the map, the way testers will see them.

## Cost

The bar finder is free. The price reader sends each bar's pages to Claude once, about **5 to 30 cents per bar**, depending on how much text and how many PDF menus the site has. That's an estimate; each run's summary shows what every bar actually cost and the total. 100 bars is roughly $5 to $30.

To spend less, read bars in small batches and delete bars you don't want before reading them. The model and how hard it thinks are set at the top of `scripts/bots/read-prices.mjs` (`PRICE_READER_MODEL`, `PRICE_READER_EFFORT`).

## Rules the bots follow

- **Only the bar's own website.** Not Google Maps, Yelp, Boozy or other apps: their terms don't allow copying their listings, and their information is often older than the bar's own.
- **Polite reading.** It follows each site's robots.txt, waits 1.5 seconds between requests, reads at most 6 pages and 4 menu files per bar, and says who it is (`BarhopDCBot`, with a link to this repository).
- **OpenStreetMap credit.** Bar locations from OpenStreetMap are © OpenStreetMap contributors, under the [Open Database License](https://www.openstreetmap.org/copyright). The map in the app already shows the credit. The bar list has to stay open too, which it is: this repository is public.
- **A person checks every bar before testers see it.**

## When something goes wrong

The run turns red, or its summary says **stopped**. Click the run to read why:

- **The Anthropic API key was rejected**: the secret is missing a character or the key was deleted. Create a new key and replace the secret.
- **The Claude API failed twice in a row**: usually no credit left. Check **Billing** in the Console.
- **Claude is rate limiting this API key**: wait a while, or read fewer bars per run.
- **OpenStreetMap's Overpass service didn't answer**: it's a free service that's sometimes busy. Try again in a few minutes.
- **Couldn't save: main kept changing**: lots of publishing at once. Run it again.

Bars a stopped run didn't reach are read on the next run.

## For developers

The code is in `scripts/bots/`:

```
find-bars.mjs     OpenStreetMap (Overpass API) → a plan of new hidden bars
osm-hours.mjs     OpenStreetMap opening_hours → our hours format, or blank if it can't be exact
read-prices.mjs   bar websites → Claude (structured JSON output) → a plan of draft deals
site.mjs          the polite website reader: robots.txt, page picking, HTML to text, PDFs and images
apply.mjs         applies a plan to data/ and bot-log/, re-checking against the latest data
commit.sh         apply, commit and push from the workflow, starting over if a teammate published meanwhile
lib.mjs           shared helpers (CSV in and out with the editor's column order, duplicate detection)
```

The workflows (`.github/workflows/find-bars.yml`, `read-prices.yml`) run a script that writes a plan, then `commit.sh` applies it to a fresh copy of `main` and pushes. A push made by a workflow doesn't start other workflows, so `commit.sh` starts **Publish app** itself.

To run them on your computer (the price reader needs `npm install` once, for the Anthropic SDK):

```bash
node scripts/bots/find-bars.mjs --area "Dupont Circle" --how-many 5 --plan plan.json
```

```bash
ANTHROPIC_API_KEY=… node scripts/bots/read-prices.mjs --how-many 2 --plan plan.json
```

```bash
node scripts/bots/apply.mjs plan.json
```

Without `ANTHROPIC_API_KEY`, the price reader only lists the pages it would send. `OVERPASS_URL`, `ANTHROPIC_BASE_URL` and `CRAWL_GAP_MS` point the scripts at test servers.
