/* Estadísticas de un jugador, y la explicación de su nivel.
 *
 * Todo sale de lo que ya hay: los partidos guardados y el cálculo de niveles. Nada se guarda
 * aparte, así que corregir un marcador cambia también la ficha.
 *
 * Lo que se cuenta y por qué:
 *  - Partidos, victorias y derrotas, y **victorias esperadas** (la suma de la probabilidad de
 *    ganar de cada partido): es la forma de saber si el nivel sube porque gana o porque gana a
 *    gente mejor. Con 7 victorias y 5,3 esperadas, rinde por encima; con 4 y 6,5, por debajo.
 *  - Juegos a favor y en contra: el marcador pesa en cuánto se mueve el nivel.
 *  - Con quién ha jugado y contra quién, con su balance: un nivel que sube jugando siempre con
 *    la misma pareja buena no significa lo mismo.
 *  - Cuánto le mueve ahora cada partido (K según su fiabilidad): si lleva doce partidos, un
 *    resultado ya no le da un salto de medio punto.
 *  - El corte: los partidos anteriores a un nivel puesto a mano no cuentan, y se dice cuántos son.
 */
import { etapaDe, fiabilidadDe, AJUSTES_POR_DEFECTO, limitarNivel } from './niveles.js';

const fechaDe = (p) => String((p && (p.fecha || p.creado)) || '').slice(0, 10);

const media = (valores) => (valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null);

const conComa = (n, decimales = 2) => (Number.isFinite(n) ? n.toFixed(decimales).replace('.', ',') : '—');

/** «6-4, 2-6, 6-0» a partir de los sets guardados. */
const textoSets = (sets) => (Array.isArray(sets) ? sets.map(([a, b]) => `${a}-${b}`).join(', ') : '');

