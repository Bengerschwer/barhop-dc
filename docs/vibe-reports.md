# Vibe reports: crowd, cover, line and music from testers

Testers at a bar can share what it's like right now and earn points for it. Other testers see it on the map and on the bar's page.

## What testers see

- **On the map:** a small badge on a bar's pin, like a reaction on a message. **❗** means the crowd is 8 or more out of 10; **💤** means it's 3 or less. It's the average of the reports from the last 90 minutes. Badges show only for **Now** (not when planning ahead) and only while the bar is open.
- **On the bar's page:** "The vibe right now", with the crowd (1–10), the cover, the line to get in and the music (genre and songs), each with how long ago it was reported.
- **Sharing:** the **Share the vibe · up to +20 points** button on the bar's page opens a short form. The Send button shows the points as you fill it in.
  - **How crowded is it?** A slider from 1 (empty) to 10 (packed). Required. 5 points.
  - **Cover:** no cover, or there's a cover. The price is optional. +5 points.
  - **Line to get in:** no line, under 10 min, 10–20, 20–30 or 30+ min. Optional. +5 points.
  - **Music:** a genre, or the song or artist playing, or both. Optional. +5 points.

  When someone says there's a cover without a price, the bar's page shows the latest price someone did give (since anyone last said "no cover"), or "Yes, price not shared yet".

## Rules

| Rule | Why |
|---|---|
| You have to be at the bar (within about 200 m, by the phone's location) | So points can't be earned from the couch. The location is checked on the phone and never sent anywhere. In the team preview (`?preview`) the check is off, for testing. |
| One report per bar every 20 minutes, and 6 reports an hour, per phone | Keeps one person from flooding a bar's crowd score or farming points |
| Reports fade: the crowd counts for 90 minutes, the line for 1 hour, the cover for 3 hours, the music for 90 minutes (songs for 1 hour) | The vibe changes through the night |
| 5 points for the crowd, plus 5 each for the cover, the line and the music: up to 20 a report | The "small reward", and more for a fuller report. Points are counted per phone. There's nothing to redeem them for yet. Reports sent before Dec 21, 2026 keep the flat 10 they earned. |

On iPhone, the Home Screen app and Safari keep separate points, and deleting the app starts over. Nothing personal is stored: each phone gets a random id, and reports hold only the bar, the answers and the time.

## One-time setup (about 10 minutes)

Reports need a small database, because GitHub Pages can only serve files. The app uses [Supabase](https://supabase.com), a hosted database with a free plan. The same database holds the [new-user survey](survey.md). Until it's set up, both stay hidden and the rest of the app works as before.

1. **Create the project.** Sign up at supabase.com and create a new project. Name it `barhop-dc`, choose the US East region (closest to DC), and set a strong database password. Save the password in a password manager; the app doesn't need it. Wait a minute or two while the project starts.
2. **Create the tables.** In the project, open the **SQL Editor** from the left sidebar and start a new query. Paste the whole of [`supabase/setup.sql`](../supabase/setup.sql) and click **Run**. It should say it succeeded. Running it again later is safe. (It used to be called `vibe.sql`.)
3. **Copy two values.** Click **Connect** at the top of the project. It shows the **Project URL** (`https://<something>.supabase.co`) and the **publishable key** (it starts with `sb_publishable_`). You can also find the key under **Settings › API Keys**.
   - Only copy the **publishable** key. Never use the **secret** key (`sb_secret_…`) or the `service_role` key: those can do anything to the database.
4. **Turn the feature on.** On GitHub, open [`app/js/config.js`](../app/js/config.js), click the pencil icon, paste the two values into `url` and `key` under `vibe`, and commit. Both values are public by design: anyone can see them in the app, and the database only allows what `setup.sql` permits (sending a report or survey answers, and reading the recent vibe). Or send them to Claude and it will do this step.
5. **Check it.** A minute or two later, open the app and tap a bar. "The vibe right now" appears on its page. In the team preview (`…/barhop-dc/?preview`) you can share a test report from anywhere.

## Looking after it

- **See every report:** in Supabase, open the **Table Editor** and the `vibe_reports` table. Each row has the time, bar, crowd, cover (yes or no), the cover price in cents (if given), the line (minutes), genre, song and the points it earned.
- **Remove a report** (a rude song name, a test, an obviously fake crowd): select the row in the Table Editor and delete it. It disappears from the app within a minute.
- **Clear test reports** before inviting testers: in the SQL Editor, run `truncate public.vibe_reports;`. This also resets everyone's points.
- **When `supabase/setup.sql` changes** (Claude will say so): open it on GitHub, copy it, paste it into a new query in the SQL Editor and click **Run**. It upgrades the database in place and keeps every report, survey answer and point. If it warns about dropping functions, run it anyway: they're recreated right after.
- **Change the rules** (time windows, limits, points): they're in `supabase/setup.sql`. Edit the file, run it again in the SQL Editor, and commit it. The points the form shows come from `POINTS` in `app/js/vibe.js` (and the "+5" hints in `app/index.html`); keep them in step. The 200 m distance is `radiusM` in `app/js/config.js`.
- **If the project is paused:** Supabase can pause free projects that go unused for a while. The app keeps working without vibe reports until someone restores the project from the Supabase dashboard.

## Limits of this beta version

These are fine for friends testing, but need work before a public launch:

- Points belong to a phone, not a person, and someone determined could fake new phones or their location to earn more. Real accounts (for example Supabase Auth) would fix that, and are also what redeeming rewards would need.
- The "at the bar" check runs in the app, not on the database.
- Song names are free text. They're limited to 80 characters with no links, but they aren't filtered for language.
