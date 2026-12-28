import { AppError } from './util.js';

export const COLORS = ['blue', 'pink', 'green', 'purple', 'orange', 'teal'];
const MAX_PEOPLE = 6, MAX_CLOCKS = 3;

export async function read(env, key) {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
  return row ? JSON.parse(row.value) : null;
}
const write = (env, key, value) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2').bind(key, JSON.stringify(value));
export const save = (env, key, value) => write(env, key, value).run();
export const remove = (env, key) => env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(key).run();

// Made once, on the first visit, so nobody has to invent a second password during setup.
let secret = null;
export async function sessionSecret(env) {
  if (secret && secret.db === env.DB) return secret.value;
  const fresh = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind('session_secret', JSON.stringify(fresh)).run();
  secret = { db: env.DB, value: await read(env, 'session_secret') };
  return secret.value;
}

const bad = (message) => { throw new AppError(400, message); };
function words(value, max, what) {
  const s = String(value || '').trim();
  if (!s) bad(`Type ${what}`);
  if (s.length > max) bad(`Keep ${what} under ${max + 1} letters`);
  return s;
}
function zone(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: String(tz || '') || 'missing' }); } catch { bad('That time zone is not valid'); }
  return tz;
}
function calendar(value) {
  const id = String(value || '').trim();
  if (id && !/^[^\s/@]+@[^\s/@]+$/.test(id)) bad(`"${id.slice(0, 40)}" isn't a calendar ID. It looks like an email address`);
  if (id.length > 200) bad('That calendar ID is too long');
  return id;
}
function within(value, limit, what) {
  if (typeof value !== 'number' || !(Math.abs(value) <= limit)) bad(`Pick ${what} from the list`);
  return value;
}

export function checkHousehold(input) {
  const people = Array.isArray(input.people) ? input.people : [];
  if (!people.length) bad('Add at least one person');
  if (people.length > MAX_PEOPLE) bad(`Famendar fits up to ${MAX_PEOPLE} people`);
  const out = {
    people: people.map((p) => {
      const name = words(p.name, 12, 'each name');
      if (!COLORS.includes(p.color)) bad(`Pick a color for ${name}`);
      return { id: /^p[0-9a-f]{8}$/.test(p.id) ? p.id : 'p' + crypto.randomUUID().slice(0, 8), name, color: p.color, calendar: calendar(p.calendar) };
    }),
    everyone: calendar(input.everyone),
    place: input.place ? {
      name: words(input.place.name, 60, 'your city'), latitude: within(input.place.latitude, 90, 'your city'), longitude: within(input.place.longitude, 180, 'your city'), timeZone: zone(input.place.timeZone),
    } : bad('Pick your city'),
    unit: input.unit === 'C' ? 'C' : 'F',
    hours: input.hours === 24 ? 24 : 12,
    clocks: (Array.isArray(input.clocks) ? input.clocks : []).map((c) => ({ name: words(c.name, 14, 'each clock name'), timeZone: zone(c.timeZone) })),
  };
  if (out.clocks.length > MAX_CLOCKS) bad(`Pick up to ${MAX_CLOCKS} extra clocks`);
  const unique = (list) => new Set(list).size === list.length;
  if (!unique(out.people.map((p) => p.name.toLowerCase()))) bad('Two people have the same name');
  if (!unique(out.people.map((p) => p.color))) bad('Two people have the same color');
  if (!unique(out.people.map((p) => p.id))) bad('The same person is listed twice');
  if (!unique([...out.people.map((p) => p.calendar), out.everyone].filter(Boolean))) bad('The same calendar is used twice');
  return out;
}

export const getHousehold = (env) => read(env, 'household');
export async function requireHousehold(env) {
  return (await getHousehold(env)) || bad('Finish the setup page first');
}
export async function saveHousehold(env, input) {
  const h = checkHousehold(input);
  const marks = h.people.map(() => '?').join(',');
  // Someone who is removed takes their note with them.
  await env.DB.batch([write(env, 'household', h), env.DB.prepare(`DELETE FROM notes WHERE who NOT IN (${marks})`).bind(...h.people.map((p) => p.id))]);
  return h;
}
