/* Prueba de humo de la interfaz: monta la app de verdad en jsdom, con un almacén
 * simulado, y comprueba lo que la persona hace: ver jugadores, cuadrar, guardar.
 *
 * jsdom no ejecuta <script type="module">, así que aquí se carga Vue en la ventana y
 * se importa `app.js` desde Node con los globos del navegador puestos. No es un
 * navegador, pero sí es el mismo HTML, la misma plantilla y las mismas peticiones.
 *
 * Se lanza a mano: node tests/app.dom.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const leer = (p) => readFileSync(join(RAIZ, p), 'utf8');

const html = leer('web/index.html').replace(/<script[\s\S]*?<\/script>/g, '');

const dom = new JSDOM(html, { url: 'https://app.test/cuadra/', pretendToBeVisual: true, runScripts: 'outside-only' });
const { window } = dom;

/* Igual que en producción: la raíz de la app va en <base> para que las rutas
   relativas se resuelvan siempre contra /cuadra/, aunque la dirección sea profunda. */
const base = window.document.createElement('base');
base.href = 'https://app.test/cuadra/';
window.document.head.appendChild(base);

window.scrollTo = () => {};   // jsdom no lo implementa y ensucia la salida
window.eval(leer('web/vue.global.prod.js'));
assert.ok(window.Vue && window.Vue.createApp, 'Vue no se ha cargado en la ventana');

for (const clave of ['window', 'document', 'localStorage', 'location', 'history',
  'Element', 'Node', 'SVGElement', 'HTMLElement', 'MutationObserver', 'CustomEvent', 'Event']) {
  globalThis[clave] = window[clave] ?? window;
}
globalThis.window = window;

/* ---------------------------------------------------------- almacén simulado */
const jugadores = [
  { id: 'j1', nombre: 'Ana', nivelInicial: 4.2, creado: '2026-11-01T10:00:00Z' },
  { id: 'j2', nombre: 'Bea', nivelInicial: 3.8, creado: '2026-11-01T10:00:00Z' },
  { id: 'j3', nombre: 'Carla', nivelInicial: 3.4, creado: '2026-11-01T10:00:00Z' },
  { id: 'j4', nombre: 'Dani', nivelInicial: 3.0, creado: '2026-11-01T10:00:00Z' },
  { id: 'j5', nombre: 'Eva', nivelInicial: 2.6, creado: '2026-11-01T10:00:00Z' },
];
const partidos = [
  {
    id: 'p1', fecha: '2026-12-01', hora: '19:00', parejaA: ['j1', 'j4'], parejaB: ['j2', 'j3'],
    resultado: { juegosA: 6, juegosB: 4, ganador: 'A' }, ronda: 'larga', pista: 1,
    origen: 'propuesta', creado: '2026-12-01T20:00:00Z',
  },
];

const docs = new Map();
for (const j of jugadores) docs.set(`/cuadra/jugadores/${j.id}.json`, j);
for (const p of partidos) docs.set(`/cuadra/partidos/${p.id}.json`, p);

const peticiones = [];

function respuestaJson(cuerpo, estado = 200, etag = 'e1') {
  return {
    ok: estado >= 200 && estado < 300,
    status: estado,
    headers: { get: (n) => (String(n).toLowerCase() === 'etag' ? etag : null) },
    json: async () => cuerpo,
    text: async () => JSON.stringify(cuerpo),
  };
}

globalThis.fetch = async (url, opciones = {}) => {
  const u = String(url).split('?')[0].replace('https://almacen.test/remotable/storage/herme', '');
  peticiones.push({ url: u, metodo: opciones.method || 'GET', cuerpo: opciones.body });
  if (u.endsWith('/cuadra/jugadores/')) {
    return respuestaJson({ '@context': 'x', items: Object.fromEntries(jugadores.map((j) => [`${j.id}.json`, { ETag: 'e' + j.id }])) });
  }
  if (u.endsWith('/cuadra/partidos/')) {
    return respuestaJson({ '@context': 'x', items: Object.fromEntries(partidos.map((p) => [`${p.id}.json`, { ETag: 'e' + p.id }])) });
  }
  if (u.endsWith('/cuadra/sesiones/')) return respuestaJson({ error: 'no está' }, 404);
  if (opciones.method === 'PUT') {
    docs.set(u, JSON.parse(opciones.body));
    return respuestaJson({ ok: true }, 200, 'e-nuevo');
  }
  if (opciones.method === 'DELETE') {
    docs.delete(u);
    return respuestaJson({ ok: true }, 200);
  }
  if (docs.has(u)) return respuestaJson(docs.get(u), 200, 'e-doc');
  return respuestaJson({ error: 'no está' }, 404);
};

