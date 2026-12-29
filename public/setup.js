'use strict';
// Works on iOS 12 Safari too: no optional chaining or ??.
var COLORS = ['blue', 'pink', 'green', 'purple', 'orange', 'teal'];
var $ = function (id) { return document.getElementById(id); };
var home = { people: [], everyone: '', place: null, unit: 'F', hours: 12, clocks: [] };

function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
function button(cls, text, onclick) { var b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; }
function say(id, text, bad) { $(id).textContent = text; $(id).className = 'm' + (bad ? ' bad' : ''); }

async function api(method, path, body) {
  var res, data;
  try {
    res = await fetch('api/' + path, { method: method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Famendar': '1' }, body: body ? JSON.stringify(body) : undefined });
  } catch (e) { throw new Error("Can't reach the board. Check your connection"); }
  if (res.status === 401) { location.replace('login'); throw new Error('Enter the passcode'); }
  data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

// ---- People ----
function drawPeople() {
  var box = clear($('people'));
  home.people.forEach(function (p, i) {
    var row = el('div', 'person'), dot = el('span', 'dot ' + p.color), name = el('input'), color = el('select');
    name.value = p.name; name.maxLength = 12; name.placeholder = 'Name'; name.setAttribute('aria-label', 'Name of person ' + (i + 1));
    name.oninput = function () { p.name = name.value; };
    color.setAttribute('aria-label', 'Color of person ' + (i + 1));
    COLORS.forEach(function (c) { var o = el('option', '', c.charAt(0).toUpperCase() + c.slice(1)); o.value = c; o.selected = c === p.color; add(color, o); });
    // Picking a color someone else has swaps the two.
    color.onchange = function () {
      home.people.forEach(function (q) { if (q !== p && q.color === color.value) q.color = p.color; });
      p.color = color.value; drawPeople();
    };
    add(box, add(row, dot, name, color, home.people.length > 1 && button('soft', 'Remove', function () { home.people.splice(i, 1); drawPeople(); })));
  });
  $('more').hidden = home.people.length >= 6;
}
function addPerson() {
  var used = home.people.map(function (p) { return p.color; });
  home.people.push({ id: '', name: '', color: COLORS.filter(function (c) { return used.indexOf(c) < 0; })[0], calendar: '' });
  drawPeople();
}

// ---- City search ----
function finder(box, label, picked) {
  var bar = el('div', 'bar'), field = el('input'), list = el('ul'), note = el('p', 'chosen');
  field.placeholder = label; field.setAttribute('aria-label', label); field.autocomplete = 'off';
  note.setAttribute('role', 'status');
  async function search() {
    var q = field.value.trim();
    if (!q) return;
    clear(list); note.textContent = 'Searching';
    try {
      var res = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' + encodeURIComponent(q), { credentials: 'omit' });
      if (!res.ok) throw new Error('Search returned ' + res.status);
      var found = (await res.json()).results || [];
      note.textContent = found.length ? '' : 'No city found. Check the spelling';
      found.filter(function (c) { return c.timezone; }).forEach(function (c) {
        var where = [c.name, c.admin1, c.country].filter(function (x, i, all) { return x && all.indexOf(x) === i; }).join(', ');
        add(list, add(el('li'), button('', where, function () { clear(list); field.value = ''; note.textContent = ''; picked(c, where); })));
      });
    } catch (e) { console.error(e); note.textContent = "The city search isn't responding. Try again"; }
  }
  field.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); search(); } };
  add(box, add(bar, field, button('soft', 'Search', search)), list, note);
  return { note: note, field: field };
}
var city = finder($('city'), 'Search for your city', function (c, where) {
  home.place = { name: where.slice(0, 60), latitude: c.latitude, longitude: c.longitude, timeZone: c.timezone };
  showPlace();
});
function showPlace() { city.note.textContent = home.place ? home.place.name + ' (' + home.place.timeZone.replace(/_/g, ' ') + ' time)' : ''; }
finder($('clock'), 'Search for another city', function (c) { home.clocks.push({ name: c.name.slice(0, 14), timeZone: c.timezone }); drawClocks(); });
function drawClocks() {
  var box = clear($('clocks'));
  home.clocks.forEach(function (c, i) {
    var name = el('input'); name.value = c.name; name.maxLength = 14; name.setAttribute('aria-label', 'Name of clock ' + (i + 1));
    name.oninput = function () { c.name = name.value; };
    add(box, add(el('div', 'clock'), name, el('span', '', c.timeZone.replace(/_/g, ' ')), button('soft', 'Remove', function () { home.clocks.splice(i, 1); drawClocks(); })));
  });
  $('clock').hidden = home.clocks.length >= 3;
}

