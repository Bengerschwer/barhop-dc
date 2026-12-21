import { CONFIG } from './config.js';
import {
  CATS, FILTER_CATS, DAYS, DAY_NAMES, buildModel, pick, nextHH, effPrice, isOn, laterToday, byPrice, daysLabel, timeLabel, money,
  usualPrices, isOpen, openWindow, nextOpen, hoursByDay,
} from './data.js';
import { myPoints } from './db.js';
import { surveyDone, sendSurvey, SURVEY_POINTS, PRICE_RANGES, PRIORITIES } from './survey.js';
import { vibeOn, fetchVibes, sendVibe, crowdBadge, crowdLabel, lineLabel, GENRES, LINES, POINTS, MAX_POINTS, pointsFor } from './vibe.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };

const PREVIEW = new URLSearchParams(location.search).has('preview'); // team view: also shows bars marked hidden
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;

// Price slider: $2 to $20 in $1 steps; the far right end means no limit.
const MAX_MIN = 2, MAX_ANY = 21;
const S = {
  bars: [], cats: store.get('bh-cats', null), hhOnly: store.get('bh-hhonly', false) === true, max: store.get('bh-max', null),
  sort: 'price', sel: null, when: null, me: null, version: null, loaded: false, firstFit: true,
  vibes: new Map(), points: store.get('bh-points', 0), // live vibe reports by bar id, and this phone's points
  surveyDue: false, // this phone hasn't answered the survey and the database is ready for it
};
// Drink filter: the chosen drink types, [] = all drinks. Before multi-select it was one type in 'bh-filter'.
if (S.cats == null) S.cats = [store.get('bh-filter', 'all')];
S.cats = FILTER_CATS.filter(k => Array.isArray(S.cats) && S.cats.includes(k));
if (S.cats.length === FILTER_CATS.length) S.cats = [];
if (!(Number.isInteger(S.max) && S.max >= MAX_MIN && S.max < MAX_ANY)) S.max = null;
const opts = () => ({ cats: S.cats, hhOnly: S.hhOnly, max: S.max });
const filtering = () => S.cats.length > 0 || S.hhOnly || S.max != null;
const forDrinks = () => S.cats.length > 1 ? ' for these drinks' : S.cats.length ? ' for this drink' : '';

