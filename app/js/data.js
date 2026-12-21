// Shared data rules for Barhop: CSV parsing, happy hour and usual price parsing, validation.
// Used by the app, the editor (browser) and scripts/validate.mjs (Node), so the
// rules that check data in CI are exactly the rules the app uses to show it.

export const CATS = {
  beer: { emoji: '🍺', label: 'Beer' },
  cocktail: { emoji: '🍸', label: 'Cocktails' },
  wine: { emoji: '🍷', label: 'Wine' },
  seltzer: { emoji: '🫧', label: 'Seltzer' },
  spirit: { emoji: '🥃', label: 'Shots & spirits' },
  na: { emoji: '🥤', label: 'Non-alcoholic' },
  any: { emoji: '🍻', label: 'All drinks' },
};
export const FILTER_CATS = ['beer', 'cocktail', 'wine', 'seltzer', 'spirit', 'na'];

export const BAR_COLUMNS = ['id', 'name', 'address', 'lat', 'lng', 'neighborhood', 'hours', 'website', 'notes', 'status', 'last_checked'];
export const HH_COLUMNS = ['bar_id', 'days', 'start', 'end', 'category', 'drink', 'price', 'regular_price', 'notes'];

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/* ---------- CSV ---------- */

// RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF, BOM.
export function parseCSV(text) {
  text = String(text || '').replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', q = false, line = 1, rowLine = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else { if (c === '\n') line++; field += c; }
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      row._line = rowLine; rows.push(row); row = [];
      line++; rowLine = line;
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); row._line = rowLine; rows.push(row); }
  const body = rows.filter(r => r.some(v => v.trim() !== ''));
  if (!body.length) return { headers: [], records: [] };
  const headers = body[0].map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const records = body.slice(1).map(r => {
    const o = {};
    headers.forEach((h, j) => { o[h] = (r[j] ?? '').trim(); });
    Object.defineProperty(o, '_line', { value: r._line, enumerable: false });
    return o;
  });
  return { headers, records };
}

