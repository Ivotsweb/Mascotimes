/* Cartel de mascota perdida. Todo ocurre en el navegador: no guarda ni envía ningún dato. */
(function () {
  'use strict';
  var $ = function (i) { return document.getElementById(i); };
  if (!$('cartel')) return;
  var campos = { nombre: 'Su nombre', senas: 'Cómo es', donde: 'Dónde y cuándo se perdió', tel: 'Tu teléfono' };
  function pintar() {
    Object.keys(campos).forEach(function (c) { $('v-' + c).textContent = $('c-' + c).value.trim() || campos[c]; });
    $('v-especie').textContent = document.querySelector('input[name=especie]:checked').value;
  }
  function sinFoto() { $('v-foto').hidden = true; $('v-foto').removeAttribute('src'); $('v-sinfoto').hidden = false; }
  $('cartel-campos').addEventListener('input', pintar);
  $('c-foto').addEventListener('change', function () {
    var f = this.files[0];
    $('c-error').textContent = '';
    if (!f) { sinFoto(); return; }
    var r = new FileReader();
    r.onload = function () { $('v-foto').src = r.result; };
    r.readAsDataURL(f);
  });
  $('v-foto').addEventListener('load', function () { this.hidden = false; this.alt = 'Foto de la mascota perdida'; $('v-sinfoto').hidden = true; });
  $('v-foto').addEventListener('error', function () { sinFoto(); $('c-error').textContent = 'No podemos abrir esa foto. Prueba con otra en JPG o PNG.'; });
  $('c-imprimir').addEventListener('click', function () {
    if (!$('c-tel').value.trim()) { $('c-error').textContent = 'Falta tu teléfono: sin él no te pueden llamar.'; $('c-tel').focus(); return; }
    $('c-error').textContent = '';
    /* Lo que no se ha rellenado no sale impreso */
    ['nombre', 'senas', 'donde'].forEach(function (c) { if (!$('c-' + c).value.trim()) $('v-' + c).textContent = ''; });
    if ($('v-foto').hidden) $('v-sinfoto').textContent = '';
    document.body.classList.add('imprime-cartel');
    window.print();
  });
  window.addEventListener('afterprint', function () { document.body.classList.remove('imprime-cartel'); $('v-sinfoto').textContent = 'Aquí va su foto'; pintar(); });
  $('c-borrar').addEventListener('click', function () {
    Object.keys(campos).forEach(function (c) { $('c-' + c).value = ''; });
    $('c-foto').value = ''; $('c-error').textContent = ''; sinFoto(); pintar();
  });
  pintar();
})();
