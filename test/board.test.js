import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { googleKey, reset, state } from './fakes.js';
import { PASSCODE, startBoard } from './harness.js';
import { today } from '../src/util.js';
import { recurrence } from '../src/google.js';
import { checkHousehold } from '../src/settings.js';
import worker from '../src/index.js';

const CAL = { maya: 'maya@test', leo: 'leo@test', all: 'all@test' }, MAYA = 'p00000001', LEO = 'p00000002';
const house = (over) => ({
  people: [{ id: MAYA, name: 'Maya', color: 'blue', calendar: CAL.maya }, { id: LEO, name: 'Leo', color: 'pink', calendar: CAL.leo }], everyone: CAL.all,
  place: { name: 'Denver', latitude: 39.74, longitude: -104.98, timeZone: 'America/Denver' }, unit: 'F', hours: 12, clocks: [{ name: 'Tokyo', timeZone: 'Asia/Tokyo' }], ...over });
let board, cookie;
const timed = (summary, date, from, to, extra) => ({ summary, start: { dateTime: `${date}T${from}:00`, timeZone: 'America/Denver' }, end: { dateTime: `${date}T${to}:00`, timeZone: 'America/Denver' }, ...extra });
async function call(method, path, body, headers = {}) {
  const res = await fetch(board.base + '/api/' + path, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Famendar': '1', Cookie: cookie || '', ...headers }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie') };
}
const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
const fails = async (status, message, ...a) => { const r = await call(...a); assert.equal(r.status, status, JSON.stringify(r.data)); assert.match(r.data.error, message); };
const march = async () => (await ok('GET', 'events?from=2027-03-01&to=2027-04-04')).events;
const make = (over) => ok('POST', 'events', { title: 'Gym', date: '2027-03-02', time: '18:00', minutes: 60, allDay: false, who: MAYA, repeat: 'once', ...over });
const change = (e, over) => ({ title: e.title, date: e.start.slice(0, 10), time: e.start.slice(11), minutes: 60, allDay: false, who: e.who, fromWho: e.who, scope: 'one', ...over });
const signIn = async () => { cookie = ''; const r = await call('POST', 'login', { passcode: PASSCODE }); assert.equal(r.status, 200); cookie = r.cookie.split(';')[0]; };

before(async () => { board = await startBoard(); });
after(() => board && board.stop());

test('a new board goes from passcode to setup to working, and never shows the Google key', async () => {
  reset({ [CAL.maya]: [], [CAL.leo]: [], [CAL.all]: [] });
  const open = async (path) => { const r = await fetch(board.base + path, { redirect: 'manual', headers: { Cookie: cookie || '' } }); return [r.status, r.headers.get('location')]; };
  assert.deepEqual(await open('/'), [302, '/login']); assert.deepEqual(await open('/setup'), [302, '/login']);
  await signIn();
  assert.deepEqual(await open('/'), [302, '/setup']); assert.deepEqual(await open('/setup'), [200, null]);
  assert.deepEqual(await ok('GET', 'settings'), { household: null, google: null });
  await fails(400, /setup page first/, 'GET', 'events?from=2027-03-01&to=2027-03-31');

  await ok('PUT', 'settings', house());
  assert.deepEqual(await open('/'), [200, null]);
  assert.deepEqual(await ok('GET', 'events?from=2027-03-01&to=2027-03-31'), { connected: false, events: [], warning: null });
  await fails(409, /isn't connected/, 'POST', 'events', { title: 'Gym', date: '2027-03-02', time: '18:00', minutes: 60, who: MAYA, repeat: 'once' });

  await fails(400, /should end in .json/, 'PUT', 'google', { key: 'not json' });
  await fails(400, /service account key/, 'PUT', 'google', { key: '{"installed":{}}' });
  await fails(400, /damaged/, 'PUT', 'google', { key: JSON.stringify({ type: 'service_account', client_email: 'x@y', private_key: '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----' }) });
  assert.equal((await ok('GET', 'settings')).google, null, 'a refused key is not kept');
  assert.deepEqual(await ok('PUT', 'google', { key: googleKey }), { email: 'robot@test.invalid' });
  const settings = await ok('GET', 'settings');
  assert.equal(settings.google, 'robot@test.invalid'); assert.doesNotMatch(JSON.stringify(settings), /PRIVATE/);

  state.roles[CAL.leo] = 'reader'; delete state.calendars[CAL.all];
  assert.deepEqual((await ok('GET', 'google/check')).calendars.map((c) => c.state), ['ready', 'read-only', 'not-shared']);
});

test('settings: up to six people, and clear errors', () => {
  const people = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, color: ['blue', 'pink', 'green', 'purple', 'orange', 'teal'][i % 6], calendar: '' }));
  assert.equal(checkHousehold(house({ people: people(6) })).people.length, 6);
  assert.match(checkHousehold(house({ people: people(1) })).people[0].id, /^p[0-9a-f]{8}$/);
  const [maya, leo] = house().people;
  for (const [over, message] of [
    [{ people: [] }, /at least one/], [{ people: people(7) }, /up to 6/], [{ people: [{ ...maya, name: ' ' }] }, /name/], [{ people: [{ ...maya, name: 'x'.repeat(13) }] }, /under 13/],
    [{ people: [maya, { ...leo, name: 'maya' }] }, /same name/], [{ people: [maya, { ...leo, color: 'blue' }] }, /same color/], [{ people: [{ ...maya, color: 'plaid' }] }, /color/], [{ people: [maya, { ...leo, id: MAYA }] }, /twice/],
    [{ people: [{ ...maya, calendar: 'my calendar' }] }, /calendar ID/], [{ everyone: CAL.maya }, /used twice/], [{ place: null }, /city/], [{ place: { ...house().place, latitude: 'x' } }, /city/], [{ place: { ...house().place, timeZone: 'Mars/Base' } }, /time zone/],
    [{ clocks: Array(4).fill({ name: 'A', timeZone: 'UTC' }) }, /3 extra clocks/]]) assert.throws(() => checkHousehold(house(over)), message);
});

