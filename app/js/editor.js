// Barhop data editor: edit bars, regular prices and happy hours, then publish them as one commit
// to data/*.csv in the GitHub repository. GitHub Actions checks the data and
// redeploys the app, and testers' phones pick up the change within a minute or two.
import { CONFIG } from './config.js';
import {
  CATS, DAYS, BAR_COLUMNS, HH_COLUMNS, MENU_COLUMNS, parseCSV, toCSV, parseDays, daysLabel, parseTime, timeLabel,
  parsePrice, normCategory, buildModel, slugify, localDateISO, money, parseHours, hoursByDay,
} from './data.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } }, del(k) { try { localStorage.removeItem(k); } catch { } } };
const clone = o => JSON.parse(JSON.stringify(o));
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const FILES = { bars: 'data/bars.csv', hh: 'data/happy_hours.csv', menu: 'data/menu.csv' };

function detectRepo() {
  if (CONFIG.repo) return CONFIG.repo;
  const h = location.hostname;
  if (h.endsWith('.github.io')) {
    const owner = h.split('.')[0], seg = location.pathname.split('/').filter(Boolean)[0];
    return seg && seg !== 'editor' ? `${owner}/${seg}` : `${owner}/${h}`;
  }
  return store.get('bh-ed-repo', '');
}

const S = {
  token: store.get('bh-ed-token', ''), repo: detectRepo(), branch: CONFIG.branch || 'main',
  model: null,   // { bars: [{k, row, hours, hh:[row], menu:[row]}], headers, orphans, orphansMenu }
  base: new Map(), // k -> bar as last loaded from GitHub
  dirty: {},     // k -> 'edit' | 'new' | 'delete'
  sel: null, q: '', busy: false,
};

