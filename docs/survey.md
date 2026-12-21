# The new-user survey

Every new tester gets four quick questions, so the team can learn what they drink, what they pay and what makes them pick a bar. Answers are stored in the same Supabase database as [vibe reports](vibe-reports.md).

## What testers see

The first time someone opens the app, a short form slides up over the map:

1. **Rank your favorite drinks.** They tap drink types in order (Beer, Cocktails, Wine, Seltzer, Shots & spirits, Non-alcoholic), and each one shows its number: 1, 2, 3… Tapping one again takes it out. They rank as many as they like, at least one.
2. **Your favorite drink, brand and all.** Free text, like "Modelo" or "Tito's and soda". Optional, up to 100 characters, no links.
3. **What do you usually like to pay for a drink?** Under $6, $6–9, $9–12, $12–15 or $15+.
4. **What matters most when you pick a bar?** They tap Price, Selection (the drinks a bar has) and Vibe (the crowd, music, cover and line) in order of importance. At least the top one; if they rank two, the third counts as last.

**Send** earns **20 points**, added to the same total as vibe reports. Each phone earns them once.

**Not now** closes the form until the next day (DC time). Until they answer, a "Take the 30-second survey" button also waits at the bottom of the list.

On iPhone, Safari and the Home Screen app keep separate storage, so they count as two phones. While Safari is still showing the "Add to Home Screen" tip, the form doesn't pop up; it waits for the Home Screen app, so testers aren't asked twice. The button at the bottom of the list is there either way.

## Turning it on

The survey needs the latest [`supabase/setup.sql`](../supabase/setup.sql) in your Supabase project. It used to be called `vibe.sql`. Open the file on GitHub, copy it, paste it into a new query in the Supabase **SQL Editor** and click **Run**. If it warns that it drops functions, run it anyway: they're recreated right after. Existing vibe reports and points are kept.

Until then, the survey stays hidden, and the rest of the app works as usual.

## Reading the answers

**One by one:** in Supabase, open the **Table Editor** and the `surveys` table. Each row is one phone:

| Column | What it holds |
|---|---|
| `drinks` | drink types, favorite first: `beer`, `cocktail`, `wine`, `seltzer`, `spirit` (shots and spirits), `na` (non-alcoholic) |
| `favorite_drink` | their favorite drink, as they typed it (empty if they skipped it) |
| `price_range` | `under6`, `6-9`, `9-12`, `12-15` or `15plus` |
| `priorities` | `price`, `selection` and `vibe`, most important first |
| `created_at` | when they answered |
| `device` | the phone's random id, the same one on its vibe reports. Nothing personal. |

**Totals:** in the **SQL Editor**, paste any of these and click **Run**. Each one shows a small table.

How many people have answered:

```sql
select count(*) as answers from public.surveys;
```

Favorite drink type (how often each was ranked first):

```sql
select drinks[1] as favorite_type, count(*) as people
from public.surveys group by 1 order by 2 desc;
```

Every drink type: how many people ranked it, and its average place (1 = favorite):

```sql
select d.type, count(*) as ranked_by, round(avg(d.place), 1) as average_place
from public.surveys s, unnest(s.drinks) with ordinality as d(type, place)
group by 1 order by 2 desc, 3;
```

Favorite drinks, most mentioned first:

```sql
select lower(btrim(favorite_drink)) as favorite_drink, count(*) as people
from public.surveys where favorite_drink is not null group by 1 order by 2 desc;
```

Price ranges:

```sql
select price_range, count(*) as people
from public.surveys group by 1 order by 2 desc;
```

What matters most (how often each was ranked first):

```sql
select priorities[1] as top_priority, count(*) as people
from public.surveys group by 1 order by 2 desc;
```

**In a spreadsheet:** open the `surveys` table in the Table Editor, or run `select * from public.surveys;` in the SQL Editor, and look for an export or download (CSV) option near the results. Supabase moves these buttons around, so the label may differ. The CSV opens in Excel or Google Sheets.

## Looking after it

- **Remove an answer** (a test, a joke): select the row in the Table Editor and delete it. That phone will be asked again the next time it opens the app, and earns the 20 points again if it answers.
- **Clear test answers** before inviting testers: in the SQL Editor, run `truncate public.surveys;`. To clear vibe reports too, see [vibe-reports.md](vibe-reports.md#looking-after-it).
- **Change the questions or choices:** tell Claude. A new question means a new column in `setup.sql` (run it again afterwards) and a change to the form in the app.

## Limits of this beta version

- Answers belong to a phone, not a person. Someone who clears their browser data, or uses both Safari and the Home Screen app, can answer twice.
- The favorite drink is free text, so the same drink can be spelled several ways ("Modelo", "modelo especial"). The totals query above ignores capital letters and extra spaces, but not spelling.
- Nothing personal is collected: no name, email or location.