/* ---------- time in the city ---------- */
const fmtCity = new Intl.DateTimeFormat('en-US', { timeZone: CONFIG.timeZone, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
function cityNow() {
  const p = Object.fromEntries(fmtCity.formatToParts(new Date()).map(x => [x.type, x.value]));
  return { day: DAYS.indexOf(p.weekday), min: (+p.hour % 24) * 60 + +p.minute };
}
const nowT = () => S.when || cityNow();
const whenLabel = t => {
  if (!S.when) return 'Now';
  const today = cityNow().day;
  return (t.day === today ? 'Today' : t.day === (today + 1) % 7 ? 'Tomorrow' : DAYS[t.day]) + ' ' + timeLabel(t.min);
};

/* ---------- distance ---------- */
// Meters between two [lat, lng] points.
function distM(p, q) {
  const r = x => x * Math.PI / 180, dLa = r(q[0] - p[0]), dLo = r(q[1] - p[1]);
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(r(p[0])) * Math.cos(r(q[0])) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}
const miles = b => S.me ? distM(S.me, [b.lat, b.lng]) / 1609.34 : null;
const distLabel = b => { const m = miles(b); return m == null ? '' : m < 0.1 ? 'nearby' : m.toFixed(1) + ' mi'; };

/* ---------- data loading (fresh on open, on return to the app, and every minute) ---------- */
async function fetchText(path) {
  const r = await fetch(path + '?v=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.text();
}
async function loadData() {
  const [b, h] = await Promise.all([fetchText('data/bars.csv'), fetchText('data/happy_hours.csv')]);
  const m = buildModel(b, h);
  if (m.problems.length) console.warn('Data problems', m.problems);
  S.bars = m.bars.filter(x => PREVIEW || x.status === 'live');
  S.loaded = true;
  render();
}
async function refresh() {
  try {
    const r = await fetch('data/version.json?v=' + Date.now(), { cache: 'no-store' });
    if (r.ok) {
      const v = await r.json();
      if (v.sha === S.version && S.loaded) return;
      const first = !S.version;
      S.version = v.sha;
      await loadData();
      if (!first) toast('Prices updated');
      return;
    }
  } catch { /* no version file (local dev) or offline: fall through */ }
  try { await loadData(); }
  catch (e) {
    if (!S.loaded) $('#sheetBody').innerHTML = `<div class="empty"><h2>Can't load prices</h2><p>Check your connection and try again.</p><button class="btn" id="retry">Try again</button></div>`;
  }
}

/* ---------- map ---------- */
let map, meMarker;
const markers = new Map();
function initMap() {
  map = L.map('map', { zoomControl: false, attributionControl: true }).setView(CONFIG.center, CONFIG.zoom);
  let failed = 0;
  // OpenStreetMap's standard map, darkened in CSS (.leaflet-tile in app.css). No key needed.
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).on('tileerror', () => { if (++failed === 3) $('#map').classList.add('notiles'); })
    .on('tileload', () => { failed = 0; $('#map').classList.remove('notiles'); })
    .addTo(map);
  map.on('click', () => { if (S.sel) { S.sel = null; render(); } });
}
// Pin styles: coral = happy hour on, cream = usual price,
// small dot = nothing to show (fainter when the bar is closed). badge = ❗ or 💤 from the crowd reports.
function pinHTML(o, sel, closed, badge) {
  if (!o) return `<div class="pin off${closed ? ' closed' : ''}${sel ? ' sel' : ''}"></div>`;
  const vb = badge ? `<b class="vb" role="img" aria-label="${badge.label}">${badge.emoji}</b>` : '';
  return `<div class="pin ${o.state}${sel ? ' sel' : ''}"><span>${CATS[o.item.cat].emoji}</span>${esc(o.short)}${vb}</div>`;
}
// Vibe reports are live, so they only show for "Now" (not when planning ahead) and while the bar is open.
const liveVibe = (b, t) => vibeOn() && !S.when && isOpen(b, t) !== false ? S.vibes.get(b.id) || null : null;
const badgeFor = (b, t) => { const v = liveVibe(b, t); return v ? crowdBadge(v.crowd) : null; };
function renderPins() {
  const t = nowT(), seen = new Set();
  for (const b of S.bars) {
    const hl = pick(b, t, opts()), sel = S.sel === b.id;
    if (!hl && !sel && filtering()) continue;
    seen.add(b.id);
    const icon = L.divIcon({ className: 'pw', html: pinHTML(hl, sel, isOpen(b, t) === false, badgeFor(b, t)), iconSize: hl ? [96, 46] : [20, 22], iconAnchor: hl ? [48, 46] : [10, 22] });
    let m = markers.get(b.id);
    if (!m) {
      m = L.marker([b.lat, b.lng], { icon, title: b.name, keyboard: true }).addTo(map);
      m.on('click', e => { L.DomEvent.stopPropagation(e); select(b.id); });
      markers.set(b.id, m);
    } else { m.setLatLng([b.lat, b.lng]); m.setIcon(icon); }
    m.setZIndexOffset(sel ? 2000 : hl ? { now: 1000, usual: 600 }[hl.state] : 0);
  }
  for (const [id, m] of markers) if (!seen.has(id)) { m.remove(); markers.delete(id); }
  if (S.firstFit && S.bars.length && !S.me) {
    S.firstFit = false;
    map.fitBounds(L.latLngBounds(S.bars.map(b => [b.lat, b.lng])), { paddingTopLeft: [30, $('.top').offsetHeight + 50], paddingBottomRight: [30, wide() ? 30 : $('#sheet').offsetHeight + 20], maxZoom: 15 });
  }
}
const wide = () => matchMedia('(min-width:900px)').matches;
function focusBar(b) {
  const z = Math.max(map.getZoom(), 15), p = map.project([b.lat, b.lng], z);
  const off = wide() ? 0 : ($('#sheet').offsetHeight - $('.top').offsetHeight) / 2;
  map.setView(map.unproject(p.add([0, off]), z), z, { animate: true });
}

/* ---------- list & detail ---------- */
const title = h => h.drink || (h.cat === 'any' ? 'All drinks' : CATS[h.cat].label);
// A happy hour price as you pay it, with the usual price struck through: "$5 ~~$9~~", "$6.50 ~~$13~~" for half price.
function hhPrice(h) {
  const p = effPrice(h);
  if (p == null) return esc(h.deal.long);
  return esc(money(p)) + (h.reg && h.reg.value > p ? `<s>${esc(h.reg.long)}</s>` : '');
}
const catOrder = k => { const i = FILTER_CATS.indexOf(k); return i < 0 ? 99 : i; };
// "Open now · until 2 AM", "Closed · opens 4 PM", or '' when the hours aren't entered.
function openStatus(b, t) {
  const open = isOpen(b, t);
  if (open == null) return '';
  if (open) { const w = openWindow(b, t); return `<span class="st open">Open now</span>${w.start === w.end ? ' · 24 hours' : ' · until ' + esc(timeLabel(w.end))}`; }
  const n = nextOpen(b, t);
  const when = n && (n.inDays === 0 ? '' : n.inDays === 1 ? 'tomorrow ' : DAY_NAMES[n.day] + ' ') + timeLabel(n.start);
  return `<span class="st closed">Closed</span>${when ? ' · opens ' + esc(when) : ''}`;
}

function installTip() {
  if (!isIOS || standalone || store.get('bh-install-done', false)) return '';
  return `<div class="install"><div><b>Add Barhop to your Home Screen.</b> In Safari, tap Share
    <svg viewBox="0 0 24 24" aria-label="Share icon"><path d="M12 3v12M8 7l4-4 4 4M5 11v9h14v-9"/></svg> then <b>Add to Home Screen</b>.</div>
    <button data-hideinstall aria-label="Dismiss">×</button></div>`;
}

function renderList() {
  const t = nowT();
  if (!S.bars.length) return installTip() + `<div class="empty"><h2>Bars are on their way</h2><p>We're adding ${esc(CONFIG.city)} bars now. This page updates by itself as they go live.</p></div>`;
  const rows = S.bars.map(b => ({ b, o: pick(b, t, opts()), d: miles(b) })).filter(r => r.o);
  const sortFn = (a, c) => S.sort === 'dist' && S.me ? a.d - c.d : (a.o.price ?? 1000) - (c.o.price ?? 1000) || (a.d ?? 0) - (c.d ?? 0);
  const now = rows.filter(r => r.o.state === 'now').sort(sortFn);
  const usual = rows.filter(r => r.o.state === 'usual').sort(sortFn);
  const card = ({ b, o }) => {
    const bd = badgeFor(b, t);
    const it = o.item, next = o.state === 'usual' && nextHH(b, t, S.cats), w = o.state === 'usual' && openWindow(b, t);
    const sub = o.state === 'now' ? `<em>Happy hour until ${esc(it.endLabel)}</em>`
      : `<em class="m">Usual price${next ? ` · happy hour from ${esc(next.startLabel)}` : w && w.start !== w.end ? ` · open until ${esc(timeLabel(w.end))}` : ''}</em>`;
    return `<li><button class="card" data-bar="${esc(b.id)}">
    <span class="em">${CATS[it.cat].emoji}</span>
    <span><b>${esc(title(it))}</b><small>${esc(b.name)}${bd ? ` <span role="img" aria-label="${bd.label}" title="${bd.label}">${bd.emoji}</span>` : ''}${b.neighborhood ? ' · ' + esc(b.neighborhood) : ''}${S.me ? ' · ' + distLabel(b) : ''}</small>${sub}</span>
    <span class="pr">${o.type === 'hh' ? hhPrice(it) : esc(money(it.price))}</span></button></li>`;
  };
  const head = now.length ? `${now.length} happy hour${now.length === 1 ? '' : 's'} on now` : `No happy hours on ${S.when ? 'then' : 'right now'}`;
  const legend = `<span class="dot"></span>happy hour${S.hhOnly ? '' : ' <span class="dot c"></span>usual'}`;
  const empty = S.max != null
    ? `<p>Nothing for ${esc(money(S.max))} or less ${S.when ? 'then' : 'right now'}${forDrinks()}.</p><button class="btn" data-anyprice>Show any price</button>`
    : S.hhOnly
    ? `<p>Turn off Happy hours only to see usual prices${forDrinks()}, or pick another day or time to plan ahead.</p><div class="btns"><button class="btn" data-hhoff>Show usual prices</button><button class="btn alt" data-openwhen>Plan ahead</button></div>`
    : `<p>Nothing listed ${S.when ? 'then' : 'right now'}${forDrinks()}. Pick another day or time to plan ahead.</p><button class="btn" data-openwhen>Plan ahead</button>`;
  return installTip() + `<div class="sh"><h2>${esc(head)}</h2>
    <p>${esc(S.when ? whenLabel(t) : DAY_NAMES[t.day] + ' ' + timeLabel(t.min))} · ${legend}${PREVIEW ? ' · <b>team preview</b>' : ''}</p>
    <div class="sortrow"><div class="seg" role="group" aria-label="Sort"><button data-sort="price" aria-pressed="${S.sort === 'price'}">Cheapest</button><button data-sort="dist" aria-pressed="${S.sort === 'dist'}">Closest</button></div></div></div>
    ${now.length ? `<ul class="list">${now.map(card).join('')}</ul>` : ''}
    ${usual.length ? `<div class="grp">Usual prices</div><ul class="list">${usual.map(card).join('')}</ul>` : ''}
    ${!rows.length ? `<div class="empty">${empty}</div>` : ''}
    ${S.surveyDue ? `<button class="btn alt svcta" data-survey>Take the 30-second survey · +${SURVEY_POINTS} points</button>` : ''}
    <p class="note">${S.bars.length} bars in the beta. Prices can change; check with the bar.${vibeOn() && S.points ? ` You have ${S.points} points.` : ''}</p>`;
}

// "just now", "12 min ago", "2 h ago"
function ago(ts) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(ts)) / 60000));
  return m < 2 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ago';
}
// The vibe on a bar's page: crowd, cover, line and music from recent tester reports, and a button to add one.
function vibeHTML(b, t) {
  if (!vibeOn() || S.when || isOpen(b, t) === false) return '';
  const v = S.vibes.get(b.id), rows = [];
  if (v && v.crowd != null) {
    const n = Math.round(v.crowd), bd = crowdBadge(n);
    rows.push(['Crowd', `<span class="meter" style="--n:${n}" aria-hidden="true"><i></i></span><b>${n}/10</b> ${esc(crowdLabel(n))}${bd ? ' ' + bd.emoji : ''}`,
      `${v.crowdReports} report${v.crowdReports === 1 ? '' : 's'}`]);
  }
  if (v && v.cover != null) rows.push(['Cover', !v.cover ? 'No cover' : v.coverCents ? `<b>${esc(money(v.coverCents / 100))}</b> cover` : '<b>Yes</b>, price not shared yet', ago(v.coverAt)]);
  if (v && v.line != null) rows.push(['Line', v.line === 0 ? 'No line' : `<b>${esc(lineLabel(v.line))}</b> wait`, ago(v.lineAt)]);
  const music = v ? [v.genre && esc(GENRES[v.genre]), ...v.songs.map(x => '“' + esc(x) + '”')].filter(Boolean) : [];
  if (music.length) rows.push(['Music', music.join(' · '), '']);
  return `<div class="vibe"><h3>The vibe right now</h3>
    ${rows.length ? rows.map(([k, val, when]) => `<div class="vr"><span>${k}</span><span>${val}</span><small>${esc(when)}</small></div>`).join('') : '<p class="meta">No one has shared the vibe here in the last 90 minutes.</p>'}
    <button class="btn" data-vibe="${esc(b.id)}">${rows.length ? 'Share the vibe' : 'Be the first to share the vibe'} · up to +${MAX_POINTS} points</button>
    <p class="note">From testers at the bar${v ? `, last one ${esc(ago(v.last))}` : ''}.${S.points ? ` You have ${S.points} points.` : ''}</p></div>`;
}

function renderDetail(b) {
  const t = nowT();
  const closed = isOpen(b, t) === false;
  const on = closed ? [] : b.hh.filter(h => isOn(h, t)).sort(byPrice), later = b.hh.filter(h => laterToday(h, t)).sort(byPrice);
  const groups = new Map();
  for (const h of b.hh) { const k = h.days.join() + '|' + h.start + '|' + h.endLabel; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(h); }
  const row = h => `<div class="dl"><span class="em">${CATS[h.cat].emoji}</span><span><b>${esc(title(h))}</b>${h.notes ? `<small>${esc(h.notes)}</small>` : ''}</span><span class="pr">${hhPrice(h)}</span></div>`;
  const urow = u => `<div class="dl"><span class="em">${CATS[u.cat].emoji}</span><span><b>${esc(title(u))}</b>${u.notes ? `<small>${esc(u.notes)}</small>` : ''}</span><span class="pr">${esc(money(u.price))}</span></div>`;
  // Drinks on happy hour right now are listed above with the usual price crossed out, so they're left out here.
  const usual = usualPrices(b, closed ? null : t).sort((x, y) => catOrder(x.cat) - catOrder(y.cat) || x.price - y.price);
  const status = openStatus(b, t);
  const dirs = isIOS ? `https://maps.apple.com/?daddr=${b.lat},${b.lng}&q=${encodeURIComponent(b.name)}` : `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`;
  const reviews = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.name + ' ' + (b.address || CONFIG.city))}`;
  const site = /^https?:\/\//i.test(b.website || '') ? b.website : b.website ? 'https://' + b.website : '';
  const checked = b.last_checked && /^\d{4}-\d{2}-\d{2}$/.test(b.last_checked) ? new Date(b.last_checked + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  return `<div class="det"><button class="back" data-back>← All bars</button>
    <h2>${esc(b.name)}</h2>
    <div class="meta">${[b.neighborhood, distLabel(b)].filter(Boolean).map(esc).join(' · ')}${b.address ? '<br>' + esc(b.address) : ''}
      ${status ? '<br>' + status : ''}
      ${b.status === 'hidden' ? '<br><span class="tag">Hidden from testers</span>' : ''}</div>
    <div class="acts"><a class="btn" href="${esc(dirs)}" target="_blank" rel="noopener">Directions</a>
      <a class="btn alt" href="${esc(reviews)}" target="_blank" rel="noopener">Reviews</a>
      ${site ? `<a class="btn alt" href="${esc(site)}" target="_blank" rel="noopener">Website</a>` : ''}</div>
    ${vibeHTML(b, t)}
    ${on.length ? `<h3><span class="tag hot">On now</span> until ${esc(on[0].endLabel)}</h3>${on.map(row).join('')}` : ''}
    ${later.length ? `<h3>Happy hour later today, from ${esc(later[0].startLabel)}</h3>${later.map(row).join('')}` : ''}
    ${usual.length ? `<h3>Usual prices</h3>${usual.map(urow).join('')}` : ''}
    <h3>Happy hours every week</h3>
    ${[...groups.values()].map(g => `<div class="win${g.some(h => isOn(h, t)) ? ' on' : ''}">${esc(daysLabel(g[0].days))} · ${esc(g[0].startLabel)} – ${esc(g[0].endLabel)}</div>${g.sort(byPrice).map(row).join('')}`).join('') || '<p class="meta">No happy hour listed yet.</p>'}
    ${b.hours.length ? `<h3>Opening hours</h3>${hoursByDay(b.hours).map(g => `<div class="hr${g.days.includes(t.day) ? ' today' : ''}"><span>${esc(daysLabel(g.days))}</span><span>${esc(g.label)}</span></div>`).join('')}` : ''}
    ${b.notes ? `<p class="note">${esc(b.notes)}</p>` : ''}
    <p class="note">${checked ? `Prices checked ${esc(checked)}. ` : ''}Prices can change; check with the bar.</p></div>`;
}

function renderFilters() {
  $('#filters').innerHTML = [['all', 'All drinks'], ...FILTER_CATS.map(k => [k, CATS[k].emoji + ' ' + CATS[k].label])]
    .map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${k === 'all' ? !S.cats.length : S.cats.includes(k)}">${l}</button>`).join('');
  $('#hhOnly').setAttribute('aria-checked', S.hhOnly);
  const r = $('#max'), v = S.max ?? MAX_ANY, label = S.max == null ? 'Any price' : 'Up to ' + money(S.max);
  if (+r.value !== v) r.value = v;
  r.setAttribute('aria-valuetext', label);
  r.style.setProperty('--p', ((v - MAX_MIN) / (MAX_ANY - MAX_MIN) * 100) + '%');
  $('#maxLabel').textContent = label;
  $('#priceCtl').classList.toggle('on', S.max != null);
}
function render() {
  if (!S.loaded) return;
  renderFilters();
  $('#whenLabel').textContent = whenLabel(nowT());
  $('#when').classList.toggle('on', !!S.when);
  renderPins();
  const b = S.sel && S.bars.find(x => x.id === S.sel);
  if (S.sel && !b) S.sel = null;
  $('#sheetBody').innerHTML = b ? renderDetail(b) : renderList();
}
function select(id) {
  S.sel = id; render();
  $('#sheetBody').scrollTop = 0;
  const b = S.bars.find(x => x.id === id);
  if (b) focusBar(b);
}

