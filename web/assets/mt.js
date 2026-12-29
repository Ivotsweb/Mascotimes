/* MascoTimes · pintado de noticias (sin inline, compatible con CSP 'self') */
(function () {
  'use strict';
  var API = 'https://api.mascotimes.com/webhook/';
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var page = document.body.getAttribute('data-page');

  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function limpiar(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function dominio(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  var SECCIONES = ['Perros', 'Gatos', 'España', 'Legales'];
  function urlSeccion(sname) { return '/noticias/' + String(sname).toLowerCase().replace('ñ', 'n') + '/'; }
  var INTROS = {
    'Perros': 'Educación, salud, razas y vida diaria con tu perro.',
    'Gatos': 'Comportamiento, salud y hogar con tu gato.',
    'España': 'Lo que pasa con perros y gatos en España.',
    'Legales': 'Normas oficiales con su fecha de vigencia. Información orientativa: consulta a un profesional.'
  };
  function sec(n) { return n.seccion || n.categoria || 'Noticias'; }
  function etiqueta(c) { return c || 'Noticias'; }
  function cuando(n) { return hora(n.fecha) ? (esHoy(n.fecha) ? 'Hoy, ' : '') + hora(n.fecha) : 'Redacción de MascoTimes'; }
  function fechaLarga(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear();
  }
  function hora(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var hoy = new Date();
    if (d.toDateString() !== hoy.toDateString()) return d.getDate() + '\u00a0' + MESES[d.getMonth()].slice(0, 3);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function esHoy(iso) { return new Date(iso).toDateString() === new Date().toDateString(); }
  /* Dirección con palabras (26 nov 2026). Misma función que en n8n (Páginas para Google) */
  function slugMT(t) {
    var s = String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (s.length > 70) s = s.slice(0, 70).replace(/-[^-]*$/, '');
    return s.replace(/-+$/, '') || 'noticia';
  }
  function urlNoticia(n) { return '/n/' + encodeURIComponent(n.id) + '/' + slugMT(n.titular) + '/'; }

  /* 29 dic 2026: la API solo trae las 40 noticias recientes. Las anteriores vienen ya escritas
     en el HTML del servidor (.ssr-lista): se leen antes de limpiar la página para no perderlas. */
  /* Noticias antiguas de medios que se dejaron de usar el 28 dic 2026: siguen en su dirección,
     pero no vuelven a los listados. Para enseñarlas otra vez, vaciar esta lista. */
  var FUERA = (' ' + 'rss-14p2dz rss-1funmm3 rss-1yet25v rss-1eqldd0 rss-couckm rss-1pk9ko7 rss-x21z9m rss-28rw0v ' +
    'rss-t5wrbs guia-sevilla-adopcion gt-11pbwz9 rss-14z7p7t rss-1c5bmfl rss-1ljpyp0 rss-tqn58w ' +
    'rss-t20ai1 rss-2ersqr rss-cj0g1j rss-hc5e2l rss-10ov6yv rss-8p0c9c rss-1h26kfa rss-62zwn9 ' +
    'rss-10owd2e rss-16aejbc rss-17bmca2 rss-4dw8fp rss-1txrcwn rss-z2e6hp rss-18ymhrw rss-1rblcfw ' +
    'rss-i9cbmy rss-17irj22 rss-110j8vf rss-1q2s9bp rss-s3yh8o rss-1dg1d0k rss-wtyard rss-1lzt9ac ' +
    'rss-rtsrze rss-y5ly6j rss-m0i79l rss-a7janh rss-cjcfr5 rss-143jzwf rss-9vrhb0 rss-azzknh rss-1szz1pa ' +
    'rss-1ycfp8t rss-6qvp01 rss-1x8ea10 rss-1h0z633 ');
  function delServidor(raiz, seccion) {
    return Array.prototype.map.call(raiz.querySelectorAll('.ssr-lista li'), function (li) {
      var a = li.querySelector('a[href^="/n/"]');
      if (!a) return null;
      var t = li.querySelector('time');
      var p = li.querySelector('p');
      var dia = t ? t.getAttribute('datetime') : '';
      return {
        id: decodeURIComponent(a.getAttribute('href').split('/')[2]),
        titular: a.textContent,
        entradilla: p ? p.textContent : '',
        fecha: dia ? dia.slice(0, 10) + 'T12:00:00' : '',
        seccion: seccion,
        imagen: true
      };
    }).filter(function (n) { return n && FUERA.indexOf(' ' + n.id + ' ') < 0; });
  }
  function sumarSinRepetir(a, b) {
    var ids = {};
    return a.concat(b).filter(function (n) {
      if (ids[n.id]) return false;
      ids[n.id] = 1;
      return true;
    });
  }

  function urlWhatsApp(titulo, url) { return 'https://wa.me/?text=' + encodeURIComponent(titulo + ' ' + url); }
  function enlaceFuera(cls, txt, href) {
    var a = el('a', cls, txt);
    a.href = href; a.rel = 'noopener noreferrer'; a.target = '_blank';
    return a;
  }

  /* Pie: Instagram y contacto. Aquí y no en cada HTML para que salga también en las páginas de n8n */
  var pie = document.querySelector('.pie');
  if (pie) {
    var con = el('nav', 'pie-contacto');
    con.setAttribute('aria-label', 'Contacto');
    con.appendChild(enlaceFuera(null, 'Instagram', 'https://www.instagram.com/mascotimes/'));
    var correo = el('a', null, 'Escríbenos');
    correo.href = 'mailto:hola@mascotimes.com';
    con.appendChild(correo);
    pie.insertBefore(con, pie.querySelector('.legal-ia'));
  }

  /* Guías: enviar por WhatsApp, justo antes de las fuentes */
  if (page === 'ley') {
    var antes = document.querySelector('main .ley-fuentes, main .vj-fuentes');
    var tituloGuia = document.querySelector('main h1');
    if (antes && tituloGuia) {
      var canon = document.querySelector('link[rel="canonical"]');
      var env = el('p', 'guia-enviar');
      env.appendChild(el('b', null, '¿Conoces a alguien a quien le sirva?'));
      env.appendChild(enlaceFuera('pill', 'Enviar por WhatsApp', urlWhatsApp(antes.parentNode.getAttribute('data-enviar') || tituloGuia.textContent.trim(), canon ? canon.href : location.href)));
      antes.parentNode.insertBefore(env, antes);
    }
  }

  // Fecha de hoy en la barra superior
  var f = document.getElementById('fecha-hoy');
  if (f) f.textContent = fechaLarga(new Date().toISOString());

  function foto(n, clase, eager) {
    var fig = el('a', 'foto' + (clase ? ' ' + clase : ''));
    fig.href = urlNoticia(n);
    fig.setAttribute('tabindex', '-1');
    fig.setAttribute('aria-hidden', 'true');
    if (n.imagen) {
      var img = el('img');
      img.width = 1536; img.height = 1024;
      img.loading = eager ? 'eager' : 'lazy';
      img.alt = 'Ilustración generada con IA para: ' + n.titular;
      img.src = API + 'foto-publica?g=' + encodeURIComponent(n.id);
      img.addEventListener('error', function () { img.remove(); fig.appendChild(el('span', 'sin', 'MascoTimes')); });
      fig.appendChild(img);
    } else {
      fig.appendChild(el('span', 'sin', 'MascoTimes'));
    }
    return fig;
  }

  function enlaceTitulo(tag, n) {
    var h = el(tag);
    var a = el('a', null, n.titular);
    a.href = urlNoticia(n);
    h.appendChild(a);
    return h;
  }

  /* Tarjeta horizontal (miniatura + categoría + titular + hora), como en el mockup */
  function tarjetaH(n) {
    var t = el('article', 'tarjeta-h');
    var f = el('div', 'miniatura');
    f.appendChild(foto(n, 'thumb'));
    t.appendChild(f);
    var c = el('div', 'cuerpo');
    c.appendChild(el('span', 'kicker', sec(n)));
    c.appendChild(enlaceTitulo('h3', n));
    c.appendChild(el('span', 'autor', cuando(n)));
    t.appendChild(c);
    return t;
  }

  /* Cabecera de sección con doble filete */
  function cabSeccion(titulo, enlaceTxt, alClic, href) {
    var d = el('div', 'sec-t');
    d.appendChild(el('h2', null, titulo));
    if (enlaceTxt) {
      var a = el('a', null, enlaceTxt);
      a.href = href || '/noticias/';
      if (alClic) a.addEventListener('click', function (e) { e.preventDefault(); alClic(); });
      d.appendChild(a);
    }
    return d;
  }

  function cargar(cb) {
    fetch(API + 'noticias-publicas')
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (j) { cb((j && j.noticias) || []); })
      .catch(function () {
        var t = document.getElementById('contenido');
        if (t && !t.querySelector('article, a')) { limpiar(t); t.appendChild(el('p', 'estado', 'No hemos podido cargar las noticias ahora mismo. Inténtalo de nuevo en unos minutos.')); }
      });
  }

  /* Reparte las noticias para que no se repitan en la misma página y se mezclen las secciones */
  function repartir(ns, nUltima, nSec) {
    var resto = ns.slice(1);
    var ultima = [];
    var i = 0;
    var vistas = {};
    resto.forEach(function (n) { if (ultima.length < nUltima && !vistas[sec(n)]) { vistas[sec(n)] = 1; ultima.push(n); } });
    resto.forEach(function (n) { if (ultima.length < nUltima && ultima.indexOf(n) < 0) ultima.push(n); });
    resto = resto.filter(function (n) { return ultima.indexOf(n) < 0; });
    var secundarias = [];
    var vistas2 = {};
    resto.forEach(function (n) { if (secundarias.length < nSec && !vistas2[sec(n)]) { vistas2[sec(n)] = 1; secundarias.push(n); } });
    resto.forEach(function (n) { if (secundarias.length < nSec && secundarias.indexOf(n) < 0) secundarias.push(n); });
    resto = resto.filter(function (n) { return secundarias.indexOf(n) < 0; });
    return { portada: ns[0], ultima: ultima, secundarias: secundarias, mas: resto };
  }

  /* ---------- Portada ---------- */
  function pintarPortada(ns) {
    var raiz = document.getElementById('contenido');
    var mas = document.getElementById('mas');
    limpiar(raiz);
    if (!ns.length) { raiz.appendChild(el('p', 'estado', 'Hoy todavía no hay noticias. Vuelve pronto.')); return; }
    var r = repartir(ns, 4, 2);

    var main = el('section', 'portada');
    /* Columna izquierda: Última hora */
    var izq = el('aside', 'col-izq');
    izq.appendChild(el('h2', 'col-t', 'Última hora'));
    function titular(n) {
      var a = el('article', 'item');
      a.appendChild(el('span', 'kicker', sec(n)));
      a.appendChild(enlaceTitulo('h3', n));
      a.appendChild(el('span', 'autor', cuando(n)));
      return a;
    }
    r.ultima.forEach(function (n) { izq.appendChild(titular(n)); });
    main.appendChild(izq);

    /* Columna central: Portada del día */
    var cen = el('section', 'col-cen');
    cen.appendChild(el('span', 'kicker', 'Portada del día'));
    cen.appendChild(enlaceTitulo('h2', r.portada));
    cen.appendChild(foto(r.portada, 'hero-foto', true));
    cen.appendChild(el('span', 'pie-foto', 'Ilustración generada con IA, MascoTimes'));
    cen.appendChild(el('p', 'resumen', r.portada.entradilla));
    var p = el('p', 'leer');
    var l = el('a', null, 'Leer la noticia completa');
    l.href = urlNoticia(r.portada);
    p.appendChild(l);
    cen.appendChild(p);
    /* El bloque de guías ya está en el HTML: solo se sube debajo de la portada del día */
    var ayuda = document.getElementById('ayuda');
    if (ayuda) cen.appendChild(ayuda);
    if (r.secundarias.length) {
      var dos = el('div', 'dos');
      r.secundarias.forEach(function (n) {
        var a = el('article', 'sec-card');
        a.appendChild(foto(n, 'mini'));
        a.appendChild(el('span', 'kicker', sec(n)));
        a.appendChild(enlaceTitulo('h3', n));
        a.appendChild(el('p', null, n.entradilla));
        dos.appendChild(a);
      });
      cen.appendChild(dos);
    }
    main.appendChild(cen);
    raiz.appendChild(main);

    /* Más noticias (debajo del bloque PawDatas), sin repetir las que ya están en la columna */
    function pintarMas(desde) {
      if (!mas) return;
      limpiar(mas);
      if (r.mas.length <= desde) return;
      mas.appendChild(cabSeccion('Más noticias', 'Ver todas las noticias'));
      var g = el('div', 'rej-h corta');
      r.mas.slice(desde, desde + 6).forEach(function (n) { g.appendChild(tarjetaH(n)); });
      mas.appendChild(g);
    }

    /* La columna izquierda se completa con titulares hasta la altura de la central, para no dejar un hueco */
    var extras = [];
    var puestos = -1;
    function llenarColumna() {
      extras.forEach(function (a) { izq.removeChild(a); });
      extras = [];
      if (izq.offsetTop === cen.offsetTop) {
        izq.style.height = '0';
        var alto = cen.offsetHeight;
        var tope = r.mas.length - 6;
        while (extras.length < tope) {
          var a = titular(r.mas[extras.length]);
          izq.appendChild(a);
          if (izq.scrollHeight > alto) { izq.removeChild(a); break; }
          extras.push(a);
        }
        izq.style.height = '';
      }
      if (extras.length !== puestos) { puestos = extras.length; pintarMas(puestos); }
    }
    llenarColumna();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(llenarColumna);
    var ancho = window.innerWidth;
    var espera;
    window.addEventListener('resize', function () {
      if (window.innerWidth === ancho) return;
      ancho = window.innerWidth;
      clearTimeout(espera);
      espera = setTimeout(llenarColumna, 150);
    });
  }

  /* ---------- Listado de noticias ---------- */
  function pintarListado(ns) {
    var raiz = document.getElementById('contenido');
    var filtros = document.getElementById('filtros');
    /* Desde el 26 nov 2026 cada sección tiene su página: /noticias/perros/, /gatos/, /espana/, /legales/ */
    var filtro = document.body.getAttribute('data-seccion') || '';
    if (SECCIONES.indexOf(filtro) < 0) filtro = '';
    var anteriores = filtro ? delServidor(raiz, filtro) : [];
    var POR_TANDA = 12;
    var presentes = SECCIONES.filter(function (s) { return ns.some(function (n) { return sec(n) === s; }); });
    if (filtro && presentes.indexOf(filtro) < 0) presentes.push(filtro);

    limpiar(filtros);
    [''].concat(presentes).forEach(function (s) {
      var b = el('a', 'pill' + (s === filtro ? ' on' : ''), s || 'Todas');
      b.href = s ? urlSeccion(s) : '/noticias/';
      if (s === filtro) b.setAttribute('aria-current', 'page');
      filtros.appendChild(b);
    });

    function seccion(s, lista) {
      var sc = el('section', 'seccion');
      sc.id = s.toLowerCase().replace('ñ', 'n');
      sc.appendChild(cabSeccion(s, filtro ? '' : 'Ver todas', null, urlSeccion(s)));
      sc.appendChild(el('p', 'intro-sec', INTROS[s] || ''));
      var g = el('div', 'rej-h' + (filtro ? '' : ' corta'));
      sc.appendChild(g);
      var puestas = 0;
      function tanda() {
        var primera = null;
        lista.slice(puestas, puestas + (filtro ? POR_TANDA : 6)).forEach(function (n) {
          var t = tarjetaH(n);
          if (!primera) primera = t;
          g.appendChild(t);
        });
        puestas += POR_TANDA;
        return primera;
      }
      tanda();
      if (!filtro && lista.length > 4) {
        var todas = el('p', 'ver-mas');
        var va = el('a', 'pill', 'Ver todas: ' + s);
        va.href = urlSeccion(s);
        todas.appendChild(va);
        sc.appendChild(todas);
      }
      if (filtro && lista.length > puestas) {
        var cont = el('p', 'ver-mas');
        var b = el('button', 'pill', 'Ver más noticias');
        b.type = 'button';
        b.addEventListener('click', function () {
          var t = tanda();
          if (puestas >= lista.length) cont.remove();
          var a = t && t.querySelector('h3 a');
          if (a) a.focus({ preventScroll: true });
        });
        cont.appendChild(b);
        sc.appendChild(cont);
      }
      return sc;
    }

    function dibujar() {
      limpiar(raiz);
      if (!ns.length && !anteriores.length) { raiz.appendChild(el('p', 'estado', 'Todavía no hay noticias. Vuelve pronto.')); return; }
      if (filtro) {
        var deSec = sumarSinRepetir(ns.filter(function (n) { return sec(n) === filtro; }), anteriores);
        if (!deSec.length) { raiz.appendChild(el('p', 'estado', 'Todavía no hay noticias en esta sección. Vuelve pronto.')); return; }
        raiz.appendChild(seccion(filtro, deSec));
        return;
      }
      var top = ns[0];
      var hero = el('section', 'hero');
      var art = el('article', 'grande');
      art.appendChild(foto(top, 'noti-foto', true));
      var c = el('div', 'cuerpo-g');
      c.appendChild(el('span', 'kicker', 'Portada del día'));
      c.appendChild(enlaceTitulo('h2', top));
      c.appendChild(el('p', null, top.entradilla));
      c.appendChild(el('span', 'autor', 'Por la Redacción de MascoTimes · Fuentes citadas al final de la pieza'));
      art.appendChild(c);
      hero.appendChild(art);
      raiz.appendChild(hero);
      presentes.forEach(function (s) {
        var lista = ns.filter(function (n) { return n !== top && sec(n) === s; });
        if (lista.length) raiz.appendChild(seccion(s, lista));
      });
    }
    dibujar();
  }

  /* Piezas para seguir leyendo: primero la misma sección, luego palabras en común (y algo menos los estudios) */
  var COMUNES = /^(perro|perros|perra|perras|gato|gatos|gata|gatas|mascota|mascotas|animal|animales|dueno|duenos|estudio|segun|como|para|pero|este|esta|estos|entre|sobre|desde|hasta|cuando|donde|tras|puede|pueden|tiene|tienen|mejor|muchos|cada|casi|todo|todos|hace|anos|otro|otra|otros|otras|sin|con|que|por|seis|siete|diez|nuevo|nueva|cuando|cuanto|menos|una|unos|unas|los|las|del|tus)$/;
  function palabras(n) {
    var o = {};
    (n.titular + ' ' + (n.entradilla || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).forEach(function (w) {
      if (w.length > 3 && !COMUNES.test(w)) o[w.slice(0, 7)] = 1;
    });
    return o;
  }
  function relacionadas(n, candidatas, cuantas) {
    var mias = palabras(n);
    return candidatas.filter(function (x) { return x.id !== n.id; }).map(function (x, i) {
      var suyas = palabras(x);
      var comunes = Object.keys(mias).filter(function (w) { return suyas[w]; }).length;
      return { n: x, i: i, p: (sec(x) === sec(n) ? 100 : 0) + comunes * 2 + (x.id.indexOf('pubmed-') === 0 ? 0 : 1) };
    }).sort(function (a, b) { return b.p - a.p || a.i - b.i; }).slice(0, cuantas).map(function (x) { return x.n; });
  }
  function sigueLeyendo(lista) {
    var s = el('section', 'sigue');
    s.appendChild(el('h2', null, 'Sigue leyendo'));
    var g = el('div', 'rej-h');
    lista.forEach(function (n) { g.appendChild(tarjetaH(n)); });
    s.appendChild(g);
    return s;
  }

  /* ---------- Noticia completa ---------- */
  function minutos(n) { return Math.max(1, Math.round((n.cuerpo || []).join(' ').split(/\s+/).length / 200)); }
  function leerDelServidor(raiz, id, seccion) {
    var art = raiz.querySelector('article');
    var tit = art && art.querySelector('h1');
    if (!tit) return null;
    var ps = Array.prototype.slice.call(art.querySelectorAll('p:not([class])'));
    var raro = Array.prototype.some.call(art.children, function (x) { return !/^(P|H1|SPAN|FIGURE)$/.test(x.tagName); }) ||
      ps.some(function (p) { return p.children.length; });
    if (raro || !ps.length) return null;
    var fecha = '';
    try { fecha = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent).datePublished || ''; } catch (e) { return null; }
    if (!fecha) return null;
    var ent = art.querySelector('.entradilla');
    return {
      id: id || location.pathname.split('/')[2], titular: tit.textContent, entradilla: ent ? ent.textContent : '',
      cuerpo: ps.map(function (p) { return p.textContent; }), fecha: fecha, seccion: seccion,
      imagen: !!art.querySelector('figure img'), fuentes: art.querySelector('.fuentes')
    };
  }
  function datosBuscadores(n) {
    /* SEO: enlace canónico propio, etiquetas sociales y datos estructurados de artículo */
    var urlCanon = 'https://mascotimes.com' + urlNoticia(n);
    var imgUrl = n.imagen ? API + 'foto-publica?g=' + encodeURIComponent(n.id) : '';
    function fijar(sel, attr, val, crear) {
      var m = document.querySelector(sel);
      if (!m && crear) { m = crear(); document.head.appendChild(m); }
      if (m) m.setAttribute(attr, val);
    }
    fijar('link[rel="canonical"]', 'href', urlCanon, function () { var l = document.createElement('link'); l.rel = 'canonical'; return l; });
    fijar('meta[property="og:title"]', 'content', n.titular);
    fijar('meta[property="og:description"]', 'content', n.entradilla);
    fijar('meta[property="og:url"]', 'content', urlCanon);
    fijar('meta[property="og:type"]', 'content', 'article');
    if (imgUrl) fijar('meta[property="og:image"]', 'content', imgUrl, function () { var m = document.createElement('meta'); m.setAttribute('property', 'og:image'); return m; });
    var ld = document.createElement('script');
    ld.type = 'application/ld+json';
    var datos = {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: n.titular,
      description: n.entradilla,
      datePublished: n.fecha,
      dateModified: n.fecha,
      mainEntityOfPage: urlCanon,
      inLanguage: 'es',
      author: { '@type': 'Organization', name: 'Redacción de MascoTimes' },
      publisher: { '@type': 'Organization', name: 'MascoTimes', logo: { '@type': 'ImageObject', url: 'https://mascotimes.com/assets/favicon.png' } }
    };
    if (imgUrl) datos.image = [imgUrl];
    ld.textContent = JSON.stringify(datos);
    document.head.appendChild(ld);
  }
  function pintarNoticia(ns) {
    var raiz = document.getElementById('contenido');
    var id = new URLSearchParams(location.search).get('id') || document.body.getAttribute('data-id') || '';
    var n = ns.filter(function (x) { return x.id === id; })[0];
    /* 28 dic 2026: si el servidor ya trajo la noticia completa y no está entre las 40 recientes, se deja tal cual */
    var kick = raiz.querySelector('article .kicker');
    var deAntes = delServidor(raiz, kick ? kick.textContent : 'Noticias');
    /* 29 dic 2026: las noticias antiguas se leen del HTML del servidor y se pintan como las nuevas
       (foto, botones y panel de fuentes). Si traen algo más que párrafos, se dejan como están. */
    var fuentes = null;
    if (!n) {
      n = leerDelServidor(raiz, id, kick ? kick.textContent : 'Noticias');
      if (n) fuentes = n.fuentes;
    }
    if (!n && raiz.querySelector('article')) {
      var vieja = raiz.querySelector('.ssr');
      var tit = raiz.querySelector('h1');
      var ent = raiz.querySelector('.entradilla');
      if (vieja && tit) {
        var esta = { id: id || location.pathname.split('/')[2], titular: tit.textContent, entradilla: ent ? ent.textContent : '', seccion: kick ? kick.textContent : '' };
        vieja.parentNode.replaceChild(sigueLeyendo(relacionadas(esta, sumarSinRepetir(ns, deAntes), 3)), vieja);
      }
      return;
    }
    var guia = raiz.querySelector('.guia-enlace'); /* enlace a una guía, elegido en n8n */
    limpiar(raiz);
    if (!n) {
      raiz.appendChild(el('p', 'estado', 'No encontramos esta noticia. Puede que ya no esté publicada.'));
      var v = el('a', 'pill', 'Ver todas las noticias');
      v.href = '/noticias/';
      var w = el('p', 'estado');
      w.appendChild(v);
      raiz.appendChild(w);
      return;
    }
    document.title = n.titular + ' | MascoTimes';
    var md = document.querySelector('meta[name="description"]');
    if (md) md.setAttribute('content', n.entradilla);
    if (!fuentes) datosBuscadores(n);

    var cont = el('div', 'nota');
    var art = el('article');
    var migas = el('p', 'migas');
    var a1 = el('a', null, 'Noticias'); a1.href = '/noticias/';
    migas.appendChild(a1);
    migas.appendChild(document.createTextNode(' › ' + sec(n)));
    art.appendChild(migas);
    art.appendChild(el('span', 'kicker', sec(n)));
    art.appendChild(el('h1', null, n.titular));
    art.appendChild(el('p', 'entradilla', n.entradilla));

    var barra = el('div', 'meta-barra');
    barra.appendChild(el('span', null, 'Por la Redacción de MascoTimes · Publicado el ' + fechaLarga(n.fecha) + (esHoy(n.fecha) ? ', ' + hora(n.fecha) : '') + ' · ' + minutos(n) + ' min de lectura'));
    var acc = el('span', 'acciones');
    var cp = el('button', 'pill', 'Copiar enlace');
    cp.type = 'button';
    cp.addEventListener('click', function () {
      try { navigator.clipboard.writeText(location.href).then(function () { cp.textContent = 'Enlace copiado'; }); } catch (e) { cp.textContent = 'Copia el enlace de la barra'; }
    });
    var wa = enlaceFuera('pill', 'WhatsApp', urlWhatsApp(n.titular, location.href));
    wa.setAttribute('aria-label', 'Enviar por WhatsApp');
    acc.appendChild(wa);
    acc.appendChild(cp);
    var co = el('a', 'pill', 'Correo');
    co.setAttribute('aria-label', 'Enviar por correo');
    co.href = 'mailto:?subject=' + encodeURIComponent(n.titular) + '&body=' + encodeURIComponent(location.href);
    acc.appendChild(co);
    barra.appendChild(acc);
    art.appendChild(barra);

    if (n.imagen) {
      var fig = el('div', 'foto');
      var img = el('img');
      img.width = 1536; img.height = 1024;
      img.alt = 'Ilustración generada con IA para: ' + n.titular;
      img.src = API + 'foto-publica?g=' + encodeURIComponent(n.id);
      img.addEventListener('error', function () { fig.remove(); pie.remove(); });
      fig.appendChild(img);
      art.appendChild(fig);
      var pie = el('p', 'pie-foto', 'Ilustración generada con IA, MascoTimes. No muestra hechos reales.');
      art.appendChild(pie);
    }

    var tx = el('div', 'texto');
    (n.cuerpo || []).forEach(function (p) { tx.appendChild(el('p', null, p)); });
    art.appendChild(tx);
    if (guia) art.appendChild(guia);

    var aviso = el('p', 'aviso-vet', 'Información orientativa, no sustituye el consejo de tu veterinario. Si tu perro o tu gato tiene síntomas o dudas de salud, consulta con un profesional.');
    art.appendChild(aviso);
    var otras = relacionadas(n, sumarSinRepetir(ns, deAntes), 3);
    if (otras.length) art.appendChild(sigueLeyendo(otras));
    cont.appendChild(art);

    var as = el('aside');
    var pf = el('div', 'panel');
    pf.appendChild(el('span', 'kicker', 'Fuentes consultadas'));
    var p1 = el('p'); p1.appendChild(el('b', null, 'Cómo se ha hecho: ')); p1.appendChild(document.createTextNode('texto propio de MascoTimes, redactado con ayuda de IA a partir de la fuente y revisado por una persona.'));
    pf.appendChild(p1);
    if (n.fuente_url) {
      var p2 = el('p'); p2.appendChild(el('b', null, 'Fuente original: '));
      var l = el('a', null, dominio(n.fuente_url) || n.medio || 'ver original');
      l.href = n.fuente_url; l.rel = 'noopener noreferrer'; l.target = '_blank';
      p2.appendChild(l);
      pf.appendChild(p2);
      var bt = el('a', 'btn-fuente', 'Leer la fuente original');
      bt.href = n.fuente_url; bt.rel = 'noopener noreferrer'; bt.target = '_blank';
      pf.appendChild(bt);
    }
    if (fuentes) {
      fuentes.className = '';
      if (fuentes.firstChild.nodeType === 3) fuentes.replaceChild(el('b', null, fuentes.firstChild.textContent), fuentes.firstChild);
      pf.appendChild(fuentes);
      var unica = fuentes.querySelectorAll('a');
      if (unica.length === 1) pf.appendChild(enlaceFuera('btn-fuente', 'Leer la fuente original', unica[0].href));
    }
    var p3 = el('p'); p3.appendChild(el('b', null, 'Publicado: ')); p3.appendChild(document.createTextNode(fechaLarga(n.fecha)));
    pf.appendChild(p3);
    as.appendChild(pf);
    cont.appendChild(as);
    raiz.appendChild(cont);
  }

  /* Las guías fijas (data-page="ley") no necesitan noticias */
  if (page !== 'portada' && page !== 'listado' && page !== 'noticia') return;
  cargar(function (ns) {
    var aviso = document.getElementById('aviso-carga');
    if (aviso) aviso.textContent = 'Noticias cargadas';
    if (page === 'portada') pintarPortada(ns);
    else if (page === 'listado') pintarListado(ns);
    else if (page === 'noticia') pintarNoticia(ns);
  });
})();
