import test from 'node:test';
import assert from 'node:assert/strict';
import { emparejar, rondasDe, mejorReparto } from '../web/js/emparejar.js';

const plantel = (niveles) => niveles.map((nivel, i) => ({ id: 'j' + i, nombre: 'Jugador ' + i, nivel }));

const NIVELES_24 = [4.6, 4.4, 4.2, 4.0, 3.9, 3.8, 3.7, 3.6, 3.5, 3.4, 3.3, 3.25,
  3.2, 3.1, 3.0, 2.9, 2.8, 2.7, 2.6, 2.5, 2.4, 2.2, 2.0, 1.8];

test('24 jugadores: 6 pistas, cada uno una vez por ronda', () => {
  const propuesta = emparejar(plantel(NIVELES_24), { semilla: 7 });
  assert.equal(propuesta.pistas.length, 6);
  const ids = propuesta.pistas.flatMap((p) => p.jugadores.map((j) => j.id));
  assert.equal(ids.length, 24);
  assert.equal(new Set(ids).size, 24);
  for (const ronda of rondasDe(propuesta)) {
    const enRonda = ronda.partidos.flatMap((p) => [...p.parejaA, ...p.parejaB].map((j) => j.id));
    assert.equal(enRonda.length, 24);
    assert.equal(new Set(enRonda).size, 24);
  }
});

test('nadie repite pareja entre el partido corto y el largo', () => {
  const propuesta = emparejar(plantel(NIVELES_24), { semilla: 3 });
  const companero = (partido, id) => {
    for (const equipo of [partido.parejaA, partido.parejaB]) {
      if (equipo.some((j) => j.id === id)) return equipo.filter((j) => j.id !== id)[0].id;
    }
    return null;
  };
  for (const pista of propuesta.pistas) {
    for (const j of pista.jugadores) {
      const enLarga = companero(pista.larga, j.id);
      const enCorta = companero(pista.corta, j.id);
      assert.ok(enLarga && enCorta, 'falta ' + j.id + ' en una de las dos formaciones');
      assert.notEqual(enLarga, enCorta, 'repite pareja ' + j.id);
    }
  }
});

test('el partido largo es el más igualado de los dos', () => {
  const propuesta = emparejar(plantel(NIVELES_24), { semilla: 11 });
  for (const pista of propuesta.pistas) {
    assert.ok(pista.larga.dif <= pista.corta.dif + 1e-9);
  }
});

test('los partidos quedan igualados y las pistas tienen medias parecidas', () => {
  const propuesta = emparejar(plantel(NIVELES_24), { semilla: 5 });
  assert.ok(propuesta.calidad.difLarga < 0.3, 'media del largo ' + propuesta.calidad.difLarga);
  assert.ok(propuesta.calidad.difCorta < 0.45, 'media del corto ' + propuesta.calidad.difCorta);
  const medias = propuesta.pistas.map((p) => p.media);
  assert.ok(Math.max(...medias) - Math.min(...medias) < 0.7);
});

test('mejorReparto elige las dos formaciones buenas de un grupo', () => {
  const grupo = [4.5, 3.5, 3.4, 2.4].map((nivel, i) => ({ id: 'x' + i, nombre: 'X' + i, nivel }));
  const { larga, corta } = mejorReparto(grupo);
  assert.ok(larga.dif <= corta.dif);
  const idsLarga = [...larga.parejaA, ...larga.parejaB].map((j) => j.id).sort();
  assert.deepEqual(idsLarga, ['x0', 'x1', 'x2', 'x3']);
});

test('la misma semilla da la misma propuesta y otra semilla cambia algo', () => {
  const uno = emparejar(plantel(NIVELES_24), { semilla: 42 });
  const dos = emparejar(plantel(NIVELES_24), { semilla: 42 });
  assert.deepEqual(uno.pistas.map((p) => p.jugadores.map((j) => j.id)), dos.pistas.map((p) => p.jugadores.map((j) => j.id)));

  const firma = (p) => p.pistas.map((x) => x.jugadores.map((j) => j.id).sort().join('-')).join('|');
  const otras = [43, 44, 45, 46].map((s) => firma(emparejar(plantel(NIVELES_24), { semilla: s })));
  assert.ok(new Set([firma(uno), ...otras]).size > 1);
});

test('con 10 jugadores descansan los dos que menos partidos llevan', () => {
  const gente = plantel([3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9]);
  gente[0].partidos = 9;
  gente[1].partidos = 8;
  const propuesta = emparejar(gente, { semilla: 1 });
  assert.equal(propuesta.pistas.length, 2);
  const ids = propuesta.descansan.map((j) => j.id).sort();
  assert.deepEqual(ids, ['j2', 'j3']);
  assert.ok(propuesta.avisos.length >= 1);
});

test('se puede forzar quién descansa', () => {
  const gente = plantel([3, 3.1, 3.2, 3.3, 3.4, 3.5]);
  const propuesta = emparejar(gente, { semilla: 1, descansan: ['j0', 'j5'] });
  assert.deepEqual(propuesta.descansan.map((j) => j.id).sort(), ['j0', 'j5']);
  assert.equal(propuesta.pistas.length, 1);
});

test('con menos de cuatro jugadores no hay propuesta, pero se dice', () => {
  const propuesta = emparejar(plantel([3, 4, 5]), { semilla: 1 });
  assert.equal(propuesta.pistas.length, 0);
  assert.equal(propuesta.calidad, null);
  assert.ok(propuesta.avisos.some((a) => a.includes('cuatro')));
});

test('un jugador sin nivel no rompe nada', () => {
  const gente = plantel([3, 3.5, 4, 4.5]);
  delete gente[2].nivel;
  const propuesta = emparejar(gente, { semilla: 2 });
  assert.equal(propuesta.pistas.length, 1);
  assert.equal(propuesta.pistas[0].jugadores.length, 4);
});
