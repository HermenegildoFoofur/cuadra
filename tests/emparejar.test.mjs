import test from 'node:test';
import assert from 'node:assert/strict';
import { emparejar, rondasDe, mejorReparto } from '../web/js/emparejar.js';

const plantel = (niveles) => niveles.map((nivel, i) => ({ id: 'j' + i, nombre: 'Jugador ' + i, nivel }));

const NIVELES_24 = [4.6, 4.4, 4.2, 4.0, 3.9, 3.8, 3.7, 3.6, 3.5, 3.4, 3.3, 3.25,
  3.2, 3.1, 3.0, 2.9, 2.8, 2.7, 2.6, 2.5, 2.4, 2.2, 2.0, 1.8];

const companero = (partido, id) => {
  for (const equipo of [partido.parejaA, partido.parejaB]) {
    if (equipo.some((j) => j.id === id)) return equipo.filter((j) => j.id !== id)[0].id;
  }
  return null;
};

const nivelesDe = (equipo) => equipo.map((j) => j.nivel).sort((a, b) => a - b);
const mediaDe = (equipo) => equipo.reduce((s, j) => s + j.nivel, 0) / equipo.length;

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

test('cada pista junta niveles parecidos y las pistas van de más a menos', () => {
  const propuesta = emparejar(plantel(NIVELES_24), { semilla: 5 });
  for (const pista of propuesta.pistas) {
    assert.ok(pista.rango <= 0.6, `la pista ${pista.numero} abarca ${pista.rango}`);
  }
  /* Sin mezclar: la más floja de una pista no es peor que la más buena de la siguiente. */
  const ordenadas = propuesta.pistas;
  for (let i = 0; i < ordenadas.length - 1; i++) {
    const peorDeArriba = Math.min(...ordenadas[i].jugadores.map((j) => j.nivel));
    const mejorDeAbajo = Math.max(...ordenadas[i + 1].jugadores.map((j) => j.nivel));
    assert.ok(peorDeArriba >= mejorDeAbajo - 0.1,
      `la pista ${i + 1} y la ${i + 2} se mezclan: ${peorDeArriba} < ${mejorDeAbajo}`);
  }
  /* Y las medias de las pistas se separan: hay partido de los buenos y de los no tan buenos. */
  const medias = propuesta.pistas.map((p) => p.media);
  assert.ok(medias[0] - medias[medias.length - 1] > 1.5);
});

test('nadie repite pareja entre el partido corto y el largo', () => {
  const propuesta = emparejar(plantel(NIVELES_24), { semilla: 3 });
  for (const pista of propuesta.pistas) {
    for (const j of pista.jugadores) {
      assert.notEqual(companero(pista.larga, j.id), companero(pista.corta, j.id), 'repite pareja ' + j.id);
    }
  }
});

test('el partido largo es el más igualado de los dos', () => {
  const propuesta = emparejar(plantel(NIVELES_24), { semilla: 11 });
  for (const pista of propuesta.pistas) {
    assert.ok(pista.larga.dif <= pista.corta.dif + 1e-9);
  }
});

test('las dos parejas de cada partido tienen la misma media, si se puede', () => {
  const propuesta = emparejar(plantel(NIVELES_24), { semilla: 9 });
  for (const pista of propuesta.pistas) {
    for (const partido of [pista.larga, pista.corta]) {
      const a = Math.abs(mediaDe(partido.parejaA) - mediaDe(partido.parejaB));
      assert.ok(Math.abs(a - partido.dif) < 1e-9, 'la diferencia no cuadra con las parejas');
    }
    /* El largo es el mejor reparto posible de esos cuatro: no hay otro más igualado. */
    const difs = [];
    for (const reparto of [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]]) {
      const [a, b] = reparto;
      difs.push(Math.abs(
        (pista.jugadores[a[0]].nivel + pista.jugadores[a[1]].nivel) / 2
        - (pista.jugadores[b[0]].nivel + pista.jugadores[b[1]].nivel) / 2,
      ));
    }
    assert.ok(Math.abs(pista.larga.dif - Math.min(...difs)) < 1e-9);
  }
  assert.ok(propuesta.calidad.difLarga < 0.25);
});

