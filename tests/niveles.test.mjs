import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularNiveles, etapaDe, textoNivel, textoDelta, factorMargen, limitarNivel,
  equilibrioDe,
} from '../web/js/niveles.js';

const jugador = (id, nivelInicial, extra = {}) => ({ id, nombre: id.toUpperCase(), nivelInicial, ...extra });
const partido = (id, fecha, a, b, gA, gB, extra = {}) => ({
  id, fecha, parejaA: a, parejaB: b,
  resultado: { juegosA: gA, juegosB: gB, ganador: gA > gB ? 'A' : 'B' },
  ...extra,
});

test('la escala llega de 0 a 7 y no se sale', () => {
  assert.equal(limitarNivel(-2), 0);
  assert.equal(limitarNivel(9), 7);
  assert.equal(textoNivel(3.456), '3,46');
  assert.equal(textoDelta(0.128), '+0,13');
  assert.equal(textoDelta(-0.08), '-0,08');
  assert.equal(textoDelta(0), '0,00');
});

test('las siete etapas de Playtomic, en orden', () => {
  assert.equal(etapaDe(0.2).nombre, 'Principiante');
  assert.equal(etapaDe(1.0).nombre, 'Aprendiz');
  assert.equal(etapaDe(2.9).nombre, 'En desarrollo');
  assert.equal(etapaDe(3).nombre, 'Coordinado');
  assert.equal(etapaDe(4.99).nombre, 'Sólido');
  assert.equal(etapaDe(5.5).nombre, 'Avanzado');
  assert.equal(etapaDe(7).nombre, 'Competición');
  assert.equal(equilibrioDe(0.1).texto, 'Muy igualado');
});

test('el marcador pesa: 6-0 mueve más que 6-4', () => {
  assert.ok(factorMargen({ juegosA: 6, juegosB: 0 }) > factorMargen({ juegosA: 6, juegosB: 4 }));
  assert.equal(factorMargen({}), 1);
  assert.equal(factorMargen({ juegosA: 4, juegosB: 4 }), 1);
});

test('quien gana sube y quien pierde baja, y el nuevo se mueve más', () => {
  const jugadores = [jugador('a', 3), jugador('b', 3), jugador('c', 3), jugador('d', 3)];
  const partidos = [partido('p1', '2026-12-01', ['a', 'b'], ['c', 'd'], 6, 3)];
  const { porJugador } = calcularNiveles({ jugadores, partidos });
  assert.ok(porJugador.a.nivel > 3);
  assert.ok(porJugador.c.nivel < 3);
  assert.ok(Math.abs(porJugador.a.deltaUltimo) <= 0.45 + 1e-9);
  assert.equal(porJugador.a.partidos, 1);
  assert.equal(porJugador.a.fiabilidad, 1 / 15);
});

test('con 15 partidos la fiabilidad llega al máximo y el nivel se mueve menos', () => {
  const jugadores = ['a', 'b', 'c', 'd'].map((id) => jugador(id, 3));
  const partidos = [];
  for (let i = 0; i < 15; i++) {
    partidos.push(partido('p' + i, '2026-11-' + String(i + 1).padStart(2, '0'), ['a', 'b'], ['c', 'd'], 6, 3));
  }
  const { porJugador } = calcularNiveles({ jugadores, partidos });
  assert.equal(porJugador.a.fiabilidad, 1);
  const ultimo = porJugador.a.historial.at(-1);
  const primero = porJugador.a.historial[0];
  assert.ok(Math.abs(ultimo.delta) < Math.abs(primero.delta));
  assert.ok(Math.abs(ultimo.delta) <= 0.12);
});

test('ganar a mejores sube más que ganar a peores', () => {
  const base = [jugador('a', 3), jugador('b', 3), jugador('c', 3), jugador('d', 3)];
  const facil = calcularNiveles({
    jugadores: [...base, jugador('e', 2), jugador('f', 2)],
    partidos: [partido('p1', '2026-12-01', ['a', 'b'], ['e', 'f'], 6, 3)],
  });
  const dificil = calcularNiveles({
    jugadores: [...base, jugador('e', 4.5), jugador('f', 4.5)],
    partidos: [partido('p1', '2026-12-01', ['a', 'b'], ['e', 'f'], 6, 3)],
  });
  assert.ok(dificil.porJugador.a.historial[0].delta > facil.porJugador.a.historial[0].delta);
});

