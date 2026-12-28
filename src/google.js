import { AppError, addDays, addMinutes, callApi, isDate, isTime } from './util.js';
import { read, requireHousehold, save } from './settings.js';

const REPEATS = ['once', 'daily', 'weekly', 'monthly'];
let cached = null; // access token, reused until shortly before it expires

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = (s) => new TextEncoder().encode(s);

export function parseKey(raw) {
  let key;
  try { key = JSON.parse(raw); } catch { throw new AppError(400, "That isn't a Google key file. It should end in .json"); }
  if (!key || key.type !== 'service_account' || typeof key.client_email !== 'string' || !/PRIVATE KEY/.test(key.private_key)) throw new AppError(400, 'That file is not a service account key');
  return { client_email: key.client_email, private_key: key.private_key };
}

async function accessToken(env, given) {
  const key = given || await read(env, 'google_key');
  if (!key) throw new AppError(409, "Google Calendar isn't connected yet");
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.key === key.private_key && cached.expires > now + 60) return cached.token;
  let signer;
  try {
    const der = Uint8Array.from(atob(key.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
    signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch { throw new AppError(400, 'That Google key is damaged. Download a new one'); }
  const url = env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
  const claims = { iss: key.client_email, scope: 'https://www.googleapis.com/auth/calendar.events', aud: url, iat: now, exp: now + 3600 };
  const body = `${b64url(text(JSON.stringify({ alg: 'RS256', typ: 'JWT' })))}.${b64url(text(JSON.stringify(claims)))}`;
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, text(body)));
  const res = await callApi('Google', url, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${b64url(sig)}` }),
  });
  cached = { key: key.private_key, token: res.access_token, expires: now + res.expires_in };
  return cached.token;
}

// Google has to accept the key before it is kept.
export async function connect(env, raw) {
  const key = parseKey(raw);
  await accessToken(env, key);
  await save(env, 'google_key', key);
  return { email: key.client_email };
}
export const robotEmail = async (env) => (await read(env, 'google_key'))?.client_email || null;

async function google(env, method, path, body) {
  return callApi('Google Calendar', (env.GOOGLE_API || 'https://www.googleapis.com/calendar/v3') + path, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(env)}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

// Everyone's shared calendar uses the id "all".
const calendars = (h) => [...h.people.map((p) => ({ who: p.id, name: p.name, id: p.calendar })), { who: 'all', name: 'Everyone', id: h.everyone }].filter((c) => c.id);
function calendarId(household, who) {
  const found = calendars(household).find((c) => c.who === who);
  if (!found) throw new AppError(400, 'Choose who it is for');
  return found.id;
}

// For the setup page: can the board see each calendar, and add to it?
export async function checkCalendars(env) {
  const list = calendars(await requireHousehold(env));
  await accessToken(env);
  return { calendars: await Promise.all(list.map(async (c) => {
    try {
      const { accessRole } = await google(env, 'GET', `${eventsPath(c.id)}?maxResults=1&fields=accessRole`);
      return { who: c.who, state: ['owner', 'writer'].includes(accessRole) ? 'ready' : 'read-only' };
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      return e.status === 404 ? { who: c.who, state: 'not-shared' } : { who: c.who, state: 'error', message: e.message };
    }
  })) };
}
const eventsPath = (id) => `/calendars/${encodeURIComponent(id)}/events`;
// Ask Google for only what the board uses: no descriptions, places, links or guest names ever leave Google.
// The one guest entry requested is the calendar's own reply, so declined events can be hidden.
const LIST_FIELDS = 'nextPageToken,items(id,status,start,end,recurringEventId,attendees(self,responseStatus),summary,visibility)';
const ONE_FIELDS = '?fields=id,recurringEventId,start,end';

function toBoard(e, who) {
  const allDay = !!e.start.date;
  return {
    id: e.id,
    who,
    title: e.summary || (e.visibility === 'private' ? 'Busy' : '(No title)'),
    allDay,
    // Local wall-clock strings. Google returns them in the zone we ask for. An all-day end is the day after the last day.
    start: allDay ? e.start.date : e.start.dateTime.slice(0, 16),
    end: allDay ? e.end.date : e.end.dateTime.slice(0, 16),
    series: e.recurringEventId || null,
  };
}

async function listOne(env, { who, id }, timeZone, from, to) {
  const out = [];
  let pageToken = '';
  do {
    const q = new URLSearchParams({
      singleEvents: 'true', orderBy: 'startTime', maxResults: '2500', timeZone, maxAttendees: '1', fields: LIST_FIELDS,
      // A day of slack on each side covers the time zone offset; the exact range is applied below.
      timeMin: `${addDays(from, -1)}T00:00:00Z`, timeMax: `${addDays(to, 2)}T00:00:00Z`,
    });
    if (pageToken) q.set('pageToken', pageToken);
    const res = await google(env, 'GET', `${eventsPath(id)}?${q}`);
    for (const e of res.items || []) {
      if (e.status === 'cancelled' || !e.start) continue;
      if ((e.attendees || []).some((a) => a.self && a.responseStatus === 'declined')) continue;
      out.push(toBoard(e, who));
    }
    pageToken = res.nextPageToken || '';
  } while (pageToken);
  return out.filter((e) => e.start.slice(0, 10) <= to && (e.allDay ? e.end > from : e.end.slice(0, 10) >= from));
}

export async function listEvents(env, from, to) {
  if (!isDate(from) || !isDate(to) || to < from || addDays(from, 62) < to) throw new AppError(400, 'That date range is not valid');
  const household = await requireHousehold(env), list = calendars(household);
  if (!list.length || !(await read(env, 'google_key'))) return { connected: false, events: [], warning: null };
  await accessToken(env); // once, so the requests below share it
  const results = await Promise.allSettled(list.map((c) => listOne(env, c, household.place.timeZone, from, to)));
  const failed = list.filter((_, i) => results[i].status === 'rejected');
  if (failed.length === list.length) throw results[0].reason;
  const events = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  events.sort((a, b) => (a.allDay === b.allDay ? (a.start < b.start ? -1 : a.start > b.start ? 1 : 0) : a.allDay ? -1 : 1));
  return { connected: true, events, warning: failed.length ? `Can't read: ${failed.map((c) => c.name).join(', ')}` : null };
}

function checkInput(input) {
  const title = String(input.title || '').trim();
  if (!title) throw new AppError(400, 'Type a name for the event');
  if (title.length > 200) throw new AppError(400, 'That name is too long');
  if (!isDate(input.date)) throw new AppError(400, 'Pick a day');
  if (!input.allDay && !isTime(input.time)) throw new AppError(400, 'Pick a time');
  const minutes = Number(input.minutes);
  if (!input.allDay && !(Number.isInteger(minutes) && minutes > 0 && minutes <= 1440)) throw new AppError(400, 'Pick how long it lasts');
  return { title, date: input.date, time: input.time, minutes, allDay: !!input.allDay };
}

// Nulls clear the other kind of time when an event switches between all-day and timed.
function times(timeZone, e) {
  if (e.allDay) {
    const days = Math.max(1, e.days || 1);
    return { start: { date: e.date, dateTime: null, timeZone: null }, end: { date: addDays(e.date, days), dateTime: null, timeZone: null } };
  }
  return {
    start: { dateTime: `${e.date}T${e.time}:00`, timeZone, date: null },
    end: { dateTime: addMinutes(e.date, e.time, e.minutes), timeZone, date: null },
  };
}

export function recurrence(repeat, date) {
  if (!REPEATS.includes(repeat)) throw new AppError(400, 'Choose how often it repeats');
  if (repeat === 'once') return undefined;
  if (repeat !== 'monthly') return [`RRULE:FREQ=${repeat.toUpperCase()}`];
  const day = Number(date.slice(8));
  if (day <= 28) return ['RRULE:FREQ=MONTHLY'];
  // The 29th to 31st don't exist every month; use the last matching day instead of skipping the month.
  const days = [];
  for (let d = 28; d <= day; d++) days.push(d);
  return [`RRULE:FREQ=MONTHLY;BYMONTHDAY=${days.join(',')};BYSETPOS=-1`];
}

export async function createEvent(env, input) {
  const e = checkInput(input), household = await requireHousehold(env);
  const made = await google(env, 'POST', `${eventsPath(calendarId(household, input.who))}?fields=id`, {
    summary: e.title, ...times(household.place.timeZone, e), recurrence: recurrence(input.repeat, e.date),
  });
  return { id: made.id };
}

const eventId = (id) => {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_@.-]{1,1024}$/.test(id)) throw new AppError(400, 'That event is not valid');
  return encodeURIComponent(id);
};

