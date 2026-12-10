import test from 'node:test';
import assert from 'node:assert/strict';
import { leerRuta, rutaDe, tituloDe } from '../web/js/rutas.js';

test('lee las rutas de las secciones, con y sin barra final', () => {
  assert.deepEqual(leerRuta('/cuadra/partidos'), { vista: 'partidos', id: '' });
  assert.deepEqual(leerRuta('/cuadra/partidos/'), { vista: 'partidos', id: '' });
  assert.deepEqual(leerRuta('/cuadra/cuadrar'), { vista: 'cuadrar', id: '' });
  assert.deepEqual(leerRuta('/partidos'), { vista: 'partidos', id: '' });
});

test('la portada y lo desconocido van a los jugadores', () => {
  assert.deepEqual(leerRuta('/cuadra/'), { vista: 'jugadores', id: '' });
  assert.deepEqual(leerRuta('/cuadra'), { vista: 'jugadores', id: '' });
  assert.deepEqual(leerRuta('/cuadra/loquesea'), { vista: 'jugadores', id: '' });
  assert.deepEqual(leerRuta('/'), { vista: 'jugadores', id: '' });
});

test('el perfil de un jugador lleva su id', () => {
  assert.deepEqual(leerRuta('/cuadra/jugador/j-390c691c4989'), { vista: 'jugador', id: 'j-390c691c4989' });
  assert.deepEqual(leerRuta('/cuadra/jugador/j%2F1'), { vista: 'jugador', id: 'j/1' });
});

test('la ruta que se genera vuelve a leerse igual', () => {
  for (const vista of ['jugadores', 'cuadrar', 'partidos', 'ajustes']) {
    assert.deepEqual(leerRuta('/cuadra/' + rutaDe(vista)), { vista, id: '' });
  }
  const id = 'j-abc 123';
  const ruta = rutaDe('jugador', id);
  assert.equal(ruta.startsWith('jugador/'), true);
  assert.deepEqual(leerRuta('/app/' + ruta), { vista: 'jugador', id });
});

test('las rutas no llevan barra delante (se resuelven contra la raíz de la app)', () => {
  assert.equal(rutaDe('partidos'), 'partidos');
  assert.equal(rutaDe('jugador', 'x1'), 'jugador/x1');
});

test('el título de la pestaña dice dónde estás y cómo se llama la app', () => {
  assert.equal(tituloDe('partidos'), 'Partidos · Cuadra');
  assert.equal(tituloDe('jugador', 'Ana'), 'Ana · Cuadra');
  assert.equal(tituloDe('cuadrar'), 'Cuadrar la tarde · Cuadra');
  assert.equal(tituloDe('partidos', '', 'Pádel de los martes'), 'Partidos · Pádel de los martes');
  assert.equal(tituloDe('jugador', 'Ana', 'Pádel de los martes'), 'Ana · Pádel de los martes');
  assert.equal(tituloDe('ajustes', '', '   '), 'Ajustes · Cuadra');
});