// ---- Saving the household ----
async function saveHouse() {
  home.unit = $('unit').value; home.hours = +$('hours').value;
  home = (await api('PUT', 'settings', home)).household;
  drawPeople(); drawCalendars(); $('google').hidden = $('done').hidden = false;
}
$('house').onsubmit = async function (ev) {
  ev.preventDefault();
  var go = this.querySelector('.go');
  go.disabled = true; say('housemsg', 'Saving');
  try { await saveHouse(); say('housemsg', 'Saved'); } catch (e) { say('housemsg', e.message, true); }
  go.disabled = false;
};
$('more').onclick = addPerson;

// ---- Google ----
function showGoogle(email) { $('unlinked').hidden = !!email; $('linked').hidden = !email; $('robot').textContent = email || ''; }
$('key').onchange = function () {
  var file = this.files[0], input = this, reader = new FileReader();
  if (!file) return;
  say('googlemsg', 'Connecting');
  reader.onerror = function () { say('googlemsg', "That file can't be read", true); };
  reader.onload = async function () {
    try { showGoogle((await api('PUT', 'google', { key: reader.result })).email); say('googlemsg', ''); } catch (e) { say('googlemsg', e.message, true); }
    input.value = '';
  };
  reader.readAsText(file);
};
$('copy').onclick = function () {
  var range = document.createRange(), sel = getSelection();
  range.selectNodeContents($('robot')); sel.removeAllRanges(); sel.addRange(range);
  this.textContent = document.execCommand('copy') ? 'Copied' : 'Press Cmd+C';
};
var STATES = { ready: 'Ready', 'read-only': 'Can see it, but can\'t add events. Change its sharing to "Make changes and see event details"', 'not-shared': "Can't find it. Check the ID, and that it's shared with the address above" };
function drawCalendars(states) {
  var box = clear($('cals'));
  home.people.map(function (p) { return { who: p.id, name: p.name, color: p.color, get: p.calendar, set: function (v) { p.calendar = v; } }; })
    .concat([{ who: 'all', name: 'Everyone (a calendar you all share)', color: 'gold', get: home.everyone, set: function (v) { home.everyone = v; } }])
    .forEach(function (c) {
      var row = el('div', 'cal'), label = el('label'), field = el('input'), found = (states || []).filter(function (s) { return s.who === c.who; })[0];
      field.value = c.get; field.placeholder = 'Calendar ID (leave empty to skip)'; field.id = 'cal-' + c.who; field.autocomplete = 'off'; field.spellcheck = false; label.htmlFor = field.id;
      field.oninput = function () { c.set(field.value.trim()); };
      add(label, el('span', 'dot ' + c.color), document.createTextNode(c.name));
      add(box, add(row, label, field, found && el('p', 'state ' + (found.state === 'ready' ? 'ready' : 'bad'), STATES[found.state] || found.message)));
    });
}
$('savecals').onclick = async function () {
  var go = this;
  go.disabled = true; say('googlemsg', 'Checking');
  try {
    await saveHouse();
    var states = (await api('GET', 'google/check')).calendars, good = states.filter(function (s) { return s.state === 'ready'; }).length;
    drawCalendars(states);
    if (!states.length) say('googlemsg', 'Add at least one calendar ID', true);
    else say('googlemsg', good === states.length ? 'All calendars are ready' : good + ' of ' + states.length + ' ready', good !== states.length);
  } catch (e) { say('googlemsg', e.message, true); }
  go.disabled = false;
};
var sure = false;
$('unlink').onclick = async function () {
  if (!sure) { sure = true; this.textContent = 'Tap again to disconnect'; return; }
  sure = false; this.textContent = 'Disconnect Google';
  try { await api('DELETE', 'google', {}); showGoogle(null); say('googlemsg', 'Disconnected. Delete the key in Google Cloud too'); } catch (e) { say('googlemsg', e.message, true); }
};

(async function () {
  try {
    var data = await api('GET', 'settings');
    if (data.household) { home = data.household; $('google').hidden = $('done').hidden = false; } else addPerson();
    $('unit').value = home.unit; $('hours').value = home.hours;
    drawPeople(); showPlace(); drawClocks(); drawCalendars(); showGoogle(data.google);
  } catch (e) { say('housemsg', e.message, true); }
})();
