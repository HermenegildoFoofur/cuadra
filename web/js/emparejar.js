/* Cuadrar los partidos de un día.
 *
 * Entra quién juega hoy y con qué nivel; sale el reparto en pistas y, en cada pista,
 * los dos partidos: el corto (media hora) y el largo (una hora), con parejas distintas
 * en cada uno. Los dos son lo más igualados posible; el largo es el más afinado.
 *
 * Cómo se busca:
 *  1. Se ordenan los jugadores por nivel y se reparten en serpentina, para que todas las
 *     pistas tengan una media parecida (si no, siempre hay una pista «de los buenos»).
 *  2. Para cada grupo de cuatro se prueban los tres emparejamientos posibles, cada uno
 *     con su segundo partido (parejas distintas), y se queda el que deja los dos más
 *     igualados: diferencia de medias al cuadrado, pesando algo menos el corto.
 *  3. Se mejoran cambiando jugadores entre pistas mientras el conjunto mejore, y se
 *     repite con varios repartos de partida: el azar es reproducible (semilla), así que
 *     la misma lista y la misma semilla dan siempre la misma propuesta; «otra propuesta»
 *     solo cambia la semilla.
 */
const REPARTOS = [
  [[0, 1], [2, 3]],
  [[0, 2], [1, 3]],
  [[0, 3], [1, 2]],
];

const PESO_CORTA = 0.85;
const PESO_MEDIA = 4;
const PESO_RANGO = 1.5;

const nivelDe = (j) => (Number.isFinite(Number(j && j.nivel)) ? Number(j.nivel) : 3);

