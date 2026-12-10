import test from 'node:test';
import assert from 'node:assert/strict';
import { estadisticasDe, puntosSerie, fechaCorta } from '../web/js/estadisticas.js';
import { calcularNiveles } from '../web/js/niveles.js';
import { resultadoDesdeSets } from '../web/js/almacen.js';

const jugadores = [
  { id: 'a', nombre: 'Ana', nivelInicial: 3.0 },
  { id: 'b', nombre: 'Bea', nivelInicial: 3.0 },
  { id: 'c', nombre: 'Carla', nivelInicial: 3.0 },
  { id: 'd', nombre: 'Dani', nivelInicial: 3.0 },
  { id: 'e', nombre: 'Eva', nivelInicial: 3.8 },
  { id: 'f', nombre: 'Fran', nivelInicial: 2.4 },
];

const partidos = [
  {
    id: 'p1', fecha: '2026-12-01', hora: '19:00', parejaA: ['a', 'b'], parejaB: ['c', 'd'],
    resultado: resultadoDesdeSets([[6, 3], [6, 4]]), creado: '2026-12-01T20:00:00Z',
  },
  {
    id: 'p2', fecha: '2026-12-05', hora: '19:00', parejaA: ['a', 'c'], parejaB: ['b', 'd'],
    resultado: resultadoDesdeSets([[4, 6], [3, 6]]), creado: '2026-12-05T20:00:00Z',
  },
  {
    id: 'p3', fecha: '2026-12-08', hora: '19:00', parejaA: ['a', 'd'], parejaB: ['e', 'f'],
    resultado: resultadoDesdeSets([[6, 2], [6, 0]]), creado: '2026-12-08T20:00:00Z',
  },
];

const calculo = calcularNiveles({ jugadores, partidos });
const datos = { jugadores, partidos, calculo };

test('cuenta partidos, victorias y juegos del lado correcto', () => {
  const e = estadisticasDe('a', datos);
  assert.equal(e.partidos, 3);
  assert.equal(e.victorias, 2);
  assert.equal(e.derrotas, 1);
  assert.equal(e.juegosFavor, 12 + 7 + 12);
  assert.equal(e.juegosContra, 7 + 12 + 2);
  assert.equal(e.filas[0].setsTexto, '6-2, 6-0');
  assert.equal(e.filas[0].setsA, 2);
  assert.ok(e.porcentaje > 66 && e.porcentaje < 67);
});

test('las parejas y los rivales salen con su balance', () => {
  const e = estadisticasDe('a', datos);
  const parejas = Object.fromEntries(e.parejas.map((x) => [x.nombre, x]));
  assert.equal(parejas.Bea.partidos, 1);
  assert.equal(parejas.Bea.victorias, 1);
  assert.equal(parejas.Carla.victorias, 0);
  assert.equal(parejas.Dani.victorias, 1);

  const rivales = Object.fromEntries(e.rivales.map((x) => [x.nombre, x]));
  assert.equal(rivales.Eva.partidos, 1);
  assert.equal(rivales.Eva.victorias, 1);
  assert.equal(rivales.Bea.victorias, 0);
});

test('la victoria esperada es una probabilidad razonable y explica el nivel', () => {
  const e = estadisticasDe('a', datos);
  assert.ok(e.esperadas > 0 && e.esperadas < 3);
  assert.ok(e.resumen.length >= 3);
  const texto = e.resumen.join(' ');
  assert.match(texto, /Parte de 3,00/);
  assert.match(texto, /3 partidos/);
  assert.match(texto, /de 3,00 a 3,\d\d/);
  assert.ok(e.kActual > 0.3, 'con tres partidos el factor tiene que ser alto');
  assert.ok(e.fiabilidad < 0.25);
});

test('la serie empieza en el nivel de partida y acaba en el actual', () => {
  const e = estadisticasDe('a', datos);
  assert.equal(e.serie.length, 4);
  assert.equal(e.serie[0].nivel, 3);
  assert.equal(e.serie.at(-1).nivel, e.nivel);
  const puntos = puntosSerie(e.serie);
  assert.equal(puntos.split(' ').length, 4);
});

test('los partidos se enseñan del más reciente al más antiguo', () => {
  const e = estadisticasDe('a', datos);
  assert.deepEqual(e.filas.map((f) => f.fecha), ['2026-12-08', '2026-12-05', '2026-12-01']);
  assert.equal(e.filas[0].rivales.length, 2);
  assert.equal(e.filas[0].companero, 'd');
});

test('la racha cuenta los mismos resultados seguidos del final', () => {
  const conRacha = estadisticasDe('d', datos);
  /* Dani: pierde p1 (6-3 en contra), gana p2, gana p3 → 2 victorias seguidas. */
  assert.equal(conRacha.racha.gana, true);
  assert.equal(conRacha.racha.cuantos, 2);
});

test('un nivel corregido a mano dice cuántos partidos no cuentan', () => {
  const conCorte = jugadores.map((j) => (j.id === 'a' ? { ...j, nivelInicial: 4, corte: '2026-12-06' } : j));
  const calc = calcularNiveles({ jugadores: conCorte, partidos });
  const e = estadisticasDe('a', { jugadores: conCorte, partidos, calculo: calc });
  assert.equal(e.corte, '2026-12-06');
  assert.equal(e.sinContar, 2);
  assert.equal(e.partidos, 1);
  assert.ok(e.resumen.join(' ').includes('se corrigió a mano'));
});

test('quien no tiene partidos sale con su nivel de alta y sin inventar nada', () => {
  const solo = [{ id: 'z', nombre: 'Zoe', nivelInicial: 2.5 }];
  const calc = calcularNiveles({ jugadores: solo, partidos: [] });
  const e = estadisticasDe('z', { jugadores: solo, partidos: [], calculo: calc });
  assert.equal(e.partidos, 0);
  assert.equal(e.nivel, 2.5);
  assert.equal(e.filas.length, 0);
  assert.equal(puntosSerie(e.serie), '');
  assert.match(e.resumen[0], /sin partidos contados/);
});

test('un id que no existe devuelve null', () => {
  assert.equal(estadisticasDe('nadie', datos), null);
});

test('las fechas se leen en castellano', () => {
  assert.equal(fechaCorta('2026-12-05'), '5 de diciembre');
});
