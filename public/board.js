'use strict';
// Runs on iOS 12 Safari: no optional chaining, ?? or flex gap in this file or the CSS.
var home = null; // the household from the setup page
var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var REPEATS = [['once', 'Once'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']];
var $ = function (id) { return document.getElementById(id); };

function el(tag, cls, text, onclick) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  if (onclick) e.onclick = onclick;
  return e;
}
function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }

// ---- Dates: plain YYYY-MM-DD strings in the household's own time zone, whatever the device is set to ----
var fmtDay, fmtHM;
function part(fmt, date, type) { var p = fmt.formatToParts(date).filter(function (x) { return x.type === type; })[0]; return p.value; }
function dayOf(d) { return part(fmtDay, d, 'year') + '-' + part(fmtDay, d, 'month') + '-' + part(fmtDay, d, 'day'); }
function hmOf(d) { return (part(fmtHM, d, 'hour') === '24' ? '00' : part(fmtHM, d, 'hour')) + ':' + part(fmtHM, d, 'minute'); }
function utc(day) { return new Date(day + 'T00:00:00Z'); }
function plus(day, n) { var d = utc(day); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function niceDay(day) { return DAYS[utc(day).getUTCDay()] + ', ' + MONTHS[+day.slice(5, 7) - 1].slice(0, 3) + ' ' + +day.slice(8); }
function clock12(hm) { var h = +hm.slice(0, 2); return home.hours === 24 ? hm : (h % 12 || 12) + ':' + hm.slice(3, 5) + (h < 12 ? ' AM' : ' PM'); }
function short12(hm) { var h = +hm.slice(0, 2), m = hm.slice(3, 5); return home.hours === 24 ? hm : (h % 12 || 12) + (m === '00' ? '' : ':' + m) + (h < 12 ? 'a' : 'p'); }

// ---- Server ----
async function api(method, path, body) {
  var res, data;
  try {
    res = await fetch('/api/' + path, {
      method: method, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Famendar': '1' },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (e) { throw new Error("Can't reach the board. Check the Wi-Fi"); }
  if (res.status === 401) { location.replace('login'); throw new Error('Enter the passcode'); }
  try { data = await res.json(); } catch (e) { throw new Error('The board gave an unreadable answer'); }
  if (!res.ok) throw new Error(data.error);
  return data;
}

// ---- State ----
var today, view, picked;
var connected = true, events = [], eventsAt = {}, eventsFor = '';
var groceries = null, groceriesAt = '';
var notes = null;
// Everyone on the board, then the shared calendar. Only those with a calendar can be given an event.
function person(id) { return id === 'all' ? { id: 'all', name: 'Everyone', color: 'gold' } : home.people.filter(function (p) { return p.id === id; })[0]; }
function owners() { return home.people.filter(function (p) { return p.calendar; }).map(function (p) { return p.id; }).concat(home.everyone ? ['all'] : []).map(person); }
function ownerOptions() { return owners().map(function (p) { return [p.id, p.name, p.color]; }); }
function perRow(n) { return n === 5 || n === 6 ? 'c3' : n > 6 || n === 4 ? 'c4' : 'c' + Math.max(n, 1); }
var turn = { events: 0, groceries: 0, notes: 0 }; // a newer request makes an older answer stale

function showError(id, message, when, retry) {
  var e = $(id);
  e.hidden = !message;
  e.textContent = message ? message + (when ? '. As of ' + when : '') + '. Tap to retry' : '';
  e.onclick = retry;
}

// ---- Calendar ----
function gridDays() {
  var first = view + '-01', start = plus(first, -utc(first).getUTCDay()), y = +view.slice(0, 4), m = +view.slice(5, 7);
  var last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  var cells = utc(first).getUTCDay() + +last.slice(8) > 35 ? 42 : 35, out = [];
  for (var i = 0; i < cells; i++) out.push(plus(start, i));
  return out;
}
function on(day) {
  return events.filter(function (e) {
    var s = e.start.slice(0, 10), t = e.end.slice(0, 10);
    if (e.allDay) return s <= day && day < t;
    if (t > s && e.end.slice(11) === '00:00') t = plus(t, -1); // ends at midnight
    return s <= day && day <= t;
  });
}
// With room to spare the time gets its own line; otherwise it shows only if it fits beside the name.
function chip(e, day, size) {
  var b = el('button', 'ev ' + person(e.who).color + size, null, function () { openEvent(e); });
  add(b, el('span', '', e.title));
  if (!e.allDay && e.start.slice(0, 10) === day) add(b, el('i', '', short12(e.start.slice(11))));
  return b;
}
function drawCalendar() {
  var days = gridDays(), g = clear(document.querySelector('.days')), rows = days.length / 7, room = rows === 6 ? 2 : 3;
  g.style.gridTemplateRows = 'repeat(' + rows + ',1fr)';
  $('month').textContent = MONTHS[+view.slice(5) - 1] + ' ' + view.slice(0, 4);
  days.forEach(function (day) {
    var list = on(day), c = el('div', 'day' + (day.slice(0, 7) !== view ? ' off' : '') + (day === today ? ' now' : '') + (day === picked ? ' pick' : ''));
    var hit = el('button', 'hit', null, function () { pick(day); });
    hit.setAttribute('aria-label', niceDay(day) + ', ' + list.length + (list.length === 1 ? ' event' : ' events'));
    hit.setAttribute('aria-pressed', day === picked);
    add(hit, el('span', 'n', +day.slice(8)));
    var v = el('div', 'evs'), shown = list.length > room ? room - 1 : list.length;
    list.slice(0, shown).forEach(function (e) { add(v, chip(e, day, list.length >= room ? '' : list.length === 1 ? ' tall one' : ' tall')); });
    if (list.length > shown) add(v, el('button', 'ev more', '+' + (list.length - shown) + ' more', function () { openDay(day); }));
    add(g, add(c, hit, v));
  });
  drawAgenda(clear($('agenda')), picked);
}
function drawAgenda(box, day) {
  var list = on(day);
  if (box.id === 'agenda') add(box, el('p', 's', niceDay(day)));
  list.forEach(function (e) {
    var b = el('button', 'ag ' + person(e.who).color, null, function () { openEvent(e); });
    add(box, add(b, el('span', '', e.title), el('i', '', e.allDay ? 'All day' : clock12(e.start.slice(11)))));
  });
  if (!list.length) add(box, el('p', '', 'Nothing planned'));
}
function pick(day) {
  picked = day; $('date').value = day;
  if (day.slice(0, 7) !== view) { go(day.slice(0, 7)); return; }
  drawCalendar();
}
function go(month) { view = month; if (eventsFor !== view) events = []; drawCalendar(); loadEvents(); }
function step(n) { var d = new Date(Date.UTC(+view.slice(0, 4), +view.slice(5) - 1 + n, 1)); go(d.toISOString().slice(0, 7)); }
async function loadEvents() {
  var mine = ++turn.events, month = view, days = gridDays(), message = null;
  try {
    var data = await api('GET', 'events?from=' + days[0] + '&to=' + days[days.length - 1]);
    if (mine !== turn.events) return;
    events = data.events; eventsFor = month; eventsAt[month] = hmOf(new Date());
    message = data.warning; connected = data.connected;
  } catch (e) {
    if (mine !== turn.events) return;
    message = e.message;
  }
  $('keys').hidden = !!message || !connected; $('connect').hidden = connected;
  showError('calerr', message, message && eventsFor === month && eventsAt[month] ? clock12(eventsAt[month]) : '', loadEvents);
  drawCalendar();
}

// ---- Choices shown as a row of buttons ----
function choices(box, options, current, set) {
  clear(box);
  options.forEach(function (o) {
    var b = el('button', (o[0] === current ? 'on ' : '') + (o[2] || ''), o[1], function () { set(o[0]); choices(box, options, o[0], set); });
    b.setAttribute('aria-pressed', o[0] === current);
    add(box, b);
  });
  return box;
}

// ---- Add event ----
var draft = { who: '', repeat: 'once', allDay: false };
var msgTimer;
function say(text) { $('msg').textContent = text; clearTimeout(msgTimer); msgTimer = setTimeout(function () { $('msg').textContent = 'Tap a day to pick it'; }, 6000); }
function setAllDay(x) { draft.allDay = x; $('allday').className = x ? 'on' : ''; $('allday').setAttribute('aria-pressed', x); $('hr').disabled = x; }
function resetDraft() {
  draft.who = owners().length ? owners()[owners().length - 1].id : ''; draft.repeat = 'once'; $('what').value = ''; setAllDay(false);
  choices($('who'), ownerOptions(), draft.who, function (x) { draft.who = x; });
  choices($('rep'), REPEATS, 'once', function (x) { draft.repeat = x; });
}
async function saveEvent() {
  var title = $('what').value.trim();
  if (!connected || !draft.who) { openMessage('Connect Google Calendar', 'Events are kept in Google Calendar. Tap the gear next to the month to connect it.'); return; }
  if (!title) { say('Type a name first'); $('what').focus(); return; }
  if (!$('date').value) { say('Pick a day'); return; }
  if (!draft.allDay && !$('hr').value) { say('Pick a time'); return; }
  $('save').disabled = true; $('save').textContent = 'Saving';
  try {
    await api('POST', 'events', { title: title, date: $('date').value, time: $('hr').value.slice(0, 5), minutes: 60, allDay: draft.allDay, who: draft.who, repeat: draft.repeat });
    say('Added'); resetDraft();
    await loadEvents();
  } catch (e) { $('msg').textContent = 'Not saved'; openMessage('Not saved', e.message); }
  $('save').disabled = false; $('save').textContent = 'Save event';
}

// ---- Sheets ----
var opener = null;
function openSheet(title) {
  var s = clear($('sheet')), h = el('h2', 'hd'), t = el('span', '', title);
  if ($('ov').hidden) opener = document.activeElement;
  t.id = 'sht';
  add(s, add(h, t, el('button', 'nav', 'Close', closeSheet)));
  $('ov').hidden = false; s.scrollTop = 0;
  return s;
}
function closeSheet() { $('ov').hidden = true; clear($('sheet')); if (opener && opener.focus && document.contains(opener)) opener.focus(); opener = null; }
function openMessage(title, text) { add(openSheet(title), el('p', '', text)); }
function openDay(day) { drawAgenda(openSheet(niceDay(day)), day); }
function statusLine() {
  var s = el('p', 'status'); s.setAttribute('role', 'status');
  s.show = function (text, bad) { s.textContent = text; s.className = 'status' + (bad ? ' err' : ''); };
  return s;
}
function input(type, value, label) { var i = el('input'); i.type = type; i.value = value; i.setAttribute('aria-label', label); return i; }

function openEvent(e) {
  var s = openSheet('Edit event');
  var form = { who: e.who, scope: 'one', allDay: e.allDay }, minutes = e.allDay ? 60 : (Date.parse(e.end + ':00Z') - Date.parse(e.start + ':00Z')) / 60000;
  var name = input('text', e.title, 'Name'), day = input('date', e.start.slice(0, 10), 'Day'), time = input('time', e.allDay ? '09:00' : e.start.slice(11), 'Start time');
  name.className = 'f'; name.maxLength = 200;
  var len = el('select'); len.setAttribute('aria-label', 'Length');
  var lengths = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480];
  if (lengths.indexOf(minutes) < 0) lengths.push(minutes);
  lengths.sort(function (a, b) { return a - b; }).forEach(function (n) {
    var o = el('option', '', n < 60 ? n + ' min' : Math.floor(n / 60) + ' h' + (n % 60 ? ' ' + n % 60 + ' min' : '')); o.value = n; o.selected = n === minutes; add(len, o);
  });
  var all = el('button', '', 'All day', function () { form.allDay = !form.allDay; sync(); });
  var status = statusLine(), save = el('button', 'go', 'Save changes'), del = el('button', 'del', 'Delete event'), sure = false;
  function sync() {
    all.className = form.allDay ? 'on' : ''; all.setAttribute('aria-pressed', form.allDay);
    time.disabled = len.disabled = form.allDay; day.disabled = form.scope === 'all';
    sure = false; del.textContent = form.scope === 'all' ? 'Delete whole series' : 'Delete event';
  }
  async function run(work) {
    save.disabled = del.disabled = true; status.show('Saving');
    try { await work(); closeSheet(); await loadEvents(); } catch (err) { status.show(err.message, true); save.disabled = del.disabled = false; }
  }
  save.onclick = function () {
    run(function () { return api('PATCH', 'events/' + encodeURIComponent(e.id), { title: name.value, date: day.value, time: time.value.slice(0, 5), minutes: +len.value, allDay: form.allDay, who: form.who, fromWho: e.who, scope: form.scope }); });
  };
  del.onclick = function () {
    if (!sure) { sure = true; del.textContent = form.scope === 'all' ? 'Tap again to delete every one' : 'Tap again to delete'; return; }
    run(function () { return api('DELETE', 'events/' + encodeURIComponent(e.id), { who: e.who, scope: form.scope }); });
  };
  add(s, name, add(el('div', 'row when'), day, time, len, all), choices(el('div', 'row ' + perRow(owners().length)), ownerOptions(), e.who, function (x) { form.who = x; }));
  if (e.series) add(s, el('p', 'lbl', 'This event repeats. Change:'), choices(el('div', 'row c2'), [['one', 'Only this day'], ['all', 'Whole series']], 'one', function (x) { form.scope = x; sync(); }));
  add(s, status, save, del);
  sync();
}

// ---- Groceries: tapping an item takes it off the list ----
var UNDO_MS = 8000, undoTimer;
function groceryButton(item) {
  var b = el('button', 'it' + (item.got ? ' x' : ''), null, function () { tick(item); });
  b.setAttribute('aria-label', item.name + (item.got ? ', removed. Tap to put it back' : '. Tap to remove'));
  return add(b, el('span', '', item.name));
}
function drawGroceries() {
  var box = clear($('items'));
  if (!groceries) return;
  var items = groceries.items, left = items.filter(function (i) { return !i.got; }).length, room = $('groerr').hidden ? home.rows * 2 : home.rows * 2 - 2;
  var shown = window.innerWidth < 1024 ? items.length : items.length > room ? room - 1 : items.length;
  $('count').textContent = left < items.length ? 'Tap again to undo' : left ? left + ' to buy' : '';
  items.slice(0, shown).forEach(function (i) { add(box, groceryButton(i)); });
  if (items.length > shown) add(box, el('button', 'it more', '+' + (items.length - shown) + ' more', function () { openGroceries(false); }));
  if (!items.length) add(box, el('p', 'empty', 'Nothing to buy'));
  if ($('grolist')) drawGroceryList($('grolist'));
}
function drawGroceryList(box) { clear(box); groceries.items.forEach(function (i) { add(box, groceryButton(i)); }); }
async function loadGroceries() {
  var mine = ++turn.groceries, message = null;
  try {
    var data = await api('GET', 'groceries');
    if (mine !== turn.groceries) return;
    groceries = data; groceriesAt = hmOf(new Date());
  } catch (e) {
    if (mine !== turn.groceries) return;
    message = e.message;
  }
  showError('groerr', message, message && groceries ? clock12(groceriesAt) : '', loadGroceries);
  $('groerr').className = groceries ? 'err short' : 'err';
  drawGroceries();
}
async function tick(item) {
  if (item.busy) return;
  var had = !!item.got;
  item.got = !had; item.busy = true; turn.groceries++; clearTimeout(undoTimer);
  drawGroceries();
  try { await api('PATCH', 'groceries/' + item.id, { got: item.got }); } catch (e) {
    item.got = had;
    showError('groerr', 'Not saved. ' + e.message, '', loadGroceries);
  }
  item.busy = false; drawGroceries();
  // Leave it crossed out for a moment so a wrong tap can be undone.
  clearTimeout(undoTimer); undoTimer = setTimeout(function () { undoTimer = null; if (!document.hidden) loadGroceries(); }, UNDO_MS);
}
function openGroceries(typing) {
  var s = openSheet('Groceries');
  if (!groceries) { add(s, el('p', '', "The list hasn't loaded, so nothing can be added yet.")); return; }
  var name = input('text', '', 'Item'), status = statusLine(), go = el('button', 'go', 'Add to list'), list = el('div');
  name.className = 'f'; name.placeholder = 'Add an item'; name.maxLength = 100; name.autocomplete = 'off'; name.setAttribute('enterkeyhint', 'done'); list.id = 'grolist';
  async function put() {
    var text = name.value.trim();
    if (go.disabled) return;
    if (!text) { status.show('Type an item first', true); name.focus(); return; }
    go.disabled = true; status.show('Saving');
    try {
      var res = await api('POST', 'groceries', { name: text });
      name.value = ''; status.show(text + ': ' + res.message.toLowerCase());
      await loadGroceries();
    } catch (e) { status.show('Not saved. ' + e.message, true); }
    go.disabled = false;
  }
  go.onclick = put;
  name.onkeydown = function (e) { if (e.key === 'Enter') put(); };
  add(s, name, go, status, list);
  drawGroceryList(list);
  if (typing) name.focus();
}

// ---- Notes ----
function drawNotes(message) {
  home.people.forEach(function (p) {
    var box = $('note-' + p.id), n = notes && notes[p.id], foot = box.querySelector('.s');
    var state = message ? "Can't load notes" : !notes ? '' : !n ? 'Tap to write' : n.keep ? 'Kept until wiped' : 'Clears tonight';
    // Small tiles have one line or two for the note, so the status shows there only when there is no note.
    box.querySelector('.nt').textContent = n ? n.text : home.people.length > 2 ? state : '';
    box.classList.toggle('blank', !n);
    foot.className = 's' + (message ? ' err' : '');
    foot.textContent = state;
  });
}
async function loadNotes() {
  var mine = ++turn.notes;
  try { var data = await api('GET', 'notes'); if (mine === turn.notes) { notes = data; drawNotes(); } } catch (e) { if (mine === turn.notes) drawNotes(e.message); }
}
function openNote(who) {
  var s = openSheet(person(who).name + "'s note"), n = notes && notes[who], keep = !!(n && n.keep);
  if (!notes) { add(s, el('p', '', "Notes haven't loaded, so this can't be changed yet.")); loadNotes(); return; }
  var text = el('textarea', 'f'), status = statusLine(), save = el('button', 'go', 'Save note'), wipe = el('button', 'del', 'Wipe note');
  text.value = n ? n.text : ''; text.maxLength = 500; text.setAttribute('aria-label', 'Note');
  async function send(value) {
    save.disabled = wipe.disabled = true; status.show('Saving');
    try { await api('PUT', 'notes/' + who, { text: value, keep: keep }); closeSheet(); await loadNotes(); } catch (e) { status.show('Not saved. ' + e.message, true); save.disabled = wipe.disabled = false; }
  }
  save.onclick = function () { send(text.value); };
  wipe.onclick = function () { send(''); };
  add(s, text, choices(el('div', 'row c2'), [['tonight', 'Clears tonight'], ['keep', 'Keep until wiped']], keep ? 'keep' : 'tonight', function (x) { keep = x === 'keep'; }), status, save, n && wipe);
  if (!n) text.focus();
}

// ---- Weather, clocks, and day or night ----
var sun = { rise: '07:00', set: '19:00' }, forced = null;
try { sun = JSON.parse(localStorage.getItem('sun')) || sun; } catch (e) { console.warn('No saved sunrise times', e); }
// Drawn icons; the classes on them are animated in board.css.
var RAYS = '<path d="M20 3v4M20 33v4M3 20h4M33 20h4M8 8l3 3M29 29l3 3M8 32l3-3M29 11l3-3" stroke="#F0B93F" stroke-width="4" stroke-linecap="round"/>';
var SUN = '<g class="spin">' + RAYS + '</g><circle cx="20" cy="20" r="8.5" fill="#F0B93F"/>';
var PUFF = '<path d="M12 27a7 7 0 0 1 0-14 10 10 0 0 1 18.5 2A6 6 0 0 1 30 27z" fill="#8FA0BC"/>';
var CLOUD = '<g class="drift">' + PUFF + '</g>';
var ICONS = {
  part: '<circle class="glow" cx="27" cy="13" r="7" fill="#F0B93F"/>' + CLOUD,
  rain: PUFF + '<g stroke="#5B83D6" stroke-width="3" stroke-linecap="round"><path class="fall" d="M14 30l-2 5"/><path class="fall b" d="M21 30l-2 5"/><path class="fall c" d="M28 30l-2 5"/></g>',
  snow: PUFF + '<g stroke="#7FA6E8" stroke-width="5" stroke-linecap="round"><path class="fall" d="M13 33h.1"/><path class="fall b" d="M20 33h.1"/><path class="fall c" d="M27 33h.1"/></g>',
  storm: PUFF + '<path class="flash" d="M22 28l-5 6h5l-3 5" stroke="#F0B93F" stroke-width="3" fill="none" stroke-linejoin="round"/>'
};
function moonIcon(x, y, r, cls) {
  return '<g class="' + cls + '"><circle cx="' + x + '" cy="' + y + '" r="' + r + '" class="moon" opacity=".3"/><path d="' + moon.path(moon.at(Date.now()).phase, x, y, r) + '" class="moon"/><g class="crater"><circle cx="' + (x - r * .3) + '" cy="' + (y - r * .25) + '" r="' + r * .2 + '"/><circle cx="' + (x + r * .2) + '" cy="' + (y + r * .35) + '" r="' + r * .26 + '"/></g></g>';
}
var HORIZON = '<path d="M2 18.500h20M7 22h10" stroke="#8FA0BC" stroke-width="2" stroke-linecap="round"/>';
// Hides whatever has dipped below the horizon line.
function setting(id, inside) { return '<clipPath id="' + id + '"><path d="M0 0h24v17.5H0z"/></clipPath><g clip-path="url(#' + id + ')">' + inside + '</g>' + HORIZON; }
function svg(size, inside) { return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + (size === 40 ? '40 40' : '24 24') + '">' + inside + '</svg>'; }
var DROPS = '<g fill="#6C93E6"><path class="bob" d="M9 3c3.5 4.5 5.5 7.2 5.5 10a5.5 5.5 0 0 1-11 0C3.5 10.2 5.5 7.5 9 3z"/><path class="bob b" d="M18 11c2 2.7 3.2 4.3 3.2 6a3.2 3.2 0 0 1-6.4 0c0-1.7 1.2-3.3 3.2-6z"/></g>';
var UMBRELLA = '<g stroke="#6C93E6" stroke-width="2" stroke-linecap="round"><path class="fall" d="M7 2v2"/><path class="fall b" d="M12 1v2"/><path class="fall c" d="M17 2v2"/></g><path d="M2.5 14a9.5 8.5 0 0 1 19 0z" fill="#EE9DB9"/><path d="M12 14v6a2.2 2.2 0 0 0 4.4 0" stroke="#8FA0BC" stroke-width="2" fill="none" stroke-linecap="round"/>';
function icon(code, day) {
  if (code <= 1) return day ? SUN : moonIcon(20, 20, 13, 'glow');
  if (code === 2) return day ? ICONS.part : CLOUD;
  if (code <= 48) return CLOUD;
  if (code >= 95) return ICONS.storm;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ICONS.snow;
  return ICONS.rain;
}
// Pictures are our own drawings; only the text comes from the weather service.
function fact(drawing, label, value) {
  var box = el('span', 'fact'), pic = el('span', 'pic');
  pic.innerHTML = svg(24, drawing); pic.setAttribute('aria-hidden', 'true');
  return add(box, pic, el('span', 's', label + ' '), el('b', '', value));
}
async function loadWeather() {
  try {
    var res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + home.place.latitude + '&longitude=' + home.place.longitude + '&current=temperature_2m,relative_humidity_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&forecast_days=1&temperature_unit=' + (home.unit === 'C' ? 'celsius' : 'fahrenheit') + '&timezone=' + encodeURIComponent(home.place.timeZone), { credentials: 'omit' });
    if (!res.ok) throw new Error('Weather returned ' + res.status);
    var w = await res.json(), d = w.daily;
    $('wxi').innerHTML = svg(40, icon(+w.current.weather_code, !!w.current.is_day));
    $('temp').textContent = Math.round(w.current.temperature_2m) + '°' + home.unit;
    $('wxt').textContent = 'High ' + Math.round(d.temperature_2m_max[0]) + '°, low ' + Math.round(d.temperature_2m_min[0]) + '°';
    sun = { rise: d.sunrise[0].slice(11, 16), set: d.sunset[0].slice(11, 16) };
    localStorage.setItem('sun', JSON.stringify(sun));
    var set = moon.nextSet(Date.now()), day = set && dayOf(set);
    add(clear($('sky')),
      fact(UMBRELLA, 'Rain', d.precipitation_probability_max[0] + '%'),
      fact(setting('dusk', '<g class="sink"><circle cx="12" cy="15" r="5.5" fill="#F0B93F"/><path d="M12 4.5v2.5M3.8 8.5l1.9 1.6M20.2 8.5l-1.9 1.6" stroke="#F0B93F" stroke-width="2" stroke-linecap="round"/></g>'), 'Sunset', clock12(sun.set)),
      fact(DROPS, 'Humidity', Math.round(w.current.relative_humidity_2m) + '%'),
      fact(setting('moonfall', moonIcon(12, 10, 6.5, 'sink')), 'Moonset', !set ? 'none' : day === dayOf(new Date()) ? clock12(hmOf(set)) : short12(hmOf(set)) + ' ' + DAYS[utc(day).getUTCDay()]));
    $('sky').hidden = false;
    look();
  } catch (e) {
    console.error(e);
    $('sky').hidden = true; clear($('wxi')); $('temp').textContent = ''; $('wxt').textContent = "Can't load the weather";
  }
}
function look() {
  var hm = hmOf(new Date()), auto = hm < sun.rise || hm >= sun.set;
  if (forced && forced.auto !== auto) forced = null; // a manual switch lasts until the next sunrise or sunset
  var night = forced ? forced.night : auto;
  document.body.classList.toggle('night', night);
  document.documentElement.style.background = night ? '#0B1224' : '#CFE0E4';
  return { night: night, auto: auto };
}
var clocks = [];
function drawClocks() {
  clocks = home.clocks.map(function (z) {
    var box = el('div', 'z'), b = el('b'), s = el('span');
    add($('zones'), add(box, b, s));
    var time = new Intl.DateTimeFormat('en-GB', { timeZone: z.timeZone, hour: '2-digit', minute: '2-digit', hour12: false });
    return { name: z.name, b: b, s: s, time: time, day: new Intl.DateTimeFormat('en-US', { timeZone: z.timeZone, weekday: 'short' }) };
  });
}
function put(e, text) { if (e.textContent !== text) e.textContent = text; }
function tickClock() {
  var now = new Date(), day = dayOf(now), dow = DAYS[utc(day).getUTCDay()];
  put($('time'), clock12(hmOf(now)));
  put($('dow'), ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][utc(day).getUTCDay()]);
  put($('md'), MONTHS[+day.slice(5, 7) - 1].slice(0, 3) + ' ' + +day.slice(8));
  clocks.forEach(function (z) { var d = z.day.format(now); put(z.b, clock12(z.time.format(now).replace(/^24/, '00'))); put(z.s, z.name + (d === dow ? '' : ', ' + d)); });
  if (day !== today) {
    var wasToday = picked === today, wasMonth = view === today.slice(0, 7);
    today = day;
    if (wasToday) { picked = day; $('date').value = day; }
    if (wasMonth) view = day.slice(0, 7);
    drawCalendar(); refresh(); loadWeather();
  }
  look();
}

// ---- Keeping up to date ----
// Someone may have changed the settings on another device.
async function checkSettings() {
  try { if (JSON.stringify((await api('GET', 'settings')).household) !== JSON.stringify(home.saved)) location.reload(); } catch (e) { console.warn('Could not check the settings', e); }
}
function refresh() { checkSettings(); loadEvents(); loadNotes(); if (!undoTimer) loadGroceries(); }
var weatherAt = 0, refreshedAt = 0;
function wake() {
  if (document.hidden) return;
  if (!home) { start(); return; }
  tickClock();
  if (Date.now() - refreshedAt > 5000) { refreshedAt = Date.now(); refresh(); }
  if (Date.now() - weatherAt > 15 * 60000) { weatherAt = Date.now(); loadWeather(); }
}
document.addEventListener('visibilitychange', wake);
window.addEventListener('pageshow', wake);
window.addEventListener('online', wake);
setInterval(function () { if (home && !document.hidden) tickClock(); }, 1000);
setInterval(wake, 60000);

// ---- Buttons and swipes ----
$('clock').onclick = function () { var l = look(); forced = { night: !l.night, auto: l.auto }; look(); };
$('gear').onclick = $('connect').onclick = function () { location.href = 'setup'; };
$('prev').onclick = function () { step(-1); };
$('next').onclick = function () { step(1); };
$('month').onclick = function () { pick(today); };
$('allday').onclick = function () { setAllDay(!draft.allDay); };
$('date').onchange = function () { if (this.value) pick(this.value); };
$('save').onclick = saveEvent;
$('what').onkeydown = function (e) { if (e.key === 'Enter') this.blur(); };
$('addgro').onclick = function () { openGroceries(true); };
$('ov').onclick = function (e) { if (e.target === this) closeSheet(); };
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('ov').hidden) closeSheet(); });
// iOS leaves the page pushed up after its keyboard closes.
document.addEventListener('focusout', function () { setTimeout(function () { if (window.innerWidth >= 1024 && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) window.scrollTo(0, 0); }, 60); });

