"""Láminas y vídeo para Instagram (29 dic 2026, aprobado por Ivonne).

Servicio interno: solo lo llama n8n por la red de Docker, no tiene dirección pública.
  POST /laminas  {id, laminas:[{titular, resalta, texto, etiqueta, numero, dato, dibujo, nota, compartir}], foto}
                  foto es el identificador de una noticia aprobada; se usa su imagen pública
  POST /video    {id}  monta un Reel mudo con las láminas ya creadas; el sonido lo añade Instagram
  GET  /archivo/<id>/<nombre>
"""
import io, json, math, os, re, shutil, subprocess, threading, time, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont, ImageOps

AQUI = os.path.dirname(os.path.abspath(__file__))
DATOS = os.environ.get('LAMINAS_DATOS', '/datos')
FOTOS = os.environ.get('LAMINAS_FOTOS', 'http://n8n:5678/webhook/foto-publica?g=')
DIAS = 60  # los archivos se borran solos pasado este tiempo
W, H, M = 1080, 1350, 84
MARFIL, BOSQUE, DORADO, GRIS, TINTA = '#F7F3EB', '#1B4D3A', '#E5B04F', '#E9E6E0', '#202321'
ID = re.compile(r'^[a-z0-9-]{8,60}$')
NOMBRE = re.compile(r'^(\d{1,2}\.jpg|reel\.mp4)$')
CERROJO = threading.Lock()  # de uno en uno, para no cargar el servidor


class Mal(Exception):
    pass


def letra(nombre, tam):
    return ImageFont.truetype(f'{AQUI}/fuentes/{nombre}.ttf', tam)


def partir(texto, f, ancho):
    lineas, actual = [], ''
    for p in str(texto).split():
        prueba = f'{actual} {p}'.strip()
        if f.getlength(prueba) <= ancho:
            actual = prueba
            continue
        if actual:
            lineas.append(actual)
        if f.getlength(p) > ancho:
            raise Mal('palabra demasiado larga: ' + p[:40])
        actual = p
    return lineas + ([actual] if actual else [])


def palabras(texto, resalta):
    """Marca qué palabras del titular van resaltadas."""
    limpia = lambda t: re.sub(r'[^\w]', '', t.lower())
    ps, r = str(texto).split(), [limpia(x) for x in str(resalta or '').split()]
    marcadas = set()
    for i in range(len(ps) - len(r) + 1 if r else 0):
        if [limpia(x) for x in ps[i:i + len(r)]] == r:
            marcadas.update(range(i, i + len(r)))
            break
    return marcadas


def bloque(texto, fuente, tam, ancho, alto_linea, resalta=None):
    """Devuelve (altura, función que lo pinta)."""
    f = letra(fuente, tam)
    lineas = partir(texto, f, ancho)
    paso = round(tam * alto_linea)
    marcadas = palabras(texto, resalta)

    def pintar(d, x, y, color, c_marca=None, c_fondo=None):
        n = 0
        for i, linea in enumerate(lineas):
            x1, y1 = x, y + i * paso
            ps = linea.split()
            for j, p in enumerate(ps):
                ancho_p = f.getlength(p + (' ' if j + 1 < len(ps) else ''))
                sigue = j + 1 < len(ps) and n + 1 in marcadas
                if n in marcadas and c_fondo:  # como un rotulador
                    d.rectangle((x1 - 8, y1 + tam * .5, x1 + (ancho_p if sigue else f.getlength(p) + 8), y1 + tam * 1.08), fill=c_fondo)
                d.text((x1, y1), p, font=f, fill=c_marca if n in marcadas and c_marca else color)
                x1 += ancho_p
                n += 1
    return len(lineas) * paso, pintar


