-- Barhop's database: everything testers send from the app. Prices and bars live in the repository's CSV
-- files instead. Two things are stored here:
--   - vibe reports: testers tell each other how crowded a bar is, the cover, the line and the music
--     (docs/vibe-reports.md)
--   - the new-user survey: favorite drinks, price range and what matters most (docs/survey.md)
-- Both earn points.
--
-- Run this whole file in your Supabase project (SQL Editor, paste, Run). Running it again is safe, and
-- it's how changes reach the database: after this file changes, paste it and run it again. It keeps every
-- report, survey answer and point. (The editor may warn that it drops functions; that's expected, they're
-- recreated right after.) This file used to be called vibe.sql.
--
-- The app talks to the database with the project's publishable key, which anyone can read from the app.
-- So everything the public may do is defined here: the app can't read or change the tables directly.
-- It can only call the functions below.

/* ---------- vibe reports ---------- */

create table if not exists public.vibe_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- the bar's id in data/bars.csv
  bar_id text not null check (bar_id ~ '^[a-z0-9-]{1,64}$'),
  -- a random id the reporter's phone makes up; no name, account or location is stored
  device text not null check (device ~ '^[0-9a-f]{32}$'),
  -- 1 = empty, 10 = packed
  crowd smallint not null check (crowd between 1 and 10),
  -- the cover price when someone gave it (0 = no cover); see cover below
  cover_cents integer check (cover_cents between 0 and 20000),
  -- minutes of waiting to get in; 0 = no line; empty = not reported
  line_min smallint check (line_min between 0 and 240),
  genre text check (genre in ('pop', 'hiphop', 'rnb', 'house', 'rock', 'country', 'latin', 'jazz', 'throwback', 'live', 'none')),
  -- a song that's playing, typed by the reporter (no links)
  song text check (char_length(song) between 1 and 80 and song !~* '(https?:|www\.)')
);
create index if not exists vibe_reports_recent on public.vibe_reports (created_at desc);
create index if not exists vibe_reports_device on public.vibe_reports (device, created_at desc);

-- Added Dec 2026 (added this way so running the file upgrades an existing table and keeps its reports):
-- cover: true = there's a cover, false = no cover, empty = not reported. The price is optional.
alter table public.vibe_reports add column if not exists cover boolean;
update public.vibe_reports set cover = cover_cents > 0 where cover is null and cover_cents is not null;
alter table public.vibe_reports drop constraint if exists vibe_reports_cover_matches;
alter table public.vibe_reports add constraint vibe_reports_cover_matches
  check (cover_cents is null or cover is not distinct from (cover_cents > 0));
-- points: what the report earned, kept with it so a later change to the rules doesn't rewrite anyone's total.
-- Reports sent before points depended on the details earned a flat 10.
alter table public.vibe_reports add column if not exists points smallint check (points between 0 and 100);
update public.vibe_reports set points = 10 where points is null;
alter table public.vibe_reports alter column points set not null;

-- Row Level Security with no policies: no direct reads or writes through the API.
alter table public.vibe_reports enable row level security;
revoke all on table public.vibe_reports from anon, authenticated;