/* ---------- interactions ---------- */
// Drink types toggle on and off, so testers can pick several (beer and wine). "All drinks" clears the choice.
$('#filters').addEventListener('click', e => {
  const c = e.target.closest('[data-f]'); if (!c) return;
  const f = c.dataset.f, on = new Set(f === 'all' ? [] : S.cats);
  if (f !== 'all') { if (on.has(f)) on.delete(f); else on.add(f); }
  S.cats = FILTER_CATS.filter(k => on.has(k));
  if (S.cats.length === FILTER_CATS.length) S.cats = [];
  store.set('bh-cats', S.cats); render();
});
const setHHOnly = on => { S.hhOnly = on; store.set('bh-hhonly', on); render(); };
$('#hhOnly').addEventListener('click', () => setHHOnly(!S.hhOnly));
let raf = 0;
$('#max').addEventListener('input', e => {
  const v = +e.target.value;
  S.max = v >= MAX_ANY ? null : v; store.set('bh-max', S.max);
  cancelAnimationFrame(raf); raf = requestAnimationFrame(render);
});
const setMax = v => { S.max = v; store.set('bh-max', v); render(); };
$('#sheetBody').addEventListener('click', e => {
  const c = e.target.closest('button'); if (!c) return;
  if (c.dataset.bar) select(c.dataset.bar);
  else if (c.dataset.sort) { S.sort = c.dataset.sort; if (S.sort === 'dist' && !S.me) locate(); else render(); }
  else if ('back' in c.dataset) { S.sel = null; render(); }
  else if ('hideinstall' in c.dataset) { store.set('bh-install-done', true); render(); }
  else if ('openwhen' in c.dataset) openWhen();
  else if ('anyprice' in c.dataset) setMax(null);
  else if ('hhoff' in c.dataset) setHHOnly(false);
  else if (c.dataset.vibe) openVibe(c.dataset.vibe);
  else if ('survey' in c.dataset) openSurvey();
  else if (c.id === 'retry') refresh();
});
const sheet = $('#sheet');
const setSheet = s => { sheet.className = s; $('#handle').setAttribute('aria-label', s === 'full' ? 'Show more of the map' : 'Show more of the list'); };
$('#handle').addEventListener('click', () => setSheet(sheet.className === 'full' ? 'peek' : 'full'));
let y0 = null;
$('#handle').addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
$('#handle').addEventListener('touchend', e => {
  if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null;
  if (dy < -30) setSheet('full'); else if (dy > 30) setSheet('peek');
});

