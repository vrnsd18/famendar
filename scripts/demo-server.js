// Added to the demo page only. It answers the board's requests in the browser with a made-up family, so nothing is saved or sent.
'use strict';
(function () {
  var realFetch = window.fetch, zone = 'America/New_York', n = 0;
  var day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
  var plus = function (d, k) { var x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
  var many = /people=6/.test(location.search);
  var people = [['p1', 'Maya', 'blue'], ['p2', 'Leo', 'pink']].concat(many ? [['p3', 'Priya', 'green'], ['p4', 'Sam', 'purple'], ['p5', 'Grandma', 'orange'], ['p6', 'Theo', 'teal']] : []);
  var household = {
    people: people.map(function (p) { return { id: p[0], name: p[1], color: p[2], calendar: p[0] + '@demo' }; }), everyone: 'all@demo',
    place: { name: 'Boston, Massachusetts, United States', latitude: 42.36, longitude: -71.06, timeZone: zone }, unit: 'F', hours: 12,
    clocks: [{ name: 'Seattle', timeZone: 'America/Los_Angeles' }, { name: 'London', timeZone: 'Europe/London' }, { name: 'Tokyo', timeZone: 'Asia/Tokyo' }]
  };
  var series = [];
  function put(who, title, date, time, minutes, repeat, days) { series.push({ id: 'e' + ++n, who: who, title: title, date: date, time: time, minutes: minutes || 60, allDay: !time, repeat: repeat || 'once', days: days || 1, skip: {} }); }
  var first = day.slice(0, 8) + '01';
  put('p1', 'Pottery class', plus(first, 1), '18:30', 90, 'weekly'); put('p2', 'Dentist', plus(first, 9), '10:00');
  put('p2', 'Soccer', plus(first, 4), '17:00', 60, 'weekly'); put('all', 'Cabin weekend', plus(first, 17), null, 0, 'once', 3);
  put('all', 'Taco night', day, '19:00'); put('p1', 'Library', day, '16:15'); put('p1', 'School drop-off', day, '08:00', 30); put('p2', 'Work from home', day, null); put('p2', 'Plumber visit', day, '10:30', 90); put('p1', 'Yoga', day, '12:00'); put('p2', 'Soccer practice', day, '16:00', 90); put('all', 'Movie night', plus(day, 2), '20:00', 120); put('all', 'Rent due', first, null, 0, 'monthly');
  if (many) { put('p3', 'Piano', plus(day, 1), '16:00'); put('p5', 'Book club', plus(day, 3), '11:00'); put('p6', 'Vet', plus(day, 4), '09:30'); put('p4', 'Night shift', plus(day, 5), '21:00', 480); }
  var groceries = ['Eggs', 'Tortillas', 'Cilantro', 'Oat milk', 'Coffee beans'].map(function (name) { return { id: ++n, name: name }; });
  var notes = { p1: { text: 'Package at the front desk', keep: false }, p2: { text: 'Wi-Fi password is on the router', keep: true } };
  if (many) { notes.p3 = { text: 'Recital Friday!', keep: true }; notes.p5 = { text: 'Soup in the fridge', keep: false }; }

  function at(s, date) {
    var end = new Date(Date.parse(date + 'T' + (s.time || '00:00') + ':00Z') + s.minutes * 60000).toISOString().slice(0, 16);
    return { id: s.id + '_' + date, who: s.who, title: s.title, allDay: s.allDay, start: s.allDay ? date : date + 'T' + s.time, end: s.allDay ? plus(date, s.days) : end, series: s.repeat === 'once' ? null : s.id };
  }
  function list(from, to) {
    var out = [];
    series.forEach(function (s) {
      for (var d = plus(from, -7); d <= to; d = plus(d, 1)) {
        var gap = (Date.parse(d) - Date.parse(s.date)) / 864e5;
        if (gap < 0 || s.skip[d]) continue;
        if (s.repeat === 'daily' || (s.repeat === 'once' && !gap) || (s.repeat === 'weekly' && gap % 7 === 0) || (s.repeat === 'monthly' && d.slice(8) === s.date.slice(8))) out.push(at(s, d));
      }
    });
    return out.sort(function (a, b) { return a.allDay === b.allDay ? (a.start < b.start ? -1 : 1) : a.allDay ? -1 : 1; });
  }
  function answer(method, path, query, body) {
    var parts = path.split('/'), id = decodeURIComponent(parts[1] || ''), s, date;
    if (path === 'settings') return { household: household, google: null };
    if (path === 'notes') return notes;
    if (parts[0] === 'notes') { if (body.text.trim()) notes[id] = { text: body.text.trim(), keep: body.keep }; else delete notes[id]; return {}; }
    if (path === 'groceries' && method === 'GET') return { items: groceries.filter(function (g) { return !g.got; }).map(function (g) { return { id: g.id, name: g.name }; }) };
    if (path === 'groceries') { groceries.push({ id: ++n, name: body.name }); return { message: 'Added' }; }
    if (parts[0] === 'groceries') { groceries.filter(function (g) { return g.id === +id; })[0].got = body.got; return {}; }
    if (method === 'GET') return { connected: true, warning: null, events: list(query.get('from'), query.get('to')) };
    if (method === 'POST') { put(body.who, body.title, body.date, body.allDay ? null : body.time, body.minutes, body.repeat); return {}; }
    s = series.filter(function (x) { return x.id === id.split('_')[0]; })[0]; date = id.split('_')[1];
    if (s.repeat !== 'once' && body.scope !== 'all') s.skip[date] = true; else if (method === 'DELETE') series.splice(series.indexOf(s), 1);
    if (method === 'DELETE') return {};
    if (s.repeat !== 'once' && body.scope !== 'all') { put(body.who, body.title, body.date, body.allDay ? null : body.time, body.minutes); return {}; }
    s.who = body.who; s.title = body.title; s.allDay = body.allDay; s.time = body.allDay ? null : body.time; s.minutes = body.minutes || 60;
    if (s.repeat === 'once') s.date = body.date;
    return {};
  }
  window.fetch = function (address, options) {
    var url = new URL(address, location.href);
    if (url.origin !== location.origin) return realFetch.apply(window, arguments);
    var data = answer(options.method, url.pathname.replace(/^.*\/api\//, ''), url.searchParams, options.body ? JSON.parse(options.body) : null);
    return Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  };
  window.addEventListener('load', function () {
    document.getElementById('gear').onclick = function () { window.openMessage('Settings', 'In your own Famendar, this opens the setup page: people, city, °F or °C, clocks and Google Calendar.'); };
    // ?look=day or ?look=night, for screenshots.
    var want = (/look=(day|night)/.exec(location.search) || [])[1];
    if (want) setTimeout(function () { if (document.body.classList.contains('night') !== (want === 'night')) document.getElementById('clock').click(); }, 1500);
    // ?open=day starts on today, hour by hour.
    if (/open=day/.test(location.search)) setTimeout(function () { window.showDay(window.today); }, 1000);
    if (!/quiet/.test(location.search)) window.openMessage('Welcome to the demo', 'This is a made-up family. Tap anything: add an event, cross off groceries, leave a note, or tap the clock to switch between day and night. Nothing is saved.');
  });
})();