/* ---------- GitHub API ---------- */
async function gh(path, { method = 'GET', body, raw } = {}) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
  let r;
  try {
    r = await fetch('https://api.github.com' + path, {
      method, cache: 'no-store', signal: ctl.signal,
      headers: { Authorization: 'Bearer ' + S.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? "GitHub didn't answer within 20 seconds. Check your internet connection and try again."
      : "Couldn't reach GitHub. Check your internet connection, and turn off any content blocker or VPN that blocks api.github.com.");
  } finally { clearTimeout(timer); }
  if (!r.ok) {
    let msg = r.statusText; try { msg = (await r.json()).message || msg; } catch { }
    const e = new Error(`GitHub said: ${msg} (${r.status})`); e.status = r.status; throw e;
  }
  return raw ? r.text() : r.status === 204 ? null : r.json();
}
async function fetchRemote() {
  const ref = await gh(`/repos/${S.repo}/git/ref/heads/${S.branch}`);
  const sha = ref.object.sha;
  const get = p => gh(`/repos/${S.repo}/contents/${p}?ref=${sha}`, { raw: true }).catch(e => { if (e.status === 404) return ''; throw e; });
  const [b, h, m] = await Promise.all([get(FILES.bars), get(FILES.hh), get(FILES.menu)]);
  return { sha, b, h, m };
}

/* ---------- model <-> CSV ---------- */
const union = (a, b) => [...a, ...b.filter(x => !a.includes(x))];
function toModel(bText, hText, mText) {
  const B = parseCSV(bText), H = parseCSV(hText), M = parseCSV(mText || '');
  const bars = B.records.map(r => ({ k: r.id, row: { ...r }, hours: hoursRows(r.hours), hh: [], menu: [] }));
  const by = new Map(bars.map(x => [x.row.id, x])), orphans = [], orphansMenu = [];
  for (const r of H.records) { const x = by.get(r.bar_id); if (x) x.hh.push({ ...r }); else orphans.push({ ...r }); }
  for (const r of M.records) { const x = by.get(r.bar_id); if (x) x.menu.push({ ...r }); else orphansMenu.push({ ...r }); }
  return { bars, orphans, orphansMenu, headers: { bars: union(BAR_COLUMNS, B.headers), hh: union(HH_COLUMNS, H.headers), menu: union(MENU_COLUMNS, M.headers) } };
}
function serialize(m) {
  const hh = [...m.bars.flatMap(x => x.hh.map(h => ({ ...h, bar_id: x.row.id }))), ...m.orphans];
  const menu = [...m.bars.flatMap(x => (x.menu || []).map(r => ({ ...r, bar_id: x.row.id }))), ...(m.orphansMenu || [])];
  return { b: toCSV(m.bars.map(x => x.row), m.headers.bars), h: toCSV(hh, m.headers.hh), m: toCSV(menu, m.headers.menu || MENU_COLUMNS) };
}
// Put this person's changed bars on top of the latest data, so two people editing different bars never overwrite each other.
function merge(fresh, dirty, local) {
  const out = {
    bars: [...fresh.bars], orphans: [...fresh.orphans], orphansMenu: [...fresh.orphansMenu],
    headers: { bars: union(fresh.headers.bars, local.headers.bars), hh: union(fresh.headers.hh, local.headers.hh), menu: union(fresh.headers.menu, local.headers.menu || []) },
  };
  const ids = () => new Set(out.bars.map(x => x.row.id));
  for (const [k, kind] of Object.entries(dirty)) {
    const i = out.bars.findIndex(x => x.k === k);
    if (kind === 'delete') { if (i >= 0) out.bars.splice(i, 1); out.orphans = out.orphans.filter(o => o.bar_id !== k); out.orphansMenu = out.orphansMenu.filter(o => o.bar_id !== k); continue; }
    const mine = local.bars.find(x => x.k === k); if (!mine) continue;
    const c = clone(mine);
    if (kind === 'new') {
      const taken = ids(); let id = slugify(c.row.name), n = 2;
      while (taken.has(id)) id = slugify(c.row.name) + '-' + n++;
      c.row.id = id; c.k = id; out.bars.push(c);
    } else if (i >= 0) out.bars[i] = c; else out.bars.push(c); // someone else deleted it meanwhile: keep this person's copy
  }
  return out;
}

/* ---------- loading & drafts ---------- */
const saveDraft = () => {
  const bars = S.model.bars.filter(x => S.dirty[x.k] && S.dirty[x.k] !== 'delete');
  if (Object.keys(S.dirty).length) store.set('bh-ed-draft', { repo: S.repo, dirty: S.dirty, bars }); else store.del('bh-ed-draft');
};
async function load() {
  $('#root').innerHTML = '<p class="small" style="padding:20px">Loading data from GitHub…</p>';
  const { b, h, m } = await fetchRemote();
  const fresh = toModel(b, h, m);
  S.base = new Map(fresh.bars.map(x => [x.k, clone(x)]));
  const d = store.get('bh-ed-draft', null);
  if (d && d.repo === S.repo && d.dirty) {
    S.dirty = d.dirty;
    S.model = { ...fresh, bars: [...fresh.bars] };
    for (const x of d.bars) { x.menu ||= []; if (x.hours === undefined) x.hours = hoursRows(x.row.hours); const i = S.model.bars.findIndex(y => y.k === x.k); if (i >= 0) S.model.bars[i] = x; else S.model.bars.push(x); }
    for (const k of Object.keys(S.dirty)) if (!S.model.bars.some(x => x.k === k)) delete S.dirty[k];
  } else { S.model = fresh; S.dirty = {}; }
  renderApp();
}

/* ---------- validation ---------- */
function hhProblems(h) {
  const p = [];
  const tr = (f, m) => { try { f(); } catch (e) { p.push(m || e.message); } };
  tr(() => parseDays(h.days), 'Pick at least one day');
  tr(() => parseTime(h.start), h.start ? undefined : 'Pick a start time');
  tr(() => parseTime(h.end, { end: true }), h.end ? undefined : 'Pick an end time');
  tr(() => normCategory(h.category));
  tr(() => parsePrice(h.price), h.price ? undefined : 'Enter the happy hour price, like $5, $2 off or 50% off');
  if (h.regular_price) tr(() => { if (parsePrice(h.regular_price).kind !== 'fixed') throw 0; }, 'Usual price should be a plain price like $8');
  if (h.start && h.end && !/^clos/i.test(h.end)) tr(() => { if (parseTime(h.start) === parseTime(h.end, { end: true })) throw 0; }, 'Start and end are the same time');
  return p;
}
function menuProblems(r) {
  const p = [];
  try { normCategory(r.category); } catch (e) { p.push(e.message); }
  if (!r.price) p.push('Enter the regular price, like $8');
  else { try { if (parsePrice(r.price).kind !== 'fixed') throw 0; } catch { p.push('Regular price should be a plain price like $8'); } }
  return p;
}
// Opening hours are edited as rows ({ days: 'Mon-Thu', open: '4pm', close: '12am' }) and stored in the
// bar's "hours" cell as "Mon-Thu 4pm-12am; Fri-Sat 11am-2am". x.hours is null when the cell can't be read
// (typed in a spreadsheet): then it's edited as text.
function hoursRows(text) {
  try { return parseHours(text).map(w => ({ days: daysCSV(w.days), open: timeCSV(w.start), close: timeCSV(w.end) })); } catch { return null; }
}
const syncHours = x => { if (x.hours) x.row.hours = x.hours.map(r => `${r.days || '?'} ${r.open || '?'}-${r.close || '?'}`).join('; '); };
function hoursRowProblems(r) {
  const p = [];
  if (!safeDays(r.days).length) p.push('Pick the days');
  if (!r.open) p.push('Pick when it opens');
  if (!r.close) p.push('Pick when it closes');
  return p;
}
function hoursProblems(x) {
  if (x.hours) return x.hours.flatMap(hoursRowProblems);
  try { parseHours(x.row.hours); return []; } catch (e) { return ['Opening hours: ' + e.message]; }
}
function barProblems(x) {
  const p = [];
  if (!x.row.name?.trim()) p.push('Add the bar name');
  if (!isFinite(parseFloat(x.row.lat)) || !isFinite(parseFloat(x.row.lng))) p.push('Place the bar on the map: search for it or tap the map');
  return p;
}
const hasProblems = x => barProblems(x).length || hoursProblems(x).length || x.hh.some(h => hhProblems(h).length) || (x.menu || []).some(r => menuProblems(r).length);

/* ---------- helpers ---------- */
const pad = n => String(n).padStart(2, '0');
function timeCSV(m) { const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}${mm ? ':' + pad(mm) : ''}${h < 12 ? 'am' : 'pm'}`; }
function daysCSV(d) { return daysLabel(d).replace(/–/g, '-'); }
function safeDays(s) { try { return parseDays(s); } catch { return []; } }
function timeOptions(raw, end) {
  const isClose = end && /^clos/i.test(raw || '');
  let cur = null; try { if (!isClose) cur = parseTime(raw, { end }); } catch { }
  let o = '', found = isClose || cur == null && !raw;
  if (!raw) o += '<option value="" selected>Pick a time</option>';
  for (let i = 0; i < 96; i++) {
    const m = (360 + i * 15) % 1440, sel = cur === m;
    if (sel) found = true;
    o += `<option value="${timeCSV(m)}"${sel ? ' selected' : ''}>${timeLabel(m)}</option>`;
  }
  if (end) o += `<option value="close"${isClose ? ' selected' : ''}>Close</option>`;
  if (!found) o = `<option value="${esc(raw)}" selected>${esc(raw)} (check this)</option>` + o;
  return o;
}
const cur = () => S.model.bars.find(x => x.k === S.sel);
function touch(x) {
  if (!S.dirty[x.k]) S.dirty[x.k] = 'edit';
  saveDraft(); renderList(); renderPub();
}
let tt = 0;
function toast(msg, ms = 4000) { const el = $('#toast'); el.innerHTML = msg; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => { el.hidden = true; }, ms); }

/* ---------- sign in ---------- */
// GitHub pre-fills the token form from these URL parameters (name, expiry and Contents: Read and write).
function tokenURL() {
  const owner = (S.repo || '').split('/')[0];
  return 'https://github.com/settings/personal-access-tokens/new?name=Barhop+editor&description=Lets+the+Barhop+data+editor+publish+happy+hours&expires_in=90&contents=write' + (owner ? '&target_name=' + encodeURIComponent(owner) : '');
}
function renderSignin(error = '') {
  $('#signout').hidden = true;
  $('#repoLabel').textContent = '';
  $('#root').innerHTML = `<div class="signin">
    <h2>Connect the editor to GitHub</h2>
    <p class="small" style="font-size:15px">Edits are saved to the repository's <b>data</b> folder. You need a GitHub token that can write to it. You only do this once on each device.</p>
    <ol>
      <li>Open <a href="${esc(tokenURL())}" target="_blank" rel="noopener">this pre-filled GitHub token page</a> and sign in. The name, expiry and <b>Contents: Read and write</b> are already filled in.</li>
      <li>Under <b>Repository access</b>, choose <b>Only select repositories</b>, then pick this repository in the <b>Select repositories</b> list.</li>
      <li>Scroll to <b>Permissions</b> and check that <b>Contents</b> shows <b>Read and write</b>. GitHub adds <b>Metadata: Read-only</b> by itself.</li>
      <li>Click <b>Generate token</b>, copy it and paste it below.</li>
    </ol>
    <p class="small" style="font-size:15px">Not the repository's owner? Ask the owner to add you as a collaborator, then make a <a href="https://github.com/settings/tokens/new" target="_blank" rel="noopener">classic token</a> instead with only the <b>public_repo</b> box ticked. Fine-grained tokens don't list repositories owned by other people.</p>
    <form id="signinForm">
      <label for="repoIn">Repository (owner/name)<input type="text" id="repoIn" required value="${esc(S.repo)}" placeholder="your-github-name/barhop-dc" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <label for="tokIn">Token<input type="password" id="tokIn" required placeholder="github_pat_… or ghp_…" autocomplete="off"></label>
      ${error ? `<p class="err">${esc(error)}</p>` : ''}
      <button class="btn">Connect</button>
      <p class="small">The token stays in this browser only. It is never added to the repository or shown to testers.</p>
    </form></div>`;
  $('#signinForm').addEventListener('submit', async e => {
    e.preventDefault();
    S.repo = $('#repoIn').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
    S.token = $('#tokIn').value.trim();
    try {
      const r = await gh(`/repos/${S.repo}`);
      if (r.permissions && !r.permissions.push) throw new Error("This token can read the repository but can't write to it. Set Contents to Read and write.");
      store.set('bh-ed-token', S.token); store.set('bh-ed-repo', S.repo);
      start();
    } catch (err) {
      S.token = '';
      renderSignin(err.status === 401 ? "GitHub didn't accept that token. Copy it again and paste the whole thing." : err.status === 404 ? `Can't find ${S.repo}, or the token doesn't include it. Check the name and the token's repository access.` : err.message);
    }
  });
}

