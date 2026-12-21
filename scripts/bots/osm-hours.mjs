// Turns OpenStreetMap opening_hours ("Mo-Th 16:00-24:00; Fr,Sa 16:00-02:00; Su off") into the app's
// hours cell ("Mon-Thu 4pm-12am; Fri-Sat 4pm-2am"). Returns '' for anything it can't convert exactly
// (seasons, holidays only, sunrise, "18:00+"), so a wrong guess never reaches bars.csv.
import { parseHours } from '../../app/js/data.js';
import { daysText, timeText } from './lib.mjs';

const OSM_DAYS = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su)';
const DAYS_RE = new RegExp(`^(${DAY}(?:\\s*-\\s*${DAY})?(?:\\s*,\\s*${DAY}(?:\\s*-\\s*${DAY})?)*)\\b:?\\s*(.*)$`);
// One-off closures ("Dec 25 off", "easter off") are left out like public holidays
const CLOSURE_RE = /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|easter|\d{4})\b.*\b(?:off|closed)$/i;
const TIME = '(\\d{1,2}):(\\d{2})';
const SPAN_RE = new RegExp(`^${TIME}\\s*-\\s*${TIME}$`);

function days(sel) {
  const out = new Set();
  for (const part of sel.split(/\s*,\s*/)) {
    const [a, b] = part.split(/\s*-\s*/).map(d => OSM_DAYS[d]);
    if (b == null) { out.add(a); continue; }
    for (let d = a; ; d = (d + 1) % 7) { out.add(d); if (d === b) break; }
  }
  return [...out];
}

function spans(text) {
  const out = [];
  for (const s of text.split(/\s*,\s*/)) {
    const m = s.match(SPAN_RE);
    if (!m) return null;
    const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
    if (a > 1440 || b > 2880 || +m[2] > 59 || +m[4] > 59) return null;
    out.push({ start: a % 1440, end: b % 1440 });
  }
  return out;
}

export function osmHours(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^24\/7$/.test(s)) return 'Daily 24 hours';
  const week = Array.from({ length: 7 }, () => null); // null = not mentioned
  // "; " starts a rule that replaces earlier ones for its days. ", " before a day name adds to them.
  // "||" fallback rules and comments are beyond what the app can show.
  if (/\|\||"/.test(s)) return '';
  for (const normal of s.split(/\s*;\s*/).filter(Boolean)) {
    const parts = normal.split(/(?<=\d|off|closed)\s*,\s*(?=(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)\b)/);
    parts.forEach((rule, i) => {
      if (/^(?:PH|SH)\b/.test(rule) || CLOSURE_RE.test(rule)) return; // holidays: the app has no holiday calendar
      let sel = null, rest = rule;
      const m = rule.match(DAYS_RE);
      if (m) { sel = days(m[1]); rest = m[2].trim(); }
      else if (!/^\d/.test(rule) && !/^(off|closed)$/i.test(rule)) throw new Error('unsupported');
      rest = rest.replace(/^,\s*PH\b\s*/, ''); // "Sa,PH 10:00-02:00" -> Saturday
      const ds = sel || [0, 1, 2, 3, 4, 5, 6];
      const w = /^(off|closed)$/i.test(rest) ? [] : spans(rest);
      if (!w) throw new Error('unsupported');
      for (const d of ds) week[d] = i === 0 || week[d] == null ? [...w] : [...week[d], ...w];
    });
  }
  // Group days with the same windows into segments, Monday first
  const groups = new Map();
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const w = week[d];
    if (!w || !w.length) continue;
    const key = w.map(x => `${x.start}-${x.end}`).join(',');
    if (!groups.has(key)) groups.set(key, { days: [], w });
    groups.get(key).days.push(d);
  }
  const out = [];
  for (const { days: ds, w } of groups.values()) {
    const label = daysText(ds) === 'Every day' ? 'Daily' : daysText(ds);
    for (const x of w) out.push(x.start === x.end ? `${label} 24 hours` : `${label} ${timeText(x.start)}-${timeText(x.end)}`);
  }
  const text = out.join('; ');
  // Must read back to exactly the same week, or it's dropped
  const back = parseHours(text), want = JSON.stringify(week.map(w => (w || []).map(x => [x.start, x.end]).sort()));
  const got = JSON.stringify([0, 1, 2, 3, 4, 5, 6].map(d => back.filter(x => x.days.includes(d)).map(x => [x.start, x.end]).sort()));
  if (got !== want) throw new Error('round trip');
  return text;
}

export const tryOsmHours = raw => { try { return osmHours(raw); } catch { return ''; } };
