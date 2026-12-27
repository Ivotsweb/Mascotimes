/* Guía interactiva "Volar con tu perro". No guarda ni envía ningún dato. */
(function () {
  'use strict';
  var f = document.getElementById('vj-form');
  if (!f) return;
  var $ = function (i) { return document.getElementById(i); };
  var peso = $('vj-peso'), filas = [].slice.call(document.querySelectorAll('.vj-aero'));
  var items = [].slice.call(document.querySelectorAll('.vj-check li'));
  function kg(n) { return String(n).replace('.', ',') + ' kg'; }
  function progreso() {
    var v = items.filter(function (li) { return !li.hidden; });
    var h = v.filter(function (li) { return li.querySelector('input').checked; }).length;
    $('vj-prog').textContent = h === v.length ? '¡Todo listo! Buen viaje.' : h ? 'Llevas ' + h + ' de ' + v.length + '.' : 'Marca lo que ya tengas.';
  }
  function pintar() {
    var w = Number(peso.value), d = f.elements.dest.value, si = 0, ojo = 0;
    $('vj-num').textContent = kg(w);
    peso.setAttribute('aria-valuetext', kg(w));
    $('vj-menos').disabled = w <= Number(peso.min);
    $('vj-mas').disabled = w >= Number(peso.max);
    filas.forEach(function (li) {
      var max = Number(li.dataset.max), e;
      if (w > max) e = 'no';
      else if (li.dataset.id === 'aireuropa' && w > 8) e = 'ojo';
      else e = 'si';
      if (e === 'si') si++;
      if (e === 'ojo') ojo++;
      li.classList.remove('si', 'no', 'ojo');
      li.classList.add(e);
      var s = li.querySelector('.vj-estado');
      s.hidden = false;
      s.textContent = e === 'si' ? '✓ Admite su peso' : e === 'ojo' ? '! Depende' : '✕ Pesa de más';
      li.querySelector('.vj-barra').hidden = false;
      li.querySelector('.vj-barra i').style.width = Math.min(100, w / max * 100) + '%';
      li.querySelector('.vj-precio').textContent = li.dataset[d];
    });
    var n = si + ojo;
    $('vj-res').textContent = n === 0 ? 'Con ' + kg(w) + ' no lo admite ninguna de las 4' : 'Con ' + kg(w) + ' lo admiten ' + n + ' de 4 aerolíneas';
    $('vj-consejo').textContent = n === 0
      ? 'Ninguna de las cuatro lo admite contigo. Pregunta a la aerolínea si puede ir en bodega y consúltalo antes con tu veterinario.'
      : ojo ? 'En Air Europa solo si el perro, sin el transportín, pesa 8 kg o menos.'
      : 'Comprueba también que tu transportín no sea más grande que el máximo.';
    items.forEach(function (li) { var x = li.dataset.solo; if (x) li.hidden = x !== (d === 'ue' ? 'ue' : 'es'); });
    progreso();
  }
  function mover(p) { peso.value = Number(peso.value) + p; pintar(); }
  $('vj-menos').addEventListener('click', function () { mover(-0.5); });
  $('vj-mas').addEventListener('click', function () { mover(0.5); });
  f.addEventListener('input', pintar);
  f.addEventListener('submit', function (e) { e.preventDefault(); });
  document.querySelector('.vj-check').addEventListener('change', progreso);
  f.hidden = false;
  document.documentElement.classList.add('con-js');
  pintar();
})();