/* ---------- main UI ---------- */
function renderApp() {
  $('#signout').hidden = false;
  $('#repoLabel').innerHTML = `<a href="https://github.com/${esc(S.repo)}" target="_blank" rel="noopener">${esc(S.repo)}</a>`;
  $('#root').innerHTML = `<div class="ed" id="ed"><aside class="list">
      <div class="tools"><input type="text" id="q" placeholder="Search bars" aria-label="Search bars" value="${esc(S.q)}"><button class="btn" id="addBar">+ Add bar</button></div>
      <div class="count" id="count"></div><ul id="bars"></ul></aside>
    <section class="form" id="form"></section></div>`;
  $('#q').addEventListener('input', e => { S.q = e.target.value; renderList(); });
  $('#addBar').addEventListener('click', addBar);
  $('#bars').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) selectBar(b.dataset.k); });
  if (S.sel) $('#ed').classList.add('has-sel');
  renderList(); renderForm(); renderPub();
}
function renderList() {
  const q = S.q.trim().toLowerCase();
  const bars = S.model.bars.filter(x => !q || (x.row.name + ' ' + (x.row.neighborhood || '') + ' ' + (x.row.address || '')).toLowerCase().includes(q))
    .sort((a, b) => (a.row.name || '').localeCompare(b.row.name || ''));
  const live = S.model.bars.filter(x => (x.row.status || 'live') !== 'hidden').length;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  $('#count').textContent = `${S.model.bars.length} bars · ${live} live · ${plural(S.model.bars.reduce((n, x) => n + x.menu.length, 0), 'regular price')} · ${plural(S.model.bars.reduce((n, x) => n + x.hh.length, 0), 'happy hour deal')}`;
  $('#bars').innerHTML = bars.map(x => {
    const d = S.dirty[x.k];
    return `<li><button class="row" data-k="${esc(x.k)}" aria-current="${x.k === S.sel}">
      <b>${esc(x.row.name || 'New bar')}${d === 'delete' ? '<span class="tag dirty del">Will be removed</span>' : d ? '<span class="tag dirty">Unsaved</span>' : ''}${hasProblems(x) ? '<span class="tag bad">Needs info</span>' : ''}${(x.row.status || '').toLowerCase() === 'hidden' ? '<span class="tag">Hidden</span>' : ''}</b>
      <small>${esc([x.row.neighborhood, plural(x.menu.length, 'regular price'), plural(x.hh.length, 'deal')].filter(Boolean).join(' · '))}</small></button></li>`;
  }).join('') || `<li class="small" style="padding:10px">${S.model.bars.length ? 'No bars match.' : 'No bars yet. Add the first one.'}</li>`;
}
function selectBar(k) {
  S.sel = k; $('#ed').classList.add('has-sel'); renderList(); renderForm();
  if (matchMedia('(max-width:820px)').matches) scrollTo(0, 0);
}
function addBar() {
  const k = 'new-' + Date.now().toString(36);
  S.model.bars.push({ k, row: { id: '', name: '', address: '', lat: '', lng: '', neighborhood: '', hours: '', website: '', notes: '', status: 'live', last_checked: localDateISO() }, hours: [], hh: [], menu: [] });
  S.dirty[k] = 'new'; saveDraft(); renderPub();
  selectBar(k);
  $('#f-search')?.focus();
}
const newMenu = from => ({ bar_id: '', category: from?.category || 'beer', drink: '', price: '', notes: '' });
const newHH = from => ({ bar_id: '', days: from?.days || 'Mon-Fri', start: from?.start || '4pm', end: from?.end || '7pm', category: from?.category || 'beer', drink: '', price: '', regular_price: '', notes: '' });