export function toCSV(records, headers) {
  const cell = v => {
    v = v == null ? '' : String(v);
    return /[",\n\r]/.test(v) || /^\s|\s$/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  return [headers.join(','), ...records.map(r => headers.map(h => cell(r[h])).join(','))].join('\n') + '\n';
}

/* ---------- days, times, prices ---------- */

const DAY_WORDS = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };

// "Mon-Fri", "Daily", "Weekends", "Mon, Wed, Fri", "Fri-Sun", "Tue–Sat & Sun" -> [day numbers]
export function parseDays(s) {
  let t = String(s || '').toLowerCase().trim();
  if (!t) throw new Error('days is empty');
  t = t.replace(/[–—]/g, '-').replace(/\s+(to|through|thru)\s+/g, '-').replace(/\s*-\s*/g, '-');
  const out = new Set();
  for (let part of t.split(/\s*(?:,|&|\/|;|\band\b|\s)\s*/).filter(Boolean)) {
    part = part.replace(/\.$/, '');
    if (['daily', 'everyday', 'all', 'week', '7'].includes(part) || part === 'every') { WEEK_ORDER.forEach(d => out.add(d)); continue; }
    if (['day', 'days'].includes(part)) continue;
    if (part === 'weekdays' || part === 'weekday') { [1, 2, 3, 4, 5].forEach(d => out.add(d)); continue; }
    if (part === 'weekends' || part === 'weekend') { [0, 6].forEach(d => out.add(d)); continue; }
    const m = part.match(/^([a-z]+)-([a-z]+)$/);
    if (m) {
      const a = DAY_WORDS[m[1]], b = DAY_WORDS[m[2]];
      if (a == null || b == null) throw new Error(`can't read days "${s}"`);
      for (let d = a; ; d = (d + 1) % 7) { out.add(d); if (d === b) break; }
      continue;
    }
    const d = DAY_WORDS[part.replace(/s$/, '')] ?? DAY_WORDS[part];
    if (d == null) throw new Error(`can't read days "${s}"`);
    out.add(d);
  }
  if (!out.size) throw new Error(`can't read days "${s}"`);
  return WEEK_ORDER.filter(d => out.has(d));
}

export function daysLabel(days) {
  const k = [...days].sort().join();
  if (k === '0,1,2,3,4,5,6') return 'Every day';
  if (k === '1,2,3,4,5') return 'Mon–Fri';
  if (k === '0,6') return 'Weekends';
  // one run that wraps past the weekend, like Sun–Thu or Thu–Mon
  if (days.length >= 3 && days.length < 7) {
    const has = d => days.includes(d), s = [0, 1, 2, 3, 4, 5, 6].filter(d => has(d) && !has((d + 6) % 7));
    if (s.length === 1) return `${DAYS[s[0]]}–${DAYS[(s[0] + days.length - 1) % 7]}`;
  }
  // collapse runs in Mon..Sun order: Mon–Thu, Sat
  const ord = WEEK_ORDER.filter(d => days.includes(d)), idx = ord.map(d => WEEK_ORDER.indexOf(d)), parts = [];
  for (let i = 0; i < ord.length; i++) {
    let j = i; while (j + 1 < ord.length && idx[j + 1] === idx[j] + 1) j++;
    parts.push(j - i >= 2 ? `${DAYS[ord[i]]}–${DAYS[ord[j]]}` : ord.slice(i, j + 1).map(d => DAYS[d]).join(', '));
    i = j;
  }
  return parts.join(', ');
}

export const CLOSE = 'close';
const CLOSE_MIN = 120; // "close" is treated as 2 AM for on-now checks

// "16:00", "4pm", "4:30 PM", "4", "noon", "midnight", "close" -> minutes after midnight
export function parseTime(s, { end = false } = {}) {
  const t = String(s || '').toLowerCase().trim().replace(/\./g, '');
  if (!t) throw new Error(`${end ? 'end' : 'start'} time is empty`);
  if (t === 'close' || t === 'closing') {
    if (!end) throw new Error('only the end time can be "close"');
    return CLOSE_MIN;
  }
  if (t === 'noon') return 720;
  if (t === 'midnight') return 0;
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/);
  if (!m) throw new Error(`can't read time "${s}"`);
  let h = +m[1]; const mm = m[2] ? +m[2] : 0, ap = m[3];
  if (mm > 59 || h > 24) throw new Error(`can't read time "${s}"`);
  if (ap) {
    if (h < 1 || h > 12) throw new Error(`can't read time "${s}"`);
    h = (h % 12) + (ap[0] === 'p' ? 12 : 0);
  } else if (!m[2] && h >= 1 && h <= 11) h += 12; // "4" in a bar means 4 PM
  return (h % 24) * 60 + mm;
}

export function timeLabel(min, raw) {
  if (raw && /^clos/i.test(String(raw).trim())) return 'close';
  min = ((min % 1440) + 1440) % 1440;
  let h = Math.floor(min / 60); const mm = min % 60, ap = h < 12 ? 'AM' : 'PM';
  h = h % 12 || 12;
  return h + (mm ? ':' + String(mm).padStart(2, '0') : '') + ' ' + ap;
}

