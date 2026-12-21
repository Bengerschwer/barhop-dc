// Live "vibe" reports from testers: how crowded a bar is (1–10), the cover, the line and the music.
// Reports are stored in a Supabase database (supabase/vibe.sql; setup in docs/vibe-reports.md). The app
// calls three database functions over HTTPS with the project's publishable key, which is public by design:
// the database only allows what vibe.sql permits. Until CONFIG.vibe is filled in, the feature stays hidden.
import { CONFIG } from './config.js';

// Points for a report: 5 for the crowd, plus 5 each for the cover, the line and the music (a genre or a song).
// The database decides what a report earns; keep these in step with submit_vibe() in supabase/vibe.sql
// and the "+5" hints in index.html.
export const POINTS = { crowd: 5, detail: 5 };
export const MAX_POINTS = POINTS.crowd + 3 * POINTS.detail;
export const pointsFor = v => POINTS.crowd + POINTS.detail * [v.cover != null, v.line != null, !!(v.genre || v.song)].filter(Boolean).length;
export const vibeOn = () => !!(CONFIG.vibe && CONFIG.vibe.url && CONFIG.vibe.key);

// Genre keys match the check in supabase/vibe.sql.
export const GENRES = {
  pop: 'Pop', hiphop: 'Hip-hop', rnb: 'R&B', house: 'House & EDM', rock: 'Rock', country: 'Country',
  latin: 'Latin', jazz: 'Jazz', throwback: 'Throwbacks', live: 'Live music', none: 'No music',
};
// Line choices in the report form: minutes stored, label shown.
export const LINES = [[0, 'No line'], [5, 'Under 10 min'], [15, '10–20 min'], [25, '20–30 min'], [40, '30+ min']];
export const lineLabel = m => m === 0 ? 'No line' : m < 10 ? 'Under 10 min' : m < 20 ? '10–20 min' : m < 30 ? '20–30 min' : '30+ min';

export function crowdLabel(n) {
  return n <= 1 ? 'Empty' : n <= 3 ? 'Quiet' : n <= 5 ? 'Comfortable' : n <= 7 ? 'Busy' : n <= 9 ? 'Packed' : 'Wall to wall';
}
// The badge on a map pin: ❗ when the crowd is 8 or more, 💤 when it's 3 or less.
export function crowdBadge(n) {
  if (n == null) return null;
  n = Math.round(n);
  return n >= 8 ? { emoji: '❗', label: 'Packed' } : n <= 3 ? { emoji: '💤', label: 'Quiet' } : null;
}

// A random id for this phone, so its points add up and its reports can be rate-limited. No personal data.
function device() {
  let d = null;
  try { d = localStorage.getItem('bh-device'); } catch { }
  if (!/^[0-9a-f]{32}$/.test(d || '')) {
    d = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('bh-device', d); } catch { }
  }
  return d;
}

async function rpc(fn, body = {}) {
  const { url, key } = CONFIG.vibe;
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key; // a legacy "anon" key (a JWT) also goes here
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store', signal: ctl.signal });
    if (!r.ok) {
      let msg = r.statusText; try { msg = (await r.json()).message || msg; } catch { }
      throw Object.assign(new Error(msg), { status: r.status });
    }
    return await r.json();
  } finally { clearTimeout(timer); }
}

// The vibe at every bar with recent reports:
// Map(bar id -> { crowd, crowdReports, cover, coverCents, coverAt, line, lineAt, genre, songs, last }).
// cover is true (there's a cover), false (no cover) or null (nobody said recently); coverCents is its price,
// or null when nobody gave one. line is in minutes (0 = no line), or null.
export async function fetchVibes() {
  const rows = await rpc('vibe_now');
  return new Map(rows.map(r => [r.bar_id, {
    crowd: r.crowd == null ? null : +r.crowd, crowdReports: r.crowd_reports || 0,
    // a database set up before Dec 2026 has no cover column, only the price
    cover: r.cover ?? (r.cover_cents == null ? null : r.cover_cents > 0), coverCents: r.cover_cents || null, coverAt: r.cover_at,
    line: r.line_min, lineAt: r.line_at,
    genre: GENRES[r.genre] ? r.genre : null, songs: r.songs || [], last: r.last_report,
  }]));
}
// Send a report: { bar, crowd, cover (true, false or null), coverCents (or null), line (minutes or null), genre, song }.
// Resolves to { ok: true, earned, points } or { ok: false, error: 'too_soon' | 'too_many' }.
// A price (or 0 for no cover) tells the database everything, so p_cover is sent only for a cover with no price.
// That keeps the other reports working with a database set up before p_cover existed.
export const sendVibe = v => rpc('submit_vibe', {
  p_bar_id: v.bar, p_device: device(), p_crowd: v.crowd,
  p_cover_cents: v.cover === false ? 0 : v.cover ? v.coverCents ?? null : null,
  ...(v.cover && v.coverCents == null ? { p_cover: true } : {}),
  p_line_min: v.line ?? null, p_genre: v.genre || null, p_song: v.song || null,
});
export const myPoints = () => rpc('vibe_points', { p_device: device() });