let emap = null, emarker = null;
function renderForm() {
  const x = cur();
  if (emap) { emap.remove(); emap = null; emarker = null; }
  if (!x) {
    $('#form').innerHTML = `<div class="blank"><h2>Pick a bar to edit, or add a new one</h2>
      <p>Each bar has a location, opening hours, its regular drink prices and any number of happy hour deals. When you're done, press <b>Publish to testers</b>. Testers see changes about a minute later.</p>
      <p><a href="https://github.com/${esc(S.repo)}/blob/${esc(S.branch)}/docs/adding-happy-hours.md" target="_blank" rel="noopener">Step-by-step guide with screenshots</a></p></div>`;
    return;
  }
  const r = x.row, deleted = S.dirty[x.k] === 'delete';
  const hoods = [...new Set(S.model.bars.map(b => b.row.neighborhood).filter(Boolean))].sort();
  $('#form').innerHTML = `
    <button class="link back" id="backList">← All bars</button>
    <div class="fh"><h2 id="fTitle">${esc(r.name || 'New bar')}</h2>
      ${S.dirty[x.k] && S.dirty[x.k] !== 'new' ? '<button class="btn alt sm" id="revert">Undo my changes</button>' : ''}
      ${deleted ? '<button class="btn sm" id="undelete">Keep this bar</button>' : `<button class="link danger" id="delBar">${S.dirty[x.k] === 'new' ? 'Discard this bar' : 'Remove bar'}</button>`}</div>
    ${deleted ? '<p class="err">This bar will be removed when you publish.</p>' : ''}
    <div class="grid">
      <label for="f-name">Bar name<input type="text" id="f-name" data-f="name" value="${esc(r.name)}" placeholder="e.g. The Copper Tap"></label>
      <div><span class="small" style="font-weight:600">Show to testers</span><br>
        <div class="seg" role="group" aria-label="Status" style="margin-top:4px"><button data-status="live" aria-pressed="${(r.status || 'live') !== 'hidden'}">Live</button><button data-status="hidden" aria-pressed="${(r.status || '').toLowerCase() === 'hidden'}">Hidden</button></div></div>
      <div class="wide"><label for="f-search">Location: paste coordinates, or search an address or bar name</label>
        <div class="find"><input type="text" id="f-search" placeholder="38.9097, -77.0316  or  1500 14th St NW" value="" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="btn alt" id="findBtn">Search</button></div>
        <div class="here"><button class="btn alt sm" id="hereBtn">Use my current location</button><span class="small">Best when you're standing at the bar's door.</span></div>
        <ul class="results" id="results" hidden></ul>
        <div id="emap"></div>
        <div class="coords" id="coords"></div></div>
      <label for="f-address">Street address<input type="text" id="f-address" data-f="address" value="${esc(r.address)}" placeholder="1500 14th St NW"></label>
      <label for="f-hood">Neighborhood<input type="text" id="f-hood" data-f="neighborhood" list="hoods" value="${esc(r.neighborhood)}" placeholder="e.g. Logan Circle"></label>
      <datalist id="hoods">${hoods.map(h => `<option value="${esc(h)}">`).join('')}</datalist>
      <label for="f-web">Website or Instagram<input type="url" id="f-web" data-f="website" value="${esc(r.website)}" placeholder="https://…" autocapitalize="off"></label>
      <label for="f-checked">Prices last checked<span style="display:flex;gap:8px"><input type="date" id="f-checked" data-f="last_checked" value="${esc(r.last_checked)}"><button class="btn alt sm" id="today" style="align-self:center">Today</button></span></label>
      <label for="f-notes" class="wide">Notes for testers (optional)<textarea id="f-notes" data-f="notes" placeholder="e.g. Happy hour is bar seating only">${esc(r.notes)}</textarea></label>
    </div>
    <h3 class="sec">Opening hours</h3>
    <p class="lead">When the bar is open. Testers see a bar's prices only while it's open. Days with no hours count as closed; add a second row for days with different hours.</p>
    <div id="hours"></div>
    <div class="addrow"><button class="btn" id="addHours">+ Add opening hours</button></div>
    <p class="small" id="hoursSum"></p>
    <h3 class="sec">Regular prices</h3>
    <p class="lead">What drinks cost outside happy hour. Testers see these on the map while the bar is open and no happy hour is on. Add a few typical drinks: a draft beer, a house cocktail, a glass of wine.</p>
    <p class="small" id="menuFromHH"></p>
    <div id="menu"></div>
    <div class="addrow"><button class="btn" id="addMenu">+ Add a regular price</button></div>
    <h3 class="sec">Happy hour deals</h3>
    <p class="lead">One card per deal. Bars with several deals at the same time (like $4 drafts and $6 wine, 4–7 PM) get one card each. New cards copy the days and times of the card above. Leave <b>Usual price</b> empty when the drink is listed under Regular prices with the same name.</p>
    <div id="hhs"></div>
    <div class="addrow"><button class="btn" id="addHH">+ Add a happy hour deal</button></div>
    <ul class="probs" id="barProbs" style="margin-top:14px"></ul>`;
  initFormMap(x);
  renderHours(); renderMenu(); renderHHs(); renderBarProbs();
}
function renderHours() {
  const x = cur();
  if (!x.hours) { // the cell couldn't be read: edit it as text
    $('#hours').innerHTML = `<label for="f-hours">Opening hours, as typed in the spreadsheet<input type="text" id="f-hours" data-f="hours" value="${esc(x.row.hours)}" placeholder="Mon-Thu 4pm-12am; Fri-Sat 11am-2am"></label>
      <ul class="probs" id="hoursProbs">${hoursProblems(x).map(m => `<li>${esc(m)}</li>`).join('')}</ul>
      <div class="addrow" style="margin-top:8px"><button class="btn alt sm" id="hoursReset">Clear and use the day and time pickers</button></div>`;
    $('#addHours').hidden = true; $('#hoursSum').textContent = '';
    return;
  }
  $('#addHours').hidden = false;
  $('#hours').innerHTML = x.hours.map((r, i) => {
    const days = safeDays(r.days);
    return `<div class="oh" data-i="${i}">
      <div class="days" role="group" aria-label="Days">${WEEK.map(d => `<button data-oday="${d}" aria-pressed="${days.includes(d)}">${DAYS[d]}</button>`).join('')}</div>
      <label>Opens<select data-o="open">${timeOptions(r.open, false)}</select></label>
      <label>Closes<select data-o="close">${timeOptions(r.close, false)}</select></label>
      <button class="rm" data-rmo="${i}" aria-label="Remove these hours" title="Remove">×</button>
      <ul class="probs">${hoursRowProblems(r).map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>`;
  }).join('') || '<p class="small">Not entered yet. Until they are, testers see this bar\'s regular prices at any time of day.</p>';
  let sum = ''; try { const w = parseHours(x.row.hours); if (w.length) sum = 'Testers see: ' + hoursByDay(w).map(g => `${daysLabel(g.days)} ${g.label === 'Closed' ? 'closed' : g.label}`).join(' · '); } catch { }
  $('#hoursSum').textContent = sum;
}
// The usual prices on happy hour cards also count as regular prices (data.js regulars()); list them so nobody types them twice.
function renderMenuNote() {
  const x = cur(); if (!x) return;
  const key = (c, d) => c + '|' + (d || '').trim().toLowerCase(), have = new Set(x.menu.map(r => key(catOf(r), r.drink)));
  const list = [];
  for (const h of x.hh) {
    let p = null; try { p = h.regular_price && parsePrice(h.regular_price); } catch { }
    const k = key(catOf(h), h.drink);
    if (!p || p.kind !== 'fixed' || have.has(k)) continue;
    have.add(k); list.push(`${h.drink || CATS[catOf(h)].label} ${money(p.value)}`);
  }
  $('#menuFromHH').textContent = list.length ? `Already counted from the happy hour cards' usual prices: ${list.join(', ')}. Add other drinks here.` : '';
}
const catSelect = (attr, cat) => `<select ${attr}>${Object.entries(CATS).map(([k, v]) => `<option value="${k}"${k === cat ? ' selected' : ''}>${v.emoji} ${v.label}</option>`).join('')}</select>`;
const drinkHint = cat => ({ cocktail: 'e.g. Mojito', wine: 'e.g. House red', seltzer: 'e.g. White Claw', spirit: 'e.g. Rail drinks', na: 'e.g. Athletic IPA', any: 'e.g. Everything' })[cat] || 'e.g. Coors Light';
function renderMenu() {
  const x = cur();
  $('#menu').innerHTML = x.menu.map((r, i) => {
    const cat = catOf(r);
    return `<div class="mi" data-i="${i}">
      <label>Drink type${catSelect('data-m="category"', cat)}</label>
      <label>Drink (optional)<input type="text" data-m="drink" value="${esc(r.drink)}" placeholder="${drinkHint(cat)}"></label>
      <label>Price<input type="text" data-m="price" value="${esc(r.price)}" placeholder="$8" inputmode="decimal"></label>
      <label>Note (optional)<input type="text" data-m="notes" value="${esc(r.notes)}" placeholder="e.g. 16 oz pour"></label>
      <button class="rm" data-rmm="${i}" aria-label="Remove this price" title="Remove">×</button>
      <ul class="probs">${menuProblems(r).map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>`;
  }).join('') || '<p class="small">No regular prices yet.</p>';
  renderMenuNote();
}
// The price a happy hour card falls back to when Usual price is empty: the regular price with the same drink name.
const menuMatch = (x, h) => h.drink && x.menu.find(r => r.drink && r.drink.trim().toLowerCase() === h.drink.trim().toLowerCase() && !menuProblems(r).length);
const usualHint = (x, h) => { const m = menuMatch(x, h); return m ? `${money(parsePrice(m.price).value)} (regular)` : '$8 (optional)'; };
function renderBarProbs() {
  const x = cur(); if (!x) return;
  const p = barProblems(x);
  $('#barProbs').innerHTML = p.map(m => `<li>${esc(m)}</li>`).join('');
  $('#fTitle').textContent = x.row.name || 'New bar';
  const lat = parseFloat(x.row.lat), lng = parseFloat(x.row.lng);
  $('#coords').textContent = isFinite(lat) && isFinite(lng) ? `Pin at ${lat.toFixed(5)}, ${lng.toFixed(5)}. Drag it or tap the map to adjust.` : 'No location yet: paste coordinates or search above, or tap the map where the bar is.';
}
function renderHHs() {
  const x = cur();
  $('#hhs').innerHTML = x.hh.map((h, i) => {
    const days = safeDays(h.days), cat = catOf(h);
    return `<div class="hh" data-i="${i}">
      <div class="pv">${pvHTML(h, i)}</div>
      <div class="days" role="group" aria-label="Days">${WEEK.map(d => `<button data-day="${d}" aria-pressed="${days.includes(d)}">${DAYS[d]}</button>`).join('')}
        <button class="q" data-qd="1,2,3,4,5">Weekdays</button><button class="q" data-qd="0,6">Weekends</button><button class="q" data-qd="0,1,2,3,4,5,6">Every day</button></div>
      <div class="g4">
        <label>Starts<select data-h="start">${timeOptions(h.start, false)}</select></label>
        <label>Ends<select data-h="end">${timeOptions(h.end, true)}</select></label>
        <label class="w2">Drink type${catSelect('data-h="category"', cat)}</label>
        <label class="w2">Specific drink (optional)<input type="text" data-h="drink" value="${esc(h.drink)}" placeholder="${drinkHint(cat)}"></label>
        <label>Happy hour price<input type="text" data-h="price" value="${esc(h.price)}" placeholder="$5, $2 off, 50% off" inputmode="text"></label>
        <label>Usual price<input type="text" data-h="regular_price" value="${esc(h.regular_price)}" placeholder="${esc(usualHint(x, h))}"></label>
        <label class="w2" style="grid-column:1/-1">Note (optional)<input type="text" data-h="notes" value="${esc(h.notes)}" placeholder="e.g. Drafts only, bar seating only"></label>
      </div>
      <ul class="probs">${probsHTML(h)}</ul></div>`;
  }).join('') || '<p class="small">No happy hour deals yet.</p>';
  renderMenuNote();
}
function catOf(h) { try { return normCategory(h.category); } catch { return 'beer'; } }
function pvHTML(h, i) {
  const cat = catOf(h);
  let price = ''; try { price = parsePrice(h.price).long; } catch { }
  let when = ''; try { when = `${daysLabel(parseDays(h.days))}, ${timeLabel(parseTime(h.start))} – ${timeLabel(parseTime(h.end, { end: true }), h.end)}`; } catch { }
  return `<span class="em">${CATS[cat].emoji}</span><span class="t">${esc(h.drink || CATS[cat].label)} ${price ? '· ' + esc(price) : ''}<br><span class="small">${esc(when)}</span></span>
    <button class="link" data-dup="${i}">Copy</button><button class="link danger" data-rm="${i}">Remove</button>`;
}
const probsHTML = h => hhProblems(h).map(m => `<li>${esc(m)}</li>`).join('');
function initFormMap(x) {
  const lat = parseFloat(x.row.lat), lng = parseFloat(x.row.lng), has = isFinite(lat) && isFinite(lng);
  emap = L.map('emap').setView(has ? [lat, lng] : CONFIG.center, has ? 17 : 13);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(emap);
  const place = (ll, pan) => {
    if (!emarker) {
      emarker = L.marker(ll, { draggable: true, icon: L.divIcon({ className: 'pw', html: '<div class="mk"></div>', iconSize: [22, 22], iconAnchor: [11, 26] }) }).addTo(emap);
      emarker.on('dragend', () => setLoc(emarker.getLatLng()));
    } else emarker.setLatLng(ll);
    if (pan) emap.setView(ll, Math.max(emap.getZoom(), 18));
  };
  if (has) place([lat, lng]);
  setTimeout(() => emap?.invalidateSize(), 50);
  emap.on('click', e => { place(e.latlng); setLoc(e.latlng); });
  initFormMap.place = place;
}
function setLoc(ll) {
  const x = cur(); x.row.lat = (+ll.lat).toFixed(6); x.row.lng = (+ll.lng).toFixed(6);
  touch(x); renderBarProbs();
}