# --- El hilo: una sola línea que pasa de lámina en lámina y dibuja algo en cada una ---
ESQUINA = 'x'
FORMAS = {  # puntos desde la base; x e y entre -1 y 1. ESQUINA marca los vértices
    'corazon': [(0, 1), (-.62, .42), (-1, -.15), (-.92, -.68), (-.5, -.9), (-.12, -.7), (0, -.4, ESQUINA), (.12, -.7), (.5, -.9), (.92, -.68), (1, -.15), (.62, .42), (0, 1, ESQUINA)],
    'casa': [(-.8, 1, ESQUINA), (-.8, -.05, ESQUINA), (-1.12, -.05, ESQUINA), (0, -1, ESQUINA), (1.12, -.05, ESQUINA), (.8, -.05, ESQUINA), (.8, 1, ESQUINA)],
    'perro': [(-.1, 1), (-.5, .82), (-.62, .35), (-.66, .1, ESQUINA), (-.8, .42), (-1.05, .38), (-1.1, -.1), (-.9, -.62), (-.55, -.78, ESQUINA), (0, -.92), (.55, -.78, ESQUINA), (.9, -.62), (1.1, -.1), (1.05, .38), (.8, .42), (.66, .1, ESQUINA), (.62, .35), (.5, .82), (.1, 1)],
    'gato': [(-.1, 1), (-.62, .82), (-.92, .3), (-.88, -.3), (-.8, -1, ESQUINA), (-.3, -.58, ESQUINA), (0, -.62), (.3, -.58, ESQUINA), (.8, -1, ESQUINA), (.88, -.3), (.92, .3), (.62, .82), (.1, 1)],
    'lazo': [(-.5, 1), (.35, .75), (.85, 0), (.5, -.7), (-.1, -.85), (-.6, -.45), (-.6, .2), (-.05, .75), (.6, 1)],
    'reloj': [(-math.sin(k * math.pi / 8), math.cos(k * math.pi / 8)) for k in range(17)],
}


def curva(puntos):
    """Catmull-Rom entre esquinas; devuelve puntos muy juntos."""
    salida, tramo = [], []
    tramos = []
    for p in puntos:
        tramo.append(p[:2])
        if len(p) > 2 and len(tramo) > 1:
            tramos.append(tramo)
            tramo = [p[:2]]
    if len(tramo) > 1:
        tramos.append(tramo)
    for t in tramos:
        q = [t[0]] + t + [t[-1]]
        for i in range(1, len(q) - 2):
            a, b, c, d = q[i - 1:i + 3]
            n = max(2, int(math.dist(b, c) / 3))
            for k in range(n):
                u = k / n
                salida.append(tuple(.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u
                                          + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u ** 3) for j in (0, 1)))
        salida.append(t[-1])
    return salida


def hilo(forma, base, cx, talla, ultima):
    """Puntos del hilo y detalles sueltos (ojos, nariz, agujas)."""
    if ultima:  # el hilo termina en el avión de papel
        pts = curva([(-20, base), (180, base + 6), (420, base - 40), (560, base - 190), (450, base - 290), (350, base - 190), (470, base - 70), (690, base - 110), (W - 235, base - 235)])
        x, y = W - 235, base - 235
        plano = [(x - 30, y + 5), (x + 150, y - 95), (x + 75, y + 95), (x + 38, y + 30)]
        return pts, [('avion', plano, (x + 38, y + 30), (x + 150, y - 95))]
    cy = base - talla
    ps = [(cx + p[0] * talla, cy + p[1] * talla) + tuple(p[2:]) for p in FORMAS[forma]]
    pts = curva([(-20, base), (max(40, ps[0][0] - 170), base), ps[0] if len(ps[0]) > 2 else ps[0][:2]] + ps[1:-1]
                + [ps[-1], (min(W - 40, ps[-1][0] + 170), base), (W + 20, base)])
    p = lambda x, y: (cx + x * talla, cy + y * talla)
    det = []
    if forma in ('perro', 'gato'):
        det = [('punto', p(-.32, -.02), 13), ('punto', p(.32, -.02), 13), ('punto', p(0, .36), 19)]
    if forma == 'gato':
        det += [('raya', p(s * .45, y), p(s * 1.25, y2)) for s in (-1, 1) for y, y2 in ((.38, .28), (.52, .58))]
    if forma == 'reloj':
        det = [('raya', p(0, 0), p(0, -.62)), ('raya', p(0, 0), p(.42, .16))]
    if forma == 'casa':
        det = [('raya', p(-.22, .96), p(-.22, .35)), ('raya', p(-.22, .35), p(.22, .35)), ('raya', p(.22, .35), p(.22, .96))]
    return pts, det


