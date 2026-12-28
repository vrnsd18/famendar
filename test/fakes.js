// A stand-in for Google Calendar, so tests never touch the real one.
import http from 'node:http';
import { createVerify, generateKeyPairSync, randomUUID } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
export const googleKey = JSON.stringify({ type: 'service_account', client_email: 'robot@test.invalid', private_key: privateKey });

export const state = { calendars: {}, roles: {}, down: new Set(), sent: [] };
// Google's `fields` option: return only the named parts, e.g. items(id,attendees(self)).
function only(data, fields) {
  if (Array.isArray(data)) return data.map((d) => only(d, fields));
  const out = {};
  for (const [, name, inner] of fields.matchAll(/(\w+)(?:\(((?:[^()]|\([^()]*\))*)\))?/g)) if (data[name] !== undefined) out[name] = inner ? only(data[name], inner) : data[name];
  return out;
}
const day = (d) => new Date(d + 'T00:00:00Z');
const iso = (d) => d.toISOString().slice(0, 10);

function occurrences(e, until) {
  const start = e.start.date || e.start.dateTime.slice(0, 10);
  const rule = (e.recurrence || [])[0];
  if (!rule) return [start];
  const out = [];
  for (let i = 0; i < 400; i++) {
    let d = day(start);
    if (rule.includes('DAILY')) d.setUTCDate(d.getUTCDate() + i);
    else if (rule.includes('WEEKLY')) d.setUTCDate(d.getUTCDate() + 7 * i);
    else {
      const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i + 1, 0));
      const want = d.getUTCDate();
      if (want > m.getUTCDate() && !rule.includes('BYSETPOS')) continue;
      m.setUTCDate(Math.min(want, m.getUTCDate())); d = m;
    }
    if (iso(d) > until) break;
    out.push(iso(d));
  }
  return out;
}
const shift = (t, days) => {
  const move = (s) => iso(new Date(+day(s.slice(0, 10)) + days * 864e5)) + s.slice(10);
  return t.date ? { date: move(t.date) } : { dateTime: move(t.dateTime), timeZone: t.timeZone };
};
const clean = (t) => { const o = {}; for (const k in t) if (t[k] !== null) o[k] = t[k]; if (!!o.date === !!o.dateTime) throw 400; return o; };
const zoned = (t) => (t.date ? t : { ...t, dateTime: t.dateTime.length === 19 ? t.dateTime + '-06:00' : t.dateTime });

function instances(cal, until) {
  const out = [];
  for (const e of Object.values(cal)) {
    if (e.exceptionOf) continue;
    const first = e.start.date || e.start.dateTime.slice(0, 10);
    for (const d of occurrences(e, until)) {
      if (!e.recurrence) { out.push(e); continue; }
      const id = `${e.id}_${d.replace(/-/g, '')}`;
      const n = (day(d) - day(first)) / 864e5;
      const base = { ...e, id, recurrence: undefined, recurringEventId: e.id, start: shift(e.start, n), end: shift(e.end, n) };
      out.push(cal[id] ? { ...base, ...cal[id] } : base);
    }
  }
  return out;
}

function google(method, url, body) {
  const [, , calId, , id, action] = url.pathname.split('/').map(decodeURIComponent);
  const cal = state.calendars[calId];
  if (!cal) throw 404;
  const find = (x) => instances(cal, '2028-01-01').find((e) => e.id === x) || cal[x];
  if (method === 'GET' && !id) {
    if (!url.searchParams.get('timeMin')) return { accessRole: state.roles[calId] || 'writer', items: [] };
    const from = url.searchParams.get('timeMin').slice(0, 10), to = url.searchParams.get('timeMax').slice(0, 10);
    const all = instances(cal, to).filter((e) => e.status !== 'cancelled' && (e.end.date || e.end.dateTime).slice(0, 10) >= from && (e.start.date || e.start.dateTime).slice(0, 10) < to);
    const at = Number(url.searchParams.get('pageToken') || 0); // small pages, to prove paging works
    return { items: all.slice(at, at + 5).map((e) => ({ ...e, start: zoned(e.start), end: zoned(e.end) })), nextPageToken: all.length > at + 5 ? String(at + 5) : undefined };
  }
  if (method === 'POST' && !id) {
    const e = { id: randomUUID().replace(/-/g, ''), status: 'confirmed', ...body, start: clean(body.start), end: clean(body.end) };
    return (cal[e.id] = e);
  }
  const e = find(id);
  if (!e || e.status === 'cancelled') throw 404;
  if (action === 'move') {
    if (e.recurringEventId) throw 400;
    state.calendars[url.searchParams.get('destination')][id] = e; delete cal[id]; return e;
  }
  if (method === 'GET') return { ...e, start: zoned(e.start), end: zoned(e.end) };
  const save = (patch) => { if (e.recurringEventId) cal[id] = { ...cal[id], ...patch, exceptionOf: e.recurringEventId }; else Object.assign(cal[id], patch); };
  if (method === 'PATCH') { save({ summary: body.summary, start: clean(body.start), end: clean(body.end) }); return find(id); }
  if (method === 'DELETE') { if (e.recurringEventId) save({ status: 'cancelled' }); else delete cal[id]; return null; }
  throw 405;
}

export function reset(calendars) {
  state.down.clear(); state.refuse = 0; state.sent.length = 0; state.calendars = {}; state.roles = {};
  for (const [id, list] of Object.entries(calendars)) {
    state.calendars[id] = {};
    for (const e of list) { const key = randomUUID().replace(/-/g, ''); state.calendars[id][key] = { id: key, status: 'confirmed', ...e }; }
  }
}

export async function startFakes(port = 0) {
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c)).on('end', () => {
      const url = new URL(req.url, 'http://x');
      const which = url.pathname.startsWith('/google') ? 'google' : 'token';
      const send = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(data === null ? '' : JSON.stringify(data)); };
      try {
        if (state.down.has(which) || [...state.down].some((d) => url.pathname.includes(encodeURIComponent(d)))) throw 500;
        if (state.refuse) throw state.refuse;
        if (which === 'token') {
          const [h, c, s] = new URLSearchParams(raw).get('assertion').split('.');
          if (!createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, s, 'base64url')) throw 401;
          return send(200, { access_token: 'fake-token', expires_in: 3600 });
        }
        if (req.headers.authorization !== 'Bearer fake-token') throw 401;
        url.pathname = url.pathname.replace('/google', '');
        let out = google(req.method, url, raw ? JSON.parse(raw) : null);
        if (out) { if (url.searchParams.get('fields')) out = only(out, url.searchParams.get('fields')); state.sent.push(JSON.stringify(out)); }
        send(out === null ? 204 : 200, out);
      } catch (e) { if (typeof e !== 'number') console.error(e); send(typeof e === 'number' ? e : 500, { error: 'fake' }); }
    });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}