const ABBR = { Street: 'St', Avenue: 'Ave', Road: 'Rd', Boulevard: 'Blvd', Place: 'Pl', Drive: 'Dr', Terrace: 'Ter', Court: 'Ct', Northwest: 'NW', Northeast: 'NE', Southwest: 'SW', Southeast: 'SE' };
const shortStreet = s => s.replace(/\b(Street|Avenue|Road|Boulevard|Place|Drive|Terrace|Court|Northwest|Northeast|Southwest|Southeast)\b/g, w => ABBR[w]);

/* geocoding: OpenStreetMap search, one request per button press */
async function search() {
  const q = $('#f-search').value.trim(); if (!q) return;
  const res = $('#results');
  const ll = parseCoords(q);
  if (ll) { initFormMap.place([ll.lat, ll.lng], true); setLoc(ll); res.hidden = true; fillFromReverse(ll); return; }
  res.hidden = false; res.innerHTML = '<li class="small" style="padding:10px">Searching…</li>';
  try {
    const [lng0, lat0] = [CONFIG.center[1], CONFIG.center[0]];
    const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=us&viewbox=${lng0 - 0.3},${lat0 + 0.2},${lng0 + 0.3},${lat0 - 0.2}&bounded=1&q=${encodeURIComponent(q)}`;
    const r = await fetch(u, { headers: { 'Accept-Language': 'en' } });
    const list = r.ok ? await r.json() : [];
    search.last = list;
    res.innerHTML = list.map((p, i) => `<li><button data-res="${i}">${esc(p.display_name)}</button></li>`).join('') ||
      '<li class="small" style="padding:10px">Nothing found. Try the street address, paste the bar\'s coordinates (like 38.9171, -77.0321), or tap the map where the bar is.</li>';
  } catch { res.innerHTML = '<li class="small" style="padding:10px">Search is unavailable right now. Tap the map where the bar is instead.</li>'; }
}
// Accepts "38.9171, -77.0321", Apple Maps' "38.9171° N, 77.0321° W", and full Google Maps links.
function parseCoords(q) {
  let m = q.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || q.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ||
    q.match(/[?&](?:q|ll|query|destination|daddr|sll)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i);
  let lat, lng;
  if (m) { lat = +m[1]; lng = +m[2]; }
  else if ((m = q.match(/^\s*\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?\s*\)?\s*$/i))) {
    lat = +m[1]; lng = +m[3];
    if (m[2] && /s/i.test(m[2])) lat = -Math.abs(lat);
    if (m[4] && /w/i.test(m[4])) lng = -Math.abs(lng);
  } else return null;
  if (lat < -60 && lat > -90 && lng > 20 && lng < 60) [lat, lng] = [lng, lat]; // pasted in the wrong order
  if (CONFIG.center[1] < 0 && lng > 0 && Math.abs(lng + CONFIG.center[1]) < 2) lng = -lng; // west longitude missing its minus sign
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
function useHere() {
  if (!navigator.geolocation) return toast("This browser can't share your location. Paste coordinates instead.");
  toast('Finding your location…', 15000);
  navigator.geolocation.getCurrentPosition(pos => {
    const ll = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    initFormMap.place([ll.lat, ll.lng], true); setLoc(ll); fillFromReverse(ll);
    toast(`Pin placed, accurate to about ${Math.max(1, Math.round(pos.coords.accuracy))} m. Zoom in and drag it to the door if it's off.`, 6000);
  }, () => toast('Location is off for this browser. Allow it (iPhone: Settings › Privacy › Location Services › Safari Websites), or paste coordinates instead.', 8000),
  { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}
// After pasting coordinates, look up the street address and neighborhood (only fills empty fields).
async function fillFromReverse(ll) {
  const x = cur(); if (!x || (x.row.address && x.row.neighborhood)) return;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${ll.lat}&lon=${ll.lng}`, { headers: { 'Accept-Language': 'en' } });
    if (!r.ok || cur() !== x) return;
    const a = (await r.json()).address || {};
    if (!x.row.address && (a.road || a.pedestrian)) x.row.address = [a.house_number, shortStreet(a.road || a.pedestrian)].filter(Boolean).join(' ');
    if (!x.row.neighborhood) x.row.neighborhood = a.neighbourhood || a.suburb || a.quarter || '';
    $('#f-address').value = x.row.address; $('#f-hood').value = x.row.neighborhood;
    touch(x);
  } catch { }
}
function useResult(p) {
  const x = cur(), a = p.address || {};
  const ll = { lat: +p.lat, lng: +p.lon };
  initFormMap.place([ll.lat, ll.lng], true);
  if (!x.row.address && (a.road || a.pedestrian)) x.row.address = [a.house_number, shortStreet(a.road || a.pedestrian)].filter(Boolean).join(' ');
  if (!x.row.neighborhood) x.row.neighborhood = a.neighbourhood || a.suburb || a.quarter || '';
  if (!x.row.name && p.name && p.name !== a.road) x.row.name = p.name;
  setLoc(ll);
  $('#results').hidden = true;
  $('#f-address').value = x.row.address; $('#f-hood').value = x.row.neighborhood; $('#f-name').value = x.row.name;
  renderBarProbs(); renderList();
}

/* ---------- publish bar ---------- */
function renderPub() {
  const n = Object.keys(S.dirty).length;
  $('#pub').hidden = !n;
  $('#pubErr').hidden = true;
  if (!n) return;
  const bad = S.model.bars.filter(x => S.dirty[x.k] && S.dirty[x.k] !== 'delete' && hasProblems(x));
  $('#pubMsg').textContent = `${n} bar${n === 1 ? '' : 's'} changed${bad.length ? ` · ${bad.length} still need${bad.length === 1 ? 's' : ''} info` : ''}`;
  $('#publish').disabled = S.busy || bad.length > 0;
}
async function publish() {
  if (S.busy) return;
  S.busy = true; renderPub();
  const btn = $('#publish'); btn.textContent = 'Publishing…';
  try {
    const names = Object.entries(S.dirty).map(([k, kind]) => { const x = S.model.bars.find(b => b.k === k); return (kind === 'delete' ? 'remove ' : kind === 'new' ? 'add ' : '') + (x?.row.name || k); });
    const message = ('Update prices: ' + names.join(', ')).slice(0, 120);
    let done = null;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      const remote = await fetchRemote();
      const merged = merge(toModel(remote.b, remote.h, remote.m), S.dirty, S.model);
      const out = serialize(merged);
      const errs = buildModel(out.b, out.h, out.m).problems.filter(p => p.level === 'error');
      if (errs.length) {
        $('#pubErr').innerHTML = errs.slice(0, 8).map(p => `<li>${esc(p.file)} line ${p.line}: ${esc(p.msg)}</li>`).join('');
        $('#pubErr').hidden = false;
        throw new Error('Fix the problems listed, then publish again.');
      }
      // menu.csv is new: when it doesn't exist yet and no one added regular prices, don't create it just for a header.
      const menuSame = out.m === remote.m || (!remote.m && !parseCSV(out.m).records.length);
      if (out.b === remote.b && out.h === remote.h && menuSame) { done = { merged, sha: null }; break; }
      const base = await gh(`/repos/${S.repo}/git/commits/${remote.sha}`);
      const tree = await gh(`/repos/${S.repo}/git/trees`, { method: 'POST', body: { base_tree: base.tree.sha, tree: [
        { path: FILES.bars, mode: '100644', type: 'blob', content: out.b },
        { path: FILES.hh, mode: '100644', type: 'blob', content: out.h },
        ...(menuSame ? [] : [{ path: FILES.menu, mode: '100644', type: 'blob', content: out.m }])] } });
      const commit = await gh(`/repos/${S.repo}/git/commits`, { method: 'POST', body: { message, tree: tree.sha, parents: [remote.sha] } });
      try {
        await gh(`/repos/${S.repo}/git/refs/heads/${S.branch}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
        done = { merged, sha: commit.sha };
      } catch (e) { if (e.status !== 422) throw e; /* someone published at the same moment: merge again */ }
    }
    if (!done) throw new Error('Someone else is publishing right now. Try again in a moment.');
    const selName = cur()?.row.name;
    S.model = done.merged; S.dirty = {}; store.del('bh-ed-draft');
    for (const x of S.model.bars) if (!x.hours) x.hours = hoursRows(x.row.hours); // fixed text hours go back to the pickers
    S.base = new Map(S.model.bars.map(x => [x.k, clone(x)]));
    S.sel = S.model.bars.find(x => x.row.name === selName)?.k || null;
    renderApp();
    toast(done.sha ? `Published. Testers see it in about a minute. <a href="https://github.com/${esc(S.repo)}/actions" target="_blank" rel="noopener">Watch the update</a>` : 'Nothing to publish: the data already matches.', 8000);
  } catch (e) {
    toast(esc(e.status === 401 ? 'Your GitHub token stopped working. Sign out and connect again.' : e.message), 8000);
  } finally {
    S.busy = false; btn.textContent = 'Publish to testers'; renderPub();
  }
}

