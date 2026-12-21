// Turns the drinks Gemini read from a bar's website into rows for data/happy_hours.csv.
//
// Gemini returns every drink separately (name, brand, usual price, happy hour windows); grouping happens
// here, in code, so it's the same every time:
//   - more than two drinks of one type in the same happy hour (same days, times and conditions) become
//     one row, "Select Beer", with the lowest happy hour price, that drink's usual price, and every drink,
//     brand and price in the row's note;
//   - one or two drinks are listed separately;
//   - drinks with a usual price and no happy hour become usual-price-only rows (no days, times or happy
//     hour price), grouped the same way by type.
// Nothing is worked out: a price or time the site doesn't publish stays blank, and a row that needs it
// (a happy hour with no price) is left out and listed for the teammate.
import { parseTime, parsePrice, parseHours, effPrice, money, buildModel, toCSV, HH_COLUMNS, FILTER_CATS } from '../../app/js/data.js';
import { daysText, timeText } from './lib.mjs';

// The reader's drink types, as Gemini returns them, and the app's categories they map to
export const CATEGORIES = { 'Beer': 'beer', 'Cocktails': 'cocktail', 'Wine': 'wine', 'Seltzer': 'seltzer', 'Shots & Spirits': 'spirit', 'Non-alcoholic': 'na' };
const LABEL = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [v, k]));
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_NUM = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
export const GROUP_OVER = 2;   // more drinks than this in one happy hour (or with no happy hour) make a "Select …" row
const MAX_ROWS = 80;

const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const catOrder = c => FILTER_CATS.indexOf(c);

function days(list) {
  const nums = [...new Set((Array.isArray(list) ? list : []).map(d => DAY_NUM[clean(d).slice(0, 3)]).filter(d => d != null))];
  if (!nums.length) throw new Error('no days on the site');
  return nums.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}
// "16:00" (or "4pm") -> { min, text: "4pm" }. "close" only for a happy hour's end.
function time(s, { end = false, what = 'time' } = {}) {
  let t = clean(s).toLowerCase();
  if (!t) throw new Error(`no ${what} on the site`);
  if (end && /^clos/.test(t)) return { min: parseTime('close', { end: true }), text: 'close' };
  if (t === '24:00') t = '00:00';
  if (!/^\d{1,2}:\d{2}$/.test(t) && !/^\d{1,2}(:\d{2})?\s*(am|pm)$/.test(t)) throw new Error(`can't read the ${what} "${s}"`);
  const min = parseTime(t, { end });
  return { min, text: timeText(min) };
}
// A price as the app's CSV writes it: "$5", "$2 off", "50% off", "BOGO"
const priceText = p => p.kind === 'fixed' ? money(p.value) : p.kind === 'off' ? money(p.value) + ' off' : p.kind === 'pct' ? p.value + '% off' : 'BOGO';
const usualText = s => { const p = parsePrice(s); if (p.kind !== 'fixed') throw new Error('not a plain price'); return money(p.value); };

