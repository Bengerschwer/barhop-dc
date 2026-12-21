// Reads a bar's own website the polite way: follows robots.txt, waits between requests, says who it
// is, and only opens a handful of pages likely to list drinks (happy hour, specials, drinks menu),
// plus PDF or image menus they link to. Returns page text and files for the price reader.
import { USER_AGENT, sleep } from './lib.mjs';

const BOT = 'BarhopDCBot';
// Files go to Gemini inline, base64-encoded (a third bigger), so all files together stay well under its request size limit
const LIMITS = { pages: 6, files: 4, pdfs: 3, htmlBytes: 3e6, pdfBytes: 10e6, imageBytes: 3.5e6, filesBytes: 12e6, pageChars: 30000, totalChars: 100000 };
const GAP_MS = +(process.env.CRAWL_GAP_MS ?? 1500);
// Sites the reader never opens: Google (Maps), Yelp and Boozy, whose listings we don't copy, plus logins,
// ordering apps and link lists that need JavaScript. Checked for the bar's website and every link on it.
const SKIP_HOSTS = /(^|\.)((facebook|instagram|twitter|x|tiktok|yelp|tripadvisor|google|linktr|opentable|resy|doordash|ubereats|grubhub|seamless)\.[a-z]{2,}(\.[a-z]{2})?|goo\.gl|g\.page)$|boozy/i;
const IMAGE = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

const lastHit = new Map();
async function politeFetch(url, maxBytes) {
  const host = new URL(url).host;
  const wait = (lastHit.get(host) || 0) + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(host, Date.now());
  const r = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/pdf,image/*;q=0.9,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  lastHit.set(host, Date.now());
  const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!r.ok) { r.body?.cancel(); return { url: r.url || url, status: r.status, type }; }
  if (+r.headers.get('content-length') > maxBytes) { r.body?.cancel(); return { url: r.url || url, status: r.status, type, tooBig: true }; }
  const chunks = []; let n = 0;
  for await (const c of r.body) { n += c.length; if (n > maxBytes) { return { url: r.url || url, status: r.status, type, tooBig: true }; } chunks.push(c); }
  return { url: r.url || url, status: r.status, type, body: Buffer.concat(chunks) };
}

/* ---------- robots.txt ---------- */

const robotsCache = new Map();
async function robots(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let rules = { allow: [], disallow: [] };
  try {
    const r = await politeFetch(origin + '/robots.txt', 512e3);
    if (r.status === 401 || r.status === 403) rules = { allow: [], disallow: ['/'] };
    else if (r.body && r.status < 300) rules = parseRobots(r.body.toString('utf8'));
  } catch { /* no robots.txt: everything allowed */ }
  robotsCache.set(origin, rules);
  return rules;
}
// The group for our bot if there is one, else the "*" group
export function parseRobots(text) {
  const groups = []; let g = null, lastWasAgent = false;
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) { g = { agents: [], allow: [], disallow: [] }; groups.push(g); }
      g.agents.push(val.toLowerCase()); lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!g) continue;
      if (key === 'allow' && val) g.allow.push(val);
      if (key === 'disallow' && val) g.disallow.push(val);
    }
  }
  const mine = groups.filter(x => x.agents.some(a => a !== '*' && BOT.toLowerCase().startsWith(a)));
  const pick = mine.length ? mine : groups.filter(x => x.agents.includes('*'));
  return { allow: pick.flatMap(x => x.allow), disallow: pick.flatMap(x => x.disallow) };
}
const ruleRe = p => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
export function allowed(rules, path) {
  const hit = list => list.filter(p => ruleRe(p).test(path)).reduce((a, p) => Math.max(a, p.length), -1);
  const a = hit(rules.allow), d = hit(rules.disallow);
  return d < 0 || a >= d; // longest match wins, ties go to Allow
}

