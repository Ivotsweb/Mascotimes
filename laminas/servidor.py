"""Láminas y vídeo para Instagram (29 dic 2026, aprobado por Ivonne).

Servicio interno: solo lo llama n8n por la red de Docker, no tiene dirección pública.
  POST /laminas  {id, laminas:[{titular, texto, etiqueta, numero, nota, boton}], foto}
                  foto es el identificador de una noticia aprobada; se usa su imagen pública
  POST /video    {id}  monta un Reel mudo con las láminas ya creadas; el sonido lo añade Instagram
  GET  /archivo/<id>/<nombre>
"""
import io, json, os, re, shutil, subprocess, threading, time, urllib.parse, urllib.request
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


def bloque(texto, fuente, tam, ancho, alto_linea):
    """Devuelve (altura, función que lo pinta)."""
    f = letra(fuente, tam)
    lineas = partir(texto, f, ancho)
    paso = round(tam * alto_linea)

    def pintar(d, x, y, color):
        for i, linea in enumerate(lineas):
            d.text((x, y + i * paso), linea, font=f, fill=color)
    return len(lineas) * paso, pintar


def redonda(foto, ancho, alto, radio=36):
    im = ImageOps.fit(foto, (ancho, alto), Image.LANCZOS)
    mascara = Image.new('L', (ancho * 2, alto * 2), 0)
    ImageDraw.Draw(mascara).rounded_rectangle((0, 0, ancho * 2 - 1, alto * 2 - 1), radio * 2, fill=255)
    return im, mascara.resize((ancho, alto), Image.LANCZOS)


