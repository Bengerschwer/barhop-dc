// Bar finder: looks up DC bars on OpenStreetMap and plans to add the ones we don't have yet, as
// hidden rows (name, address, location, neighborhood, website, opening hours). Prices are never
// guessed here: that's the price reader's job, and a teammate checks everything before a bar goes live.
//
//   node scripts/bots/find-bars.mjs --area "Dupont Circle" --radius-km 1.5 --how-many 25 --plan plan.json
//
// --area: a DC neighborhood name or "lat,lng". Blank: the bars closest to the ones we already have.
// --restaurants: also restaurants that list a website. --plan: where to write the plan for apply.mjs.
// Map data © OpenStreetMap contributors, available under the Open Database License (ODbL).
import { writeFileSync } from 'node:fs';
import { BAR_COLUMNS } from '../../app/js/data.js';
import { readData, readTable, FILES, LOG_COLUMNS, USER_AGENT, metersBetween, sameBar, uniqueId, summary, table, args, todayDC, sleep } from './lib.mjs';
import { tryOsmHours } from './osm-hours.mjs';

const A = args();
const AREA = (A.area || process.env.AREA || '').trim();
const RADIUS_M = Math.max(200, Math.min(10000, (parseFloat(A['radius-km'] || process.env.RADIUS_KM) || 1.5) * 1000));
const HOW_MANY = Math.max(1, Math.min(200, parseInt(A['how-many'] || process.env.HOW_MANY, 10) || 25));
const RESTAURANTS = /^(1|true|yes)$/i.test(A.restaurants || process.env.RESTAURANTS || '');
const DRY = /^true$/i.test(process.env.DRY_RUN || '');                       // the workflow's "Dry run" box: only changes the summary's wording
const PLAN = A.plan || 'plan.json';
const ENDPOINTS = (process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter').split(',');
const WHITE_HOUSE = { lat: 38.8977, lng: -77.0365 };

const query = `[out:json][timeout:120];
area["ISO3166-2"="US-DC"]->.dc;
(
  nwr["amenity"~"^(bar|pub|biergarten)$"]["name"](area.dc);
  ${RESTAURANTS ? 'nwr["amenity"="restaurant"]["name"]["website"](area.dc); nwr["amenity"="restaurant"]["name"]["contact:website"](area.dc);' : ''}
);
out center;
node["place"~"^(neighbourhood|suburb|quarter)$"]["name"](area.dc);
out;`;

// Overpass is a free, shared service: an overloaded server answers 502/504, or 200/429 with an error page
// (HTML or XML) instead of JSON. Try every server, then wait and go round again, twice.
const WAITS = (process.env.OVERPASS_RETRY_SECONDS || '30,90').split(',').map(Number).filter(n => n >= 0);

// The reason on an Overpass error page, like "runtime error: Query timed out ..." or "rate_limited"
function errorPageReason(text) {
  const m = text.match(/<strong[^>]*>\s*Error\s*<\/strong>\s*:?\s*([\s\S]*?)<\/p>/i) || text.match(/<remark>\s*([\s\S]*?)<\/remark>/i) || text.match(/<title>\s*([\s\S]*?)<\/title>/i);
  if (!m) return '';
  return m[1].replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 200);
}

