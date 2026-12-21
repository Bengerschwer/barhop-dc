// Shared by the bar finder (find-bars.mjs), the price reader (read-prices.mjs) and apply.mjs.
// Data rules come from app/js/data.js, so the bots write exactly what the app and editor read.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { parseCSV, toCSV, BAR_COLUMNS, HH_COLUMNS, daysLabel, slugify } from '../../app/js/data.js';

export const ROOT = new URL('../../', import.meta.url);
export const FILES = { bars: 'data/bars.csv', hh: 'data/happy_hours.csv', found: 'bot-log/found_bars.csv', reads: 'bot-log/price_reads.csv' };
export const LOG_COLUMNS = {
  found: ['osm_id', 'bar_id', 'name', 'found_on'],
  reads: ['bar_id', 'read_on', 'result', 'deals', 'pages'],
};
export const REPO_URL = 'https://github.com/Bengerschwer/barhop-dc';
export const USER_AGENT = `BarhopDCBot/1.0 (+${REPO_URL})`;

const union = (a, b) => [...a, ...b.filter(x => !a.includes(x))];

// Reads one CSV from the repo. Headers keep any extra columns the team added, after the standard ones,
// the same way the editor does, so a bot commit and an editor commit write identical files.
export function readTable(file, columns) {
  const u = new URL(file, ROOT);
  const { headers, records } = parseCSV(existsSync(u) ? readFileSync(u, 'utf8') : '');
  return { headers: union(columns, headers), records };
}
export function writeTable(file, table) {
  const u = new URL(file, ROOT);
  mkdirSync(new URL('.', u), { recursive: true });
  writeFileSync(u, toCSV(table.records, table.headers));
}
export const readData = () => ({ bars: readTable(FILES.bars, BAR_COLUMNS), hh: readTable(FILES.hh, HH_COLUMNS) });

// Today in DC, like 2026-12-21 (GitHub's machines run on UTC)
export const todayDC = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const isHidden = row => (row.status || '').toLowerCase() === 'hidden';

// The editor's formats: "Mon-Fri", "Every day", "4pm", "11:30pm"
export const daysText = days => daysLabel(days).replace(/–/g, '-');
export function timeText(min) {
  const h = Math.floor(min / 60) % 24, mm = min % 60;
  return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`;
}

/* ---------- places ---------- */

export function metersBetween(a, b) {
  const R = 6371000, toR = x => x * Math.PI / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const STOP = new Set(['the', 'a', 'an', 'and', 'of', 'at', 'on', 'in', 'dc', 'bar', 'pub', 'tavern', 'lounge', 'restaurant', 'grill', 'kitchen', 'cafe', 'co', 'company']);
export const nameWords = s => new Set(slugify(s).split('-').filter(w => w && !STOP.has(w)));

// Is this bar already in the list? Same name nearby, or mostly the same name next door
// ("Billy Hicks" and "Billy Hicks Georgetown" 30 m apart).
export function sameBar(a, b) {
  const d = metersBetween(a, b);
  if (d > 400) return false;
  const A = nameWords(a.name), B = nameWords(b.name);
  if (!A.size || !B.size) return slugify(a.name) === slugify(b.name) && d < 150;
  const shared = [...A].filter(w => B.has(w)).length;
  if (shared === A.size && shared === B.size) return true;
  return d < 100 && shared / Math.min(A.size, B.size) >= 0.6;
}

export function uniqueId(name, taken) {
  const base = slugify(name);
  let id = base, n = 2;
  while (taken.has(id)) id = `${base}-${n++}`;
  taken.add(id);
  return id;
}

/* ---------- GitHub Actions output ---------- */

export function summary(md) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
  else console.log(md);
}
// Markdown table cell: no pipes or newlines
export const cell = v => String(v ?? '').replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ').trim() || '–';
export const table = (head, rows) => [
  `| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`,
  ...rows.map(r => `| ${r.map(cell).join(' | ')} |`),
].join('\n');

export function args(argv = process.argv.slice(2)) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = argv[i].match(/^--([a-z-]+)(?:=(.*))?$/);
    if (!m) continue;
    out[m[1]] = m[2] ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true');
  }
  return out;
}