// ---- Start, once the settings are known ----
var starting = false;
async function start() {
  if (starting) return;
  starting = true;
  try {
    var saved = (await api('GET', 'settings')).household;
    if (!saved) { location.replace('setup'); return; }
    home = JSON.parse(JSON.stringify(saved)); home.saved = saved;
  } catch (e) {
    starting = false;
    showError('calerr', e.message, '', start);
    return;
  }
  showError('calerr', null, '', loadEvents);
  fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: home.place.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  fmtHM = new Intl.DateTimeFormat('en-GB', { timeZone: home.place.timeZone, hour: '2-digit', minute: '2-digit', hour12: false });
  moon.place(home.place.latitude, home.place.longitude);
  today = picked = dayOf(new Date()); view = today.slice(0, 7);
  var n = owners().length;
  home.rows = n > 4 ? 2 : 3; // lines of groceries that fit
  document.body.classList.toggle('many', n > 4);
  $('who').className = 'row ' + perRow(n);
  owners().forEach(function (p) { add($('keys'), el('span', 'key ' + p.color, p.name)); });
  $('notes').className = 'n' + home.people.length;
  home.people.forEach(function (p) {
    var b = el('button', 'p no ' + p.color, null, function () { openNote(p.id); });
    b.id = 'note-' + p.id;
    add($('notes'), add(b, el('span', 'hd nh', p.name), el('span', 'nt'), el('span', 's')));
  });
  DAYS.forEach(function (d) { add(document.querySelector('.wk'), el('div', '', d)); });
  $('date').value = today; $('hr').value = '19:00';
  drawClocks(); resetDraft(); drawCalendar(); drawNotes(); wake();
}
start();
