import test from 'node:test';
import assert from 'node:assert/strict';
import { setsValidos, resultadoDesdeSets, normalizarPartido } from '../web/js/almacen.js';
import { calcularNiveles, factorMargen } from '../web/js/niveles.js';

const jugadores = [
  { id: 'a', nombre: 'Ana', nivelInicial: 3.5 },
  { id: 'b', nombre: 'Bea', nivelInicial: 3.5 },
  { id: 'c', nombre: 'Carla', nivelInicial: 3.5 },
  { id: 'd', nombre: 'Dani', nivelInicial: 3.5 },
];

test('los sets inválidos se descartan y no rompen el resultado', () => {
  assert.deepEqual(setsValidos([['6', '4'], [3, 3], ['', ''], [6, 0]]), [[6, 4], [6, 0]]);
  assert.deepEqual(setsValidos(null), []);
  assert.equal(resultadoDesdeSets([['', '']]), null);
});

test('gana quien gana más sets, y se guardan los totales de juegos', () => {
  const r = resultadoDesdeSets([[6, 4], [2, 6], [6, 0]]);
  assert.equal(r.ganador, 'A');
  assert.equal(r.setsA, 2);
  assert.equal(r.setsB, 1);
  assert.equal(r.juegosA, 14);
  assert.equal(r.juegosB, 10);
  assert.deepEqual(r.sets, [[6, 4], [2, 6], [6, 0]]);
});

test('se puede jugar a más de tres sets', () => {
  const r = resultadoDesdeSets([[6, 4], [6, 4], [4, 6], [3, 6], [6, 2]]);
  assert.equal(r.ganador, 'A');
  assert.equal(r.sets.length, 5);
  assert.equal(r.setsA, 3);
  assert.equal(r.setsB, 2);
});

test('con los sets empatados no hay resultado y el partido no cuenta', () => {
  assert.equal(resultadoDesdeSets([[6, 4], [4, 6]]), null);
  const { porJugador } = calcularNiveles({
    jugadores,
    partidos: [{ id: 'p', fecha: '2026-12-01', parejaA: ['a', 'b'], parejaB: ['c', 'd'],
      resultado: resultadoDesdeSets([[6, 4], [4, 6]]) }],
  });
  assert.equal(porJugador.a.partidos, 0);
});

test('un partido antiguo con juegosA/juegosB se lee como un set', () => {
  const doc = normalizarPartido({
    id: 'viejo', fecha: '2026-12-01', parejaA: ['a', 'b'], parejaB: ['c', 'd'],
    resultado: { juegosA: 6, juegosB: 4, ganador: 'A' },
  });
  assert.deepEqual(doc.resultado.sets, [[6, 4]]);
  assert.equal(doc.resultado.ganador, 'A');
  assert.equal(doc.resultado.juegosA, 6);
});

test('el margen cuenta los sets: una paliza mueve más que un partido peleado', () => {
  const paliza = factorMargen({ sets: [[6, 0], [6, 0], [6, 0]] });
  const peleado = factorMargen({ sets: [[6, 4], [2, 6], [6, 0]] });
  const normal = factorMargen({ sets: [[6, 4], [4, 6], [7, 6]] });
  assert.equal(paliza.toFixed(2), '1.20');
  assert.ok(normal < peleado && peleado < paliza);   // cuanto más ajustado, menos mueve
  assert.ok(peleado > 0.8);
});

test('el mismo resultado mueve más si se gana por paliza que si se gana sufriendo', () => {
  const conSets = (sets) => calcularNiveles({
    jugadores,
    partidos: [{ id: 'p', fecha: '2026-12-01', parejaA: ['a', 'b'], parejaB: ['c', 'd'],
      resultado: resultadoDesdeSets(sets) }],
  }).porJugador.a.historial[0].delta;

  const paliza = conSets([[6, 0], [6, 0], [6, 0]]);
  const peleadisimo = conSets([[6, 4], [2, 6], [6, 0]]);
  assert.ok(paliza > peleadisimo, 'la paliza tiene que mover más: ' + paliza + ' vs ' + peleadisimo);
  assert.ok(paliza > 0.2);
});

test('perder 6-0 6-0 6-0 baja mucho más que perder 6-4 2-6 6-0', () => {
  const deltaDe = (sets) => calcularNiveles({
    jugadores,
    partidos: [{ id: 'p', fecha: '2026-12-01', parejaA: ['a', 'b'], parejaB: ['c', 'd'],
      resultado: resultadoDesdeSets(sets) }],
  }).porJugador.c.historial[0].delta;

  /* Carla y Dani pierden en los dos: 0-6 0-6 0-6 (18 juegos a 0) y 4-6 6-2 0-6 (perdido 1-2). */
  const paliza = deltaDe([[6, 0], [6, 0], [6, 0]]);
  const peleado = deltaDe([[6, 4], [2, 6], [6, 0]]);
  assert.ok(paliza < 0, 'perder tiene que bajar');
  assert.ok(Math.abs(paliza) > Math.abs(peleado));
});