// Opening hours, one cell in bars.csv: "Mon-Thu 4pm-12am; Fri-Sat 11am-2am; Sun closed".
// -> [{ days, start, end }] windows. Days not listed are closed. Times need am/pm (or 24-hour "16:00"),
// since "4-2" could mean anything; closing past midnight carries into the next day. Open and close at the
// same time (or "24 hours") means open all day. Empty -> [] (hours unknown).
const HOUR_T = String.raw`\d{1,2}(?::\d{2})?\s*(?:am|pm|a|p)?|noon|midnight`;
const HOURS_RE = new RegExp(String.raw`^(.*?)[\s,:]*\b(${HOUR_T})\s*(?:-|–|—|to)\s*(${HOUR_T})$`, 'i');
export function parseHours(s) {
  const out = [];
  for (const seg of String(s || '').split(/\s*[;\n|]\s*/).map(x => x.trim()).filter(Boolean)) {
    let m;
    if ((m = seg.match(/^(.*?)[\s,:]*closed$/i))) { parseDays(m[1]); continue; }
    if ((m = seg.match(/^(.*?)[\s,:]*(?:open\s*)?24\s*(?:hours|hrs|h)$/i))) { out.push({ days: parseDays(m[1] || 'daily'), start: 0, end: 0 }); continue; }
    if (!(m = seg.match(HOURS_RE))) throw new Error(`can't read hours "${seg}" (write them like Mon-Thu 4pm-12am; Fri-Sat 11am-2am)`);
    for (const x of [m[2], m[3]]) if (!/[ap]|:|noon|midnight/i.test(x)) throw new Error(`add am or pm to "${x.trim()}" in "${seg}"`);
    out.push({ days: parseDays(m[1] || 'daily'), start: parseTime(m[2]), end: parseTime(m[3]) });
  }
  return out;
}
// "4 PM – 2 AM", or "Open 24 hours"
export const windowLabel = w => w.start === w.end ? 'Open 24 hours' : `${timeLabel(w.start)} – ${timeLabel(w.end)}`;
// Hours grouped for display, Monday first: [{ days: [1,2,3,4], label: '4 PM – 12 AM' }, { days: [0], label: 'Closed' }]
export function hoursByDay(hours) {
  const groups = new Map();
  for (const d of WEEK_ORDER) {
    const ws = hours.filter(w => w.days.includes(d)).sort((a, b) => a.start - b.start);
    const label = ws.length ? ws.map(windowLabel).join(', ') : 'Closed';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(d);
  }
  return [...groups].map(([label, days]) => ({ days, label })).sort((a, b) => (a.label === 'Closed') - (b.label === 'Closed'));
}

// "$5", "5", "$5.50", "$2 off", "50% off", "half price" -> { kind, value, short, long }
export function parsePrice(s) {
  const t = String(s || '').trim();
  if (!t) throw new Error('price is empty');
  const lo = t.toLowerCase();
  let m;
  if ((m = lo.match(/^\$?\s*(\d+(?:\.\d{1,2})?)$/))) { const v = +m[1]; return { kind: 'fixed', value: v, short: money(v), long: money(v) }; }
  if ((m = lo.match(/^\$?\s*(\d+(?:\.\d{1,2})?)\s*off$/))) { const v = +m[1]; return { kind: 'off', value: v, short: money(v) + ' off', long: money(v) + ' off' }; }
  if ((m = lo.match(/^(\d{1,3})\s*%\s*off$/))) { const v = +m[1]; return { kind: 'pct', value: v, short: v + '% off', long: v + '% off' }; }
  if (/^half[\s-]*(off|price|priced)$/.test(lo)) return { kind: 'pct', value: 50, short: '½ off', long: 'Half price' };
  if (/^(bogo|buy one,? get one( free)?)$/.test(lo)) return { kind: 'text', value: 0, short: 'BOGO', long: 'Buy one, get one' };
  throw new Error(`can't read price "${s}" (use $5, $2 off or 50% off)`);
}
export const money = v => '$' + (Number.isInteger(+v) ? +v : (+v).toFixed(2));

export function normCategory(s) {
  const t = String(s || '').toLowerCase().trim();
  if (!t) throw new Error('category is empty');
  if (/^(beers?|drafts?|draughts?|pints?|cans?|bottles? of beer|(hard )?ciders?)$/.test(t)) return 'beer';
  if (/^(cocktails?|mixed drinks?|margaritas?|martinis?)$/.test(t)) return 'cocktail';
  if (/^(wines?|red|white|ros[eé]|prosecco|bubbles)$/.test(t)) return 'wine';
  if (/^(spirits?|shots?|rails?|liquor|well|wells|whisk(e)?y|tequila)$/.test(t)) return 'spirit';
  if (/^((hard |spiked )?seltzers?|white claws?|high noons?|truly)$/.test(t)) return 'seltzer';
  if (/^(na|n\/a|non[- ]?alcoholic|na beers?|mocktails?|zero[- ]proof|alcohol[- ]free|spirit[- ]free|soft drinks?|sodas?)$/.test(t)) return 'na';
  if (/^(any|all|all drinks|drinks|everything)$/.test(t)) return 'any';
  throw new Error(`unknown category "${s}" (use beer, cocktail, wine, seltzer, spirit, na or any)`);
}