window.localStorage.setItem('cuadra:cuenta', JSON.stringify({
  dir: 'herme@almacen.test',
  href: 'https://almacen.test/remotable/storage/herme',
  auth: 'https://almacen.test/remotable/oauth/herme',
  token: 'token-de-prueba',
  scope: 'cuadra:rw',
}));

/* ------------------------------------------------------------------- arranque */
await import('../web/js/app.js');

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const cuerpo = () => document.getElementById('app').textContent;
const boton = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().includes(texto));

for (let i = 0; i < 40 && !cuerpo().includes('Ana'); i++) await dormir(25);

assert.ok(cuerpo().includes('Ana'), 'no aparece Ana en la lista de jugadores');
assert.ok(/\d,\d\d/.test(cuerpo()), 'no aparece ningún nivel con coma decimal');
assert.ok(!/\d\.\d\d/.test(cuerpo()), 'los niveles salen con punto decimal');
assert.ok(!cuerpo().includes('{{'), 'quedan llaves de plantilla sin compilar');
const enlaceAyuda = [...document.querySelectorAll('a')].find((a) => a.textContent.includes('Cómo funciona'));
assert.ok(enlaceAyuda, 'la página de cómo funciona no está en la barra');
assert.equal(enlaceAyuda.getAttribute('href'), 'como-funciona.html');
assert.ok(peticiones.some((p) => p.url.endsWith('/cuadra/jugadores/')), 'no se ha pedido el listado de jugadores');
assert.ok(peticiones.every((p) => p.metodo === 'GET'), 'no debería escribir nada al arrancar');

/* ------------------------------------------------------------ ficha del jugador */
const enlaceFicha = [...document.querySelectorAll('a')].find((b) => b.textContent.trim() === 'Ver su ficha');
assert.ok(enlaceFicha, 'no hay enlace «Ver su ficha»');
assert.equal(enlaceFicha.getAttribute('href'), 'jugador/j1', 'el enlace de la ficha no lleva su ruta');
enlaceFicha.click();
await dormir(80);
assert.equal(window.location.pathname, '/cuadra/jugador/j1', 'la ficha no deja su dirección en la URL');
assert.ok(cuerpo().includes('Cómo ha llegado hasta aquí'), 'no se abrió la ficha del jugador');
assert.ok(cuerpo().includes('Partidos'), 'la ficha no enseña las estadísticas');
assert.ok(cuerpo().includes('con Dani'), 'la ficha no cuenta con quién jugó');
assert.ok(cuerpo().includes('Ganado'), 'la ficha no dice si el partido se ganó');
assert.equal(window.document.title, 'Ana · Cuadra');

/* ------------------------------------------- el título cambia con el de la app */
[...document.querySelectorAll('nav a')].find((b) => b.textContent.includes('Ajustes')).click();
await dormir(60);
const campoGrupo = document.querySelector('#aj-grupo');
assert.ok(campoGrupo, 'no está el campo del título de la app');
assert.equal(window.document.title, 'Ajustes · Cuadra');
campoGrupo.value = 'Pádel de los martes';
campoGrupo.dispatchEvent(new window.Event('input', { bubbles: true }));
await dormir(60);
assert.equal(window.document.title, 'Ajustes · Pádel de los martes', 'el título del navegador no sigue al de la app');
assert.ok(cuerpo().includes('Pádel de los martes'), 'la cabecera no cambió con el título');

/* ------------------------------------------------------------- cuadrar y guardar */
[...document.querySelectorAll('nav a')].find((b) => b.textContent.includes('Cuadrar')).click();
await dormir(30);
assert.ok(cuerpo().includes('Quién juega hoy'), 'no se abrió la pestaña Cuadrar');
assert.equal(window.location.pathname, '/cuadra/cuadrar', 'la pestaña no cambió la URL');

for (const nombre of ['Ana', 'Bea', 'Carla', 'Dani']) {
  const chip = [...document.querySelectorAll('button.elegible')].find((b) => b.textContent.includes(nombre));
  assert.ok(chip, 'no hay botón para ' + nombre);
  chip.click();
}
await dormir(30);

