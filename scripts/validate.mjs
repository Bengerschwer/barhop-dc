// Checks data/bars.csv and data/happy_hours.csv with the same rules the app uses.
// Errors stop the deploy (testers keep the last good version); warnings don't.
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { buildModel } from '../app/js/data.js';

const read = f => { const u = new URL('../' + f, import.meta.url); return existsSync(u) ? readFileSync(u, 'utf8') : ''; };
const { bars, problems } = buildModel(read('data/bars.csv'), read('data/happy_hours.csv'));
const inCI = !!process.env.GITHUB_ACTIONS;

// Hidden bars' missing usual prices are expected while drafts wait for a teammate: count them instead of listing each
const drafts = problems.filter(p => p.draft);
for (const p of problems.filter(p => !p.draft)) {
  console.log(inCI ? `::${p.level} file=${p.file},line=${p.line}::${p.msg}` : `${p.level === 'error' ? 'ERROR' : 'warning'}  ${p.file}:${p.line}  ${p.msg}`);
}
for (const b of bars) if (b.status === 'live' && !b.hh.length && !b.usual.length) console.log(`${inCI ? '::warning::' : 'warning  '}${b.name} is live but has no prices yet`);

if (drafts.length) console.log(`${drafts.length} deal(s) on hidden bars still need a usual price before those bars go live`);

const live = bars.filter(b => b.status === 'live');
const errors = problems.filter(p => p.level === 'error').length;
const summary = `${bars.length} bars (${live.length} live, ${bars.length - live.length} hidden), ${bars.reduce((n, b) => n + b.hh.length, 0)} happy hour deals, ${bars.reduce((n, b) => n + b.usual.length, 0)} drinks at their usual price only, ${bars.filter(b => b.hours.length).length} with opening hours. ${errors ? errors + ' error(s): fix them and push again.' : 'Data looks good.'}`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Barhop data check\n${summary}\n`);
process.exit(errors ? 1 : 0);
