/* Seguro por comunidad: enseña la ficha elegida. No guarda ni envía nada. */
(function () {
  'use strict';
  var s = document.getElementById('ca-sel'), r = document.getElementById('ca-res');
  if (!s) return;
  document.getElementById('ca-elige').hidden = false;
  function ver() {
    r.textContent = '';
    var f = s.value && document.getElementById(s.value);
    if (!f) return;
    var c = f.cloneNode(true);
    c.removeAttribute('id');
    r.appendChild(c);
  }
  s.addEventListener('change', ver);
  ver();
})();
