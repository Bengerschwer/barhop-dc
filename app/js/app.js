import { CONFIG } from './config.js';
import { CATS, FILTER_CATS, DAYS, DAY_NAMES, buildModel, headline, isOn, laterToday, matches, byPrice, daysLabel, timeLabel } from './data.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };

const PREVIEW = new URLSearchParams(location.search).has('preview'); // team view: also shows bars marked hidden
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;

const S = { bars: [], filter: store.get('bh-filter', 'all'), sort: 'price', sel: null, when: null, me: null, version: null, loaded: false, firstFit: true };
if (!['all', ...FILTER_CATS].includes(S.filter)) S.filter = 'all';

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
function miles(b) {
  if (!S.me) return null;
  const R = 3958.8, r = x => x * Math.PI / 180, dLa = r(b.lat - S.me[0]), dLo = r(b.lng - S.me[1]);
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(r(S.me[0])) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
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
      if (!first) toast('Happy hours updated');
      return;
    }
  } catch { /* no version file (local dev) or offline: fall through */ }
  try { await loadData(); }
  catch (e) {
    if (!S.loaded) $('#sheetBody').innerHTML = `<div class="empty"><h2>Can't load happy hours</h2><p>Check your connection and try again.</p><button class="btn" id="retry">Try again</button></div>`;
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
function pinHTML(hl, sel) {
  if (!hl) return `<div class="pin off${sel ? ' sel' : ''}"></div>`;
  return `<div class="pin ${hl.state}${sel ? ' sel' : ''}"><span>${CATS[hl.h.cat].emoji}</span>${esc(hl.h.deal.short)}</div>`;
}
function renderPins() {
  const t = nowT(), seen = new Set();
  for (const b of S.bars) {
    const hl = headline(b, t, S.filter), sel = S.sel === b.id;
    if (!hl && !sel && S.filter !== 'all') continue;
    seen.add(b.id);
    const icon = L.divIcon({ className: 'pw', html: pinHTML(hl, sel), iconSize: hl ? [96, 46] : [20, 22], iconAnchor: hl ? [48, 46] : [10, 22] });
    let m = markers.get(b.id);
    if (!m) {
      m = L.marker([b.lat, b.lng], { icon, title: b.name, keyboard: true }).addTo(map);
      m.on('click', e => { L.DomEvent.stopPropagation(e); select(b.id); });
      markers.set(b.id, m);
    } else { m.setLatLng([b.lat, b.lng]); m.setIcon(icon); }
    m.setZIndexOffset(sel ? 2000 : hl?.state === 'now' ? 1000 : hl ? 500 : 0);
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
const strike = h => h.reg && h.deal.kind === 'fixed' && h.reg.value > h.deal.value ? `<s>${esc(h.reg.long)}</s>` : '';

function installTip() {
  if (!isIOS || standalone || store.get('bh-install-done', false)) return '';
  return `<div class="install"><div><b>Add Barhop to your Home Screen.</b> In Safari, tap Share
    <svg viewBox="0 0 24 24" aria-label="Share icon"><path d="M12 3v12M8 7l4-4 4 4M5 11v9h14v-9"/></svg> then <b>Add to Home Screen</b>.</div>
    <button data-hideinstall aria-label="Dismiss">×</button></div>`;
}

function renderList() {
  const t = nowT();
  if (!S.bars.length) return installTip() + `<div class="empty"><h2>Happy hours are on their way</h2><p>We're adding ${esc(CONFIG.city)} bars now. This page updates by itself as they go live.</p></div>`;
  const rows = S.bars.map(b => ({ b, hl: headline(b, t, S.filter), d: miles(b) })).filter(r => r.hl);
  const sortFn = (a, c) => S.sort === 'dist' && S.me ? a.d - c.d : byPrice(a.hl.h, c.hl.h) || (a.d ?? 0) - (c.d ?? 0);
  const now = rows.filter(r => r.hl.state === 'now').sort(sortFn);
  const later = rows.filter(r => r.hl.state === 'later').sort((a, c) => a.hl.h.start - c.hl.h.start || sortFn(a, c));
  const card = ({ b, hl: { h, state } }) => `<li><button class="card" data-bar="${esc(b.id)}">
    <span class="em">${CATS[h.cat].emoji}</span>
    <span><b>${esc(title(h))}</b><small>${esc(b.name)}${b.neighborhood ? ' · ' + esc(b.neighborhood) : ''}${S.me ? ' · ' + distLabel(b) : ''}</small>
    ${state === 'now' ? `<em>Until ${esc(h.endLabel)}</em>` : `<em class="c">Starts ${esc(h.startLabel)}</em>`}</span>
    <span class="pr">${esc(h.deal.long)}${strike(h)}</span></button></li>`;
  const label = S.filter === 'all' ? 'happy hours' : CATS[S.filter].label.toLowerCase() + ' deals';
  const head = now.length ? `${now.length} ${now.length === 1 ? label.replace(/s$/, '').replace('hours', 'hour') : label} on now` : `No ${label} on ${S.when ? 'then' : 'right now'}`;
  return installTip() + `<div class="sh"><h2>${esc(head)}</h2>
    <p>${esc(S.when ? whenLabel(t) : DAY_NAMES[t.day] + ' ' + timeLabel(t.min))} · <span class="dot"></span>on now <span class="dot c"></span>later today${PREVIEW ? ' · <b>team preview</b>' : ''}</p>
    <div class="sortrow"><div class="seg" role="group" aria-label="Sort"><button data-sort="price" aria-pressed="${S.sort === 'price'}">Cheapest</button><button data-sort="dist" aria-pressed="${S.sort === 'dist'}">Closest</button></div></div></div>
    ${now.length ? `<ul class="list">${now.map(card).join('')}</ul>` : ''}
    ${later.length ? `<div class="grp">Later today</div><ul class="list">${later.map(card).join('')}</ul>` : ''}
    ${!now.length && !later.length ? `<div class="empty"><p>Nothing else starts today${S.filter !== 'all' ? ' for this drink' : ''}. Pick another day or time to plan ahead.</p><button class="btn" data-openwhen>Plan ahead</button></div>` : ''}
    <p class="note">${S.bars.length} bars in the beta. Prices can change; check with the bar.</p>`;
}

function renderDetail(b) {
  const t = nowT();
  const on = b.hh.filter(h => isOn(h, t)).sort(byPrice), later = b.hh.filter(h => laterToday(h, t)).sort(byPrice);
  const groups = new Map();
  for (const h of b.hh) { const k = h.days.join() + '|' + h.start + '|' + h.endLabel; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(h); }
  const row = h => `<div class="dl"><span class="em">${CATS[h.cat].emoji}</span><span><b>${esc(title(h))}</b>${h.notes ? `<small>${esc(h.notes)}</small>` : ''}</span><span class="pr">${esc(h.deal.long)}${strike(h)}</span></div>`;
  const dirs = isIOS ? `https://maps.apple.com/?daddr=${b.lat},${b.lng}&q=${encodeURIComponent(b.name)}` : `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`;
  const reviews = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.name + ' ' + (b.address || CONFIG.city))}`;
  const site = /^https?:\/\//i.test(b.website || '') ? b.website : b.website ? 'https://' + b.website : '';
  const checked = b.last_checked && /^\d{4}-\d{2}-\d{2}$/.test(b.last_checked) ? new Date(b.last_checked + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  return `<div class="det"><button class="back" data-back>← All happy hours</button>
    <h2>${esc(b.name)}</h2>
    <div class="meta">${[b.neighborhood, distLabel(b)].filter(Boolean).map(esc).join(' · ')}${b.address ? '<br>' + esc(b.address) : ''}
      ${b.status === 'hidden' ? '<br><span class="tag">Hidden from testers</span>' : ''}</div>
    <div class="acts"><a class="btn" href="${esc(dirs)}" target="_blank" rel="noopener">Directions</a>
      <a class="btn alt" href="${esc(reviews)}" target="_blank" rel="noopener">Reviews</a>
      ${site ? `<a class="btn alt" href="${esc(site)}" target="_blank" rel="noopener">Website</a>` : ''}</div>
    ${on.length ? `<h3><span class="tag hot">On now</span> until ${esc(on[0].endLabel)}</h3>${on.map(row).join('')}` : ''}
    ${later.length ? `<h3>Later today, from ${esc(later[0].startLabel)}</h3>${later.map(row).join('')}` : ''}
    <h3>Happy hours every week</h3>
    ${[...groups.values()].map(g => `<div class="win${g.some(h => isOn(h, t)) ? ' on' : ''}">${esc(daysLabel(g[0].days))} · ${esc(g[0].startLabel)} – ${esc(g[0].endLabel)}</div>${g.sort(byPrice).map(row).join('')}`).join('') || '<p class="meta">No happy hour listed yet.</p>'}
    ${b.notes ? `<p class="note">${esc(b.notes)}</p>` : ''}
    <p class="note">${checked ? `Happy hours checked ${esc(checked)}. ` : ''}Prices can change; check with the bar.</p></div>`;
}

function renderFilters() {
  $('#filters').innerHTML = [['all', 'All drinks'], ...FILTER_CATS.map(k => [k, CATS[k].emoji + ' ' + CATS[k].label])]
    .map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${S.filter === k}">${l}</button>`).join('');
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
$('#filters').addEventListener('click', e => {
  const c = e.target.closest('[data-f]'); if (!c) return;
  S.filter = c.dataset.f; store.set('bh-filter', S.filter); render();
});
$('#sheetBody').addEventListener('click', e => {
  const c = e.target.closest('button'); if (!c) return;
  if (c.dataset.bar) select(c.dataset.bar);
  else if (c.dataset.sort) { S.sort = c.dataset.sort; if (S.sort === 'dist' && !S.me) locate(); else render(); }
  else if ('back' in c.dataset) { S.sel = null; render(); }
  else if ('hideinstall' in c.dataset) { store.set('bh-install-done', true); render(); }
  else if ('openwhen' in c.dataset) openWhen();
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
let pick = null;
function openWhen() {
  const t = nowT(), today = cityNow().day;
  pick = { day: t.day, min: S.when ? t.min : Math.max(17 * 60, Math.ceil(t.min / 30) * 30) % 1440 };
  $('#whenDays').innerHTML = Array.from({ length: 7 }, (_, i) => (today + i) % 7)
    .map((d, i) => `<button data-d="${d}" aria-pressed="${d === pick.day}">${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DAY_NAMES[d]}</button>`).join('');
  let o = '';
  for (let m = 0; m < 1440; m += 30) o += `<option value="${m}"${m === pick.min ? ' selected' : ''}>${timeLabel(m)}</option>`;
  $('#whenTime').innerHTML = o;
  $('#whenDlg').hidden = false;
  $('#whenApply').focus();
}
const closeWhen = () => { $('#whenDlg').hidden = true; $('#when').focus(); };
$('#when').addEventListener('click', openWhen);
$('#whenDays').addEventListener('click', e => {
  const c = e.target.closest('[data-d]'); if (!c) return;
  pick.day = +c.dataset.d;
  $('#whenDays').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === c));
});
$('#whenTime').addEventListener('change', e => { pick.min = +e.target.value; });
$('#whenApply').addEventListener('click', () => {
  const n = cityNow();
  S.when = pick.day === n.day && Math.abs(pick.min - n.min) < 30 ? null : { ...pick };
  closeWhen(); render();
});
$('#whenNow').addEventListener('click', () => { S.when = null; closeWhen(); render(); });
$('#whenDlg').addEventListener('click', e => { if (e.target.id === 'whenDlg') closeWhen(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#whenDlg').hidden) closeWhen(); });

let tt = 0;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => { el.hidden = true; }, 3500); }

/* ---------- start ---------- */
initMap();
refresh();
setInterval(() => { if (!document.hidden) { refresh(); if (!S.when) render(); } }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); render(); } });
try { navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted') locate(true); }).catch(() => { }); } catch { }
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { });
