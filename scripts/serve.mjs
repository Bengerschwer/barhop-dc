// Local preview: serves app/ and the live data/ folder, so edits to the CSV files
// show up in the open app within a minute, just like on the real site.
// Usage: npm run dev   then open http://localhost:8080  (team view: /?preview)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const PORT = +process.env.PORT || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const send = (code, body, type = 'text/plain; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-cache' }); res.end(body); };
  try {
    if (p === '/data/version.json') {
      const times = await Promise.all(['bars.csv', 'happy_hours.csv', 'menu.csv'].map(f => stat(join(root, 'data', f)).then(s => s.mtimeMs, () => 0)));
      const t = Math.max(...times);
      return send(200, JSON.stringify({ sha: 'local-' + t, updated: new Date(t).toISOString() }), TYPES['.json']);
    }
    const file = normalize(join(root, p.startsWith('/data/') ? '' : 'app', p));
    if (!file.startsWith(root)) return send(403, 'Forbidden');
    send(200, await readFile(file), TYPES[extname(file)] || 'application/octet-stream');
  } catch { send(404, 'Not found'); }
}).listen(PORT, () => console.log(`Barhop running at http://localhost:${PORT}  (team view: http://localhost:${PORT}/?preview, editor: http://localhost:${PORT}/editor/)`));
