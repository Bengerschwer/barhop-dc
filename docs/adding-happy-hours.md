# How to add a DC bar, its prices and its happy hour menu

This guide shows how to get one bar into the app: its precise location, its opening hours, its happy hour days and times, and every drink with its name, happy hour price and usual price. It follows one example bar from start to finish. Screenshots are from an iPhone; the editor works the same on a computer.

**Links**
- Editor (to add bars): https://bengerschwer.github.io/barhop-dc/editor/
- Team preview (see everything, including Hidden bars): https://bengerschwer.github.io/barhop-dc/?preview
- Tester app: https://bengerschwer.github.io/barhop-dc/

**On this page:** [1. Collect](#1-collect-the-information-at-the-bar) · [2. Connect](#2-connect-the-editor-once-per-device) · [3. Add the bar and its location](#3-add-the-bar-and-its-precise-location) · [4. Drinks and prices](#4-add-the-drinks-one-card-per-drink) · [5. Publish](#5-publish-and-check) · [Editing later](#editing-a-bar-later) · [Drink types](#drink-types) · [Tricky menus](#how-to-enter-tricky-menus) · [Spreadsheet method](#another-way-a-spreadsheet-for-lots-of-bars-at-once)

---

## 1. Collect the information at the bar

Take a photo of the drinks menu and the happy hour menu or chalkboard. It's the easiest way to get every name and price right. Then note:

| What | Example | Tips |
|---|---|---|
| Bar name | The Lantern Room | As written on the sign. |
| Precise location | Standing at the front door | You'll set this in the editor (step 3). |
| Opening hours | Sun–Thu 4 PM–1 AM, Fri–Sat 4 PM–2 AM | From the door, the bar's website or its Google Maps listing. |
| Happy hour days and times | Mon–Fri, 4–7 PM; Sun–Thu, 10 PM–close | Some bars have two windows; note each one. |
| Each drink on the happy hour menu | Miller Lite $3, usually $6 | Name, happy hour price and **usual price** (the price on the regular menu). Both prices are required. |
| Rules | "Bar seating only", "Drafts only" | Optional. |
| Today's date | | The editor fills it in. |

**The example used in this guide** (a made-up bar):

> **The Lantern Room**, Logan Circle
>
> *Open Sun–Thu 4 PM–1 AM, Fri–Sat 4 PM–2 AM*
>
> *Happy hour, Mon–Fri, 4–7 PM* (usual price in brackets, from the regular menu)
> - Miller Lite: $3 ($6)
> - All drafts: $5 ($8)
> - House wine: $6 ($11)
> - Old Fashioned: $8 ($14)
> - Rail drinks: $5 ($9)
>
> *Late night, Sun–Thu, 10 PM to close*
> - Rail drinks: $4 ($9)

---

## 2. Connect the editor (once per device)

Open the editor link. The first time on each phone or computer, it asks for a GitHub token. This is what lets the editor save to the repository.

<img src="images/01-connect.png" width="320" alt="The editor's connect screen with a repository name and token field">

1. Open **[this pre-filled GitHub token page](https://github.com/settings/personal-access-tokens/new?name=Barhop+editor&description=Lets+the+Barhop+data+editor+publish+happy+hours&expires_in=90&contents=write&target_name=Bengerschwer)** and sign in. (The editor's connect screen has the same link.) The token name, a 90-day expiry and **Contents: Read and write** are already filled in. You'll repeat this when the token expires.
2. **Repository access:** choose **Only select repositories**, then pick **barhop-dc** in the **Select repositories** list.
3. Scroll to **Permissions** and check that **Contents** shows **Read and write**. GitHub adds **Metadata: Read-only** by itself. The repository permissions only appear once a repository access option other than public repositories is chosen, so do step 2 first.
4. Tap **Generate token**, copy it, paste it into the editor and tap **Connect**.

Leave the repository as `Bengerschwer/barhop-dc`. Never paste a token into the repository, a chat or a spreadsheet; it stays in your browser only.

**Teammates.** Each person uses their own GitHub account:
1. The repository owner adds them under the repository's **Settings › Collaborators**, and they accept the email invitation.
2. Fine-grained tokens only list repositories owned by your own account, so **barhop-dc won't appear for teammates**. Teammates make a **classic token** instead: go to https://github.com/settings/tokens/new, name it `Barhop editor`, tick only the **public_repo** box, click **Generate token** and paste it into the editor.

---

## 3. Add the bar and its precise location

You'll see the list of bars. Tap **+ Add bar**.

<img src="images/02-bar-list.png" width="320" alt="The bar list with an Add bar button">

1. **Bar name:** type it exactly as on the sign.
2. **Show to testers:** leave it on **Live** once you're confident in the details. Choose **Hidden** if you still need to check something. Hidden bars only appear in the team preview. Bars added by the bar finder and price reader start out Hidden; see [finding-bars.md](finding-bars.md) for how to check them.
3. **Location:** use whichever of these is easiest. Then zoom in on the map and check the pin is on the bar's front door. Drag the pin, or tap the map, to move it.

   - **Standing at the bar?** Tap **Use my current location**. Allow location when asked. The message tells you how accurate it is (usually 5–20 m in the city), so check the pin and drag it to the door if needed.
   - **Paste coordinates**, the most precise option from anywhere. Paste or type them in the Location box, then tap **Search**. Any of these formats works:
     - `38.9097, -77.0316` (Google Maps)
     - `38.90970° N, 77.03160° W` (Apple Maps)
     - a full Google Maps link from a computer's address bar

     To get coordinates for the front door:
     - **Google Maps on a computer:** right-click the door. The first line of the menu is the coordinates; click it to copy them.
     - **Google Maps on iPhone:** zoom all the way in, then touch and hold on the door. A "Dropped pin" appears with the coordinates at the top.
     - **Apple Maps on iPhone:** zoom all the way in, then touch and hold on the door. Swipe up on the "Dropped Pin" card to see the coordinates.
   - **Search an address** (or a bar's name). Pick the right result from the list. Bar names aren't always found; street addresses usually are.

   Pasting coordinates or using your location also fills in **Street address** and **Neighborhood**. Correct them if they're off.

<img src="images/03-location.png" width="320" alt="Location section with pasted coordinates, a pin on the map, and the address and neighborhood filled in">

*In the real editor you'll see the street map under the pin.*

4. **Website or Instagram:** optional. Testers get a button to open it.
5. **Prices last checked:** set to today automatically. Testers see "Prices checked Dec 13, 2026". Tap **Today** whenever you re-confirm a bar.
6. **Notes for testers:** optional. Use it for rules that cover the whole bar, like "Happy hour at the bar only".
7. **Opening hours:** tap **+ Add opening hours**. The first row starts with every day selected. Untap the days with different hours, then pick **Opens** and **Closes**. Tap **+ Add opening hours** again: the new row starts with the days you untapped, so you only pick its times. Closing after midnight, like 1 AM, counts as that same night. Days with no hours count as closed. The line under the rows shows what testers will see.

   For the example bar: Sun–Thu 4 PM to 1 AM, then Fri and Sat 4 PM to 2 AM.

<img src="images/03b-opening-hours.png" width="320" alt="Opening hours with two rows: Sunday to Thursday 4 PM to 1 AM, and Friday and Saturday 4 PM to 2 AM">

While the bar is closed, testers see no prices for it and its pin turns into a faint dot. The bar's page says "Closed · opens 4 PM" or "Open now · until 1 AM". Leave the hours empty if you don't know them yet: the bar's prices then show at any time.

---

## 4. Add the drinks: one card per drink

Each drink is its own card, under **Happy hour deals and usual prices**. A card has the drink's happy hour price and days, and its **usual price**. Testers see the happy hour price during happy hour, and the usual price the rest of the time the bar is open, so every bar has a price on the map all evening, not just from 4 to 7.

Tap **+ Add a happy hour deal** and fill it in:

<img src="images/05-first-deal.png" width="320" alt="A filled-in card: Miller Lite, $3, usually $6, Monday to Friday 4 to 7 PM, beer">

| Field | What to enter | Example |
|---|---|---|
| Days | Tap each day, or **Weekdays**, **Weekends** or **Every day** | Mon–Fri |
| Starts / Ends | Pick the times. **Ends** can be **Close** (counted as 2 AM) | 4 PM to 7 PM |
| Drink type | Sets the emoji and which filter the drink shows under. See [Drink types](#drink-types) | 🍺 Beer |
| Specific drink | The name on the menu. Leave it blank if the deal covers the whole type, like "all drafts" | Miller Lite |
| Happy hour price | `$3`, `$5.50`, `$2 off`, `50% off` or `half price` | $3 |
| Usual price | **Required.** The drink's price on the regular menu, as a plain price. Testers see it crossed out next to the deal during happy hour, and on the map the rest of the time | $6 |
| Note | Optional, for rules about this drink | Drafts only |

Then tap **+ Add a happy hour deal** for the next drink. **The new card copies the days and times of the card above**, so for the rest of the 4–7 PM menu you only change the drink type, name and prices:

| Card | Drink type | Specific drink | Happy hour price | Usual price | Note |
|---|---|---|---|---|---|
| 1 | Beer | Miller Lite | $3 | $6 | |
| 2 | Beer | Drafts | $5 | $8 | |
| 3 | Wine | House wine | $6 | $11 | |
| 4 | Cocktails | Old Fashioned | $8 | $14 | |
| 5 | Shots & spirits | Rail drinks | $5 | $9 | |

For the **late-night window**, tap **Copy** on the Rail drinks card. The copy keeps the drink and its usual price; change its days to Sun–Thu, its times to 10 PM to **Close**, and its happy hour price to $4:

<img src="images/06-late-night-deal.png" width="320" alt="A card for rail drinks, $4, usually $9, Sunday to Thursday, 10 PM to close">

The same drink can be on several cards (one per window); testers see its usual price once.

The top of every card shows how it will read in the app, for example "Miller Lite · $3 · usually $6, Mon–Fri, 4 PM – 7 PM". If something is missing or can't be read, red text under the card says what to fix, like "Enter the usual price, like $8", and the bar shows **Needs info** in the list.

Other buttons: **Copy** duplicates a card (handy for the same drink at another time), and **Remove** deletes one.

**Drinks with no happy hour.** Tap **+ Add a drink with no happy hour** for a drink that's only on the regular menu, like a cocktail that's never discounted. Its card is switched to **Usual price only**, so it has no days, times or happy hour price: just the drink type, the drink, its usual price and a note. Testers see it with the bar's usual prices. The switch at the top of every card (**Happy hour deal** / **Usual price only**) turns one kind into the other.

---

## 5. Publish and check

Your changes are saved on your device as you type, but testers don't see them until you publish. The cream bar at the bottom shows how many bars you've changed. Tap **Publish to testers**.

<img src="images/07-publish.png" width="320" alt="The publish bar at the bottom of the editor">

- The button is greyed out while any bar still **Needs info**. Fix the red items first.
- After publishing you'll see "Published. Testers see it in about a minute." GitHub checks the data and updates the app. **Watch the update** shows the progress; a green check means it's live.
- Open the **team preview** to check the bar. Here's the map on a Tuesday at 5:30 PM, with the example bar's $3 Miller Lite on the right:

<img src="images/08-map.png" width="320" alt="The app's map with coral happy hour pins, the Happy hours only switch, drink types and the price slider">

Testers can narrow the map at the top: **Happy hours only** shows just the bars in happy hour right now (or at the time picked under **Now**), the drink types show only those kinds of drink (tap several, like Beer and Wine, to see either; **All drinks** clears them), and the **price slider** hides anything above the price they pick.

Tapping the bar shows what's on now with the usual prices crossed out, then its weekly happy hours. After happy hour, at 9 PM, the same bar's pin shows its usual prices, and its page lists them under the late-night deal coming up at 10:

<img src="images/09-in-the-app.png" width="320" alt="The example bar in the app, showing happy hour on now until 7 PM with each drink, its price and the usual price crossed out">
<img src="images/10-usual-in-app.png" width="320" alt="The example bar at 9 PM: open until 1 AM, rail drinks $4 from 10 PM, and usual prices from Miller Lite $6">

You can add several bars and publish them all at once. If a teammate publishes at the same time, both sets of changes are kept.

---

## Editing a bar later

- **Change prices or times:** open the editor, tap the bar, edit the opening hours or cards, tap **Today** next to **Prices last checked**, then publish.
- **Hide a bar** (for example, while re-checking it): set **Show to testers** to **Hidden** and publish.
- **Remove a bar:** tap **Remove bar** at the top of the bar, then publish.
- **Changed your mind before publishing?** **Undo my changes** resets one bar; **Discard all changes** resets everything you haven't published.

## Drink types

| Drink type | Use it for |
|---|---|
| 🍺 Beer | Beer of any kind, drafts, cans, buckets, pitchers, hard cider |
| 🍸 Cocktails | Cocktails, mixed drinks, margaritas, martinis, crushes |
| 🍷 Wine | Glasses and bottles of wine, sparkling, sake |
| 🫧 Seltzer | Hard seltzers: White Claw, High Noon, Truly, house seltzers |
| 🥃 Shots & spirits | Shots, rail or well drinks, whiskey, tequila |
| 🥤 Non-alcoholic | NA beer, mocktails, zero-proof drinks, sodas |
| 🍻 All drinks | A deal on everything, like "$2 off all drinks". It shows under every drink type except Non-alcoholic |

Pick the most specific type. "High Noons $5" is a Seltzer deal, not All drinks.

## How to enter tricky menus

| On the menu | Enter it as |
|---|---|
| "$1 off all drafts" | Beer, drink blank, price `$1 off`, usual price of a typical draft, note `All drafts` |
| "Half-price bottles of wine" | Wine, drink `Bottles`, price `half price`, usual price of a typical bottle |
| "$5 everything" or "$2 off every drink" | All drinks, price `$5` or `$2 off`, usual price of a typical drink, like a draft beer. If the bar's menu is easy to split, cards per drink type (beer, wine, cocktails) are more useful to testers |
| "$6 house wine or well drinks" | Two cards: Wine `House wine` $6, and Shots & spirits `Well drinks` $6 |
| Different prices on different days | One card per price, each with its own days |
| "Happy hour 4–7 and 10–close" | Separate cards for each window |
| "Mondays all night" | Mon, starts when the bar opens, ends **Close** |
| A pitcher or bucket | Price per drink if you can work it out, for both prices, with the deal in the note: "Pitchers are $12 and hold 5" |
| A drink sold in two sizes | One card per size, with the size in the drink name: "Miller Lite pint" and "Miller Lite pitcher" |
| Food specials | Not shown in the app yet. Add them to the bar's **Notes for testers** |
| A brand you can't classify | Pick the closest type: hard cider under Beer, sake under Wine |
| A drink that's never on happy hour | **+ Add a drink with no happy hour**: a **Usual price only** card with its usual price |
| Many drinks of one type at one price, like "$5 select beers" | One card named `Select beers` with the price, and the beers in the note. The price reader writes these as **Select Beer** with each drink and price in the note |

---

## Another way: a spreadsheet, for lots of bars at once

If you've collected many bars, typing them into a spreadsheet can be faster. The data lives in two files: [`data/bars.csv`](../data/bars.csv) and [`data/happy_hours.csv`](../data/happy_hours.csv). The README has the [full column guide](../README.md#by-editing-the-csv-files).

Here's the example bar as spreadsheet rows.

**bars.csv** (one row per bar)

```csv
id,name,address,lat,lng,neighborhood,hours,website,notes,status,last_checked
the-lantern-room,The Lantern Room,P St NW,38.909700,-77.031600,Logan Circle,Sun-Thu 4pm-1am; Fri-Sat 4pm-2am,https://www.instagram.com/,Happy hour prices at the bar only.,live,2026-12-13
```

**happy_hours.csv** (one row per drink; `bar_id` matches the bar's `id`)

```csv
bar_id,days,start,end,category,drink,price,regular_price,notes
the-lantern-room,Mon-Fri,4pm,7pm,beer,Miller Lite,$3,$6,
the-lantern-room,Mon-Fri,4pm,7pm,beer,Drafts,$5,$8,
the-lantern-room,Mon-Fri,4pm,7pm,wine,House wine,$6,$11,
the-lantern-room,Mon-Fri,4pm,7pm,cocktail,Old Fashioned,$8,$14,
the-lantern-room,Mon-Fri,4pm,7pm,spirit,Rail drinks,$5,$9,
the-lantern-room,Sun-Thu,10pm,close,spirit,Rail drinks,$4,$9,Late night
the-lantern-room,,,,cocktail,Espresso martini,,$15,
```

`regular_price` is the drink's usual price and is required on every row. For a drink with no happy hour (the last row), leave `days`, `start`, `end` and `price` all blank. In the `hours` cell, separate groups of days with `;` and write times with am/pm. If a cell has commas in it, Google Sheets and Excel add the quotes for you.

Steps:
1. On GitHub, open each file in `data/` and click the download button (**Download raw file**). Open both in Google Sheets or Excel, or import them in Google Sheets with **File › Import › Upload**.
2. Add rows. Keep the header row and the column order. For the `id`, use lowercase letters, numbers and dashes, like `the-lantern-room`. Each bar needs a different id, and you shouldn't change an id once testers use it.
3. Export each sheet as **CSV** (Google Sheets: **File › Download › Comma-separated values**), and name the files exactly `bars.csv` and `happy_hours.csv`.
4. On GitHub, open the `data` folder and choose **Add file › Upload files**. Drag the files in and click **Commit changes**. This replaces the old ones.
5. Open the **Actions** tab. A green check means the bars are live. A red ❌ means a row has a problem: click into the run to see the file, line number and what to fix. Until it's fixed, testers keep the last version that worked.

Don't mix methods at the same moment: if someone uploads spreadsheets while another person has unpublished editor changes, publish those editor changes first.
