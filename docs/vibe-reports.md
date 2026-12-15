# Vibe reports: crowd, cover, line and music from testers

Testers at a bar can share what it's like right now and earn points for it. Other testers see it on the map and on the bar's page.

## What testers see

- **On the map:** a small badge on a bar's pin, like a reaction on a message. **❗** means the crowd is 8 or more out of 10; **💤** means it's 3 or less. It's the average of the reports from the last 90 minutes. Badges show only for **Now** (not when planning ahead) and only while the bar is open.
- **On the bar's page:** "The vibe right now", with the crowd (1–10), the cover, the line to get in and the music (genre and songs), each with how long ago it was reported.
- **Sharing:** the **Share the vibe · +10 points** button on the bar's page opens a short form:
  - **How crowded is it?** A slider from 1 (empty) to 10 (packed). Required.
  - **Cover:** no cover, or the price. Optional.
  - **Line to get in:** no line, under 10 min, 10–20, 20–30 or 30+ min. Optional.
  - **Music:** a genre, and the song or artist playing. Optional.

## Rules

| Rule | Why |
|---|---|
| You have to be at the bar (within about 200 m, by the phone's location) | So points can't be earned from the couch. The location is checked on the phone and never sent anywhere. In the team preview (`?preview`) the check is off, for testing. |
| One report per bar every 20 minutes, and 6 reports an hour, per phone | Keeps one person from flooding a bar's crowd score or farming points |
| Reports fade: the crowd counts for 90 minutes, the line for 1 hour, the cover for 3 hours, the music for 90 minutes (songs for 1 hour) | The vibe changes through the night |
| 10 points per report | The "small reward". Points are counted per phone. There's nothing to redeem them for yet. |

On iPhone, the Home Screen app and Safari keep separate points, and deleting the app starts over. Nothing personal is stored: each phone gets a random id, and reports hold only the bar, the answers and the time.

## One-time setup (about 10 minutes)

Reports need a small database, because GitHub Pages can only serve files. The app uses [Supabase](https://supabase.com), a hosted database with a free plan. Until it's set up, the vibe feature stays hidden and the rest of the app works as before.

1. **Create the project.** Sign up at supabase.com and create a new project. Name it `barhop-dc`, choose the US East region (closest to DC), and set a strong database password. Save the password in a password manager; the app doesn't need it. Wait a minute or two while the project starts.
2. **Create the reports table.** In the project, open the **SQL Editor** from the left sidebar and start a new query. Paste the whole of [`supabase/vibe.sql`](../supabase/vibe.sql) and click **Run**. It should say it succeeded. Running it again later is safe.
3. **Copy two values.** Click **Connect** at the top of the project. It shows the **Project URL** (`https://<something>.supabase.co`) and the **publishable key** (it starts with `sb_publishable_`). You can also find the key under **Settings › API Keys**.
   - Only copy the **publishable** key. Never use the **secret** key (`sb_secret_…`) or the `service_role` key: those can do anything to the database.
4. **Turn the feature on.** On GitHub, open [`app/js/config.js`](../app/js/config.js), click the pencil icon, paste the two values into `url` and `key` under `vibe`, and commit. Both values are public by design: anyone can see them in the app, and the database only allows what `vibe.sql` permits (sending a report and reading the recent vibe). Or send them to Claude and it will do this step.
5. **Check it.** A minute or two later, open the app and tap a bar. "The vibe right now" appears on its page. In the team preview (`…/barhop-dc/?preview`) you can share a test report from anywhere.

## Looking after it

- **See every report:** in Supabase, open the **Table Editor** and the `vibe_reports` table. Each row has the time, bar, crowd, cover (in cents), line (minutes), genre and song.
- **Remove a report** (a rude song name, a test, an obviously fake crowd): select the row in the Table Editor and delete it. It disappears from the app within a minute.
- **Clear test reports** before inviting testers: in the SQL Editor, run `truncate public.vibe_reports;`. This also resets everyone's points.
- **Change the rules** (time windows, limits, points): they're in `supabase/vibe.sql`. Edit the file, run it again in the SQL Editor, and commit it. The points shown in the app come from `POINTS_PER_REPORT` in `app/js/vibe.js`; keep the two in step. The 200 m distance is `radiusM` in `app/js/config.js`.
- **If the project is paused:** Supabase can pause free projects that go unused for a while. The app keeps working without vibe reports until someone restores the project from the Supabase dashboard.

## Limits of this beta version

These are fine for friends testing, but need work before a public launch:

- Points belong to a phone, not a person, and someone determined could fake new phones or their location to earn more. Real accounts (for example Supabase Auth) would fix that, and are also what redeeming rewards would need.
- The "at the bar" check runs in the app, not on the database.
- Song names are free text. They're limited to 80 characters with no links, but they aren't filtered for language.
