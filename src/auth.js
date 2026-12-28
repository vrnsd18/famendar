import { AppError } from './util.js';
import { sessionSecret } from './settings.js';

const DAY = 86400;
const LIFETIME = 365 * DAY;
const MAX_FAILURES = 8;
const WINDOW = 15 * 60;
const enc = new TextEncoder();

async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
  return [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// The passcode is part of the signed text, so changing it signs every device out.
const token = async (env, issued) => sign(await sessionSecret(env), `${issued}|${env.PASSCODE}`);

export async function makeCookie(env, secure, now = Date.now()) {
  const issued = Math.floor(now / 1000);
  return `famendar=${issued}.${await token(env, issued)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${LIFETIME}${secure ? '; Secure' : ''}`;
}

// A missing, sample or short passcode locks the board instead of leaving it easy to open.
function checkPasscode(env) {
  if (!env.PASSCODE || env.PASSCODE === 'change-me') throw new AppError(500, 'Choose your own passcode in Cloudflare first');
  if (env.PASSCODE.length < 8) throw new AppError(500, 'The passcode in Cloudflare needs 8 or more characters');
}

// Returns null when signed out, otherwise whether the cookie should be renewed.
export async function readSession(request, env, now = Date.now()) {
  checkPasscode(env);
  const m = /(?:^|;\s*)famendar=(\d+)\.([0-9a-f]{64})(?:;|$)/.exec(request.headers.get('Cookie') || '');
  if (!m) return null;
  const age = now / 1000 - Number(m[1]);
  if (age < -60 || age > LIFETIME) return null;
  if (!sameString(await token(env, m[1]), m[2])) return null;
  return { renew: age > 7 * DAY };
}

export async function eraseOldFailures(env, now = Date.now()) {
  await env.DB.prepare('DELETE FROM login_failures WHERE at < ?').bind(Math.floor(now / 1000) - WINDOW).run();
}

export async function login(request, env, passcode, now = Date.now()) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const at = Math.floor(now / 1000);
  await eraseOldFailures(env, now);
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_failures WHERE ip = ?').bind(ip).first();
  if (row.n >= MAX_FAILURES) throw new AppError(429, 'Too many tries. Wait 15 minutes');
  const secret = await sessionSecret(env);
  // Comparing signatures keeps the check from leaking how much of the passcode matched.
  const [given, real] = await Promise.all([sign(secret, String(passcode || '')), sign(secret, env.PASSCODE)]);
  if (!sameString(given, real)) {
    await env.DB.prepare('INSERT INTO login_failures (ip, at) VALUES (?, ?)').bind(ip, at).run();
    throw new AppError(401, "That passcode isn't right");
  }
}