// "Stella Artois", "Vodka soda (Tito's)": the brand is added when the name doesn't already include it
const drinkName = (name, brand) => brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} (${brand})` : name;
const what = w => [Array.isArray(w.days) ? w.days.join(' ') : '', clean(w.start) && `${clean(w.start)}-${clean(w.end)}`, clean(w.price)].filter(Boolean).join(' ');

// The price a customer pays, for picking the lowest in a group only (never written anywhere)
const pays = x => effPrice({ deal: x.deal, reg: x.reg ? parsePrice(x.reg) : null }) ?? 1000;

// answer = Gemini's { drinks: [...] } -> { rows: [csv row + source], dropped: [reason] }
export function draftRows(answer) {
  const dropped = [], hh = [], usual = [], keys = new Set();
  const add = (list, x, key) => { if (!keys.has(key)) { keys.add(key); list.push(x); } };
  const drinks = Array.isArray(answer?.drinks) ? answer.drinks : [];
  for (const d of drinks.slice(0, 400)) {
    const name = clean(d.name), brand = clean(d.brand), label = drinkName(name, brand) || 'a drink';
    const cat = CATEGORIES[clean(d.category)];
    if (!cat) { dropped.push(`${label}: "${clean(d.category)}" isn't one of the drink types`); continue; }
    if (!name) { dropped.push(`a ${LABEL[cat].toLowerCase()} drink with no name`); continue; }
    let reg = '';
    if (clean(d.regular_price)) { try { reg = usualText(d.regular_price); } catch { dropped.push(`${label}: usual price "${clean(d.regular_price)}" isn't a plain price, so it's left blank`); } }
    const item = { cat, label, name, brand, source: clean(d.source) };
    let windows = 0;
    for (const w of Array.isArray(d.happy_hours) ? d.happy_hours : []) {
      try {
        const ds = days(w.days), s = time(w.start, { what: 'start time' }), e = time(w.end, { end: true, what: 'end time' });
        if (s.min === e.min && e.text !== 'close') throw new Error('start and end are the same time');
        if (!clean(w.price)) throw new Error('no happy hour price on the site');
        const deal = parsePrice(w.price);
        let r = reg;
        if (r && deal.kind === 'fixed' && parsePrice(r).value <= deal.value) { dropped.push(`${label}: usual price ${r} isn't above the happy hour price ${money(deal.value)}, so it's left blank on that row`); r = ''; }
        // The price stays as the site wrote it ("half price", "$5"); priceText is only for spotting duplicates
        const x = { ...item, reg: r, deal, price: clean(w.price), days: daysText(ds), dayList: ds, start: s.text, startMin: s.min, end: e.text, conditions: clean(w.conditions) };
        add(hh, x, [cat, x.days, x.start, x.end, label.toLowerCase(), priceText(deal), r, x.conditions].join('|'));
        windows++;
      } catch (e) { dropped.push(`${label}, happy hour ${what(w) || '(blank)'}: ${e.message}`); }
    }
    if (windows) continue;
    if (reg) add(usual, { ...item, reg, pay: parsePrice(reg).value }, [cat, label.toLowerCase(), reg].join('|'));
    else if (!(d.happy_hours || []).length) dropped.push(`${label}: no price on the site`);
  }

  const rows = [];
  const byKey = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m.values()]; };
  // Happy hours, in time order, then drink type
  const windows = byKey(hh, x => [x.cat, x.days, x.start, x.end, x.conditions].join('|'))
    .sort((a, b) => a[0].startMin - b[0].startMin || ((a[0].dayList[0] + 6) % 7) - ((b[0].dayList[0] + 6) % 7) || catOrder(a[0].cat) - catOrder(b[0].cat));
  for (const g of windows) {
    const at = { days: g[0].days, start: g[0].start, end: g[0].end, category: g[0].cat };
    if (g.length > GROUP_OVER) {
      const list = g.slice().sort((a, b) => pays(a) - pays(b));
      const low = list[0];
      const all = list.map(x => `${x.label} ${x.price}${x.reg ? ` (usually ${x.reg})` : ''}`).join('; ');
      rows.push({ ...at, drink: `Select ${LABEL[low.cat]}`, price: low.price, regular_price: low.reg, notes: [g[0].conditions, all].filter(Boolean).join('. '), source: low.source });
    } else for (const x of g) rows.push({ ...at, drink: x.label, price: x.price, regular_price: x.reg, notes: x.conditions, source: x.source });
  }
  // Drinks with no happy hour, by type. The app lists usual prices one per drink name, so a "Select
  // Cocktails" here can't share its name with a "Select Cocktails" happy hour row.
  const hhNames = new Set(rows.map(r => r.category + '|' + r.drink.toLowerCase()));
  for (const g of byKey(usual, x => x.cat).sort((a, b) => catOrder(a[0].cat) - catOrder(b[0].cat))) {
    const blank = { days: '', start: '', end: '', category: g[0].cat, price: '' };
    if (g.length > GROUP_OVER) {
      const list = g.slice().sort((a, b) => a.pay - b.pay), low = list[0];
      const name = `Select ${LABEL[low.cat]}`;
      rows.push({ ...blank, drink: hhNames.has(low.cat + '|' + name.toLowerCase()) ? `${name} (no happy hour)` : name, regular_price: low.reg, notes: list.map(x => `${x.label} ${x.reg}`).join('; '), source: low.source });
    } else for (const x of g) rows.push({ ...blank, drink: x.label, regular_price: x.reg, notes: '', source: x.source });
  }
  if (rows.length > MAX_ROWS) dropped.push(`${rows.length - MAX_ROWS} more rows (only the first ${MAX_ROWS} are kept)`);

  // Last check: every row must pass the same rules as CI and the app (on a hidden bar)
  const kept = rows.slice(0, MAX_ROWS);
  const { problems } = buildModel('id,name,lat,lng,status\nx,x,38.9,-77,hidden\n', toCSV(kept.map(r => ({ ...r, bar_id: 'x' })), HH_COLUMNS));
  const bad = new Set(problems.filter(p => p.level === 'error').map(p => p.line - 2));
  for (const i of bad) dropped.push(`${kept[i].drink}: ${problems.find(p => p.line - 2 === i).msg}`);
  return { rows: kept.filter((r, i) => !bad.has(i)), dropped };
}

// [{ days: ['Mon', …], open: "16:00", close: "02:00" }] -> "Mon-Thu 4pm-12am; Fri-Sat 4pm-2am", or '' with a reason
export function draftHours(list) {
  if (!Array.isArray(list) || !list.length) return { hours: '' };
  try {
    const hours = list.map(w => `${daysText(days(w.days))} ${time(w.open, { what: 'opening time' }).text}-${time(w.close, { what: 'closing time' }).text}`).join('; ');
    parseHours(hours);
    return { hours };
  } catch (e) { return { hours: '', why: `opening hours left blank: ${e.message}` }; }
}