/** "5 de diciembre" a partir de YYYY-MM-DD, sin sustos de zona horaria. */
export function fechaCorta(fecha) {
  const f = String(fecha || '').slice(0, 10);
  if (!f) return '';
  const d = new Date(f + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return f;
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' }).format(d);
}

/**
 * @param {string} id
 * @param {{jugadores:Array, partidos:Array, calculo:object, ajustes?:object, nombres?:function}} datos
 */
export function estadisticasDe(id, datos = {}) {
  const { jugadores = [], partidos = [], calculo = {}, ajustes = {} } = datos;
  const fila = calculo.porJugador && calculo.porJugador[id];
  if (!fila) return null;

  const cfg = { ...AJUSTES_POR_DEFECTO, ...(ajustes || {}) };
  const porId = new Map(jugadores.map((j) => [j.id, j]));
  const nombreDe = (x) => {
    if (datos.nombres) return datos.nombres(x);
    const j = porId.get(x);
    return j ? j.nombre : 'alguien que ya no está';
  };
  const jugador = porId.get(id) || { id, nombre: fila.nombre, nivelInicial: fila.nivel };

  const mapaPartidos = new Map(partidos.map((p) => [p.id, p]));
  const infoPartido = (pid) => {
    const c = calculo.porPartido;
    if (!c) return null;
    return typeof c.get === 'function' ? c.get(pid) : c[pid];
  };

  const filas = (fila.historial || [])
    .map((h) => {
      const p = mapaPartidos.get(h.partidoId);
      if (!p) return null;
      const enA = (p.parejaA || []).includes(id);
      const equipo = enA ? p.parejaA : p.parejaB;
      const rivales = enA ? p.parejaB : p.parejaA;
      const companero = equipo.find((x) => x !== id) || '';
      const r = p.resultado || null;
      const gano = r ? r.ganador === (enA ? 'A' : 'B') : false;
      const info = infoPartido(p.id) || {};
      const esperado = Number.isFinite(info.esperadoA)
        ? (enA ? info.esperadoA : 1 - info.esperadoA)
        : null;
      return {
        partidoId: p.id,
        fecha: fechaDe(p),
        hora: p.hora || '',
        pista: p.pista ?? null,
        ronda: p.ronda || '',
        companero,
        rivales: [...rivales],
        juegosA: r ? r.juegosA : null,
        juegosB: r ? r.juegosB : null,
        sets: r && Array.isArray(r.sets) ? r.sets : [],
        setsA: r ? r.setsA : 0,
        setsB: r ? r.setsB : 0,
        setsTexto: r ? textoSets(r.sets) : '',
        gano,
        delta: h.delta,
        nivelAntes: h.antes,
        nivelDespues: h.despues,
        esperado,
        mediaRival: enA ? info.mediaB : info.mediaA,
        mediaPropia: enA ? info.mediaA : info.mediaB,
      };
    })
    .filter(Boolean);

  const victorias = filas.filter((f) => f.gano);
  const derrotas = filas.filter((f) => !f.gano);

  /* Los juegos de su lado: se guardan por pareja A/B, hay que mirar en cuál estaba. */
  let favor = 0;
  let contra = 0;
  for (const f of filas) {
    if (f.juegosA === null) continue;
    const p = mapaPartidos.get(f.partidoId);
    const enA = (p.parejaA || []).includes(id);
    favor += enA ? f.juegosA : f.juegosB;
    contra += enA ? f.juegosB : f.juegosA;
  }

  const parejas = new Map();
  const rivales = new Map();
  for (const f of filas) {
    if (f.companero) {
      const x = parejas.get(f.companero) || { id: f.companero, partidos: 0, victorias: 0 };
      x.partidos += 1;
      if (f.gano) x.victorias += 1;
      parejas.set(f.companero, x);
    }
    for (const r of f.rivales) {
      if (!r) continue;
      const x = rivales.get(r) || { id: r, partidos: 0, victorias: 0 };
      x.partidos += 1;
      if (f.gano) x.victorias += 1;
      rivales.set(r, x);
    }
  }
  const ordenar = (mapa) => [...mapa.values()]
    .map((x) => ({ ...x, nombre: nombreDe(x.id) }))
    .sort((a, b) => b.partidos - a.partidos || b.victorias - a.victorias || a.nombre.localeCompare(b.nombre));

  let racha = null;
  for (let i = filas.length - 1; i >= 0; i--) {
    if (!racha) racha = { gana: filas[i].gano, cuantos: 1 };
    else if (filas[i].gano === racha.gana) racha.cuantos += 1;
    else break;
  }

  const mejor = filas.reduce((a, f) => (!a || f.delta > a.delta ? f : a), null);
  const peor = filas.reduce((a, f) => (!a || f.delta < a.delta ? f : a), null);

  const esperadas = filas.filter((f) => f.esperado !== null).reduce((s, f) => s + f.esperado, 0);
  const nivel = fila.nivel;
  const nivelInicial = Number(jugador.nivelInicial ?? nivel);
  const corte = String(jugador.corte || '').slice(0, 10);
  const fiabilidad = fiabilidadDe(fila.partidos, cfg.consolidar);
  const kActual = Number(cfg.kMin) + (Number(cfg.kMax) - Number(cfg.kMin)) * (1 - fiabilidad);

  const sinContar = corte
    ? partidos.filter((p) => fechaDe(p) <= corte && [...(p.parejaA || []), ...(p.parejaB || [])].includes(id)).length
    : 0;

  /* Serie para el dibujo: empieza en el nivel de partida y va pasando por cada partido. */
  const serie = [];
  if (filas.length) {
    const antesPrimero = filas[0].nivelAntes;
    serie.push({ fecha: filas[0].fecha, nivel: antesPrimero });
    for (const f of filas) serie.push({ fecha: f.fecha, nivel: f.nivelDespues });
  }

  const resumen = [];
  if (!filas.length) {
    resumen.push(`Está en ${conComa(nivel)} sin partidos contados todavía: ese es el nivel con el que se le dio de alta`
      + (corte ? ` (corregido a mano desde el ${fechaCorta(corte)})` : '') + '.');
  } else {
    const primera = filas[0].fecha;
    resumen.push(`Parte de ${conComa(nivelInicial)} y lleva ${filas.length} partido${filas.length === 1 ? '' : 's'}`
      + ` contado${filas.length === 1 ? '' : 's'} desde el ${fechaCorta(primera)}: ${victorias.length} V y ${derrotas.length} D.`);
    const mediaRival = media(filas.map((f) => f.mediaRival).filter(Number.isFinite));
    const mediaPareja = media(filas.map((f) => f.mediaPropia).filter(Number.isFinite));
    if (mediaRival !== null) {
      resumen.push(`Sus rivales tenían de media ${conComa(mediaRival)} y sus parejas ${conComa(mediaPareja)}.`
        + (esperadas > 0.05
          ? ` Por probabilidad tocaban ${conComa(esperadas, 1)} victorias y lleva ${victorias.length}:`
            + (victorias.length >= esperadas ? ' está rindiendo por encima de su nivel.' : ' está por debajo de lo que tocaba.')
          : ''));
    }
    const movimiento = nivel - nivelInicial;
    resumen.push(`Eso le ha llevado de ${conComa(nivelInicial)} a ${conComa(nivel)}`
      + ` (${movimiento >= 0 ? '+' : '-'}${conComa(Math.abs(movimiento))}).`);
    if (mejor && mejor.delta > 0.005) {
      resumen.push(`Lo que más le subió fue el partido del ${fechaCorta(mejor.fecha)} con ${nombreDe(mejor.companero)}`
        + ` contra ${mejor.rivales.map(nombreDe).join(' y ')} (${mejor.setsTexto}, ${mejor.delta >= 0 ? '+' : ''}${conComa(mejor.delta)}).`);
    }
    if (peor && peor.delta < -0.005) {
      resumen.push(`Y lo que más le bajó, el del ${fechaCorta(peor.fecha)} (${peor.setsTexto}, ${conComa(peor.delta)}).`);
    }
    if (racha && racha.cuantos >= 2) {
      resumen.push(`Ahora lleva ${racha.cuantos} ${racha.gana ? 'victorias' : 'derrotas'} seguidas.`);
    }
    if (corte) {
      resumen.push(`Su nivel se corrigió a mano desde el ${fechaCorta(corte)}`
        + (sinContar ? `: ${sinContar} partido${sinContar === 1 ? '' : 's'} anterior${sinContar === 1 ? '' : 'es'} no cuenta${sinContar === 1 ? '' : 'n'}.` : '.'));
    }
  }

  return {
    id,
    nombre: jugador.nombre || fila.nombre,
    nivel: limitarNivel(nivel),
    nivelInicial,
    corte,
    etapa: etapaDe(nivel),
    fiabilidad,
    kActual,
    partidos: filas.length,
    victorias: victorias.length,
    derrotas: derrotas.length,
    porcentaje: filas.length ? (victorias.length / filas.length) * 100 : null,
    esperadas,
    juegosFavor: favor,
    juegosContra: contra,
    mediaRival: media(filas.map((f) => f.mediaRival).filter(Number.isFinite)),
    mediaPareja: media(filas.map((f) => f.mediaPropia).filter(Number.isFinite)),
    racha,
    mejor,
    peor,
    sinContar,
    parejas: ordenar(parejas),
    rivales: ordenar(rivales),
    filas: [...filas].reverse(),   // la más reciente primero
    serie,
    resumen,
  };
}

/** Puntos para el dibujo del nivel (SVG), con margen para que no toque los bordes. */
export function puntosSerie(serie, ancho = 300, alto = 72) {
  if (!serie || serie.length === 0) return '';
  if (serie.length === 1) return `${ancho / 2},${alto / 2}`;
  const niveles = serie.map((p) => p.nivel);
  let min = Math.min(...niveles);
  let max = Math.max(...niveles);
  if (max - min < 0.2) { min -= 0.1; max += 0.1; }
  const margen = 6;
  return serie.map((p, i) => {
    const x = margen + (i * (ancho - margen * 2)) / (serie.length - 1);
    const y = alto - margen - ((p.nivel - min) / (max - min)) * (alto - margen * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

export { conComa };
