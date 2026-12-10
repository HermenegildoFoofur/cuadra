/* Niveles de pádel: escala 0–7 al estilo de Playtomic, y el cálculo que los mueve.
 *
 * Cómo se replica (y en qué se aproxima):
 *  - Escala 0–7 con dos decimales y siete etapas de desarrollo.
 *  - El nivel de cada persona NO se guarda como número suelto: se recalcula desde su
 *    historial de partidos. Así se puede corregir un resultado, cambiar un jugador de
 *    un partido o borrar uno mal metido, y todos los niveles quedan coherentes.
 *  - Cada partido se valora con la diferencia entre las medias de las dos parejas
 *    (Elo). Ganar a gente mejor sube más y perder con gente peor baja más.
 *  - Cuánto se mueve depende de su «fiabilidad»: quien lleva pocos partidos se mueve
 *    mucho (hasta 0,45 por partido) y a partir de ~15 partidos se asienta (0,10).
 *  - El marcador pesa: un 6-0 mueve más que un 6-4.
 *  - Los partidos sin resultado no cuentan (son propuestas o quedaron pendientes).
 */
export const NIVEL_MIN = 0;
export const NIVEL_MAX = 7;

export const ETAPAS = [
  { nombre: 'Principiante', desde: 0, hasta: 1, pista: 'Empieza: poco bagaje, todavía sin paredes.' },
  { nombre: 'Aprendiz', desde: 1, hasta: 2, pista: 'Ya juega; le cuesta la pared y no distingue ataque de defensa.' },
  { nombre: 'En desarrollo', desde: 2, hasta: 3, pista: 'Se coloca, comete errores no forzados, empieza a usar el cristal.' },
  { nombre: 'Coordinado', desde: 3, hasta: 4, pista: 'Se mueve bien, usa las paredes y sube a la red.' },
  { nombre: 'Sólido', desde: 4, hasta: 5, pista: 'Fundamentos buenos, distingue ataque y defensa, falla poco.' },
  { nombre: 'Avanzado', desde: 5, hasta: 6, pista: 'Alterna ataque y defensa, lee el partido y se adapta.' },
  { nombre: 'Competición', desde: 6, hasta: 7, pista: 'Compite en torneos federados.' },
];

export const AJUSTES_POR_DEFECTO = {
  /* D: cuánta diferencia de nivel hace falta para que un partido esté decidido.
   * Con D = 1,5, medio punto de nivel por pareja da ~68 % de victorias al mejor. */
  D: 1.5,
  kMax: 0.45,        // movimiento máximo por partido (jugador nuevo)
  kMin: 0.1,         // movimiento mínimo (jugador consolidado)
  consolidar: 15,    // partidos para llegar al mínimo
  margen: true,      // el marcador pesa en cuánto se mueve el nivel
};

export function limitarNivel(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return NIVEL_MIN;
  return Math.min(NIVEL_MAX, Math.max(NIVEL_MIN, x));
}

export function etapaDe(nivel) {
  const n = limitarNivel(nivel);
  return ETAPAS.find((e) => n >= e.desde && n < e.hasta) || ETAPAS[ETAPAS.length - 1];
}

/** 3,42 — coma decimal, que es como se lee aquí. */
export function textoNivel(nivel) {
  return limitarNivel(nivel).toFixed(2).replace('.', ',');
}

/** +0,12 / -0,08 (sin signo si es cero). */
export function textoDelta(delta) {
  const d = Number(delta) || 0;
  const signo = d > 0.0001 ? '+' : (d < -0.0001 ? '-' : '');
  return signo + Math.abs(d).toFixed(2).replace('.', ',');
}

/**
 * Cuánto pesa el marcador: de 0,8 (partido ajustado) a 1,2 (paliza).
 *
 * Se mira **la cuota de juegos del ganador sobre el total del partido**, contando todos los
 * sets: un 6-0 6-0 6-0 (18-0) mueve el nivel al máximo, y un 6-4 2-6 6-0 (14-10 a favor, con
 * un set perdido) se queda cerca de lo normal. Da igual cuántos sets se jueguen: se suman.
 * Si el documento es de los antiguos y solo tiene `juegosA`/`juegosB`, se usan esos.
 */
export function factorMargen(resultado) {
  let a;
  let b;
  const sets = Array.isArray(resultado && resultado.sets) ? resultado.sets : null;
  if (sets && sets.length) {
    a = sets.reduce((s, x) => s + (Number(x && x[0]) || 0), 0);
    b = sets.reduce((s, x) => s + (Number(x && x[1]) || 0), 0);
  } else {
    a = Number(resultado && resultado.juegosA);
    b = Number(resultado && resultado.juegosB);
  }
  const total = a + b;
  if (!Number.isFinite(a) || !Number.isFinite(b) || total <= 0 || a === b) return 1;
  const cuota = Math.max(a, b) / total;      // 0,5 .. 1
  return 0.8 + 0.4 * Math.min(1, Math.max(0, (cuota - 0.5) / 0.5));
}

export function fiabilidadDe(partidos, consolidar = AJUSTES_POR_DEFECTO.consolidar) {
  const n = Math.max(0, Number(partidos) || 0);
  return Math.min(1, n / Math.max(1, consolidar));
}

function media(pareja, mapa) {
  const a = mapa.get(pareja[0]);
  const b = mapa.get(pareja[1]);
  return ((a ? a.nivel : 3) + (b ? b.nivel : 3)) / 2;
}