/* ---------- model ---------- */

export function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'bar';
}

// DC and nearby: warn when a pin lands far away (usually swapped lat/lng)
const AREA = { minLat: 38.6, maxLat: 39.2, minLng: -77.5, maxLng: -76.7 };

// Turns the CSV files into bars with parsed happy hours, plus a list of problems.
// Rows with errors are skipped so one typo never blanks the map.
export function buildModel(barsCSV, hhCSV) {
  const problems = [];
  const err = (file, line, msg) => problems.push({ level: 'error', file, line, msg });
  const warn = (file, line, msg) => problems.push({ level: 'warning', file, line, msg });
  const B = parseCSV(barsCSV), H = parseCSV(hhCSV);
  for (const c of ['id', 'name', 'lat', 'lng']) if (B.headers.length && !B.headers.includes(c)) err('data/bars.csv', 1, `missing column "${c}"`);
  for (const c of ['bar_id', 'days', 'start', 'end', 'category', 'price', 'regular_price']) if (H.headers.length && !H.headers.includes(c)) err('data/happy_hours.csv', 1, `missing column "${c}"`);

  const bars = [], byId = new Map();
  for (const r of B.records) {
    const F = 'data/bars.csv', L = r._line;
    if (!r.id) { err(F, L, 'id is empty'); continue; }
    if (!/^[a-z0-9-]+$/.test(r.id)) { err(F, L, `id "${r.id}" may only use a-z, 0-9 and -`); continue; }
    if (byId.has(r.id)) { err(F, L, `id "${r.id}" is used twice`); continue; }
    if (!r.name) { err(F, L, `bar "${r.id}" has no name`); continue; }
    const lat = parseFloat(r.lat), lng = parseFloat(r.lng);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) { err(F, L, `"${r.name}" needs lat and lng numbers, e.g. 38.9076, -77.0423`); continue; }
    if (lat < AREA.minLat || lat > AREA.maxLat || lng < AREA.minLng || lng > AREA.maxLng) warn(F, L, `"${r.name}" is outside the DC area (${lat}, ${lng}); are lat and lng swapped?`);
    const status = (r.status || 'live').toLowerCase();
    if (!['live', 'hidden'].includes(status)) warn(F, L, `"${r.name}" status "${r.status}" should be live or hidden; treating it as live`);
    if (r.last_checked && !/^\d{4}-\d{2}-\d{2}$/.test(r.last_checked)) warn(F, L, `"${r.name}" last_checked should look like 2026-12-13`);
    let hours = [];
    try { hours = parseHours(r.hours); } catch (e) { err(F, L, `"${r.name}" opening hours: ${e.message}`); }
    const bar = { ...r, lat, lng, status: status === 'hidden' ? 'hidden' : 'live', hours, hh: [], usual: [] };
    bars.push(bar); byId.set(r.id, bar);
  }
  for (const r of H.records) {
    const F = 'data/happy_hours.csv', L = r._line;
    const bar = byId.get(r.bar_id);
    if (!bar) { err(F, L, r.bar_id ? `bar_id "${r.bar_id}" is not in bars.csv` : 'bar_id is empty'); continue; }
    // No days, times or happy hour price: a drink at its usual price only (it has no happy hour). It goes in
    // bar.usual, not bar.hh, so nothing that works with happy hours ever sees it.
    if (isUsualOnly(r)) {
      try {
        const u = { ...r, cat: normCategory(r.category), reg: r.regular_price ? parsePrice(r.regular_price) : null, usualOnly: true };
        if (!u.reg) throw new Error(`${u.drink || CATS[u.cat].label} needs a happy hour (days, start, end and price) or a usual price`);
        if (u.reg.kind !== 'fixed') throw new Error(`${u.drink || CATS[u.cat].label} usual price "${r.regular_price}" should be a plain price like $8`);
        bar.usual.push(u);
      } catch (e) { err(F, L, `${bar.name}: ${e.message}`); }
      continue;
    }
    try {
      const h = {
        ...r,
        days: parseDays(r.days),
        start: parseTime(r.start),
        end: parseTime(r.end, { end: true }),
        cat: normCategory(r.category),
        deal: parsePrice(r.price),
        reg: r.regular_price ? parsePrice(r.regular_price) : null,
      };
      if (h.start === h.end) throw new Error('start and end are the same time');
      h.startLabel = timeLabel(h.start); h.endLabel = timeLabel(h.end, r.end);
      // The usual price is required: it's what the bar's pin shows outside happy hour. A row without one is
      // an error (CI fails), but the app still shows the happy hour rather than dropping it. On a hidden bar
      // it's only a reminder (draft: true), so drafts from the price reader can wait for a teammate.
      const what = `${bar.name}: ${h.drink || CATS[h.cat].label}`;
      if (!h.reg && bar.status === 'hidden') problems.push({ level: 'warning', file: F, line: L, draft: true, msg: `${what} needs a usual price (regular_price) before the bar goes live` });
      else if (!h.reg) err(F, L, `${what} needs a usual price (regular_price), like $8`);
      else if (h.reg.kind !== 'fixed') { err(F, L, `${what} usual price "${r.regular_price}" should be a plain price like $8`); h.reg = null; }
      bar.hh.push(h);
    } catch (e) { err(F, L, `${bar.name}: ${e.message}`); }
  }
  return { bars, problems };
}