boton('Cuadrar los partidos').click();
await dormir(50);
assert.ok(cuerpo().includes('Primera media hora'), 'no salió la ronda corta');
assert.ok(cuerpo().includes('Pista 1'), 'no salió ninguna pista');
assert.equal(document.querySelectorAll('select').length, 8, 'deberían ser dos partidos con cuatro selects cada uno');

/* Cambiar un jugador a mano: el primer hueco de la pareja A del partido corto. */
const selects = [...document.querySelectorAll('select')];
selects[0].value = 'j5';
selects[0].dispatchEvent(new window.Event('change', { bubbles: true }));
await dormir(30);
assert.ok(cuerpo().includes('diferencia'), 'no se pinta la diferencia del partido');

boton('Guardar los partidos en mi almacén').click();
for (let i = 0; i < 60 && !peticiones.some((p) => p.metodo === 'PUT'); i++) await dormir(25);
await dormir(120);

const escrituras = peticiones.filter((p) => p.metodo === 'PUT');
assert.ok(escrituras.length >= 2, 'se esperaban al menos dos partidos guardados, hubo ' + escrituras.length);
const guardados = escrituras
  .filter((p) => p.url.includes('/partidos/'))
  .map((p) => JSON.parse(p.cuerpo));
assert.equal(guardados.length, 2);
for (const p of guardados) {
  assert.equal(p.parejaA.length, 2);
  assert.equal(p.parejaB.length, 2);
  assert.ok(p.fecha && p.fecha.length === 10, 'el partido guardado no lleva fecha');
  assert.equal(p.origen, 'propuesta');
}
assert.ok(guardados.some((p) => [...p.parejaA, ...p.parejaB].includes('j5')), 'el cambio a mano no llegó al almacén');
assert.ok(escrituras.some((p) => p.url.includes('/sesiones/')), 'no se guardó la sesión');

/* ------------------------------------------------ partido a mano con tres sets */
[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Añadir un partido a mano')).click();
await dormir(60);
const selectsEditor = [...document.querySelectorAll('select')];
assert.equal(selectsEditor.length, 4, 'el editor no tiene los cuatro huecos');
['j1', 'j2', 'j3', 'j4'].forEach((id, i) => {
  selectsEditor[i].value = id;
  selectsEditor[i].dispatchEvent(new window.Event('change', { bubbles: true }));
});
const poner = (el, v) => {
  el.value = String(v);
  el.dispatchEvent(new window.Event('input', { bubbles: true }));
};
let numeros = [...document.querySelectorAll('input[inputmode="numeric"]')];
assert.equal(numeros.length, 4, 'el editor debería empezar con dos sets');
poner(numeros[0], 6); poner(numeros[1], 4); poner(numeros[2], 2); poner(numeros[3], 6);
await dormir(30);
assert.ok(cuerpo().includes('sin marcador'), 'un 1-1 en sets no debe contar como resultado');

[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '+ Set').click();
await dormir(40);
numeros = [...document.querySelectorAll('input[inputmode="numeric"]')];
assert.equal(numeros.length, 6, 'no se añadió el tercer set');
poner(numeros[4], 6); poner(numeros[5], 0);
await dormir(40);
assert.ok(cuerpo().includes('2–1 en sets'), 'el resumen de sets no cuadra');
assert.ok(cuerpo().includes('gana la pareja A'));

const antesDelGuardado = peticiones.length;
[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Guardar el partido')).click();
for (let i = 0; i < 60 && peticiones.length === antesDelGuardado; i++) await dormir(25);
await dormir(150);
const conSets = peticiones.filter((p) => p.metodo === 'PUT' && p.url.includes('/partidos/')).pop();
assert.ok(conSets, 'no se guardó el partido a mano');
const docSets = JSON.parse(conSets.cuerpo);
assert.deepEqual(docSets.resultado.sets, [[6, 4], [2, 6], [6, 0]]);
assert.equal(docSets.resultado.setsA, 2);
assert.equal(docSets.resultado.setsB, 1);
assert.equal(docSets.resultado.ganador, 'A');

console.log('OK  jugadores:', jugadores.length, '· peticiones:', peticiones.length, '· partidos guardados:', guardados.length, '· sets:', JSON.stringify(docSets.resultado.sets));