test('a missing, sample or short passcode keeps the board locked', async () => {
  for (const p of [undefined, 'change-me', 'short']) {
    const env = { PASSCODE: p }, ask = (path, init) => worker.fetch(new Request('http://localhost' + path, init), env);
    assert.equal((await ask('/')).headers.get('location'), '/login');
    assert.equal((await ask('/api/settings')).status, 500);
    const res = await ask('/api/login', { method: 'POST', headers: { 'X-Famendar': '1' }, body: JSON.stringify({ passcode: p }) });
    assert.equal(res.status, 500); assert.match((await res.json()).error, /passcode/);
  }
});

test('the unencrypted address only redirects to the encrypted one', async () => {
  const res = await worker.fetch(new Request('http://board.example/api/login', { method: 'POST' }), {});
  assert.equal(res.status, 308); assert.equal(res.headers.get('location'), 'https://board.example/api/login');
});

test('with a connected household', async (t) => {
  await signIn();
  beforeEach(async () => { reset({ [CAL.maya]: [], [CAL.leo]: [], [CAL.all]: [] }); });

  await t.test('nothing is readable without the passcode, or with a forged cookie', async () => {
    const kept = cookie;
    for (const c of ['', kept.slice(0, -1) + (kept.endsWith('0') ? '1' : '0')]) {
      cookie = c;
      for (const p of ['settings', 'events?from=2027-03-01&to=2027-03-31', 'groceries', 'notes', 'google/check']) assert.equal((await call('GET', p)).status, 401, p);
      for (const p of ['/', '/index.html', '/board.js', '/setup', '/setup.js', '/art/day.svg']) assert.equal((await fetch(board.base + p, { redirect: 'manual', headers: { Cookie: c } })).headers.get('location'), '/login', p);
    }
    cookie = kept;
  });
  await t.test('changes from other websites are refused', () => fails(403, /Not allowed/, 'PUT', 'notes/' + MAYA, { text: 'x' }, { 'X-Famendar': '' }));

  await t.test('daily, weekly and monthly events repeat, across result pages', async () => {
    await make({ repeat: 'daily', title: 'D' }); await make({ repeat: 'weekly', title: 'W', who: LEO }); await make({ repeat: 'monthly', title: 'M', who: 'all' });
    const list = await march(), count = (name) => list.filter((e) => e.title === name).length;
    assert.deepEqual([count('D'), count('W'), count('M')], [34, 5, 2]);
    assert.deepEqual(['D', 'W', 'M'].map((x) => list.find((e) => e.title === x).who), [MAYA, LEO, 'all']);
  });

  await t.test('Google sends only titles and times', async () => {
    const extra = { description: 'SECRET-notes', location: 'SECRET-place', hangoutLink: 'SECRET-link', creator: { email: 'SECRET-maker' }, attendees: [{ email: 'SECRET-guest', self: true, responseStatus: 'accepted' }] };
    state.calendars[CAL.maya].dentist = timed('Dentist', '2027-03-04', '09:00', '10:00', { id: 'dentist', status: 'confirmed', ...extra });
    state.calendars[CAL.maya].no = timed('Declined', '2027-03-04', '13:00', '14:00', { id: 'no', status: 'confirmed', attendees: [{ self: true, responseStatus: 'declined' }] });
    const list = await march();
    assert.deepEqual(list.map((e) => e.title), ['Dentist']);
    await ok('PATCH', 'events/dentist', change(list[0], { who: 'all', title: 'Dentist 2' }));
    await ok('DELETE', 'events/dentist', { who: 'all', scope: 'all' });
    assert.ok(state.sent.length >= 7); assert.doesNotMatch(state.sent.join(), /SECRET/);
  });

  await t.test('edit one event: name, time, person, and timed to all-day and back', async () => {
    await make({});
    let e = (await march())[0];
    await ok('PATCH', 'events/' + e.id, change(e, { title: 'Yoga', time: '23:30', who: LEO }));
    [e] = await march();
    assert.deepEqual([e.title, e.who, e.start, e.end], ['Yoga', LEO, '2027-03-02T23:30', '2027-03-03T00:30']);
    await ok('PATCH', 'events/' + e.id, change(e, { allDay: true })); [e] = await march();
    assert.deepEqual([e.allDay, e.start, e.end], [true, '2027-03-02', '2027-03-03']);
    await ok('PATCH', 'events/' + e.id, change(e, { allDay: false, time: '08:00' }));
    assert.equal((await march())[0].start, '2027-03-02T08:00');
  });

  await t.test('repeating event: change or delete one day, or the whole series', async () => {
    await make({ repeat: 'weekly' });
    let list = await march();
    await ok('PATCH', 'events/' + list[1].id, change(list[1], { title: 'Swim' }));
    await ok('DELETE', 'events/' + list[2].id, { who: MAYA, scope: 'one' });
    list = await march();
    assert.deepEqual(list.map((e) => e.title), ['Gym', 'Swim', 'Gym', 'Gym']);
    await ok('PATCH', 'events/' + list[3].id, change(list[3], { title: 'Lift', time: '07:00', who: LEO, scope: 'all' }));
    list = await march();
    assert.ok(list.filter((e) => e.title === 'Lift').every((e) => e.who === LEO && e.start.endsWith('T07:00')));
    await ok('DELETE', 'events/' + list.find((e) => e.title === 'Lift').id, { who: LEO, scope: 'all' });
    assert.ok(!(await march()).some((e) => e.title === 'Lift'));
  });

  await t.test('bad events are refused with a reason', async () => {
    for (const [over, m] of [[{ title: ' ' }, /name/], [{ date: '2027-02-30' }, /day/], [{ time: '25:00' }, /time/], [{ who: 'p99999999' }, /who it is for/], [{ repeat: 'hourly' }, /repeats/], [{ minutes: 0 }, /how long/]])
      await fails(400, m, 'POST', 'events', { title: 'Gym', date: '2027-03-02', time: '18:00', minutes: 60, allDay: false, who: MAYA, repeat: 'once', ...over });
    await fails(400, /not valid/, 'GET', 'events?from=2027-03-01&to=2028-03-01');
  });

  await t.test('one unreadable calendar is named; all of Google down is an error', async () => {
    state.down.add(CAL.leo); await make({});
    const r = await ok('GET', 'events?from=2027-03-01&to=2027-03-31');
    assert.equal(r.warning, "Can't read: Leo"); assert.equal(r.events.length, 1);
    state.down.add('google'); await fails(502, /Google Calendar/, 'GET', 'events?from=2027-03-01&to=2027-03-31');
    state.down.clear(); state.refuse = 401; await fails(502, /key is wrong/, 'GET', 'events?from=2027-03-01&to=2027-03-31');
    state.refuse = 403; await fails(502, /lacks permission/, 'GET', 'events?from=2027-03-01&to=2027-03-31');
  });

  await t.test('groceries: add, no duplicates, remove, undo', async () => {
    const names = async () => (await ok('GET', 'groceries')).items.map((i) => i.name);
    assert.equal((await ok('POST', 'groceries', { name: ' Eggs ' })).message, 'Added'); await ok('POST', 'groceries', { name: '<b>Milk</b>' });
    assert.equal((await ok('POST', 'groceries', { name: 'eggs' })).message, 'Already on the list');
    const [eggs] = (await ok('GET', 'groceries')).items;
    await ok('PATCH', 'groceries/' + eggs.id, { got: true }); assert.deepEqual(await names(), ['<b>Milk</b>']);
    await ok('PATCH', 'groceries/' + eggs.id, { got: false }); assert.deepEqual(await names(), ['Eggs', '<b>Milk</b>']);
    await fails(400, /Type an item/, 'POST', 'groceries', { name: ' ' }); await fails(400, /too long/, 'POST', 'groceries', { name: 'x'.repeat(101) });
    await fails(404, /already gone/, 'PATCH', 'groceries/999', { got: true });
  });

  await t.test('notes: save, wipe, too long, unknown person, and removed with the person', async () => {
    await ok('PUT', 'notes/' + MAYA, { text: 'Quiet 2 to 3', keep: false }); await ok('PUT', 'notes/' + LEO, { text: 'Package', keep: true });
    assert.deepEqual(await ok('GET', 'notes'), { [MAYA]: { text: 'Quiet 2 to 3', keep: false }, [LEO]: { text: 'Package', keep: true } });
    await ok('PUT', 'notes/' + MAYA, { text: '' });
    await fails(400, /too long/, 'PUT', 'notes/' + MAYA, { text: 'x'.repeat(501) }); await fails(400, /whose note/, 'PUT', 'notes/p99999999', { text: 'x' });
    await ok('PUT', 'settings', house({ people: [house().people[0]] }));
    assert.deepEqual(await ok('GET', 'notes'), {});
    await ok('PUT', 'settings', house());
  });

  await t.test('the hourly timer erases expired notes, bought groceries and old sign-in failures, and nothing else', async () => {
    const now = Math.floor(Date.now() / 1000), day = today('America/Denver');
    board.sql(`DELETE FROM groceries; INSERT INTO groceries (name, got) VALUES ('bought', 1), ('needed', 0); INSERT INTO notes VALUES ('${MAYA}', 'old', 0, '2020-01-01'), ('${LEO}', 'kept', 1, '2020-01-01'), ('p3', 'today', 0, '${day}'); INSERT INTO login_failures VALUES ('old-ip', ${now - 1000}), ('new-ip', ${now})`);
    assert.equal((await fetch(board.base + '/__scheduled')).status, 200);
    const left = board.sql("SELECT text AS x FROM notes UNION ALL SELECT name FROM groceries UNION ALL SELECT ip FROM login_failures").map((r) => r.x);
    assert.deepEqual(left.sort(), ['kept', 'needed', 'new-ip', 'today']);
  });

  await t.test('disconnecting Google erases the key', async () => {
    await ok('DELETE', 'google', {});
    assert.equal((await ok('GET', 'settings')).google, null);
    assert.deepEqual(board.sql("SELECT key FROM settings WHERE key = 'google_key'"), []);
  });

  await t.test('guessing the passcode is stopped after 8 tries', async () => {
    for (let i = 0; i < 8; i++) assert.equal((await call('POST', 'login', { passcode: 'no' })).status, 401);
    assert.equal((await call('POST', 'login', { passcode: PASSCODE })).status, 429);
  });
});

test('monthly on the 31st uses the last day of short months', () => {
  assert.deepEqual(recurrence('monthly', '2027-01-31'), ['RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1']);
  assert.deepEqual(recurrence('monthly', '2027-01-15'), ['RRULE:FREQ=MONTHLY']);
  assert.equal(recurrence('once', '2027-01-31'), undefined);
});

test('moonset matches US Naval Observatory times', () => {
  const moon = new Function(readFileSync(new URL('../public/moon.js', import.meta.url), 'utf8') + ';return moon')();
  moon.place(30.27, -97.74);
  for (const t of ['2026-12-27T10:29', '2027-02-10T22:11', '2027-05-02T15:40', '2027-10-30T18:22']) {
    const real = Date.parse(t + ':00-06:00');
    assert.ok(Math.abs(moon.nextSet(real - 5 * 3600e3) - real) < 2 * 60e3, t);
  }
});