/* ---------- events ---------- */
document.addEventListener('input', e => {
  const x = S.model && cur(); if (!x) return;
  const t = e.target;
  if (t.dataset.f) {
    x.row[t.dataset.f] = t.value; touch(x); renderBarProbs();
    if (t.dataset.f === 'hours') $('#hoursProbs').innerHTML = hoursProblems(x).map(m => `<li>${esc(m)}</li>`).join('');
  }
  else if (t.dataset.h && t.tagName === 'INPUT') {
    const card = t.closest('.hh'), i = +card.dataset.i; x.hh[i][t.dataset.h] = t.value; touch(x);
    card.querySelector('.pv').innerHTML = pvHTML(x.hh[i], i);
    card.querySelector('.probs').innerHTML = probsHTML(x.hh[i]);
    if (t.dataset.h === 'drink') card.querySelector('[data-h="regular_price"]').placeholder = usualHint(x, x.hh[i]);
    if (t.dataset.h === 'drink' || t.dataset.h === 'regular_price') renderMenuNote();
  }
  else if (t.dataset.m && t.tagName === 'INPUT') {
    const row = t.closest('.mi'), i = +row.dataset.i; x.menu[i][t.dataset.m] = t.value; touch(x);
    row.querySelector('.probs').innerHTML = menuProblems(x.menu[i]).map(m => `<li>${esc(m)}</li>`).join('');
    document.querySelectorAll('.hh').forEach(c => { c.querySelector('[data-h="regular_price"]').placeholder = usualHint(x, x.hh[+c.dataset.i]); });
    renderMenuNote();
  }
});
document.addEventListener('change', e => {
  const x = S.model && cur(); if (!x) return;
  const t = e.target;
  if (t.dataset.h && t.tagName === 'SELECT') { const i = +t.closest('.hh').dataset.i; x.hh[i][t.dataset.h] = t.value; touch(x); renderHHs(); }
  else if (t.dataset.m && t.tagName === 'SELECT') { const i = +t.closest('.mi').dataset.i; x.menu[i][t.dataset.m] = t.value; touch(x); renderMenu(); }
  else if (t.dataset.o) { const i = +t.closest('.oh').dataset.i; x.hours[i][t.dataset.o] = t.value; syncHours(x); touch(x); renderHours(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'f-search') { e.preventDefault(); search(); } });
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || !S.model) return;
  const x = cur();
  if (t.id === 'findBtn') search();
  else if (t.id === 'hereBtn') useHere();
  else if (t.dataset.res) useResult(search.last[+t.dataset.res]);
  else if (t.id === 'backList') { S.sel = null; $('#ed').classList.remove('has-sel'); renderList(); renderForm(); }
  else if (t.dataset.status) { x.row.status = t.dataset.status; touch(x); t.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === t)); }
  else if (t.id === 'today') { x.row.last_checked = localDateISO(); $('#f-checked').value = x.row.last_checked; touch(x); }
  else if (t.id === 'addHH') { x.hh.push(newHH(x.hh[x.hh.length - 1])); touch(x); renderHHs(); $(`.hh[data-i="${x.hh.length - 1}"] [data-h="drink"]`)?.focus(); }
  else if (t.dataset.dup) { const i = +t.dataset.dup; x.hh.splice(i + 1, 0, { ...x.hh[i] }); touch(x); renderHHs(); }
  else if (t.dataset.rm) { x.hh.splice(+t.dataset.rm, 1); touch(x); renderHHs(); }
  else if (t.id === 'addHours') {
    // A new row starts with the days no other row covers yet, so Mon–Thu then Fri–Sat takes two taps.
    const used = new Set(x.hours.flatMap(r => safeDays(r.days))), free = WEEK.filter(d => !used.has(d));
    x.hours.push({ days: free.length ? daysCSV(free) : '', open: '', close: '' }); syncHours(x); touch(x); renderHours();
  }
  else if (t.dataset.oday) {
    const r = x.hours[+t.closest('.oh').dataset.i], d = +t.dataset.oday, days = safeDays(r.days);
    const next = days.includes(d) ? days.filter(v => v !== d) : [...days, d];
    r.days = next.length ? daysCSV(next) : ''; syncHours(x); touch(x); renderHours();
  }
  else if (t.dataset.rmo) { x.hours.splice(+t.dataset.rmo, 1); syncHours(x); touch(x); renderHours(); }
  else if (t.id === 'hoursReset') { x.hours = []; x.row.hours = ''; touch(x); renderHours(); }
  else if (t.id === 'addMenu') { x.menu.push(newMenu(x.menu[x.menu.length - 1])); touch(x); renderMenu(); $(`.mi[data-i="${x.menu.length - 1}"] [data-m="drink"]`)?.focus(); }
  else if (t.dataset.rmm) { x.menu.splice(+t.dataset.rmm, 1); touch(x); renderMenu(); renderHHs(); }
  else if (t.dataset.day || t.dataset.qd) {
    const i = +t.closest('.hh').dataset.i, h = x.hh[i];
    let days = safeDays(h.days);
    if (t.dataset.qd) days = t.dataset.qd.split(',').map(Number);
    else { const d = +t.dataset.day; days = days.includes(d) ? days.filter(v => v !== d) : [...days, d]; }
    h.days = days.length ? daysCSV(days) : ''; touch(x); renderHHs();
  }
  else if (t.id === 'delBar') {
    if (S.dirty[x.k] === 'new') { S.model.bars = S.model.bars.filter(b => b.k !== x.k); delete S.dirty[x.k]; S.sel = null; $('#ed').classList.remove('has-sel'); }
    else if (confirm(`Remove ${x.row.name} from the app? Testers stop seeing it after you publish.`)) S.dirty[x.k] = 'delete';
    saveDraft(); renderList(); renderForm(); renderPub();
  }
  else if (t.id === 'undelete' || t.id === 'revert') {
    const i = S.model.bars.findIndex(b => b.k === x.k), base = S.base.get(x.k);
    if (base) S.model.bars[i] = clone(base);
    delete S.dirty[x.k]; saveDraft(); renderList(); renderForm(); renderPub();
  }
});
$('#publish').addEventListener('click', publish);
$('#discardAll').addEventListener('click', () => {
  if (!confirm('Discard all unpublished changes?')) return;
  store.del('bh-ed-draft'); S.dirty = {}; S.sel = null; start();
});
$('#signout').addEventListener('click', () => {
  if (Object.keys(S.dirty).length && !confirm('You have unpublished changes. They stay saved on this device. Sign out anyway?')) return;
  store.del('bh-ed-token'); S.token = ''; S.model = null; $('#pub').hidden = true; renderSignin();
});
window.addEventListener('beforeunload', e => { if (Object.keys(S.dirty).length) { e.preventDefault(); e.returnValue = ''; } });

async function start() {
  if (!S.token || !S.repo) return renderSignin();
  try { await load(); }
  catch (e) {
    if (e.status === 401) { store.del('bh-ed-token'); S.token = ''; return renderSignin('Your saved token stopped working (it may have expired). Connect again.'); }
    $('#root').innerHTML = `<div class="signin"><h2>Can't load the data</h2><p class="err">${esc(e.message)}</p><button class="btn" id="retryLoad">Try again</button>
      <p class="small">Repository: ${esc(S.repo)}. If this is wrong or your token changed, use Sign out (top right) and connect again.</p></div>`;
    $('#retryLoad').onclick = start;
    $('#signout').hidden = false;
  }
}
clearTimeout(window.__bhBoot);
start();