test('un partido sin resultado no cuenta', () => {
  const jugadores = [jugador('a', 3), jugador('b', 3), jugador('c', 3), jugador('d', 3)];
  const { porJugador } = calcularNiveles({
    jugadores,
    partidos: [{ id: 'p1', fecha: '2026-12-01', parejaA: ['a', 'b'], parejaB: ['c', 'd'], resultado: {} }],
  });
  assert.equal(porJugador.a.nivel, 3);
  assert.equal(porJugador.a.partidos, 0);
});

test('un partido con un jugador repetido no cuenta', () => {
  const jugadores = [jugador('a', 3), jugador('b', 3), jugador('c', 3)];
  const { porJugador } = calcularNiveles({
    jugadores,
    partidos: [partido('p1', '2026-12-01', ['a', 'b'], ['a', 'c'], 6, 0)],
  });
  assert.equal(porJugador.a.partidos, 0);
});

test('el corte ignora los partidos anteriores solo para esa persona', () => {
  const jugadores = [jugador('a', 3), jugador('b', 3), jugador('c', 3), jugador('d', 3, { corte: '2026-12-10' })];
  const partidos = [
    partido('p1', '2026-12-01', ['a', 'b'], ['c', 'd'], 6, 0),
    partido('p2', '2026-12-11', ['a', 'b'], ['c', 'd'], 6, 0),
  ];
  const { porJugador } = calcularNiveles({ jugadores, partidos });
  assert.equal(porJugador.d.partidos, 1);
  assert.equal(porJugador.a.partidos, 2);
  assert.ok(porJugador.a.nivel > 3);
});

test('el recálculo no depende del orden en que lleguen los partidos', () => {
  const jugadores = [jugador('a', 3.2), jugador('b', 2.8), jugador('c', 3.5), jugador('d', 3.1)];
  const partidos = [
    partido('p1', '2026-12-01', ['a', 'b'], ['c', 'd'], 7, 5),
    partido('p2', '2026-12-08', ['a', 'c'], ['b', 'd'], 6, 2),
    partido('p3', '2026-12-09', ['a', 'd'], ['b', 'c'], 4, 6),
  ];
  const uno = calcularNiveles({ jugadores, partidos });
  const otro = calcularNiveles({ jugadores, partidos: [partidos[2], partidos[0], partidos[1]] });
  for (const id of ['a', 'b', 'c', 'd']) {
    assert.equal(uno.porJugador[id].nivel, otro.porJugador[id].nivel);
  }
});

test('cambiar un jugador de un partido ya guardado cambia los niveles', () => {
  const jugadores = [jugador('a', 3), jugador('b', 3), jugador('c', 3), jugador('d', 5)];
  const partidos = [partido('p1', '2026-12-01', ['a', 'b'], ['c', 'd'], 6, 2)];
  const antes = calcularNiveles({ jugadores, partidos }).porJugador.a.nivel;
  const cambiado = calcularNiveles({
    jugadores,
    partidos: [partido('p1', '2026-12-01', ['a', 'd'], ['b', 'c'], 6, 2)],
  }).porJugador.a.nivel;
  assert.notEqual(antes, cambiado);
});

test('el nivel no se sale nunca de la escala', () => {
  const jugadores = [jugador('a', 6.95), jugador('b', 6.95), jugador('c', 0.05), jugador('d', 0.05)];
  const partidos = [partido('p1', '2026-12-01', ['a', 'b'], ['c', 'd'], 6, 0)];
  const { porJugador } = calcularNiveles({ jugadores, partidos });
  assert.ok(porJugador.a.nivel <= 7);
  assert.ok(porJugador.c.nivel >= 0);
});