class Hilo:
    """Pinta el hilo entero o poco a poco, a doble tamaño para que salga limpio."""
    def __init__(self, im, pts, detalles, color, fondo):
        self.im, self.pts, self.det, self.color, self.fondo = im, pts, detalles, color, fondo
        ys = [y for _, y in pts]
        self.y0, self.y1 = max(0, int(min(ys)) - 130), min(im.height, int(max(ys)) + 120)
        self.m = Image.new('L', (W * 2, (self.y1 - self.y0) * 2), 0)
        self.d, self.hechos = ImageDraw.Draw(self.m), 0

    def hasta(self, parte):
        fin = round(len(self.pts) * parte)
        xy = lambda p: (p[0] * 2, (p[1] - self.y0) * 2)
        for p in self.pts[self.hechos:fin]:
            x, y = xy(p)
            self.d.ellipse((x - 13, y - 13, x + 13, y + 13), fill=255)
        self.hechos = max(fin, self.hechos)
        if parte >= 1:
            for t in self.det:
                if t[0] == 'punto':
                    x, y = xy(t[1])
                    self.d.ellipse((x - t[2] * 2, y - t[2] * 2, x + t[2] * 2, y + t[2] * 2), fill=255)
                elif t[0] == 'raya':
                    self.d.line((*xy(t[1]), *xy(t[2])), fill=255, width=20)
                    for q in t[1:]:
                        x, y = xy(q)
                        self.d.ellipse((x - 10, y - 10, x + 10, y + 10), fill=255)
                else:
                    self.d.polygon([xy(q) for q in t[1]], fill=255)
                    self.d.line((*xy(t[2]), *xy(t[3])), fill=0, width=10)
            self.det = []
        im = self.im.copy()
        caja = (0, self.y0)
        im.paste(self.color, (*caja, W, self.y1), self.m.resize((W, self.y1 - self.y0), Image.BOX))
        return im


