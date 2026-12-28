'use strict';
// Moon position from the main terms of the standard lunar series (Meeus); good to a few minutes for moonset.
var moon = (function () {
  var R = Math.PI / 180, LAT = 0, LNG = 0, TILT = 23.439 * R;
  function place(latitude, longitude) { LAT = latitude * R; LNG = longitude; }
  function sin(deg) { return Math.sin(deg * R); }
  function at(ms) {
    var d = ms / 86400000 - 10957.5; // days since noon UTC, January 1, 2000
    var M = 134.963 + 13.064993 * d, F = 93.272 + 13.229350 * d, D = 297.850 + 12.190749 * d, S = 357.529 + 0.985600 * d;
    var lon = (218.316 + 13.176396 * d + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D) + 0.214 * sin(2 * M) - 0.186 * sin(S) - 0.114 * sin(2 * F)) * R;
    var lat = (5.128 * sin(F) + 0.281 * sin(M + F) + 0.278 * sin(M - F) + 0.173 * sin(2 * D - F)) * R;
    var ra = Math.atan2(Math.sin(lon) * Math.cos(TILT) - Math.tan(lat) * Math.sin(TILT), Math.cos(lon));
    var dec = Math.asin(Math.sin(lat) * Math.cos(TILT) + Math.cos(lat) * Math.sin(TILT) * Math.sin(lon));
    var hour = (280.461 + 360.9856474 * d + LNG) * R - ra;
    var alt = Math.asin(Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(hour)) / R;
    var horizon = 0.7275 * (0.9508 + 0.0518 * Math.cos(M * R)) - 0.5667; // parallax, moon's radius and refraction
    return { up: alt - horizon, phase: ((D % 360) + 360) % 360 / 360 }; // phase: 0 new, 0.5 full
  }
  function nextSet(ms) {
    var step = 600000;
    for (var a = ms; a < ms + 50 * 3600000; a += step) {
      if (at(a).up > 0 && at(a + step).up <= 0) {
        var lo = a, hi = a + step;
        while (hi - lo > 5000) { var mid = (lo + hi) / 2; if (at(mid).up > 0) lo = mid; else hi = mid; }
        return new Date(hi);
      }
    }
    return null;
  }
  // The lit part of a moon drawn at (x, y) with radius r, mirrored south of the equator.
  function path(phase, x, y, r) {
    if (LAT < 0) phase = 1 - phase;
    var waxing = phase < 0.5, bulge = Math.abs(Math.cos(2 * Math.PI * phase)) * r, crescent = phase < 0.25 || phase > 0.75;
    return 'M' + x + ' ' + (y - r) + 'A' + r + ' ' + r + ' 0 0 ' + (waxing ? 1 : 0) + ' ' + x + ' ' + (y + r) +
      'A' + bulge.toFixed(2) + ' ' + r + ' 0 0 ' + (waxing === crescent ? 0 : 1) + ' ' + x + ' ' + (y - r) + 'Z';
  }
  return { place: place, at: at, nextSet: nextSet, path: path };
})();