function locate(quiet) {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(p => {
    S.me = [p.coords.latitude, p.coords.longitude];
    if (!meMarker) meMarker = L.marker(S.me, { interactive: false, zIndexOffset: -100, icon: L.divIcon({ className: 'pw', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(map);
    else meMarker.setLatLng(S.me);
    S.firstFit = false;
    if (!quiet) map.setView(S.me, 15);
    S.sort = 'dist'; render();
  }, () => { if (!quiet) toast('Location is off. You can still browse the map.'); S.sort = 'price'; render(); },
  { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}
$('#locate').addEventListener('click', () => locate(false));

/* when-are-you-going picker */
let wp = null;
function openWhen() {
  const t = nowT(), today = cityNow().day;
  wp = { day: t.day, min: S.when ? t.min : Math.max(17 * 60, Math.ceil(t.min / 30) * 30) % 1440 };
  $('#whenDays').innerHTML = Array.from({ length: 7 }, (_, i) => (today + i) % 7)
    .map((d, i) => `<button data-d="${d}" aria-pressed="${d === wp.day}">${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAY_NAMES[d]}</button>`).join('');
  let o = '';
  for (let m = 0; m < 1440; m += 30) o += `<option value="${m}"${m === wp.min ? ' selected' : ''}>${timeLabel(m)}</option>`;
  $('#whenTime').innerHTML = o;
  $('#whenDlg').hidden = false;
  $('#whenApply').focus();
}
const closeWhen = () => { $('#whenDlg').hidden = true; $('#when').focus(); };
$('#when').addEventListener('click', openWhen);
$('#whenDays').addEventListener('click', e => {
  const c = e.target.closest('[data-d]'); if (!c) return;
  wp.day = +c.dataset.d;
  $('#whenDays').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === c));
});
$('#whenTime').addEventListener('change', e => { wp.min = +e.target.value; });
$('#whenApply').addEventListener('click', () => {
  const n = cityNow();
  S.when = wp.day === n.day && Math.abs(wp.min - n.min) < 30 ? null : { ...wp };
  closeWhen(); render();
});
$('#whenNow').addEventListener('click', () => { S.when = null; closeWhen(); render(); });
$('#whenDlg').addEventListener('click', e => { if (e.target.id === 'whenDlg') closeWhen(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('#surveyDlg').hidden) surveyLater(); else if (!$('#vibeDlg').hidden) closeVibe(); else if (!$('#whenDlg').hidden) closeWhen();
});

/* ---------- vibe reports ---------- */
async function loadVibes() {
  if (!vibeOn() || document.hidden) return;
  try { S.vibes = await fetchVibes(); if (S.loaded) render(); }
  catch (e) { console.warn('Vibe reports unavailable:', e.message); } // keep the last ones we had
}
const here = () => new Promise((ok, fail) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }) // a fresh fix: someone who just walked in shouldn't get the one from down the street
  : fail(new Error('no location')));
// The report form. vf holds the answers; null means not answered.
let vf = null, vfFrom = null;
async function openVibe(id) {
  const b = S.bars.find(x => x.id === id); if (!b) return;
  vfFrom = document.activeElement;
  // Reports are only for people at the bar, so points can't be earned from the couch. The team preview skips the check.
  const radius = CONFIG.vibe.radiusM ?? 200;
  if (radius > 0 && !PREVIEW) {
    toast("Checking that you're at the bar…");
    let pos;
    try { pos = await here(); }
    catch { return toast("Turn on location to share the vibe. It only checks that you're at the bar, and stays on your phone."); }
    const d = distM([pos.coords.latitude, pos.coords.longitude], [b.lat, b.lng]);
    if (d > radius + Math.min(pos.coords.accuracy || 0, 100)) {
      return toast(`Share the vibe when you're at ${b.name}. You're ${d < 400 ? 'a block or two' : 'about ' + (d / 1609.34).toFixed(1) + ' mi'} away.`);
    }
    $('#toast').hidden = true;
  }
  vf = { bar: b.id, crowd: null, cover: null, line: null, genre: null, song: '' };
  $('#vibeBar').textContent = b.name;
  $('#crowd').value = 5; $('#coverIn').value = ''; $('#songIn').value = '';
  $('#lineOpts').innerHTML = LINES.map(([m, l]) => `<button data-line="${m}" aria-pressed="false">${l}</button>`).join('');
  $('#genreOpts').innerHTML = Object.entries(GENRES).map(([k, l]) => `<button data-genre="${k}" aria-pressed="false">${esc(l)}</button>`).join('');
  renderVibeForm();
  $('#vibeDlg').hidden = false;
  $('#crowd').focus();
  myPoints().then(p => { S.points = +p || 0; store.set('bh-points', S.points); renderVibeForm(); }).catch(() => { });
}
function renderVibeForm() {
  const c = vf.crowd;
  $('#crowd').classList.toggle('unset', c == null);
  $('#crowdLabel').textContent = c == null ? 'Slide to choose' : `${c} · ${crowdLabel(c)}${crowdBadge(c) ? ' ' + crowdBadge(c).emoji : ''}`;
  $('#crowd').setAttribute('aria-valuetext', c == null ? 'Not chosen' : `${c} out of 10, ${crowdLabel(c)}`);
  $('#coverOpts').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.cover === '0' ? vf.cover === 0 : vf.cover === 'paid'));
  $('#coverAmt').hidden = vf.cover !== 'paid';
  $('#lineOpts').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', +x.dataset.line === vf.line));
  $('#genreOpts').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.genre === vf.genre));
  $('#vibePts').textContent = `${POINTS.crowd} points for the crowd, plus ${POINTS.detail} each for the cover, line and music.${S.points ? ` You have ${S.points}.` : ''}`;
  $('#vibeSend').textContent = `Send · +${pointsFor(vf)} points`;
  $('#vibeSend').disabled = c == null;
  $('#vibeErr').hidden = true;
}
function closeVibe() { $('#vibeDlg').hidden = true; vf = null; vfFrom?.focus?.(); }
$('#crowd').addEventListener('input', e => { vf.crowd = +e.target.value; renderVibeForm(); });
$('#songIn').addEventListener('input', e => { if (vf) { vf.song = e.target.value.trim(); renderVibeForm(); } });
$('#vibeDlg').addEventListener('click', e => {
  if (e.target.id === 'vibeDlg' || e.target.id === 'vibeCancel') return closeVibe();
  const c = e.target.closest('button'); if (!c || !vf) return;
  // tapping a chosen answer again clears it
  if (c.dataset.cover) { const v = c.dataset.cover === '0' ? 0 : 'paid'; vf.cover = vf.cover === v ? null : v; renderVibeForm(); if (vf.cover === 'paid') $('#coverIn').focus(); }
  else if (c.dataset.line) { const v = +c.dataset.line; vf.line = vf.line === v ? null : v; renderVibeForm(); }
  else if (c.dataset.genre) { const v = c.dataset.genre; vf.genre = vf.genre === v ? null : v; renderVibeForm(); }
  else if (c.id === 'vibeSend') submitVibe();
});
async function submitVibe() {
  const err = m => { $('#vibeErr').textContent = m; $('#vibeErr').hidden = false; };
  // the cover price is optional: "There's a cover" with the box left empty is still useful
  const cover = vf.cover == null ? null : vf.cover === 'paid';
  let coverCents = null;
  const amt = $('#coverIn').value.trim();
  if (cover && amt) {
    const m = amt.match(/^\$?\s*(\d{1,3}(?:\.\d{1,2})?)$/);
    if (!m || +m[1] > 200) return err('Enter the cover price like $10, or leave it empty.');
    coverCents = Math.round(+m[1] * 100) || null;
  }
  const song = $('#songIn').value.trim().replace(/\s+/g, ' ');
  if (/https?:|www\./i.test(song)) return err('Just the song or artist name, please: no links.');
  const btn = $('#vibeSend'); btn.disabled = true; btn.textContent = 'Sending…';
  try {
    const r = await sendVibe({ bar: vf.bar, crowd: vf.crowd, cover, coverCents, line: vf.line, genre: vf.genre, song: song || null });
    if (!r.ok) {
      renderVibeForm();
      return err(r.error === 'too_soon' ? "You shared the vibe here less than 20 minutes ago. Try again a bit later."
        : "You've shared a lot of reports this hour. Try again later.");
    }
    S.points = r.points; store.set('bh-points', r.points);
    closeVibe();
    toast(`Thanks! +${r.earned} points · ${r.points} total`);
    await loadVibes();
  } catch {
    renderVibeForm(); err("Couldn't send your report. Check your connection and try again.");
  }
}

