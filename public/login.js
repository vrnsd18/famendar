'use strict';
var form = document.getElementById('f'), field = document.getElementById('p'), msg = document.getElementById('m');
form.onsubmit = async function (ev) {
  ev.preventDefault();
  var button = form.querySelector('button');
  button.disabled = true; msg.textContent = '';
  try {
    var res = await fetch('api/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Famendar': '1' }, body: JSON.stringify({ passcode: field.value }) });
    if (res.ok) { location.replace('/'); return; }
    msg.textContent = (await res.json()).error;
    field.value = '';
  } catch (e) { msg.textContent = "Can't reach the board. Check the Wi-Fi"; }
  button.disabled = false;
};
