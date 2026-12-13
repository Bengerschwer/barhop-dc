// Assembles the site in _site/: the app, plus the data folder and a version stamp
// the app polls to notice new data.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const root = new URL('../', import.meta.url), out = new URL('_site/', root);
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync(new URL('app/', root), out, { recursive: true });
cpSync(new URL('data/', root), new URL('data/', out), { recursive: true });

let sha = process.env.GITHUB_SHA;
if (!sha) { try { sha = execSync('git rev-parse HEAD', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { sha = 'local-' + Date.now(); } }
writeFileSync(new URL('data/version.json', out), JSON.stringify({ sha, updated: new Date().toISOString() }) + '\n');
const sw = new URL('sw.js', out);
writeFileSync(sw, readFileSync(sw, 'utf8').replace('__BUILD__', sha.slice(0, 12)));
writeFileSync(new URL('.nojekyll', out), '');
console.log('Built _site for', sha.slice(0, 12));
