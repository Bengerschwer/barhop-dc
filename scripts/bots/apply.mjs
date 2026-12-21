// Applies a plan from find-bars.mjs or read-prices.mjs to the data files. The workflow runs it on a
// fresh copy of main right before committing (and again if a teammate published in between), so it
// re-checks everything against the latest data:
//   - new bars: skipped if they're in the list by now, or were found by an earlier run
//   - drafted drink prices: only added to bars that still exist, are still hidden and still have none
//   node scripts/bots/apply.mjs plan.json [commit-message.txt]
import { readFileSync, writeFileSync } from 'node:fs';
import { parseHours } from '../../app/js/data.js';
import { readData, readTable, writeTable, FILES, LOG_COLUMNS, isHidden, sameBar, uniqueId, todayDC } from './lib.mjs';

const plan = JSON.parse(readFileSync(process.argv[2] || 'plan.json', 'utf8'));
const { bars, hh } = readData();
const out = { added: 0, skipped: 0, deals: 0, hours: 0 };

if (plan.kind === 'bars') {
  const found = readTable(FILES.found, LOG_COLUMNS.found);
  const seen = new Set(found.records.map(r => r.osm_id));
  const taken = new Set(bars.records.map(r => r.id));
  const here = () => bars.records.map(r => ({ name: r.name, lat: +r.lat, lng: +r.lng })).filter(b => isFinite(b.lat) && isFinite(b.lng));
  for (const p of plan.bars) {
    const at = { name: p.row.name, lat: +p.row.lat, lng: +p.row.lng };
    if (seen.has(p.osm) || here().some(b => sameBar(b, at))) { out.skipped++; continue; }
    const row = { ...p.row, id: taken.has(p.row.id) ? uniqueId(p.row.name, taken) : p.row.id };
    taken.add(row.id);
    bars.records.push(row);
    found.records.push({ osm_id: p.osm, bar_id: row.id, name: row.name, found_on: plan.made || todayDC() });
    seen.add(p.osm);
    out.added++;
  }
  writeTable(FILES.bars, bars);
  writeTable(FILES.found, found);
  console.log(`Added ${out.added} bars, skipped ${out.skipped} already there.`);
  out.message = `Add ${out.added} hidden bar${out.added === 1 ? '' : 's'} from OpenStreetMap\n\nFound by the bar finder workflow (${plan.where}). They stay hidden until a\nteammate checks them in the editor. Map data © OpenStreetMap contributors (ODbL).\n`;
} else if (plan.kind === 'prices') {
  const reads = readTable(FILES.reads, LOG_COLUMNS.reads);
  for (const p of plan.bars) {
    const bar = bars.records.find(r => r.id === p.id);
    reads.records.push({ bar_id: p.id, read_on: plan.made || todayDC(), result: p.result, deals: String(p.rows?.length || 0), pages: (p.pages || []).join(' ') });
    if (!bar || !p.write) continue;
    if (!isHidden(bar) || hh.records.some(r => r.bar_id === p.id)) { out.skipped++; continue; }
    for (const r of p.rows || []) { hh.records.push({ ...r, bar_id: p.id }); out.deals++; }
    if (p.hours && !bar.hours) { try { parseHours(p.hours); bar.hours = p.hours; out.hours++; } catch { /* leave it blank */ } }
  }
  writeTable(FILES.bars, bars);
  writeTable(FILES.hh, hh);
  writeTable(FILES.reads, reads);
  const n = new Set(plan.bars.filter(p => p.write && p.rows?.length).map(p => p.id)).size;
  out.message = `Draft drink prices for hidden bars from their websites\n\nThe price reader workflow read ${plan.bars.length} bar website${plan.bars.length === 1 ? '' : 's'} with Gemini and drafted\n${out.deals} drink price${out.deals === 1 ? '' : 's'} for ${n} bar${n === 1 ? '' : 's'}. They stay hidden until a teammate checks them.\n`;
  console.log(`Added ${out.deals} drafted drink prices${out.hours ? ` and opening hours for ${out.hours} bars` : ''}${out.skipped ? `; left ${out.skipped} bars alone (live now, or a teammate entered deals meanwhile)` : ''}.`);
} else throw new Error(`Unknown plan kind "${plan.kind}"`);
if (process.argv[3]) writeFileSync(process.argv[3], out.message);