/* ---------- the new-user survey ---------- */
// Phones that haven't answered see it once the app has loaded. "Not now" puts it off until the next day
// (DC time), and a button at the bottom of the list stays until they answer. It stays hidden while the
// database can't be reached or doesn't have the survey yet (setup.sql not run again since it was added).
// iPhone Safari keeps separate storage from the Home Screen app, so while the "Add to Home Screen" tip is
// showing, the survey waits for the installed app instead of popping up twice.
const todayDC = () => new Date().toLocaleDateString('en-CA', { timeZone: CONFIG.timeZone });
let sv = null, svFrom = null;
async function checkSurvey() {
  if (!vibeOn() || store.get('bh-survey', null) === 'done') return;
  let done;
  try { done = await surveyDone(); } catch { return; }
  if (done) return store.set('bh-survey', 'done');
  S.surveyDue = true; render();
  const installing = isIOS && !standalone && !store.get('bh-install-done', false);
  if (!installing && store.get('bh-survey-later', '') !== todayDC() && $('#vibeDlg').hidden && $('#whenDlg').hidden) openSurvey();
}
function openSurvey() {
  svFrom = document.activeElement;
  sv = { drinks: [], price: null, priorities: [] };
  const chip = (k, label, plain) => `<button data-key="${k}" data-label="${esc(plain)}" aria-pressed="false"><b class="rk" aria-hidden="true" hidden></b>${esc(label)}</button>`;
  $('#svDrinks').innerHTML = FILTER_CATS.map(k => chip(k, CATS[k].emoji + ' ' + CATS[k].label, CATS[k].label)).join('');
  $('#svPrio').innerHTML = PRIORITIES.map(([k, em, l]) => chip(k, em + ' ' + l, l)).join('');
  $('#svPrice').innerHTML = PRICE_RANGES.map(([k, l]) => `<button data-key="${k}" aria-pressed="false">${esc(l)}</button>`).join('');
  $('#svIntro').textContent = `Four quick questions so we can make Barhop better for you. You get ${SURVEY_POINTS} points for answering.`;
  $('#svFav').value = '';
  renderSurvey();
  $('#surveyDlg').hidden = false;
  $('#svTitle').focus();
}
function renderSurvey() {
  // tapping in order ranks: each chosen chip shows its number
  const ranked = (box, list) => $(box).querySelectorAll('button').forEach(b => {
    const i = list.indexOf(b.dataset.key), rk = b.querySelector('.rk');
    b.setAttribute('aria-pressed', i >= 0); rk.hidden = i < 0; rk.textContent = i + 1;
    b.setAttribute('aria-label', b.dataset.label + (i >= 0 ? `, number ${i + 1}` : ''));
  });
  ranked('#svDrinks', sv.drinks); ranked('#svPrio', sv.priorities);
  $('#svPrice').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.key === sv.price));
  $('#svSend').textContent = `Send · +${SURVEY_POINTS} points`;
  $('#svSend').disabled = !(sv.drinks.length && sv.price && sv.priorities.length);
  $('#svErr').hidden = true;
}
function closeSurvey() { $('#surveyDlg').hidden = true; sv = null; svFrom?.focus?.(); }
function surveyLater() {
  store.set('bh-survey-later', todayDC()); closeSurvey();
  toast("No problem, we'll ask again tomorrow.");
}
$('#surveyDlg').addEventListener('click', e => {
  if (e.target.id === 'surveyDlg' || e.target.id === 'svLater') return surveyLater();
  const c = e.target.closest('button'); if (!c || !sv) return;
  const box = c.parentElement.id;
  if (box === 'svDrinks' || box === 'svPrio') {
    const list = box === 'svDrinks' ? sv.drinks : sv.priorities, i = list.indexOf(c.dataset.key);
    if (i >= 0) list.splice(i, 1); else list.push(c.dataset.key);
    renderSurvey();
  } else if (box === 'svPrice') { sv.price = sv.price === c.dataset.key ? null : c.dataset.key; renderSurvey(); }
  else if (c.id === 'svSend') submitSurvey();
});
async function submitSurvey() {
  const err = m => { $('#svErr').textContent = m; $('#svErr').hidden = false; };
  const favorite = $('#svFav').value.trim().replace(/\s+/g, ' ');
  if (/https?:|www\./i.test(favorite)) return err('Just the drink, please: no links.');
  // with two of the three priorities ranked, the last one is implied
  const all = PRIORITIES.map(p => p[0]);
  const priorities = sv.priorities.length === all.length - 1 ? [...sv.priorities, all.find(k => !sv.priorities.includes(k))] : sv.priorities;
  const btn = $('#svSend'); btn.disabled = true; btn.textContent = 'Sending…';
  try {
    const r = await sendSurvey({ drinks: sv.drinks, favorite, price: sv.price, priorities });
    store.set('bh-survey', 'done'); S.surveyDue = false;
    S.points = r.points; store.set('bh-points', r.points);
    closeSurvey(); render();
    toast(r.earned ? `Thanks! +${r.earned} points · ${r.points} total` : 'Thanks! Your answers are saved.');
  } catch {
    renderSurvey(); err("Couldn't send your answers. Check your connection and try again.");
  }
}

let tt = 0;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => { el.hidden = true; }, 3500); }

/* ---------- start ---------- */
initMap();
refresh();
loadVibes();
setTimeout(checkSurvey, 1200); // after the map and prices have appeared
setInterval(() => { if (!document.hidden) { refresh(); loadVibes(); if (!S.when) render(); } }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); loadVibes(); render(); } });
try { navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted') locate(true); }).catch(() => { }); } catch { }
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { });
