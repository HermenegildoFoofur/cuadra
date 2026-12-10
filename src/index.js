/* Cuadra — servidor estático.
 *
 * La app no guarda nada: los jugadores y los partidos viven en el remoteStorage de
 * quien la usa. Aquí solo se sirven los ficheros de web/ y un /salud para saber que
 * está viva.
 *
 * Sin dependencias: http, fs y cuatro cabeceras.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(fileURLToPath(new URL('../web/', import.meta.url)));
const PUERTO = Number(process.env.CUADRA_PUERTO || 8784);
const HOST = process.env.CUADRA_HOST || '127.0.0.1';
/* Ruta donde se publica la app (para `tailscale serve --set-path /cuadra`). El proxy
 * puede quitarla, así que se acepta la petición con la ruta y sin ella, pero todo lo
 * que se devuelve la lleva delante. */
const RUTA = '/' + String(process.env.CUADRA_RUTA || '').replace(/^\/+|\/+$/g, '');

const paquete = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const VERSION = paquete.version;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/* Qué se sirve y nada más: no hay listado de directorios ni rutas mágicas. */
const FICHEROS = new Set([
  'index.html', 'como-funciona.html', 'tailwind.css', 'estilos.css', 'vue.global.prod.js', 'manifest.webmanifest',
  'favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'icono-192.png', 'icono-512.png',
]);

function rutaDe(url) {
  let p = decodeURIComponent(url.split('?')[0]);
  if (RUTA !== '/' && (p === RUTA || p.startsWith(RUTA + '/'))) p = p.slice(RUTA.length) || '/';
  return p;
}

function permitido(p) {
  if (p === '/' || p === '') return 'index.html';
  const limpio = normalize(p).replace(/^\/+/, '');
  if (limpio.includes('..')) return null;
  if (FICHEROS.has(limpio)) return limpio;
  if (/^js\/[\w.-]+\.js$/.test(limpio)) return limpio;
  if (/^fuentes\/[\w.-]+\.woff2$/.test(limpio)) return limpio;
  /* Rutas de la app (/cuadrar, /partidos, /jugador/<id>): la portada, que ya lee la
     dirección y decide qué sección pintar. */
  if (!extname(limpio)) return 'index.html';
  return null;
}

const servidor = createServer(async (req, res) => {
  const p = rutaDe(req.url || '/');
  const cabeceras = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };

  if (p === '/salud') {
    res.writeHead(200, { ...cabeceras, 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, servicio: 'cuadra', version: VERSION }));
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...cabeceras, Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('solo lectura');
    return;
  }

  const fichero = permitido(p);
  if (!fichero) {
    res.writeHead(404, { ...cabeceras, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('no está');
    return;
  }

  try {
    const cuerpo = await readFile(join(RAIZ, fichero));
    const html = fichero.endsWith('.html');
    const largo = fichero.startsWith('fuentes/');
    res.writeHead(200, {
      ...cabeceras,
      'Content-Type': MIME[extname(fichero)] || 'application/octet-stream',
      'Content-Length': cuerpo.length,
      /* El HTML nunca se cachea (lleva la versión en las URL); los assets, con la versión
       * en la URL, pueden cachearse: cada despliegue es una URL nueva. */
      'Cache-Control': html ? 'no-store, must-revalidate' : (largo ? 'public, max-age=86400' : 'public, max-age=600'),
    });
    if (req.method === 'HEAD') { res.end(); return; }
    res.end(cuerpo);
  } catch {
    res.writeHead(404, { ...cabeceras, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('no está');
  }
});

servidor.listen(PUERTO, HOST, () => {
  console.log(`cuadra v${VERSION} escuchando en http://${HOST}:${PUERTO}${RUTA === '/' ? '/' : RUTA + '/'}`);
});