def portada(l, foto, alto):
    """Foto a sangre y titular encima."""
    noche = (13, 42, 31)
    im = Image.new('RGB', (W, alto), noche)
    baja = 76 if alto == H else 400  # en el vídeo, la parte de abajo la tapa Instagram
    ancho = W - 2 * M
    for tam in range(124, 63, -4):
        alto_t, pintar_t = bloque(l['titular'], 'Titular', tam, ancho, 1.06, l.get('resalta'))
        alto_x, pintar_x = bloque(l['texto'], 'Texto', 44, ancho, 1.32) if l.get('texto') else (0, None)
        if alto_t + alto_x <= 560:
            break
    y = alto - baja - alto_x - (28 if alto_x else 0) - alto_t
    pastilla = y - 100
    if foto:
        fh = min(alto, y + 210)  # la foto llega hasta detrás del titular y se funde
        im.paste(ImageOps.fit(foto, (W, fh), Image.LANCZOS), (0, 0))
        velo = Image.new('L', (1, alto), 255)
        ini, fin = pastilla - 190, y + 90
        for i in range(alto):
            velo.putpixel((0, i), max(0, min(255, round(255 * max(0, (i - ini) / (fin - ini)) ** .8))))
        im.paste(noche, (0, 0, W, alto), velo.resize((W, alto)))
    d = ImageDraw.Draw(im)
    # El logo va abajo, a la altura de la etiqueta: arriba taparía los ojos del animal
    logo = Image.open(f'{AQUI}/logo.png').convert('RGBA')
    logo.thumbnail((240, 60), Image.LANCZOS)
    x_logo, y_logo = W - M - logo.width - 24, pastilla
    if l.get('etiqueta') and M + letra('TextoNegrita', 42).getlength(l['etiqueta']) + 60 + 24 > x_logo - 24:
        y_logo -= 96  # etiqueta larga: el logo sube una fila
    d.rounded_rectangle((x_logo - 24, y_logo, W - M, y_logo + 76), 38, fill=MARFIL)
    im.paste(logo, (x_logo, y_logo + 38 - logo.height // 2), logo)
    if l.get('etiqueta'):
        f = letra('TextoNegrita', 42)
        an = f.getlength(l['etiqueta']) + 60
        if an > ancho:
            raise Mal('la etiqueta de la portada es demasiado larga')
        d.rounded_rectangle((M, pastilla, M + an, pastilla + 76), 38, fill=DORADO)
        d.text((M + 30, pastilla + 38), l['etiqueta'], font=f, fill=BOSQUE, anchor='lm')
    pintar_t(d, M, y, MARFIL, DORADO)
    if pintar_x:
        pintar_x(d, M, y + alto_t + 28, MARFIL)
    return im


def lamina(l, i, total, foto, alto=H):
    """Devuelve un Hilo, o la imagen ya hecha si es la portada."""
    if i == 0:
        return portada(l, foto, alto)
    ultima = i == total - 1
    fondo = BOSQUE if ultima else [DORADO, MARFIL, BOSQUE][(i - 1) % 3]
    if ultima and [DORADO, MARFIL, BOSQUE][(i - 2) % 3] == BOSQUE and i > 1:
        fondo = MARFIL
    c_tit, c_txt, c_hilo = {DORADO: (BOSQUE, TINTA, BOSQUE), MARFIL: (BOSQUE, TINTA, DORADO), BOSQUE: (MARFIL, MARFIL, DORADO)}[fondo]
    c_marca, c_rot = {DORADO: (None, MARFIL), MARFIL: (None, DORADO), BOSQUE: (DORADO, None)}[fondo]
    extra = alto - H
    sube, baja = round(extra * .42), extra - round(extra * .42)
    im = Image.new('RGB', (W, alto), fondo)
    d = ImageDraw.Draw(im)
    f_top = letra('TextoNegrita', 34)
    d.text((M, 104 + sube), 'MascoTimes', font=f_top, fill=c_tit, anchor='lm')
    d.text((W - M, 104 + sube), f'{i + 1} / {total}', font=f_top, fill=c_tit, anchor='rm')
    ancho, base = W - 2 * M, 540 + sube
    y0, y1 = base + 70, alto - 70 - baja

    if l.get('nota'):
        h, pintar = bloque(l['nota'], 'Texto', 31, ancho, 1.35)
        y1 -= h
        pintar(d, M, y1, c_txt)
        y1 -= 34
    if ultima:
        texto = l.get('compartir') or 'Envíaselo a quien le sirva'
        h, pintar = bloque(texto, 'TextoNegrita', 46, ancho - 100, 1.25)
        cp, ct = (DORADO, BOSQUE) if fondo == BOSQUE else (BOSQUE, MARFIL)
        y1 -= 48
        d.text((W // 2, y1 + 34), 'La pieza completa, en mascotimes.com', font=f_top, fill=c_txt, anchor='mm')
        y1 -= h + 70
        d.rounded_rectangle((M, y1, W - M, y1 + h + 60), 34, fill=cp)
        pintar(d, M + 50, y1 + 27, ct)
        y1 -= 34

    for tam in range(112, 47, -4):
        h_t, p_t = bloque(l['titular'], 'Titular', tam, ancho, 1.08, l.get('resalta'))
        h_e = 118 if l.get('etiqueta') else 0
        h_x, p_x = bloque(l['texto'], 'Texto', 47, ancho, 1.34) if l.get('texto') else (0, None)
        if h_t + h_e + (30 + h_x if h_x else 0) <= y1 - y0:
            break
    else:
        raise Mal(f'la lámina {i + 1} tiene demasiado texto')
    y = y0
    p_t(d, M, y, c_tit, c_marca, c_rot)
    y += h_t + 30
    if l.get('etiqueta'):
        f = letra('TextoNegrita', 42)
        an = f.getlength(l['etiqueta']) + 60
        if an > ancho:
            raise Mal(f'la etiqueta de la lámina {i + 1} es demasiado larga')
        d.rounded_rectangle((M, y, M + an, y + 80), 40, fill=BOSQUE if fondo != BOSQUE else DORADO)
        d.text((M + 30, y + 40), l['etiqueta'], font=f, fill=MARFIL if fondo != BOSQUE else BOSQUE, anchor='lm')
        y += h_e
    if p_x:
        p_x(d, M, y, c_txt)

    # Encima del hilo: la cifra, o el número del paso junto al dibujo
    if l.get('dato'):
        for tam in range(300, 99, -10):
            f = letra('Titular', tam)
            if f.getlength(l['dato']) <= ancho:
                break
        else:
            raise Mal(f'la cifra de la lámina {i + 1} es demasiado larga')
        d.text((M - 6, base - 34 - f.getbbox(l['dato'], anchor='ls')[3]), l['dato'], font=f, fill=c_tit, anchor='ls')
        return Hilo(im, curva([(-20, base), (W / 2, base), (W + 20, base)]), [], c_hilo, fondo)
    cx = W // 2
    if l.get('numero') and not ultima:
        f = letra('Titular', 440)
        d.text((M - 10, base - 34 - f.getbbox(str(l['numero']), anchor='ls')[3]), str(l['numero']), font=f, fill=c_tit, anchor='ls')
        cx = 700
    forma = l.get('dibujo') if l.get('dibujo') in FORMAS else 'lazo'
    pts, det = hilo(forma, base, cx, 170, ultima)
    return Hilo(im, pts, det, c_hilo, fondo)


def entera(x):
    return x.hasta(1) if isinstance(x, Hilo) else x


def carpeta(ident):
    if not ID.match(str(ident)):
        raise Mal('identificador no válido')
    return os.path.join(DATOS, ident)


def limpiar():
    for n in os.listdir(DATOS):
        ruta = os.path.join(DATOS, n)
        if ID.match(n) and os.path.isdir(ruta) and time.time() - os.path.getmtime(ruta) > DIAS * 86400:
            shutil.rmtree(ruta, ignore_errors=True)


def crear_laminas(p):
    destino, ls = carpeta(p.get('id')), p.get('laminas') or []
    if not 2 <= len(ls) <= 10 or not all(str(x.get('titular') or '').strip() for x in ls):
        raise Mal('hacen falta de 2 a 10 láminas con titular')
    foto = None
    if p.get('foto'):
        with urllib.request.urlopen(FOTOS + urllib.parse.quote(str(p['foto']), safe=''), timeout=30) as r:
            foto = Image.open(io.BytesIO(r.read(15_000_000))).convert('RGB')
    imagenes = [entera(lamina(l, i, len(ls), foto)) for i, l in enumerate(ls)]
    shutil.rmtree(destino, ignore_errors=True)
    os.makedirs(destino)
    for i, im in enumerate(imagenes, 1):
        im.save(f'{destino}/{i}.jpg', quality=92, subsampling=0)
    # Lo que necesita el vídeo
    with open(f'{destino}/laminas.json', 'w') as f:
        json.dump(ls, f, ensure_ascii=False)
    if foto:
        foto.save(f'{destino}/foto.jpg', quality=92)
    limpiar()
    return {'ok': True, 'archivos': [f'{i}.jpg' for i in range(1, len(ls) + 1)]}


def crear_video(p, seg=2):
    """Portada con acercamiento lento; después, los titulares, con el hilo dibujándose y un empujón lateral."""
    destino = carpeta(p.get('id'))
    if not os.path.isfile(f'{destino}/laminas.json'):
        raise Mal('no hay láminas')
    with open(f'{destino}/laminas.json') as f:
        ls = json.load(f)
    foto = Image.open(f'{destino}/foto.jpg').convert('RGB') if os.path.isfile(f'{destino}/foto.jpg') else None
    n, alto, paso = len(ls), 1920, 12  # paso: fotogramas de cada empujón
    # En el vídeo solo van los titulares, para que se lean de un vistazo
    piezas = [lamina(l if i == 0 else {k: v for k, v in l.items() if k not in ('texto', 'nota')}, i, n, foto, alto) for i, l in enumerate(ls)]
    tmp = f'{destino}/tmp.mp4'
    total = n * seg + 1
    # Los fotogramas se mandan uno a uno: así la memoria no crece con el número de láminas
    ff = subprocess.Popen([imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-loglevel', 'error',
                           '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1080x1920', '-r', '30', '-i', '-',
                           '-f', 'lavfi', '-t', str(total), '-i', 'anullsrc=r=48000:cl=stereo', '-c:v', 'libx264',
                           '-preset', 'veryfast', '-crf', '20', '-threads', '1', '-pix_fmt', 'yuv420p',
                           '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', tmp], stdin=subprocess.PIPE)
    try:
        for i, x in enumerate(piezas):
            quedan = seg * 30 + (30 if i == 0 else 0) - (paso if i else 0)  # la portada, un segundo más
            if i:  # entra empujando a la anterior
                nuevo = x.hasta(0)
                for k in range(1, paso + 1):
                    corte = round(W * (1 - (1 - k / paso) ** 3))
                    im = Image.new('RGB', (W, alto))
                    im.paste(marco, (-corte, 0))
                    im.paste(nuevo, (W - corte, 0))
                    ff.stdin.write(im.tobytes())
                dibujo = 24
                for k in range(1, dibujo + 1):
                    marco = x.hasta(k / dibujo)
                    ff.stdin.write(marco.tobytes())
                quedan -= dibujo
                quieto = marco.tobytes()
                for _ in range(quedan):
                    ff.stdin.write(quieto)
            else:
                for k in range(quedan):  # acercamiento lento a la portada
                    m = 34 * (1 - k / quedan)
                    marco = x.resize((W, alto), Image.BILINEAR, box=(34 - m, (34 - m) * alto / W, W - 34 + m, alto - (34 - m) * alto / W))
                    ff.stdin.write(marco.tobytes())
        ff.stdin.close()
        if ff.wait(timeout=300):
            raise RuntimeError('ffmpeg terminó con error')
    finally:
        if ff.poll() is None:
            ff.kill()
    os.replace(tmp, f'{destino}/reel.mp4')
    return {'ok': True, 'archivos': ['reel.mp4'], 'segundos': total}


class Peticion(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def responder(self, codigo, cuerpo, tipo='application/json'):
        if not isinstance(cuerpo, bytes):
            cuerpo = json.dumps(cuerpo, ensure_ascii=False).encode()
        self.send_response(codigo)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        if self.path == '/salud':
            return self.responder(200, {'ok': True})
        p = self.path.split('?')[0].split('/')
        if len(p) == 4 and p[1] == 'archivo' and ID.match(p[2]) and NOMBRE.match(p[3]):
            ruta = os.path.join(DATOS, p[2], p[3])
            if os.path.isfile(ruta):
                with open(ruta, 'rb') as f:
                    return self.responder(200, f.read(), 'video/mp4' if p[3].endswith('mp4') else 'image/jpeg')
        self.responder(404, {'ok': False, 'error': 'no existe'})

    def do_POST(self):
        accion = {'/laminas': crear_laminas, '/video': crear_video}.get(self.path)
        if not accion:
            return self.responder(404, {'ok': False, 'error': 'no existe'})
        try:
            n = int(self.headers.get('Content-Length') or 0)
            if n > 200_000:
                raise Mal('petición demasiado grande')
            datos = json.loads(self.rfile.read(n))
            with CERROJO:
                self.responder(200, accion(datos))
        except (Mal, ValueError, AttributeError) as e:
            self.responder(400, {'ok': False, 'error': str(e)})
        except Exception as e:
            print('error', type(e).__name__, str(e)[:300], flush=True)
            self.responder(500, {'ok': False, 'error': type(e).__name__})


if __name__ == '__main__':
    os.makedirs(DATOS, exist_ok=True)
    ThreadingHTTPServer(('', 8000), Peticion).serve_forever()