def lamina(l, i, total, foto):
    portada = i == 0
    fondo = MARFIL if portada or i == total - 1 else [BOSQUE, MARFIL, GRIS][(i - 1) % 3]
    oscuro = fondo == BOSQUE
    c_tit, c_txt, c_top = (MARFIL, MARFIL, DORADO) if oscuro else (BOSQUE, TINTA, BOSQUE)
    im = Image.new('RGB', (W, H), fondo)
    d = ImageDraw.Draw(im)
    f_top = letra('TextoNegrita', 34)
    d.text((M, 114), f'{i + 1} / {total}', font=f_top, fill=c_top, anchor='lm')
    if portada:
        logo = Image.open(f'{AQUI}/logo.png').convert('RGBA')
        logo.thumbnail((290, 97), Image.LANCZOS)
        im.paste(logo, (W - M - logo.width, 114 - logo.height // 2), logo)
    else:
        d.text((W - M, 114), 'MascoTimes', font=f_top, fill=c_top, anchor='rm')

    ancho, y0, y1 = W - 2 * M, 190, H - 76
    if l.get('nota') and not (portada and foto):  # en la portada manda la foto
        alto, pintar = bloque(l['nota'], 'Texto', 31, ancho, 1.35)
        y1 -= alto + 28
        d.rectangle((M, y1, W - M, y1 + 3), fill=DORADO)
        pintar(d, M, y1 + 28, c_txt)
        y1 -= 24

    for tam in range(100 if not portada else 82, 47, -4):  # el titular se encoge hasta que todo cabe
        partes, hueco = [], 38
        if l.get('numero'):
            partes.append(('numero', 132, None))
        h, p = bloque(l['titular'], 'Titular', tam, ancho, 1.1)
        partes.append(('titular', h, p))
        if l.get('etiqueta'):
            partes.append(('etiqueta', 100, None))
        if l.get('texto'):
            h, p = bloque(l['texto'], 'Texto', 45, ancho, 1.35)
            partes.append(('texto', h, p))
        if l.get('boton'):
            partes.append(('boton', 112, None))
        usado = sum(x[1] for x in partes) + hueco * (len(partes) - 1)
        libre = y1 - y0 - usado
        if foto and portada:
            if libre - hueco >= 440:
                partes.append(('foto', min(libre - hueco, 640), None))
                break
        elif libre >= 0:
            break
    else:
        raise Mal(f'la lámina {i + 1} tiene demasiado texto')
    if l.get('etiqueta') and letra('TextoNegrita', 46).getlength(l['etiqueta']) > ancho - 76:
        raise Mal(f'la etiqueta de la lámina {i + 1} es demasiado larga')

    total_h = sum(x[1] for x in partes) + hueco * (len(partes) - 1)
    y = y0 + (y1 - y0 - total_h) // 2
    for tipo, h, pintar in partes:
        if tipo == 'numero':
            d.ellipse((M, y, M + 132, y + 132), fill=DORADO)
            d.text((M + 66, y + 66), str(l['numero']), font=letra('Titular', 80), fill=BOSQUE, anchor='mm')
        elif tipo == 'titular':
            pintar(d, M, y, c_tit)
        elif tipo == 'texto':
            pintar(d, M, y, c_txt)
        elif tipo == 'etiqueta':
            f = letra('TextoNegrita', 46)
            d.rounded_rectangle((M, y, M + f.getlength(l['etiqueta']) + 76, y + h), 24, fill=DORADO)
            d.text((M + 38, y + h // 2), l['etiqueta'], font=f, fill=BOSQUE, anchor='lm')
        elif tipo == 'boton':
            d.rounded_rectangle((M, y, W - M, y + h), 26, fill=BOSQUE)
            d.text((W // 2, y + h // 2), l['boton'], font=letra('TextoNegrita', 44), fill=MARFIL, anchor='mm')
        elif tipo == 'foto':
            f, mascara = redonda(foto, ancho, h)
            im.paste(f, (M, y), mascara)
        y += h + hueco
    return im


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
    imagenes = [lamina(l, i, len(ls), foto) for i, l in enumerate(ls)]
    shutil.rmtree(destino, ignore_errors=True)
    os.makedirs(destino)
    for i, im in enumerate(imagenes, 1):
        im.save(f'{destino}/{i}.jpg', quality=92, subsampling=0)
    # Versión para el vídeo: solo portada y titulares, para que se lea de un vistazo
    for i, l in enumerate(ls):
        corta = l if i == 0 else {k: v for k, v in l.items() if k not in ('texto', 'nota')}
        lamina(corta, i, len(ls), foto).save(f'{destino}/v{i + 1}.jpg', quality=92, subsampling=0)
    limpiar()
    return {'ok': True, 'archivos': [f'{i}.jpg' for i in range(1, len(ls) + 1)]}


def crear_video(p, seg=2):
    destino = carpeta(p.get('id'))
    n = len([x for x in os.listdir(destino) if re.match(r'v\d+\.jpg$', x)]) if os.path.isdir(destino) else 0
    if not n:
        raise Mal('no hay láminas')
    marcos = []
    for i in range(1, n + 1):
        im = Image.open(f'{destino}/v{i}.jpg')
        marco = Image.new('RGB', (1080, 1920), im.getpixel((5, 5)))
        marco.paste(im, (0, 250))  # deja libres las zonas que tapa Instagram
        marcos.append(marco)
    tmp = f'{destino}/tmp.mp4'
    # Los fotogramas se mandan uno a uno: así la memoria no crece con el número de láminas
    ff = subprocess.Popen([imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-loglevel', 'error',
                           '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1080x1920', '-r', '30', '-i', '-',
                           '-f', 'lavfi', '-t', str(n * seg + 1), '-i', 'anullsrc=r=48000:cl=stereo', '-c:v', 'libx264',
                           '-preset', 'veryfast', '-crf', '20', '-threads', '1', '-pix_fmt', 'yuv420p',
                           '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', tmp], stdin=subprocess.PIPE)
    try:
        for i, marco in enumerate(marcos):
            quieto = marco.tobytes()
            for _ in range(seg * 30 - 12 + (30 if i == 0 else 0)):  # la portada, un segundo más
                ff.stdin.write(quieto)
            siguiente = marcos[i + 1] if i + 1 < n else marco
            for k in range(1, 13):
                ff.stdin.write(Image.blend(marco, siguiente, k / 12).tobytes())
        ff.stdin.close()
        if ff.wait(timeout=300):
            raise RuntimeError('ffmpeg terminó con error')
    finally:
        if ff.poll() is None:
            ff.kill()
    os.replace(tmp, f'{destino}/reel.mp4')
    return {'ok': True, 'archivos': ['reel.mp4'], 'segundos': n * seg + 1}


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