export async function updateEvent(env, id, input) {
  const e = checkInput(input), household = await requireHousehold(env);
  const from = eventsPath(calendarId(household, input.fromWho));
  const to = calendarId(household, input.who);
  const current = await google(env, 'GET', `${from}/${eventId(id)}${ONE_FIELDS}`);
  const master = current.recurringEventId;
  const all = !!master && input.scope === 'all';
  if (master && !all && input.who !== input.fromWho) throw new AppError(400, 'To change who it is for, choose the whole series');

  let target = current;
  if (all) {
    target = await google(env, 'GET', `${from}/${eventId(master)}${ONE_FIELDS}`);
    // Keep the series on its own days and change only the name, time and length.
    e.date = (target.start.date || target.start.dateTime).slice(0, 10);
    if (!target.start.date !== !e.allDay) throw new AppError(400, 'Change between timed and all-day in Google Calendar for a whole series');
  }
  if (e.allDay && target.start.date) e.days = Math.round((Date.parse(target.end.date) - Date.parse(target.start.date)) / 86400000);
  await google(env, 'PATCH', `${from}/${eventId(target.id)}?fields=id`, { summary: e.title, ...times(household.place.timeZone, e) });
  if (input.who !== input.fromWho) {
    await google(env, 'POST', `${from}/${eventId(target.id)}/move?fields=id&destination=${encodeURIComponent(to)}`);
  }
}

export async function deleteEvent(env, id, who, scope) {
  const path = eventsPath(calendarId(await requireHousehold(env), who));
  let target = id;
  if (scope === 'all') target = (await google(env, 'GET', `${path}/${eventId(id)}${ONE_FIELDS}`)).recurringEventId || id;
  await google(env, 'DELETE', `${path}/${eventId(target)}`);
}