/* ---------- the new-user survey ---------- */
-- One row per phone. Answering again (not offered in the app yet) updates the answers and earns nothing more.
create table if not exists public.surveys (
  device text primary key check (device ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- drink types, favorite first: beer, cocktail, wine, seltzer, spirit (shots and spirits), na (non-alcoholic)
  drinks text[] not null check (cardinality(drinks) between 1 and 6
    and drinks <@ array['beer', 'cocktail', 'wine', 'seltzer', 'spirit', 'na']),
  -- their favorite drink in their own words, brands and all (optional)
  favorite_drink text check (char_length(favorite_drink) between 1 and 100 and favorite_drink !~* '(https?:|www\.)'),
  -- what they usually want to pay for a drink
  price_range text not null check (price_range in ('under6', '6-9', '9-12', '12-15', '15plus')),
  -- what matters most when picking a bar, most important first
  priorities text[] not null check (cardinality(priorities) between 1 and 3
    and priorities <@ array['price', 'selection', 'vibe']),
  -- what finishing the survey earned
  points smallint not null check (points between 0 and 100)
);
alter table public.surveys enable row level security;
revoke all on table public.surveys from anon, authenticated;

/* ---------- functions the app calls ---------- */

-- Send a report. Each phone can report a bar once every 20 minutes, and send at most 6 reports an hour.
-- Points: 5 for the crowd, plus 5 each for the cover, the line and the music (a genre or a song), so up to 20.
-- Keep the points in step with POINTS in app/js/vibe.js, which shows them in the form.
-- Cover: p_cover_cents is the price, or 0 for no cover. p_cover = true with no price means "there's a cover,
-- price unknown"; p_cover = false means no cover.
-- Returns {"ok": true, "earned": <points>, "points": <total>} or {"ok": false, "error": "too_soon" | "too_many"}.
drop function if exists public.submit_vibe(text, text, int, int, int, text, text); -- the version before the optional cover price
create or replace function public.submit_vibe(
  p_bar_id text, p_device text, p_crowd int,
  p_cover_cents int default null, p_line_min int default null, p_genre text default null, p_song text default null,
  p_cover boolean default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_cover boolean := coalesce(p_cover, p_cover_cents > 0);
  v_genre text := nullif(btrim(p_genre), '');
  v_song text := nullif(btrim(p_song), '');
  v_points int;
begin
  if exists (select 1 from public.vibe_reports r
             where r.device = p_device and r.bar_id = p_bar_id and r.created_at > now() - interval '20 minutes') then
    return json_build_object('ok', false, 'error', 'too_soon');
  end if;
  if (select count(*) from public.vibe_reports r
      where r.device = p_device and r.created_at > now() - interval '1 hour') >= 6 then
    return json_build_object('ok', false, 'error', 'too_many');
  end if;
  v_points := 5
    + case when v_cover is not null then 5 else 0 end
    + case when p_line_min is not null then 5 else 0 end
    + case when v_genre is not null or v_song is not null then 5 else 0 end;
  insert into public.vibe_reports (bar_id, device, crowd, cover, cover_cents, line_min, genre, song, points)
  values (p_bar_id, p_device, p_crowd, v_cover,
          case when p_cover = false then 0 when p_cover and p_cover_cents = 0 then null else p_cover_cents end,
          p_line_min, v_genre, v_song, v_points);
  return json_build_object('ok', true, 'earned', v_points,
    'points', public.vibe_points(p_device));
end $$;

-- The vibe at each bar right now, from recent reports only:
-- crowd = average of the last 90 minutes, line = latest in the last hour, cover = latest in the last 3 hours,
-- music = latest genre in the last 90 minutes and up to 3 songs from the last hour.
-- When the latest report says there's a cover but gives no price, cover_cents is the latest price given since
-- anyone last said "no cover" (empty if none was).
drop function if exists public.vibe_now(); -- its columns changed in Dec 2026, and a function's columns can only change this way
create function public.vibe_now()
returns table (bar_id text, crowd numeric, crowd_reports int, cover boolean, cover_cents int, cover_at timestamptz,
               line_min int, line_at timestamptz, genre text, songs text[], last_report timestamptz)
language sql stable security definer set search_path = '' as $$
  with recent as (
    select * from public.vibe_reports r where r.created_at > now() - interval '3 hours'
  ), no_cover as (
    select r.bar_id, max(r.created_at) as at from recent r where r.cover = false group by r.bar_id
  ), v as (
    select r.bar_id,
      round(avg(r.crowd) filter (where r.created_at > now() - interval '90 minutes'), 1) as crowd,
      (count(*) filter (where r.created_at > now() - interval '90 minutes'))::int as crowd_reports,
      (array_agg(r.cover order by r.created_at desc) filter (where r.cover is not null))[1] as cover,
      (array_agg(r.cover_cents order by r.created_at desc)
        filter (where r.cover and r.cover_cents is not null and r.created_at > coalesce(n.at, '-infinity')))[1] as price,
      max(r.created_at) filter (where r.cover is not null) as cover_at,
      (array_agg(r.line_min order by r.created_at desc) filter (where r.line_min is not null and r.created_at > now() - interval '60 minutes'))[1] as line_min,
      max(r.created_at) filter (where r.line_min is not null and r.created_at > now() - interval '60 minutes') as line_at,
      (array_agg(r.genre order by r.created_at desc) filter (where r.genre is not null and r.created_at > now() - interval '90 minutes'))[1] as genre,
      (array_agg(r.song order by r.created_at desc) filter (where r.song is not null and r.created_at > now() - interval '60 minutes'))[1:3] as songs,
      max(r.created_at) as last_report
    from recent r left join no_cover n on n.bar_id = r.bar_id
    group by r.bar_id
  )
  select v.bar_id, v.crowd, v.crowd_reports, v.cover,
    case when v.cover then v.price when not v.cover then 0 end,
    v.cover_at, v.line_min, v.line_at, v.genre, v.songs, v.last_report
  from v
$$;

-- A phone's points: what its vibe reports earned, plus the survey's.
create or replace function public.vibe_points(p_device text)
returns int language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(r.points) from public.vibe_reports r where r.device = p_device), 0)
        + coalesce((select s.points from public.surveys s where s.device = p_device), 0))::int
$$;

-- Send the survey. Points: 20, once per phone; keep in step with SURVEY_POINTS in app/js/survey.js.
-- Returns {"ok": true, "earned": 20 (0 if this phone already answered), "points": <total>}.
create or replace function public.submit_survey(
  p_device text, p_drinks text[], p_price_range text, p_priorities text[], p_favorite_drink text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_new boolean := not exists (select 1 from public.surveys s where s.device = p_device);
begin
  if (select count(distinct x) from unnest(p_drinks) x) <> cardinality(p_drinks)
     or (select count(distinct x) from unnest(p_priorities) x) <> cardinality(p_priorities) then
    raise exception 'Each drink type and priority can be ranked only once' using errcode = '23514';
  end if;
  insert into public.surveys (device, drinks, favorite_drink, price_range, priorities, points)
  values (p_device, p_drinks, nullif(btrim(p_favorite_drink), ''), p_price_range, p_priorities, 20)
  on conflict (device) do update set drinks = excluded.drinks, favorite_drink = excluded.favorite_drink,
    price_range = excluded.price_range, priorities = excluded.priorities, updated_at = now();
  return json_build_object('ok', true, 'earned', case when v_new then 20 else 0 end,
    'points', public.vibe_points(p_device));
end $$;

-- Has this phone answered the survey? The app asks before showing it.
create or replace function public.survey_done(p_device text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.surveys s where s.device = p_device)
$$;

revoke all on function public.submit_vibe(text, text, int, int, int, text, text, boolean) from public;
revoke all on function public.vibe_now() from public;
revoke all on function public.vibe_points(text) from public;
revoke all on function public.submit_survey(text, text[], text, text[], text) from public;
revoke all on function public.survey_done(text) from public;
grant execute on function public.submit_vibe(text, text, int, int, int, text, text, boolean) to anon, authenticated;
grant execute on function public.vibe_now() to anon, authenticated;
grant execute on function public.vibe_points(text) to anon, authenticated;
grant execute on function public.submit_survey(text, text[], text, text[], text) to anon, authenticated;
grant execute on function public.survey_done(text) to anon, authenticated;

-- Tell the API about the changes right away.
notify pgrst, 'reload schema';