// A happy_hours.csv row with no days, start, end or happy hour price is a drink at its usual price only.
export const isUsualOnly = r => !['days', 'start', 'end', 'price'].some(k => String(r[k] ?? '').trim());

/* ---------- time logic ---------- */

// t = { day: 0-6, min: minutes after midnight }
export function isOn(h, t) {
  if (h.end > h.start) return h.days.includes(t.day) && t.min >= h.start && t.min < h.end;
  return (h.days.includes(t.day) && t.min >= h.start) || (h.days.includes((t.day + 6) % 7) && t.min < h.end);
}
export const laterToday = (h, t) => h.days.includes(t.day) && h.start > t.min && !isOn(h, t);
// The drink filter is a list of categories: [] means all drinks, ['beer', 'wine'] means beer or wine.
// A single category or 'all' is accepted too.
export const catList = c => Array.isArray(c) ? c : c && c !== 'all' ? [c] : [];
// "All drinks" deals count for every drink filter except non-alcoholic.
export const matches = (x, cats) => { cats = catList(cats); return !cats.length || cats.some(c => x.cat === c || (x.cat === 'any' && c !== 'na')); };

// The price a customer actually pays for a happy hour deal, when it can be worked out:
// "$5" is $5; "$2 off" or "50% off" need the usual price. Null for BOGO or unknown usual prices.
export function effPrice(h) {
  const d = h.deal, r = h.reg && h.reg.value;
  if (d.kind === 'fixed') return d.value;
  if (d.kind === 'off' && r) return Math.max(0, Math.round((r - d.value) * 100) / 100);
  if (d.kind === 'pct' && r) return Math.round(r * (1 - d.value / 100) * 100) / 100;
  return null;
}
const priceRank = d => d.kind === 'fixed' ? d.value : d.kind === 'off' ? 100 - d.value : d.kind === 'pct' ? 200 - d.value : 300;
export const byPrice = (a, b) => (effPrice(a) ?? 1000 + priceRank(a.deal)) - (effPrice(b) ?? 1000 + priceRank(b.deal));

// One thing a bar offers at a time: a happy hour deal that's on, or a drink at its usual price.
// price = what you pay (null if unknown); short = pin text; long = list text.
const hhOffer = h => { const p = effPrice(h); return { type: 'hh', state: 'now', item: h, price: p, short: p != null ? money(p) : h.deal.short, long: h.deal.long }; };
const usualOffer = u => ({ type: 'usual', state: 'usual', item: u, price: u.price, short: money(u.price), long: money(u.price) });
const byOffer = (a, b) => (a.price ?? 1000) - (b.price ?? 1000) || (a.type === 'hh' && b.type === 'hh' ? byPrice(a.item, b.item) : 0);

