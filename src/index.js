import { AppError } from './util.js';
import { eraseOldFailures, login, makeCookie, readSession } from './auth.js';
import { checkCalendars, connect, createEvent, deleteEvent, listEvents, robotEmail, updateEvent } from './google.js';
import { addGrocery, eraseGotGroceries, getGroceries, markGrocery } from './groceries.js';
import { eraseOldNotes, getNotes, setNote } from './notes.js';
import { getHousehold, remove, saveHousehold } from './settings.js';

// Only what the passcode screen itself needs.
const PUBLIC = ['/login', '/login.js', '/login.css', '/icon.png'];
const POLICY = "default-src 'self'; connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const redirect = (to, status = 302) => new Response(null, { status, headers: { Location: to } });

async function api(request, env, url) {
  const q = url.searchParams;
  const body = request.method === 'GET' ? {} : await request.json().catch(() => { throw new AppError(400, 'That request is not valid'); });
  const id = decodeURIComponent(url.pathname.split('/')[3] || '');
  switch (`${request.method} ${url.pathname}`.replace(/^(\w+ \/api\/(?:events|groceries|notes))\/.+$/, '$1/:id')) {
    // The Google key itself is never sent back, only the address to share calendars with.
    case 'GET /api/settings': return json({ household: await getHousehold(env), google: await robotEmail(env) });
    case 'PUT /api/settings': return json({ household: await saveHousehold(env, body) });
    case 'PUT /api/google': return json(await connect(env, body.key));
    case 'DELETE /api/google': await remove(env, 'google_key'); return json({});
    case 'GET /api/google/check': return json(await checkCalendars(env));
    case 'GET /api/events': return json(await listEvents(env, q.get('from'), q.get('to')));
    case 'POST /api/events': return json(await createEvent(env, body));
    case 'PATCH /api/events/:id': await updateEvent(env, id, body); return json({});
    case 'DELETE /api/events/:id': await deleteEvent(env, id, body.who, body.scope); return json({});
    case 'GET /api/groceries': return json(await getGroceries(env));
    case 'POST /api/groceries': return json(await addGrocery(env, body.name));
    case 'PATCH /api/groceries/:id': await markGrocery(env, id, body.got); return json({});
    case 'GET /api/notes': return json(await getNotes(env));
    case 'PUT /api/notes/:id': await setNote(env, id, body); return json({});
    default: throw new AppError(404, 'Not found');
  }
}

async function handle(request, env, url) {
  const isApi = url.pathname.startsWith('/api/');
  // Other sites can't make a signed-in browser change anything: they can't send this header.
  if (isApi && request.method !== 'GET' && request.headers.get('X-Famendar') !== '1') throw new AppError(403, 'Not allowed');

  if (url.pathname === '/api/login' && request.method === 'POST') {
    await readSession(request, env); // fails loudly if the passcode was never set up
    const body = await request.json().catch(() => ({}));
    await login(request, env, body.passcode);
    const res = json({});
    res.headers.set('Set-Cookie', await makeCookie(env, url.protocol === 'https:'));
    return res;
  }
  if (PUBLIC.includes(url.pathname)) return env.ASSETS.fetch(request);

  const session = await readSession(request, env).catch((e) => {
    if (isApi) throw e;
    return null; // the passcode screen explains what is wrong
  });
  if (!session) {
    if (isApi) throw new AppError(401, 'Enter the passcode');
    return redirect('/login');
  }
  let res;
  if (isApi) res = await api(request, env, url);
  else if (url.pathname === '/' && !(await getHousehold(env))) res = redirect('/setup');
  else res = await env.ASSETS.fetch(request);
  if (!session.renew) return res;
  const renewed = new Response(res.body, res);
  renewed.headers.append('Set-Cookie', await makeCookie(env, url.protocol === 'https:'));
  return renewed;
}

export default {
  // The hourly timer in wrangler.jsonc.
  async scheduled(_event, env) {
    await Promise.all([eraseOldNotes(env), eraseGotGroceries(env), eraseOldFailures(env)]);
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    // The passcode must never travel unencrypted. Local addresses are for testing only.
    if (url.protocol === 'http:' && !['127.0.0.1', 'localhost'].includes(url.hostname)) {
      url.protocol = 'https:';
      return redirect(url.href, 308);
    }
    let res;
    try {
      res = await handle(request, env, url);
    } catch (e) {
      if (!(e instanceof AppError)) console.error(e.stack || e);
      res = json({ error: e instanceof AppError ? e.message : 'Something went wrong on the server' }, e.status || 500);
    }
    res = new Response(res.body, res);
    res.headers.set('Content-Security-Policy', POLICY);
    if (url.protocol === 'https:') res.headers.set('Strict-Transport-Security', 'max-age=31536000');
    res.headers.set('X-Content-Type-Options', 'nosniff');
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set('X-Robots-Tag', 'noindex');
    if (url.pathname.startsWith('/api/')) res.headers.set('Cache-Control', 'no-store');
    return res;
  },
};