function mulberry32(semilla) {
  let a = (Number(semilla) || 1) >>> 0;
  return function azar() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mediaDe = (grupo) => grupo.reduce((s, j) => s + nivelDe(j), 0) / (grupo.length || 1);

function diferencia(grupo, reparto) {
  const [a, b] = reparto;
  const ma = (nivelDe(grupo[a[0]]) + nivelDe(grupo[a[1]])) / 2;
  const mb = (nivelDe(grupo[b[0]]) + nivelDe(grupo[b[1]])) / 2;
  return Math.abs(ma - mb);
}

/** Los dos partidos de un grupo de cuatro: el más igualado y el segundo. */
export function mejorReparto(grupo) {
  let mejor = null;
  for (let i = 0; i < REPARTOS.length; i++) {
    const difLarga = diferencia(grupo, REPARTOS[i]);
    let corta = null;
    for (let k = 0; k < REPARTOS.length; k++) {
      if (k === i) continue;
      const d = diferencia(grupo, REPARTOS[k]);
      if (!corta || d < corta.dif) corta = { reparto: REPARTOS[k], dif: d };
    }
    const coste = difLarga ** 2 + PESO_CORTA * corta.dif ** 2;
    if (!mejor || coste < mejor.coste) {
      mejor = { coste, uno: { reparto: REPARTOS[i], dif: difLarga }, otro: corta };
    }
  }
  /* El largo es el más afinado de los dos; el corto, el otro. */
  const larga = mejor.uno.dif <= mejor.otro.dif ? mejor.uno : mejor.otro;
  const corta = larga === mejor.uno ? mejor.otro : mejor.uno;
  const armar = (x) => ({
    parejaA: [grupo[x.reparto[0][0]], grupo[x.reparto[0][1]]],
    parejaB: [grupo[x.reparto[1][0]], grupo[x.reparto[1][1]]],
    dif: x.dif,
  });
  return { larga: armar(larga), corta: armar(corta) };
}

function costeGrupo(grupo) {
  const { larga, corta } = mejorReparto(grupo);
  return larga.dif ** 2 + PESO_CORTA * corta.dif ** 2;
}

function costeTotal(grupos) {
  const medias = grupos.map(mediaDe);
  const global = medias.reduce((s, m) => s + m, 0) / (medias.length || 1);
  let total = 0;
  for (let i = 0; i < grupos.length; i++) {
    total += costeGrupo(grupos[i]);
    total += PESO_MEDIA * (medias[i] - global) ** 2;
  }
  total += PESO_RANGO * (Math.max(...medias) - Math.min(...medias)) ** 2;
  return total;
}

/** Reparte la lista ya ordenada por nivel en pistas de cuatro, en serpentina. */
function enSerpentina(ordenados, pistas) {
  const grupos = Array.from({ length: pistas }, () => []);
  const secuencia = [];
  for (let i = 0; i < pistas; i++) secuencia.push(i);
  for (let i = pistas - 1; i >= 0; i--) secuencia.push(i);
  ordenados.forEach((j, i) => grupos[secuencia[i % secuencia.length]].push(j));
  return grupos;
}

function rangoDe(valores, cambios = null) {
  let max = -Infinity;
  let min = Infinity;
  for (let i = 0; i < valores.length; i++) {
    const v = cambios && i in cambios ? cambios[i] : valores[i];
    if (v > max) max = v;
    if (v < min) min = v;
  }
  return max - min;
}

/* Mejora el reparto cambiando jugadores entre pistas. Cada intercambio se valora sin
 * recalcular todo (solo las dos pistas tocadas y la dispersión de medias): con 24
 * jugadores hay miles de pruebas y así la propuesta sale al instante en el móvil. */
function afinar(grupos) {
  const costes = grupos.map(costeGrupo);
  const medias = grupos.map(mediaDe);
  const global = medias.reduce((s, m) => s + m, 0) / grupos.length;
  let rango = rangoDe(medias);
  let antes = costes.reduce((s, c) => s + c, 0)
    + PESO_MEDIA * medias.reduce((s, m) => s + (m - global) ** 2, 0)
    + PESO_RANGO * rango ** 2;

  for (let vuelta = 0; vuelta < 10; vuelta++) {
    let mejorado = false;
    for (let i = 0; i < grupos.length; i++) {
      for (let k = i + 1; k < grupos.length; k++) {
        for (let a = 0; a < grupos[i].length; a++) {
          for (let b = 0; b < grupos[k].length; b++) {
            const gi = grupos[i].slice();
            const gk = grupos[k].slice();
            [gi[a], gk[b]] = [gk[b], gi[a]];
            const ci = costeGrupo(gi);
            const ck = costeGrupo(gk);
            const mi = mediaDe(gi);
            const mk = mediaDe(gk);
            /* Las dos pistas tienen cuatro jugadores, así que la media global no cambia. */
            const rangoNuevo = rangoDe(medias, { [i]: mi, [k]: mk });
            const intento = antes
              - costes[i] - costes[k] + ci + ck
              + PESO_MEDIA * ((mi - global) ** 2 + (mk - global) ** 2
                - (medias[i] - global) ** 2 - (medias[k] - global) ** 2)
              + PESO_RANGO * (rangoNuevo ** 2 - rango ** 2);
            if (intento < antes - 1e-9) {
              grupos[i] = gi;
              grupos[k] = gk;
              costes[i] = ci;
              costes[k] = ck;
              medias[i] = mi;
              medias[k] = mk;
              rango = rangoNuevo;
              antes = intento;
              mejorado = true;
            }
          }
        }
      }
    }
    if (!mejorado) break;
  }
  return grupos;
}

/**
 * @param {Array<{id,nombre,nivel,partidos?}>} jugadores
 * @param {{semilla?:number, descansan?:string[], pistas?:number}} opciones
 */
export function emparejar(jugadores = [], opciones = {}) {
  const avisos = [];
  const lista = jugadores
    .filter((j) => j && j.id)
    .map((j) => ({ ...j, nivel: nivelDe(j) }));

  if (new Set(lista.map((j) => j.id)).size !== lista.length) {
    avisos.push('Hay jugadores repetidos en la lista; se usa la primera aparición.');
  }
  const unicos = [];
  const vistos = new Set();
  for (const j of lista) {
    if (vistos.has(j.id)) continue;
    vistos.add(j.id);
    unicos.push(j);
  }

  const forzados = new Set(opciones.descansan || []);
  let juegan = unicos.filter((j) => !forzados.has(j.id));
  let descansan = unicos.filter((j) => forzados.has(j.id));

  let pistas = Number(opciones.pistas) > 0 ? Math.floor(Number(opciones.pistas)) : 0;
  if (pistas) {
    const cupo = pistas * 4;
    if (juegan.length > cupo) {
      /* Se quedan fuera quienes menos partidos llevan; a igualdad, el nivel más bajo. */
      const sobran = [...juegan]
        .sort((a, b) => (Number(a.partidos) || 0) - (Number(b.partidos) || 0) || a.nivel - b.nivel)
        .slice(0, juegan.length - cupo);
      const fuera = new Set(sobran.map((j) => j.id));
      juegan = juegan.filter((j) => !fuera.has(j.id));
      descansan = [...descansan, ...sobran];
    } else if (juegan.length < cupo) {
      avisos.push(`Con ${pistas} pista${pistas === 1 ? '' : 's'} hacen falta ${cupo} jugadores y hay ${juegan.length}; se usan ${Math.floor(juegan.length / 4)}.`);
    }
  } else {
    pistas = Math.floor(juegan.length / 4);
  }

  if (juegan.length < 4 || pistas < 1) {
    return { pistas: [], descansan, avisos: [...avisos, 'Hacen falta al menos cuatro jugadores.'], calidad: null };
  }

  const resto = juegan.length % 4;
  if (resto) {
    const sobran = [...juegan]
      .sort((a, b) => (Number(a.partidos) || 0) - (Number(b.partidos) || 0) || a.nivel - b.nivel)
      .slice(0, resto);
    const fuera = new Set(sobran.map((j) => j.id));
    juegan = juegan.filter((j) => !fuera.has(j.id));
    descansan = [...descansan, ...sobran];
    avisos.push(`Descansan ${resto}: ${sobran.map((j) => j.nombre || j.id).join(', ')} (son los que menos partidos llevan).`);
  }

  pistas = juegan.length / 4;
  const ordenados = [...juegan].sort((a, b) => a.nivel - b.nivel || String(a.nombre).localeCompare(String(b.nombre)));
  const azar = mulberry32(opciones.semilla || 1);
  const intentos = pistas <= 4 ? 40 : (pistas <= 8 ? 24 : 14);

  let mejor = null;
  for (let t = 0; t < intentos; t++) {
    const orden = [...ordenados];
    /* Pequeñas sacudidas: cambia parejas de vecinos de nivel, no el conjunto. */
    const sacudidas = t === 0 ? 0 : Math.max(2, Math.round(orden.length / 4));
    for (let s = 0; s < sacudidas; s++) {
      const i = Math.floor(azar() * orden.length);
      const k = Math.min(orden.length - 1, Math.max(0, i + (azar() < 0.5 ? -1 : 1)));
      [orden[i], orden[k]] = [orden[k], orden[i]];
    }
    const grupos = afinar(enSerpentina(orden, pistas));
    const coste = costeTotal(grupos);
    if (!mejor || coste < mejor.coste - 1e-9) mejor = { grupos, coste };
  }

  const conReparto = mejor.grupos
    .map((grupo) => ({ grupo, reparto: mejorReparto(grupo), media: mediaDe(grupo) }))
    .sort((a, b) => b.media - a.media)
    .map((x, i) => ({
      numero: i + 1,
      media: x.media,
      jugadores: x.grupo,
      larga: { ...x.reparto.larga, dif: x.reparto.larga.dif },
      corta: { ...x.reparto.corta, dif: x.reparto.corta.dif },
    }));

  const mediaLarga = conReparto.reduce((s, p) => s + p.larga.dif, 0) / conReparto.length;
  const mediaCorta = conReparto.reduce((s, p) => s + p.corta.dif, 0) / conReparto.length;
  const peor = Math.max(...conReparto.map((p) => Math.max(p.larga.dif, p.corta.dif)));

  if (peor > 0.5) {
    avisos.push('Algún partido queda desnivelado: los niveles de hoy no dan para más sin repetir gente.');
  }

  return {
    pistas: conReparto,
    descansan,
    avisos,
    calidad: {
      difLarga: mediaLarga,
      difCorta: mediaCorta,
      peor,
      coste: mejor.coste,
    },
  };
}

/** Las dos tandas del día a partir de la propuesta: primero media hora, luego la hora. */
export function rondasDe(propuesta) {
  if (!propuesta || !propuesta.pistas || !propuesta.pistas.length) return [];
  const corta = propuesta.pistas.map((p) => ({
    pista: p.numero, parejaA: p.corta.parejaA, parejaB: p.corta.parejaB, dif: p.corta.dif, media: p.media,
  }));
  const larga = propuesta.pistas.map((p) => ({
    pista: p.numero, parejaA: p.larga.parejaA, parejaB: p.larga.parejaB, dif: p.larga.dif, media: p.media,
  }));
  return [
    { clave: 'corta', titulo: 'Primera media hora', detalle: 'El partido corto: la segunda formación más igualada', partidos: corta },
    { clave: 'larga', titulo: 'La hora', detalle: 'El partido largo: la formación más afinada al nivel', partidos: larga },
  ];
}