// What a bar's pin shows at time t. Options: cats (drink filter, [] = all), hhOnly, max (price limit, null = any).
// A happy hour on at t beats a usual price. With hhOnly, only a happy hour on at t counts.
// Happy hours that haven't started (or have ended) never show: the founders want pins to show only prices
// you can get at that time; "Plan ahead" (a chosen day and time) shows the happy hours on then.
// A bar whose opening hours say it's closed at t shows nothing.
// With a price limit, only drinks with a known price at or under it count.
export function pick(bar, t, { cats = [], hhOnly = false, max = null } = {}) {
  cats = catList(cats);
  // Under "All drinks" a $3 soda shouldn't headline a bar: non-alcoholic drinks only show when nothing else does.
  if (!cats.length) return pickIn(bar, t, x => x.cat !== 'na', hhOnly, max) || pickIn(bar, t, x => x.cat === 'na', hhOnly, max);
  // An "All drinks" happy hour's usual price isn't a price for every drink, so it only counts under "All drinks".
  return pickIn(bar, t, x => matches(x, cats) && !(x.usual && x.cat === 'any'), hhOnly, max);
}
function pickIn(bar, t, ok, hhOnly, max) {
  if (isOpen(bar, t) === false) return null; // null = hours unknown, so treated as open
  const okPrice = o => max == null || (o.price != null && o.price <= max + 1e-9);
  const now = bar.hh.filter(h => ok(h) && isOn(h, t)).map(hhOffer).filter(okPrice).sort(byOffer);
  if (now.length || hhOnly) return now[0] || null;
  return usualPrices(bar, t).filter(ok).map(usualOffer).filter(okPrice).sort(byOffer)[0] || null;
}
// Usual prices: the bar's drinks at their usual price (regular_price on each happy hour row, plus drinks
// with no happy hour), so a bar has prices outside happy hour too. One per drink. Pass t to leave out
// drinks whose happy hour is on at t. Notes come only from usual-price-only rows (a happy hour row's
// notes are about the deal).
export function usualPrices(bar, t) {
  const key = x => x.cat + '|' + (x.drink || '').trim().toLowerCase();
  const onNow = new Set(t ? bar.hh.filter(h => isOn(h, t)).map(key) : []);
  const out = [], seen = new Set();
  for (const h of [...bar.hh, ...(bar.usual || [])]) {
    const k = key(h);
    if (!h.reg || h.reg.kind !== 'fixed' || onNow.has(k) || seen.has(k)) continue;
    // "Beer, usually $8" with no drink name adds nothing when a named beer at $8 is already listed
    if (!h.drink && out.some(u => u.cat === h.cat && u.price === h.reg.value)) continue;
    seen.add(k);
    out.push({ bar_id: bar.id, category: h.category, cat: h.cat, drink: h.drink, price: h.reg.value, notes: h.usualOnly ? h.notes || '' : '', usual: true });
  }
  return out;
}

/* ---------- opening hours ---------- */
// Open at t? null when the bar's hours aren't entered.
export const isOpen = (bar, t) => bar.hours.length ? bar.hours.some(w => isOn(w, t)) : null;
// The opening window the bar is in at t (for "Open until 2 AM").
export const openWindow = (bar, t) => bar.hours.find(w => isOn(w, t)) || null;
// When the bar next opens after t: { day, start, inDays } (inDays 0 = today), or null.
export function nextOpen(bar, t) {
  for (let i = 0; i < 8; i++) {
    const day = (t.day + i) % 7;
    const starts = bar.hours.filter(w => w.days.includes(day) && (i > 0 || w.start > t.min)).map(w => w.start);
    if (starts.length) return { day, start: Math.min(...starts), inDays: i };
  }
  return null;
}

// The next happy hour starting later today (for "Happy hour from 4 PM" notes).
export const nextHH = (bar, t, cats = []) => bar.hh.filter(h => matches(h, cats) && laterToday(h, t)).sort((a, b) => a.start - b.start)[0] || null;

export function localDateISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
