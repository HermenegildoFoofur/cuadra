#!/usr/bin/env python3
"""Icono de Cuadra: cuatro piezas que encajan (dos llenas, dos dibujadas).

Sale icono-16…512.png, favicon.ico (16-256), apple-touch-icon.png (180) e
icono.svg. Sin Pillow, sin ImageMagick y sin navegador: PNG a mano con zlib y
ICO con PNG embebidos. Se dibuja cada tamaño por separado, con el borde suavizado
por cobertura, que es rápido y no depende de capturas.

Uso: python3 scripts/icono.py web
"""
import math
import os
import struct
import sys
import zlib

AZUL = (0, 122, 255)      # acento, esquina superior izquierda
TURQUESA = (0, 176, 214)  # esquina inferior derecha
FONDO_RADIO = 27
PIEZA = 40
HUECO = 10
ORIGEN = (128 - (PIEZA * 2 + HUECO)) / 2
RADIO_PIEZA = 9
TRAZO = 7


def suavizado(d):
    """Cobertura a partir de una distancia con signo (en píxeles)."""
    return max(0.0, min(1.0, 0.5 - d))


def caja_redonda(px, py, cx, cy, lado, radio):
    hx = hy = lado / 2
    dx = abs(px - cx) - (hx - radio)
    dy = abs(py - cy) - (hy - radio)
    fuera = math.hypot(max(dx, 0), max(dy, 0))
    dentro = min(max(dx, dy), 0)
    return fuera + dentro - radio


def piezas():
    """(centro_x, centro_y, rellena) en el lienzo de 128."""
    o = ORIGEN
    paso = PIEZA + HUECO
    return [
        (o + PIEZA / 2, o + PIEZA / 2, True),
        (o + PIEZA / 2 + paso, o + PIEZA / 2, False),
        (o + PIEZA / 2, o + PIEZA / 2 + paso, False),
        (o + PIEZA / 2 + paso, o + PIEZA / 2 + paso, True),
    ]


def render(lado):
    u = lado / 128.0
    px = [[0] * (lado * 4) for _ in range(lado)]
    radio_fondo = FONDO_RADIO * u
    for y in range(lado):
        cy = y + 0.5
        for x in range(lado):
            cx = x + 0.5
            dx, dy = min(cx, lado - cx), min(cy, lado - cy)
            if dx < radio_fondo and dy < radio_fondo:
                alfa = suavizado(radio_fondo - math.hypot(dx - radio_fondo, dy - radio_fondo))
            else:
                alfa = 1.0
            if alfa <= 0:
                continue
            t = (cx / lado) * 0.5 + (cy / lado) * 0.5
            r = AZUL[0] + (TURQUESA[0] - AZUL[0]) * t
            g = AZUL[1] + (TURQUESA[1] - AZUL[1]) * t
            b = AZUL[2] + (TURQUESA[2] - AZUL[2]) * t

            blanco = 0.0
            for (pz_x, pz_y, rellena) in piezas():
                d = caja_redonda(cx / u, cy / u, pz_x, pz_y, PIEZA, RADIO_PIEZA) * u
                if rellena:
                    blanco = max(blanco, suavizado(d))
                else:
                    blanco = max(blanco, suavizado(abs(d) - (TRAZO / 2) * u))
            r += (255 - r) * blanco
            g += (255 - g) * blanco
            b += (255 - b) * blanco
            px[y][x * 4:(x + 1) * 4] = [int(r), int(g), int(b), int(alfa * 255)]
    return px


def escribir_png(ruta, lado, px):
    crudo = b''.join(b'\x00' + bytes(px[y]) for y in range(lado))

    def trozo(tipo, cuerpo):
        return (struct.pack('>I', len(cuerpo)) + tipo + cuerpo
                + struct.pack('>I', zlib.crc32(tipo + cuerpo) & 0xffffffff))

    with open(ruta, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n'
                + trozo(b'IHDR', struct.pack('>IIBBBBB', lado, lado, 8, 6, 0, 0, 0))
                + trozo(b'IDAT', zlib.compress(crudo, 9))
                + trozo(b'IEND', b''))


def escribir_ico(ruta, lista):
    cabecera = struct.pack('<HHH', 0, 1, len(lista))
    desplazamiento = 6 + 16 * len(lista)
    entradas, trozos = b'', []
    for lado, ruta_png in lista:
        datos = open(ruta_png, 'rb').read()
        ancho = 0 if lado >= 256 else lado
        entradas += struct.pack('<BBBBHHII', ancho, ancho, 0, 0, 1, 32, len(datos), desplazamiento)
        desplazamiento += len(datos)
        trozos.append(datos)
    with open(ruta, 'wb') as f:
        f.write(cabecera + entradas + b''.join(trozos))


SVG = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="Cuadra">
  <defs>
    <linearGradient id="f" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#007aff"/>
      <stop offset="1" stop-color="#0a84ff"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="27" fill="url(#f)"/>
  <rect x="19" y="19" width="40" height="40" rx="9" fill="#ffffff"/>
  <rect x="69" y="19" width="40" height="40" rx="9" fill="none" stroke="#ffffff" stroke-width="7"/>
  <rect x="19" y="69" width="40" height="40" rx="9" fill="none" stroke="#ffffff" stroke-width="7"/>
  <rect x="69" y="69" width="40" height="40" rx="9" fill="#ffffff"/>
</svg>
'''


def main():
    destino = sys.argv[1] if len(sys.argv) > 1 else 'web'
    os.makedirs(destino, exist_ok=True)
    lista = []
    for lado in (512, 256, 192, 180, 128, 64, 48, 32, 16):
        ruta = os.path.join(destino, f'icono-{lado}.png')
        escribir_png(ruta, lado, render(lado))
        lista.append((lado, ruta))
    escribir_ico(os.path.join(destino, 'favicon.ico'), [x for x in lista if x[0] <= 256])
    with open(os.path.join(destino, 'favicon.svg'), 'w', encoding='utf-8') as f:
        f.write(SVG)
    # apple-touch-icon es el de 180 con su nombre; el manifiesto usa 192 y 512
    os.replace(os.path.join(destino, 'icono-180.png'), os.path.join(destino, 'apple-touch-icon.png'))
    print('iconos listos en', destino)


if __name__ == '__main__':
    main()
