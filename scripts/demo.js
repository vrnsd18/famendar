// Builds the sample-data demo into demo-site/. `npm run demo` also opens it at http://localhost:8788.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = join(root, 'demo-site');
rmSync(out, { recursive: true, force: true });
cpSync(join(root, 'public'), out, { recursive: true, filter: (f) => !/(login|setup)\.\w+$/.test(f) });
cpSync(join(root, 'scripts/demo-server.js'), join(out, 'demo-server.js'));
const page = join(out, 'index.html'), html = readFileSync(page, 'utf8'), tag = '<script src="moon.js"></script>';
if (!html.includes(tag)) throw new Error('index.html changed: the demo script has nowhere to go');
writeFileSync(page, html.replace(tag, '<script src="demo-server.js"></script>' + tag).replace('<title>Famendar</title>', '<title>Famendar demo</title>'));
console.log('Demo built in demo-site/');

if (process.argv.includes('--serve')) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
  http.createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), file = join(out, path.endsWith('/') ? path + 'index.html' : path);
    try { const data = readFileSync(file); res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(data); } catch { res.writeHead(404).end('Not found'); }
  }).listen(8788, '127.0.0.1', () => console.log('Open http://localhost:8788'));
}
