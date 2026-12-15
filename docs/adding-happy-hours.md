# How to add a DC bar, its prices and its happy hour menu

This guide shows how to get one bar into the app: its precise location, its opening hours, its regular drink prices, its happy hour days and times, and every happy hour drink with its name and price. It follows one example bar from start to finish. Screenshots are from an iPhone; the editor works the same on a computer.

**Links**
- Editor (to add bars): https://bengerschwer.github.io/barhop-dc/editor/
- Team preview (see everything, including Hidden bars): https://bengerschwer.github.io/barhop-dc/?preview
- Tester app: https://bengerschwer.github.io/barhop-dc/

**On this page:** [1. Collect](#1-collect-the-information-at-the-bar) · [2. Connect](#2-connect-the-editor-once-per-device) · [3. Add the bar and its location](#3-add-the-bar-and-its-precise-location) · [4. Regular prices](#4-add-regular-prices) · [5. Happy hour menu](#5-add-the-happy-hour-menu-one-card-per-drink) · [6. Publish](#6-publish-and-check) · [Editing later](#editing-a-bar-later) · [Drink types](#drink-types) · [Tricky menus](#how-to-enter-tricky-menus) · [Spreadsheet method](#another-way-a-spreadsheet-for-lots-of-bars-at-once)

---

## 1. Collect the information at the bar

Take a photo of the drinks menu and the happy hour menu or chalkboard. It's the easiest way to get every name and price right. Then note:

| What | Example | Tips |
|---|---|---|
| Bar name | The Lantern Room | As written on the sign. |
| Precise location | Standing at the front door | You'll set this in the editor (step 3). |
| Opening hours | Sun–Thu 4 PM–1 AM, Fri–Sat 4 PM–2 AM | From the door, the bar's website or its Google Maps listing. |
| Regular prices | Miller Lite $6, house wine $11 | A few typical drinks from the regular menu: a draft beer, a glass of wine, a cocktail, plus seltzer or non-alcoholic drinks if they have them. |
| Happy hour days and times | Mon–Fri, 4–7 PM; Sun–Thu, 10 PM–close | Some bars have two windows; note each one. |
| Each drink on the happy hour menu | Miller Lite $3 | Name and happy hour price. |
| Rules | "Bar seating only", "Drafts only" | Optional. |
| Today's date | | The editor fills it in. |

**The example used in this guide** (a made-up bar):

> **The Lantern Room**, Logan Circle
>
> *Open Sun–Thu 4 PM–1 AM, Fri–Sat 4 PM–2 AM*
>
> *Regular menu*
> - Miller Lite: $6
> - Drafts: $8
> - House wine: $11
> - Old Fashioned: $14
> - High Noon (seltzer): $8
> - Rail drinks: $9
> - Athletic Lite (non-alcoholic, can): $6
>
> *Happy hour, Mon–Fri, 4–7 PM*
> - Miller Lite: $3
> - All drafts: $5
> - House wine: $6
> - Old Fashioned: $8
> - Rail drinks: $5
>
> *Late night, Sun–Thu, 10 PM to close*
> - $2 off every drink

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
2. **Show to testers:** leave it on **Live** once you're confident in the details. Choose **Hidden** if you still need to check something. Hidden bars only appear in the team preview.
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

## 4. Add regular prices

Regular prices are what drinks cost outside happy hour. Testers see them on the map while the bar is open and no happy hour is on, so every bar gets a price on the map all evening, not just from 4 to 7.

The **Usual price** on a happy hour card (step 5) also counts as a regular price, so you only need to add drinks here that aren't on a happy hour card. The editor lists the ones it already has from the cards above the regular prices.

Tap **+ Add a regular price** for each drink. Each one has:

| Field | What to enter | Example |
|---|---|---|
| Drink type | Sets the emoji and which filter the drink shows under. See [Drink types](#drink-types) | 🍺 Beer |
| Price | A plain price | $6 |
| Drink | The name on the menu. Leave it blank for a whole type, like "drafts" | Miller Lite |
| Note | Optional: size, can or bottle | Can |

New rows start with the drink type of the row above. Tap **×** to remove one. You don't need the whole menu: a few typical drinks per type is enough. The map shows the cheapest one that matches what the tester is looking for.

<img src="images/04-regular-prices.png" width="320" alt="The Regular prices section with Miller Lite $6, Drafts $8 and House wine $11">

For the example bar, add all seven drinks from the regular menu:

| Drink type | Drink | Price | Note |
|---|---|---|---|
| Beer | Miller Lite | $6 | |
| Beer | Drafts | $8 | |
| Wine | House wine | $11 | |
| Cocktails | Old Fashioned | $14 | |
| Seltzer | High Noon | $8 | |
| Shots & spirits | Rail drinks | $9 | |
| Non-alcoholic | Athletic Lite | $6 | Can |

---

## 5. Add the happy hour menu: one card per drink

Each happy hour drink is its own card. Tap **+ Add a happy hour deal** and fill it in:

<img src="images/05-first-deal.png" width="320" alt="A filled-in deal card: Miller Lite, $3, Monday to Friday 4 to 7 PM, beer, with the usual price taken from regular prices">

| Field | What to enter | Example |
|---|---|---|
| Days | Tap each day, or **Weekdays**, **Weekends** or **Every day** | Mon–Fri |
| Starts / Ends | Pick the times. **Ends** can be **Close** (counted as 2 AM) | 4 PM to 7 PM |
| Drink type | Same types as regular prices. See [Drink types](#drink-types) | 🍺 Beer |
| Specific drink | The name on the menu. Leave it blank if the deal covers the whole type, like "all drafts" | Miller Lite |
| Happy hour price | `$3`, `$5.50`, `$2 off`, `50% off` or `half price` | $3 |
| Usual price | Testers see it crossed out next to the deal. **Leave it empty when the drink has the same name under Regular prices**: the box then shows that price in grey, like "$6 (regular)", and the app uses it | *(empty)* |
| Note | Optional, for rules about this drink | Drafts only |

Then tap **+ Add a happy hour deal** for the next drink. **The new card copies the days and times of the card above**, so for the rest of the 4–7 PM menu you only change the drink type, name and price:

| Card | Drink type | Specific drink | Happy hour price | Usual price | Note |
|---|---|---|---|---|---|
| 1 | Beer | Miller Lite | $3 | *(from regular prices)* | |
| 2 | Beer | Drafts | $5 | *(from regular prices)* | |
| 3 | Wine | House wine | $6 | *(from regular prices)* | |
| 4 | Cocktails | Old Fashioned | $8 | *(from regular prices)* | |
| 5 | Shots & spirits | Rail drinks | $5 | *(from regular prices)* | |

A card borrows the usual price only when its drink name matches a regular price exactly. Otherwise type it in.

For the **late-night window**, add one more card and change its days and times. Sun–Thu, 10 PM to Close, drink type **All drinks**, price `$2 off`:

<img src="images/06-late-night-deal.png" width="320" alt="A deal card for all drinks, $2 off, Sunday to Thursday, 10 PM to close">

The top of every card shows how it will read in the app, for example "Miller Lite · $3, Mon–Fri, 4 PM – 7 PM". If something is missing or can't be read, red text under the card or price row says what to fix, and the bar shows **Needs info** in the list.

Other buttons: **Copy** duplicates a card (handy for the same drink at another time), and **Remove** deletes one.

---

## 6. Publish and check

Your changes are saved on your device as you type, but testers don't see them until you publish. The cream bar at the bottom shows how many bars you've changed. Tap **Publish to testers**.

<img src="images/07-publish.png" width="320" alt="The publish bar at the bottom of the editor">

- The button is greyed out while any bar still **Needs info**. Fix the red items first.
- After publishing you'll see "Published. Testers see it in about a minute." GitHub checks the data and updates the app. **Watch the update** shows the progress; a green check means it's live.
- Open the **team preview** to check the bar. Here's the map on a Tuesday at 5:30 PM, with the example bar's $3 Miller Lite on the right:

<img src="images/08-map.png" width="320" alt="The app's map with coral happy hour pins, the Happy hours only switch, drink types and the price slider">

Testers can narrow the map at the top: **Happy hours only** hides regular prices, the drink types show one kind of drink, and the **price slider** hides anything above the price they pick.

Tapping the bar shows what's on now, then its regular prices and its weekly happy hours:

<img src="images/09-in-the-app.png" width="320" alt="The example bar in the app, showing happy hour on now until 7 PM with each drink, its price and the usual price crossed out">
<img src="images/10-regular-in-app.png" width="320" alt="The example bar's regular prices in the app, from Miller Lite $6 to Athletic Lite $6">

You can add several bars and publish them all at once. If a teammate publishes at the same time, both sets of changes are kept.

---

## Editing a bar later

- **Change prices or times:** open the editor, tap the bar, edit the opening hours, regular prices or cards, tap **Today** next to **Prices last checked**, then publish.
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
| "$1 off all drafts" | Beer, drink blank, price `$1 off`, note `All drafts` |
| "Half-price bottles of wine" | Wine, drink `Bottles`, price `half price` |
| "$5 everything" | All drinks, price `$5` |
| "$6 house wine or well drinks" | Two cards: Wine `House wine` $6, and Shots & spirits `Well drinks` $6 |
| Different prices on different days | One card per price, each with its own days |
| "Happy hour 4–7 and 10–close" | Separate cards for each window |
| "Mondays all night" | Mon, starts when the bar opens, ends **Close** |
| A pitcher or bucket | Price per drink if you can work it out, with the deal in the note: "Pitchers are $12 and hold 5" |
| A regular price that changes by size | One regular price per size, with the size in the note: "Pint" and "Pitcher" |
| Food specials | Not shown in the app yet. Add them to the bar's **Notes for testers** |
| A brand you can't classify | Pick the closest type: hard cider under Beer, sake under Wine |

---

## Another way: a spreadsheet, for lots of bars at once

If you've collected many bars, typing them into a spreadsheet can be faster. The data lives in three files: [`data/bars.csv`](../data/bars.csv), [`data/menu.csv`](../data/menu.csv) (regular prices) and [`data/happy_hours.csv`](../data/happy_hours.csv). The README has the [full column guide](../README.md#by-editing-the-csv-files).

Here's the example bar as spreadsheet rows.

**bars.csv** (one row per bar)

```csv
id,name,address,lat,lng,neighborhood,hours,website,notes,status,last_checked
the-lantern-room,The Lantern Room,P St NW,38.909700,-77.031600,Logan Circle,Sun-Thu 4pm-1am; Fri-Sat 4pm-2am,https://www.instagram.com/,Happy hour prices at the bar only.,live,2026-12-13
```

**menu.csv** (regular prices, one row per drink; `bar_id` matches the bar's `id`)

```csv
bar_id,category,drink,price,notes
the-lantern-room,beer,Miller Lite,$6,
the-lantern-room,beer,Drafts,$8,
the-lantern-room,wine,House wine,$11,
the-lantern-room,cocktail,Old Fashioned,$14,
the-lantern-room,seltzer,High Noon,$8,
the-lantern-room,spirit,Rail drinks,$9,
the-lantern-room,na,Athletic Lite,$6,Can
```

**happy_hours.csv** (one row per happy hour drink)

```csv
bar_id,days,start,end,category,drink,price,regular_price,notes
the-lantern-room,Mon-Fri,4pm,7pm,beer,Miller Lite,$3,,
the-lantern-room,Mon-Fri,4pm,7pm,beer,Drafts,$5,,
the-lantern-room,Mon-Fri,4pm,7pm,wine,House wine,$6,,
the-lantern-room,Mon-Fri,4pm,7pm,cocktail,Old Fashioned,$8,,
the-lantern-room,Mon-Fri,4pm,7pm,spirit,Rail drinks,$5,,
the-lantern-room,Sun-Thu,10pm,close,any,,$2 off,,Late night: every drink
```

An empty `regular_price` takes the price from `menu.csv` when the drink name matches. In the `hours` cell, separate groups of days with `;` and write times with am/pm. If a cell has commas in it, Google Sheets and Excel add the quotes for you.

Steps:
1. On GitHub, open each file in `data/` and click the download button (**Download raw file**). Open both in Google Sheets or Excel, or import them in Google Sheets with **File › Import › Upload**.
2. Add rows. Keep the header row and the column order. For the `id`, use lowercase letters, numbers and dashes, like `the-lantern-room`. Each bar needs a different id, and you shouldn't change an id once testers use it.
3. Export each sheet as **CSV** (Google Sheets: **File › Download › Comma-separated values**), and name the files exactly `bars.csv`, `menu.csv` and `happy_hours.csv`.
4. On GitHub, open the `data` folder and choose **Add file › Upload files**. Drag the files in and click **Commit changes**. This replaces the old ones.
5. Open the **Actions** tab. A green check means the bars are live. A red ❌ means a row has a problem: click into the run to see the file, line number and what to fix. Until it's fixed, testers keep the last version that worked.

Don't mix methods at the same moment: if someone uploads spreadsheets while another person has unpublished editor changes, publish those editor changes first.
