// An error whose message is safe and useful to show on the board.
export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function today(timeZone, now = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export function addDays(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Wall-clock arithmetic: "19:00 plus 60 minutes" as the person reads it.
export function addMinutes(date, time, minutes) {
  const d = new Date(`${date}T${time}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  return d.toISOString().slice(0, 19);
}

export async function callApi(name, url, init) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) });
  } catch (e) {
    console.error(name, 'unreachable', String(e));
    throw new AppError(502, `${name} isn't responding`);
  }
  const text = await res.text();
  if (!res.ok) {
    // Log the reason code only: the full answer can name calendars and people.
    console.error(name, res.status, /"(?:status|error)":\s*"([\w ]{1,60})"/.exec(text)?.[1] || '');
    if (res.status === 401) throw new AppError(502, `${name} says the key is wrong`);
    if (res.status === 403) throw new AppError(502, `${name} key lacks permission`);
    if (res.status === 404 || res.status === 410) throw new AppError(404, `${name} can't find that. It may have been deleted`);
    if (res.status === 429) throw new AppError(502, `${name} is busy. Try again in a minute`);
    throw new AppError(502, `${name} error (${res.status})`);
  }
  return text ? JSON.parse(text) : {};
}
