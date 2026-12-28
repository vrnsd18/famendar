// Runs the real board in Cloudflare's local runtime, pointed at the stand-in for Google.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import { startFakes } from './fakes.js';

export const PASSCODE = 'test-passcode';
const root = new URL('..', import.meta.url).pathname.replace(/%20/g, ' ');
const quiet = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

export async function startBoard({ ip = '127.0.0.1', port } = {}) {
  const fakes = await startFakes();
  const dir = mkdtempSync(join(tmpdir(), 'famendar-'));
  port = port || await freePort();
  const vars = { GOOGLE_API: fakes.base + '/google', GOOGLE_TOKEN_URL: fakes.base + '/token', PASSCODE };
  const envFile = join(dir, 'test.env');
  writeFileSync(envFile, Object.entries(vars).map(([k, v]) => `${k}='${v}'`).join('\n'));
  const wrangler = join(root, 'node_modules/.bin/wrangler');
  execFileSync(wrangler, ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir], { cwd: root, env: quiet, stdio: 'pipe' });
  const child = spawn(wrangler, ['dev', '--test-scheduled', '--ip', ip, '--port', String(port), '--persist-to', dir, '--env-file', envFile, '--show-interactive-dev-session=false', '--inspector-port', String(await freePort())], { cwd: root, env: quiet });
  let output = '';
  child.stdout.on('data', (d) => (output += d)); child.stderr.on('data', (d) => (output += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/login')).ok) break; } catch { /* still starting */ }
    if (i > 100 || child.exitCode !== null) { child.kill(); throw new Error('Board did not start:\n' + output); }
    await new Promise((r) => setTimeout(r, 250));
  }
  // Direct access to the test database, for rows the board itself can't create (like yesterday's note).
  const sql = (command) => JSON.parse(execFileSync(wrangler, ['d1', 'execute', 'DB', '--local', '--persist-to', dir, '--json', '--command', command], { cwd: root, env: quiet, stdio: 'pipe' }))[0].results;
  return { base, sql, output: () => output, stop: async () => { child.kill(); await new Promise((r) => child.once('exit', r)); fakes.server.close(); fakes.server.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); } };
}
