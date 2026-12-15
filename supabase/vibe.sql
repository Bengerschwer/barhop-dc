-- Barhop vibe reports: testers tell each other how crowded a bar is, the cover, the line and the music,
-- and earn points for it. Setup steps: docs/vibe-reports.md.
--
-- Run this whole file once in your Supabase project (SQL Editor, paste, Run). Running it again is safe.
--
-- The app talks to the database with the project's publishable key, which anyone can read from the app.
-- So everything the public may do is defined here: the app can't read or change the reports table
-- directly. It can only call the three functions at the bottom.

create table if not exists public.vibe_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- the bar's id in data/bars.csv
  bar_id text not null check (bar_id ~ '^[a-z0-9-]{1,64}$'),
  -- a random id the reporter's phone makes up; no name, account or location is stored
  device text not null check (device ~ '^[0-9a-f]{32}$'),
  -- 1 = empty, 10 = packed
  crowd smallint not null check (crowd between 1 and 10),
  -- 0 = no cover; empty = not reported
  cover_cents integer check (cover_cents between 0 and 20000),
  -- minutes of waiting to get in; 0 = no line; empty = not reported
  line_min smallint check (line_min between 0 and 240),
  genre text check (genre in ('pop', 'hiphop', 'rnb', 'house', 'rock', 'country', 'latin', 'jazz', 'throwback', 'live', 'none')),
  -- a song that's playing, typed by the reporter (no links)
  song text check (char_length(song) between 1 and 80 and song !~* '(https?:|www\.)')
);
create index if not exists vibe_reports_recent on public.vibe_reports (created_at desc);
create index if not exists vibe_reports_device on public.vibe_reports (device, created_at desc);

-- Row Level Security with no policies: no direct reads or writes through the API.
alter table public.vibe_reports enable row level security;
revoke all on table public.vibe_reports from anon, authenticated;

-- Send a report. Each phone can report a bar once every 20 minutes, and send at most 6 reports an hour.
-- Returns {"ok": true, "earned": 10, "points": <total>} or {"ok": false, "error": "too_soon" | "too_many"}.
-- Keep the 10 points in step with POINTS_PER_REPORT in app/js/vibe.js.
create or replace function public.submit_vibe(
  p_bar_id text, p_device text, p_crowd int,
  p_cover_cents int default null, p_line_min int default null, p_genre text default null, p_song text default null)
returns json language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.vibe_reports r
             where r.device = p_device and r.bar_id = p_bar_id and r.created_at > now() - interval '20 minutes') then
    return json_build_object('ok', false, 'error', 'too_soon');
  end if;
  if (select count(*) from public.vibe_reports r
      where r.device = p_device and r.created_at > now() - interval '1 hour') >= 6 then
    return json_build_object('ok', false, 'error', 'too_many');
  end if;
  insert into public.vibe_reports (bar_id, device, crowd, cover_cents, line_min, genre, song)
  values (p_bar_id, p_device, p_crowd, p_cover_cents, p_line_min, nullif(btrim(p_genre), ''), nullif(btrim(p_song), ''));
  return json_build_object('ok', true, 'earned', 10,
    'points', (select count(*) * 10 from public.vibe_reports r where r.device = p_device));
end $$;

-- The vibe at each bar right now, from recent reports only:
-- crowd = average of the last 90 minutes, line = latest in the last hour, cover = latest in the last 3 hours,
-- music = latest genre in the last 90 minutes and up to 3 songs from the last hour.
create or replace function public.vibe_now()
returns table (bar_id text, crowd numeric, crowd_reports int, cover_cents int, cover_at timestamptz,
               line_min int, line_at timestamptz, genre text, songs text[], last_report timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.bar_id,
    round(avg(r.crowd) filter (where r.created_at > now() - interval '90 minutes'), 1),
    (count(*) filter (where r.created_at > now() - interval '90 minutes'))::int,
    (array_agg(r.cover_cents order by r.created_at desc) filter (where r.cover_cents is not null))[1],
    max(r.created_at) filter (where r.cover_cents is not null),
    (array_agg(r.line_min order by r.created_at desc) filter (where r.line_min is not null and r.created_at > now() - interval '60 minutes'))[1],
    max(r.created_at) filter (where r.line_min is not null and r.created_at > now() - interval '60 minutes'),
    (array_agg(r.genre order by r.created_at desc) filter (where r.genre is not null and r.created_at > now() - interval '90 minutes'))[1],
    (array_agg(r.song order by r.created_at desc) filter (where r.song is not null and r.created_at > now() - interval '60 minutes'))[1:3],
    max(r.created_at)
  from public.vibe_reports r
  where r.created_at > now() - interval '3 hours'
  group by r.bar_id
$$;

-- A phone's points: 10 for every report it has sent.
create or replace function public.vibe_points(p_device text)
returns int language sql stable security definer set search_path = '' as $$
  select (count(*) * 10)::int from public.vibe_reports r where r.device = p_device
$$;

revoke all on function public.submit_vibe(text, text, int, int, int, text, text) from public;
revoke all on function public.vibe_now() from public;
revoke all on function public.vibe_points(text) from public;
grant execute on function public.submit_vibe(text, text, int, int, int, text, text) to anon, authenticated;
grant execute on function public.vibe_now() to anon, authenticated;
grant execute on function public.vibe_points(text) to anon, authenticated;