/* ---------- HTML ---------- */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', bull: '•', middot: '·', eacute: 'é', egrave: 'è', ntilde: 'ñ', frac12: '½', cent: '¢', dollar: '$', times: '×', reg: '®', trade: '™', copy: '©' };
export const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); try { return String.fromCodePoint(n); } catch { return m; } }
  return ENTITIES[e.toLowerCase()] ?? m;
});

export function htmlToText(html) {
  const ld = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1].trim()).filter(Boolean);
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim());
  let t = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|svg|template|head|iframe|canvas)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<img\b[^>]*\balt=["']([^"']{3,})["'][^>]*>/gi, ' [image: $1] ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|header|footer|ul|ol|table|dd|dt|blockquote|figcaption)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ');
  t = decode(t).replace(/[ \t\f\v\u00a0]+/g, ' ').split('\n').map(l => l.trim()).filter(Boolean)
    .filter((l, i, a) => l !== a[i - 1]).join('\n');
  if (ld.length) t += '\n\nStructured data on this page:\n' + ld.join('\n').replace(/\s+/g, ' ').slice(0, 6000);
  return { title, text: t };
}

function links(html, base) {
  const out = [];
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (href) out.push({ href: decode(href), label: decode(m[2].replace(/<img\b[^>]*\balt=["']([^"']*)["'][^>]*>/gi, ' $1 ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() });
  }
  for (const m of html.matchAll(/<img\b([^>]*)>/gi)) {
    const src = m[1].match(/\b(?:data-src|src)\s*=\s*["']([^"']+)["']/i)?.[1], alt = m[1].match(/\balt\s*=\s*["']([^"']*)["']/i)?.[1] || '';
    if (src && !src.startsWith('data:')) out.push({ href: decode(src), label: decode(alt), img: true });
  }
  return out.flatMap(l => { try { const u = new URL(l.href, base); u.hash = ''; return /^https?:$/.test(u.protocol) ? [{ ...l, url: u.href }] : []; } catch { return []; } });
}

const site = host => host.replace(/^www\./, '').split('.').slice(-2).join('.');
const fileKind = url => { const ext = new URL(url).pathname.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]; return ext === 'pdf' ? 'pdf' : IMAGE[ext] ? 'image' : null; };

// How likely a link is to have drink prices
function score({ url, label, img }) {
  const s = (label + ' ' + decodeURIComponent(new URL(url).pathname)).toLowerCase();
  if (/career|jobs?\b|gift|reserv|private|catering|press|contact|order|cart|login|account|shop|merch|donat|privacy|terms|accessib|wp-content\/themes|logo|icon|favicon/.test(s)) return -1;
  let n = 0;
  if (/happy[\s_+-]*hour|happyhour|\bhh\b/.test(s)) n += 10;
  if (/special|deal|discount|promo/.test(s)) n += 5;
  if (/drink|cocktail|beer|wine|bar[\s_+-]*menu|beverage|spirits|draft|draught/.test(s)) n += 4;
  if (/menu/.test(s)) n += 3;
  if (/brunch|food|dinner|lunch|events?\b/.test(s)) n += 1;
  if (img && n < 6) return -1; // only images that look like a drinks or happy hour menu
  return n;
}

// -> { pages: [{url, title, text}], files: [{url, kind, media, data, bytes}], visited: [url], notes: [..], result }
export async function readSite(start, log = () => {}) {
  const pages = [], files = [], notes = [], visited = [];
  let total = 0, fileBytes = 0, blocked = 0, failed = 0, firstStatus = null, htmlSeen = 0;
  let startUrl;
  try { startUrl = new URL(/^https?:\/\//i.test(start) ? start : 'https://' + start); } catch { return { pages, files, visited, notes: [`"${start}" isn't a web address`], result: 'no-website' }; }
  if (SKIP_HOSTS.test(startUrl.host)) return { pages, files, visited, notes: [`${startUrl.host} is on the reader's skip list (Google Maps, Yelp, Boozy, social media, ordering sites): add the bar's own website in the editor`], result: 'no-website' };
  const home = site(startUrl.host);
  const queue = [{ url: startUrl.href, n: 100, depth: 0 }], seen = new Set([startUrl.href]);

  while (queue.length && (pages.length < LIMITS.pages || queue.some(q => q.file))) {
    queue.sort((a, b) => b.n - a.n);
    const q = queue.shift();
    if (!q.file && pages.length >= LIMITS.pages) continue;
    if (q.file && (files.length >= LIMITS.files || (q.file === 'pdf' && files.filter(f => f.kind === 'pdf').length >= LIMITS.pdfs))) continue;
    const u = new URL(q.url);
    if (!allowed(await robots(u.origin), u.pathname + u.search)) { blocked++; notes.push(`robots.txt asks bots not to open ${u.pathname}`); continue; }
    let r;
    const max = q.file === 'pdf' ? LIMITS.pdfBytes : q.file === 'image' ? LIMITS.imageBytes : LIMITS.htmlBytes;
    try { r = await politeFetch(q.url, max); }
    catch (e) { failed++; notes.push(`couldn't open ${q.url} (${e.name === 'TimeoutError' ? 'timed out' : e.cause?.code || e.message})`); if (q.depth === 0) firstStatus = 'unreachable'; continue; }
    visited.push(r.url);
    if (q.depth === 0) firstStatus = r.status;
    if (r.tooBig) { notes.push(`${r.url} is too big to read`); continue; }
    if (!r.body) { failed++; notes.push(`${r.url} answered ${r.status}`); continue; }

    const kind = r.type === 'application/pdf' ? 'pdf' : Object.values(IMAGE).includes(r.type) ? 'image' : /html|xml/.test(r.type) || !r.type ? 'html' : null;
    if (kind === 'pdf' || kind === 'image') {
      if (files.length >= LIMITS.files || fileBytes + r.body.length > LIMITS.filesBytes) { notes.push(`skipped ${r.url}: enough files already`); continue; }
      files.push({ url: r.url, kind, media: kind === 'pdf' ? 'application/pdf' : r.type, data: r.body.toString('base64'), bytes: r.body.length });
      fileBytes += r.body.length;
      log(`  ${kind} ${r.url} (${Math.round(r.body.length / 1024)} KB)`);
      continue;
    }
    if (kind !== 'html') continue;
    htmlSeen++;
    const html = r.body.toString('utf8');
    const { title, text } = htmlToText(html);
    const keep = text.slice(0, Math.max(0, Math.min(LIMITS.pageChars, LIMITS.totalChars - total)));
    if (keep) { pages.push({ url: r.url, title, text: keep }); total += keep.length; }
    log(`  page ${r.url} (${text.length} characters)`);
    if (q.depth >= 2) continue;
    for (const l of links(html, r.url)) {
      if (seen.has(l.url)) continue;
      const file = fileKind(l.url), n = score(l);
      const same = site(new URL(l.url).host) === home;
      // Other sites only for menu files (PDFs on Squarespace or Wix servers are common)
      if (n <= 0 || (!same && !file) || (l.img && !file) || SKIP_HOSTS.test(new URL(l.url).host)) continue;
      seen.add(l.url);
      queue.push({ url: l.url, n: n + (file ? 1 : 0) - q.depth, depth: q.depth + 1, file });
    }
  }
  const chars = pages.reduce((s, p) => s + p.text.length, 0);
  const result = pages.length || files.length || htmlSeen
    ? (chars < 400 && !files.length ? 'no-text' : 'ok')
    : firstStatus === 401 || firstStatus === 403 || (blocked && !failed) ? 'blocked'
      : firstStatus === 404 || firstStatus === 410 ? 'not-found' : 'unreachable';
  if (result === 'no-text') notes.push('the site shows almost no text without JavaScript, so a teammate needs to look at it in a browser');
  return { pages, files, visited, notes, result };
}