test('1 1 2 2 y 3 3 4 4: cada grupo juega entre sí, emparejado 1+2 y 3+4', () => {
  const propuesta = emparejar(plantel([1, 1, 2, 2, 3, 3, 4, 4]), { semilla: 4 });
  assert.equal(propuesta.pistas.length, 2);
  const niveles = propuesta.pistas.map((p) => nivelesDe(p.jugadores));
  assert.deepEqual(niveles[0], [3, 3, 4, 4]);   // la de los buenos va primera
  assert.deepEqual(niveles[1], [1, 1, 2, 2]);
  for (const pista of propuesta.pistas) {
    /* Nada de 1+1 contra 2+2 (medias 1 y 2): el flojo con el bueno, 1+2 contra 1+2. */
    const lv = nivelesDe(pista.jugadores);
    const pareja = [lv[0], lv[3]];
    assert.deepEqual(nivelesDe(pista.larga.parejaA), pareja);
    assert.deepEqual(nivelesDe(pista.larga.parejaB), pareja);
    assert.equal(pista.larga.dif, 0);
    /* Y el segundo partido, con las otras parejas, también sale igualado. */
    assert.equal(pista.corta.dif, 0);
  }
});

test('1 2 2 3: se empareja 3+1 contra 2+2, no 2+1 contra 2+3', () => {
  const jugadores = [{ id: 'uno', nombre: 'Uno', nivel: 1 }, { id: 'dosA', nombre: 'Dos A', nivel: 2 },
    { id: 'dosB', nombre: 'Dos B', nivel: 2 }, { id: 'tres', nombre: 'Tres', nivel: 3 }];
  const propuesta = emparejar(jugadores, { semilla: 1 });
  const larga = propuesta.pistas[0].larga;
  const equipoA = larga.parejaA.map((j) => j.id).sort();
  const equipoB = larga.parejaB.map((j) => j.id).sort();
  assert.deepEqual([equipoA, equipoB].map((e) => e.join('+')).sort(), ['dosA+dosB', 'tres+uno']);
  assert.equal(larga.dif, 0);
});

test('si los niveles no dan, se dice qué pista abarca demasiado', () => {
  const gente = [
    { id: 'a', nombre: 'A', nivel: 6 }, { id: 'b', nombre: 'B', nivel: 6 },
    { id: 'c', nombre: 'C', nivel: 6 }, { id: 'd', nombre: 'D', nivel: 2 },
  ];
  const propuesta = emparejar(gente, { semilla: 1 });
  assert.equal(propuesta.pistas.length, 1);
  assert.ok(propuesta.avisos.some((a) => a.includes('abarca')), propuesta.avisos.join(' | '));
  assert.ok(propuesta.calidad.peorRango > 0.6);
});

test('mejorReparto elige las dos formaciones buenas de un grupo', () => {
  const grupo = [4.5, 3.5, 3.4, 2.4].map((nivel, i) => ({ id: 'x' + i, nombre: 'X' + i, nivel }));
  const { larga, corta } = mejorReparto(grupo);
  assert.ok(larga.dif <= corta.dif);
  assert.equal(larga.dif, 0);
  const idsLarga = [...larga.parejaA, ...larga.parejaB].map((j) => j.id).sort();
  assert.deepEqual(idsLarga, ['x0', 'x1', 'x2', 'x3']);
});

test('la misma semilla da la misma propuesta y otra semilla cambia el reparto', () => {
  const uno = emparejar(plantel(NIVELES_24), { semilla: 42 });
  const dos = emparejar(plantel(NIVELES_24), { semilla: 42 });
  assert.deepEqual(uno.pistas.map((p) => p.jugadores.map((j) => j.id)), dos.pistas.map((p) => p.jugadores.map((j) => j.id)));

  /* Con todos los niveles iguales los grupos son los mismos, pero las parejas cambian. */
  const fichas = plantel(Array(8).fill(3));
  const firma = (p) => p.pistas.map((x) => [...x.larga.parejaA, ...x.larga.parejaB].map((j) => j.id).join('-')).join('|');
  const variantes = new Set([1, 2, 3, 4, 5].map((s) => firma(emparejar(fichas, { semilla: s }))));
  assert.ok(variantes.size > 1, 'con niveles iguales, otra semilla tiene que cambiar las parejas');
});

test('con 10 jugadores descansan los dos que menos partidos llevan', () => {
  const gente = plantel([3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9]);
  gente[0].partidos = 9;
  gente[1].partidos = 8;
  const propuesta = emparejar(gente, { semilla: 1 });
  assert.equal(propuesta.pistas.length, 2);
  assert.deepEqual(propuesta.descansan.map((j) => j.id).sort(), ['j2', 'j3']);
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