async function askServer(url) {
  const host = new URL(url).host;
  let r;
  try {
    r = await fetch(url, {
      method: 'POST', body: new URLSearchParams({ data: query }),
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(150000),
    });
  } catch (e) { throw new Error(`${host} ${e.name === 'TimeoutError' ? 'took too long' : `couldn't be reached (${e.cause?.code || e.message})`}`); }
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch { }
  if (!r.ok || !j) {
    const why = errorPageReason(text);
    throw new Error(`${host} answered ${r.status}${why ? `: ${why}` : j ? '' : ' with an error page instead of data'}`);
  }
  // A query that times out partway sends what it has plus a remark: that list would be incomplete
  if (/error/i.test(j.remark || '')) throw new Error(`${host}: ${String(j.remark).trim().slice(0, 200)}`);
  if (!j.elements?.length) throw new Error(`${host} found nothing (is the DC boundary missing?)`);
  return j.elements;
}

async function overpass() {
  let last;
  for (let round = 0; round <= WAITS.length; round++) {
    if (round) { console.log(`Overpass: trying again in ${WAITS[round - 1]} s`); await sleep(WAITS[round - 1] * 1000); }
    for (const url of ENDPOINTS) {
      try { return await askServer(url.trim()); }
      catch (e) { last = e; console.log(`Overpass: ${e.message}`); }
    }
  }
  throw new Error(`OpenStreetMap's Overpass service didn't answer after ${WAITS.length + 1} tries (last: ${last?.message}). It's a free, shared service that's sometimes overloaded: run Find bars again in 10 to 15 minutes.`);
}

// "Wisconsin Avenue Northwest" -> "Wisconsin Ave NW"
const ABBR = { Street: 'St', Avenue: 'Ave', Road: 'Rd', Place: 'Pl', Boulevard: 'Blvd', Drive: 'Dr', Terrace: 'Ter', Court: 'Ct', Lane: 'Ln', Circle: 'Cir', Parkway: 'Pkwy', Highway: 'Hwy', Square: 'Sq', Northwest: 'NW', Northeast: 'NE', Southwest: 'SW', Southeast: 'SE' };
const street = s => String(s || '').split(/\s+/).map(w => ABBR[w] || w).join(' ');
const address = t => t['addr:housenumber'] && t['addr:street'] ? `${t['addr:housenumber']} ${street(t['addr:street'])}` : street(t['addr:street'] || '');
function website(t) {
  let w = (t.website || t['contact:website'] || t.url || '').split(';')[0].trim();
  if (w && !/^https?:\/\//i.test(w)) w = 'https://' + w;
  try { return w ? new URL(w).href : ''; } catch { return ''; }
}
const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

async function main() {
  const { bars } = readData();
  const found = readTable(FILES.found, LOG_COLUMNS.found);
  const seenOsm = new Set(found.records.map(r => r.osm_id));
  const elements = await overpass();

  const places = elements.filter(e => e.tags?.place).map(e => ({ name: e.tags.name, lat: e.lat, lng: e.lon }));
  const candidates = elements.filter(e => e.tags?.amenity && (e.lat ?? e.center?.lat) != null).map(e => {
    const t = e.tags, lat = e.lat ?? e.center.lat, lng = e.lon ?? e.center.lon;
    return { osm: `${e.type}/${e.id}`, name: t.name.trim(), lat: +lat.toFixed(6), lng: +lng.toFixed(6), t };
  }).filter(c => !/^(no|private)$/.test(c.t.access || '') && !c.t['disused:amenity']);

  // Where to look
  let center, radius = RADIUS_M, where;
  const ll = AREA.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (ll) { center = { lat: +ll[1], lng: +ll[2] }; where = `within ${radius / 1000} km of ${AREA}`; }
  else if (AREA) {
    const q = norm(AREA);
    const p = places.find(p => norm(p.name) === q) || places.find(p => norm(p.name).startsWith(q)) || places.find(p => norm(p.name).includes(q));
    if (!p) {
      const names = [...new Set(places.map(p => p.name))].sort();
      throw new Error(`Couldn't find a DC neighborhood called "${AREA}" on OpenStreetMap. Names that work include: ${names.slice(0, 80).join(', ')}${names.length > 80 ? '…' : ''}. Or type a location like 38.9096,-77.0434.`);
    }
    center = { lat: p.lat, lng: p.lng }; where = `within ${radius / 1000} km of ${p.name}`;
  } else {
    const live = bars.records.map(r => ({ lat: +r.lat, lng: +r.lng })).filter(p => isFinite(p.lat) && isFinite(p.lng));
    center = live.length ? { lat: live.reduce((s, p) => s + p.lat, 0) / live.length, lng: live.reduce((s, p) => s + p.lng, 0) / live.length } : WHITE_HOUSE;
    radius = Infinity; where = 'closest to the bars already in the list';
  }

  const existing = bars.records.map(r => ({ id: r.id, name: r.name, lat: +r.lat, lng: +r.lng })).filter(b => isFinite(b.lat) && isFinite(b.lng));
  const taken = new Set(bars.records.map(r => r.id));
  const skipped = { known: 0, before: 0, far: 0 };
  const picked = [];
  const near = candidates.map(c => ({ ...c, d: metersBetween(center, c) })).sort((a, b) => a.d - b.d);
  for (const c of near) {
    if (c.d > radius) { skipped.far++; continue; }
    if (existing.some(b => sameBar(b, c)) || picked.some(p => sameBar(p.at, c))) { skipped.known++; continue; }
    if (seenOsm.has(c.osm)) { skipped.before++; continue; }
    if (picked.length >= HOW_MANY) continue;
    const hood = places.map(p => ({ p, d: metersBetween(p, c) })).sort((a, b) => a.d - b.d)[0];
    const row = Object.fromEntries(BAR_COLUMNS.map(k => [k, '']));
    Object.assign(row, {
      id: uniqueId(c.name, taken), name: c.name, address: address(c.t), lat: String(c.lat), lng: String(c.lng),
      neighborhood: hood && hood.d < 1500 ? hood.p.name : '', hours: tryOsmHours(c.t.opening_hours), website: website(c.t),
      status: 'hidden',
    });
    picked.push({ osm: c.osm, row, kind: c.t.amenity, osmHours: c.t.opening_hours || '', at: { name: c.name, lat: c.lat, lng: c.lng } });
  }

  writeFileSync(PLAN, JSON.stringify({ kind: 'bars', made: todayDC(), where, bars: picked }, null, 1));

  const total = near.filter(c => c.d <= radius).length;
  summary(`### Bar finder${DRY ? ' (dry run)' : ''}: ${picked.length} new bar${picked.length === 1 ? '' : 's'} ${where}
${DRY ? `\n> **Dry run: nothing was saved.** Run it again with **Dry run** unticked to add ${picked.length === 1 ? 'this bar' : 'these bars'}.\n` : ''}OpenStreetMap lists ${total} ${RESTAURANTS ? 'places (bars, plus restaurants with a website)' : 'bars'} here. ${skipped.known} are already in your list${skipped.before ? `, ${skipped.before} were found by an earlier run (deleted or renamed since; they won't come back)` : ''}${picked.length >= HOW_MANY && total - skipped.known - skipped.before > picked.length ? `, and more are left for the next run` : ''}.
New bars are **hidden**: testers don't see them until a teammate checks them and switches them to Live in the editor.

${picked.length ? table(['Bar', 'Address', 'Neighborhood', 'Website', 'Opening hours'], picked.map(p => [p.row.name + (p.kind === 'restaurant' ? ' (restaurant)' : ''), p.row.address, p.row.neighborhood, p.row.website ? new URL(p.row.website).host : '', p.row.hours || (p.osmHours ? `not converted: ${p.osmHours}` : '')])) : ''}

${picked.filter(p => p.row.website).length} of them list a website, so the price reader can draft their happy hours.

<sub>Bar data © OpenStreetMap contributors (ODbL).</sub>`);
  console.log(`Planned ${picked.length} bars ${where}.`);
}

main().catch(e => { summary(`### Bar finder stopped\n${e.message}`); console.error(e.message); process.exit(1); });
