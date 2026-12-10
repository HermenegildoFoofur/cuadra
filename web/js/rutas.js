/* Rutas de Cuadra.
 *
 * La app se sirve como página estática, así que las rutas se resuelven en el navegador:
 * `/cuadra/partidos`, `/cuadra/jugador/j-xxx`… En GitHub Pages el servidor no conoce esas
 * rutas y devuelve `404.html` (una copia de la portada), que arranca la app con la misma
 * dirección, y la app lee de ahí qué sección toca. En el servidor local, cualquier ruta sin
 * extensión devuelve también la portada.
 *
 * Las rutas que se generan van SIN barra delante: se resuelven contra la raíz de la app
 * (`<base>`), así funcionan en la raíz del dominio, en `/cuadra/` o donde se monten.
 */
export const SECCIONES = ['jugadores', 'cuadrar', 'partidos', 'ajustes'];

/** De una dirección a la vista que toca. Cualquier cosa rara cae en la lista de jugadores. */
export function leerRuta(pathname) {
  const limpio = String(pathname || '/').replace(/\/+$/, '');
  const m = limpio.match(/\/(jugador|jugadores|cuadrar|partidos|ajustes)(?:\/([^/]+))?$/);
  if (!m) return { vista: 'jugadores', id: '' };
  if (m[1] === 'jugador') {
    let id = '';
    try { id = decodeURIComponent(m[2] || ''); } catch { id = m[2] || ''; }
    return { vista: 'jugador', id };
  }
  return { vista: SECCIONES.includes(m[1]) ? m[1] : 'jugadores', id: '' };
}

/** La ruta de una vista, relativa a la raíz de la app. */
export function rutaDe(vista, id = '') {
  if (vista === 'jugador') return `jugador/${encodeURIComponent(String(id || ''))}`;
  return SECCIONES.includes(vista) ? vista : 'jugadores';
}

/** El título de la pestaña del navegador: la sección y el nombre que le haya puesto la persona. */
export function tituloDe(vista, nombre = '', app = 'Cuadra') {
  const casa = String(app || '').trim() || 'Cuadra';
  if (vista === 'jugador' && nombre) return `${nombre} · ${casa}`;
  const titulos = {
    jugadores: 'Jugadores', cuadrar: 'Cuadrar la tarde', partidos: 'Partidos', ajustes: 'Ajustes',
  };
  return `${titulos[vista] || 'Jugadores'} · ${casa}`;
}