/** ¿Está el partido en condiciones de contar? Cuatro jugadores distintos y un ganador. */
export function partidoValido(partido, idsConocidos) {
  const a = (partido && partido.parejaA) || [];
  const b = (partido && partido.parejaB) || [];
  if (a.length !== 2 || b.length !== 2) return false;
  const todos = [...a, ...b];
  if (new Set(todos).size !== 4) return false;
  if (idsConocidos && !todos.every((id) => idsConocidos.has(id))) return false;
  const r = partido.resultado || {};
  return r.ganador === 'A' || r.ganador === 'B';
}

const fechaDe = (p) => String((p && (p.fecha || p.creado)) || '').slice(0, 10);

/**
 * Recalcula la tabla de niveles desde cero.
 *
 * jugadores: [{id, nombre, nivelInicial, corte?}]  — `nivelInicial` es el punto de partida
 *            y `corte` (YYYY-MM-DD) ignora los partidos anteriores a esa fecha para esa
 *            persona: es lo que se usa al corregir un nivel a mano sin reescribir el pasado.
 * partidos:  [{id, fecha, hora, parejaA, parejaB, resultado:{juegosA, juegosB, ganador}, creado}]
 */
export function calcularNiveles({ jugadores = [], partidos = [], ajustes = {} } = {}) {
  const cfg = { ...AJUSTES_POR_DEFECTO, ...(ajustes || {}) };
  const D = Number(cfg.D) > 0 ? Number(cfg.D) : AJUSTES_POR_DEFECTO.D;
  const kMax = Number(cfg.kMax) >= 0 ? Number(cfg.kMax) : AJUSTES_POR_DEFECTO.kMax;
  const kMin = Number(cfg.kMin) >= 0 ? Number(cfg.kMin) : AJUSTES_POR_DEFECTO.kMin;

  const tabla = new Map();
  for (const j of jugadores) {
    if (!j || !j.id) continue;
    tabla.set(j.id, {
      id: j.id,
      nombre: j.nombre || j.id,
      nivel: limitarNivel(j.nivelInicial ?? 3),
      corte: String(j.corte || '').slice(0, 10),
      partidos: 0,
      victorias: 0,
      derrotas: 0,
      deltaUltimo: 0,
      ultimo: '',
      historial: [],
    });
  }

  const ids = new Set(tabla.keys());
  const orden = partidos
    .filter((p) => p && partidoValido(p, ids))
    .slice()
    .sort((a, b) => fechaDe(a).localeCompare(fechaDe(b))
      || String(a.hora || '').localeCompare(String(b.hora || ''))
      || String(a.creado || '').localeCompare(String(b.creado || ''))
      || String(a.id || '').localeCompare(String(b.id || '')));

  const porPartido = new Map();

  for (const p of orden) {
    const fecha = fechaDe(p);
    const jugadoresPartido = [...p.parejaA, ...p.parejaB].map((id) => tabla.get(id));
    const rA = media(p.parejaA, tabla);
    const rB = media(p.parejaB, tabla);
    /* Probabilidad de que gane la pareja A, según la diferencia de medias. */
    const esperadoA = 1 / (1 + Math.pow(10, (rB - rA) / D));
    const ganoA = p.resultado.ganador === 'A';
    const margen = cfg.margen === false ? 1 : factorMargen(p.resultado);

    const cambios = {};
    for (const jug of jugadoresPartido) {
      const enA = p.parejaA.includes(jug.id);
      const s = enA === ganoA ? 1 : 0;
      const e = enA ? esperadoA : 1 - esperadoA;
      const fiab = fiabilidadDe(jug.partidos, cfg.consolidar);
      const k = kMin + (kMax - kMin) * (1 - fiab);

      /* El corte solo impide que este partido mueva a esa persona; sigue contando en la
       * fuerza de su pareja, porque en la pista estaba. */
      const cuenta = !jug.corte || fecha > jug.corte;
      if (!cuenta) continue;

      const antes = jug.nivel;
      const delta = k * (s - e) * margen;
      const despues = limitarNivel(antes + delta);
      jug.nivel = despues;
      jug.partidos += 1;
      if (s === 1) jug.victorias += 1; else jug.derrotas += 1;
      jug.deltaUltimo = despues - antes;
      jug.ultimo = fecha;
      jug.historial.push({ partidoId: p.id, fecha, antes, despues, delta: despues - antes });
      cambios[jug.id] = { antes, despues, delta: despues - antes };
    }

    porPartido.set(p.id, {
      esperadoA,
      diferencia: rA - rB,
      mediaA: rA,
      mediaB: rB,
      cambios,
    });
  }

  const porJugador = {};
  for (const [id, fila] of tabla) {
    porJugador[id] = {
      ...fila,
      fiabilidad: fiabilidadDe(fila.partidos, cfg.consolidar),
      etapa: etapaDe(fila.nivel),
    };
  }

  return { porJugador, porPartido };
}

/** Etiqueta del equilibrio de un partido, para pintarlo de un vistazo. */
export function equilibrioDe(dif) {
  const d = Math.abs(Number(dif) || 0);
  if (d < 0.15) return { texto: 'Muy igualado', tono: 'bien' };
  if (d < 0.3) return { texto: 'Igualado', tono: 'bien' };
  if (d < 0.5) return { texto: 'Aceptable', tono: 'medio' };
  if (d < 0.8) return { texto: 'Desnivelado', tono: 'mal' };
  return { texto: 'Muy desnivelado', tono: 'mal' };
}
