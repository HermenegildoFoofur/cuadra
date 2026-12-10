/* Los datos de Cuadra y su forma.
 *
 * Una persona y un partido son un documento cada uno: `cuadra/jugadores/<id>.json` y
 * `cuadra/partidos/<id>.json`. Nada de un JSON gigante que se reescriba entero: así dos
 * móviles no se pisan y borrar un partido es borrar un fichero.
 *
 * El nivel NO se guarda: se recalcula desde los partidos (`calcularNiveles`). Lo que se
 * guarda de cada persona es su nivel de partida y, si se corrige a mano, la fecha desde
 * la que cuenta.
 */
import { Remoto } from './rs.js';
import { AJUSTES_POR_DEFECTO, limitarNivel } from './niveles.js';

export const hoy = () => new Date().toISOString().slice(0, 10);

export function idNuevo(prefijo = 'x') {
  const azar = (globalThis.crypto && globalThis.crypto.randomUUID)
    ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : Math.random().toString(36).slice(2, 14);
  return `${prefijo}-${azar}`;
}

export function jugadorNuevo({ nombre, nivel = 3, corte = '' }) {
  const limpio = String(nombre || '').trim();
  if (!limpio) throw new Error('El jugador necesita un nombre.');
  return {
    id: idNuevo('j'),
    nombre: limpio,
    nivelInicial: limitarNivel(nivel),
    corte,
    creado: new Date().toISOString(),
  };
}

export function normalizarJugador(doc) {
  if (!doc || !doc.id) return null;
  return {
    id: String(doc.id),
    nombre: String(doc.nombre || doc.id).trim(),
    nivelInicial: limitarNivel(doc.nivelInicial ?? doc.nivel ?? 3),
    corte: String(doc.corte || '').slice(0, 10),
    creado: doc.creado || '',
  };
}

/** Los sets que se pueden contar: dos números y un ganador claro en cada uno. */
export function setsValidos(sets) {
  if (!Array.isArray(sets)) return [];
  return sets
    .map((s) => [Number(s && s[0]), Number(s && s[1])])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0 && a !== b);
}

/**
 * De los sets al resultado de un partido.
 * Gana quien gana más sets; si quedan empatados, no hay resultado (no cuenta).
 * Se guardan también los totales de juegos, que son los que dan el «por cuánto».
 */
export function resultadoDesdeSets(sets) {
  const limpios = setsValidos(sets);
  if (!limpios.length) return null;
  const setsA = limpios.filter(([a, b]) => a > b).length;
  const setsB = limpios.filter(([a, b]) => b > a).length;
  if (setsA === setsB) return null;
  const juegosA = limpios.reduce((s, [a]) => s + a, 0);
  const juegosB = limpios.reduce((s, [, b]) => s + b, 0);
  return { sets: limpios, setsA, setsB, juegosA, juegosB, ganador: setsA > setsB ? 'A' : 'B' };
}

/** Un partido, con el resultado opcional. Sin resultado no mueve niveles. */
export function normalizarPartido(doc) {
  if (!doc || !doc.id) return null;
  const parejaA = Array.isArray(doc.parejaA) ? doc.parejaA.map(String).slice(0, 2) : [];
  const parejaB = Array.isArray(doc.parejaB) ? doc.parejaB.map(String).slice(0, 2) : [];
  const r = doc.resultado || null;
  /* Documentos nuevos: `sets`. Antiguos: un solo `juegosA`/`juegosB`, que se lee como un set. */
  let resultado = null;
  if (r && Array.isArray(r.sets) && r.sets.length) {
    resultado = resultadoDesdeSets(r.sets);
  } else if (r && Number.isFinite(Number(r.juegosA)) && Number.isFinite(Number(r.juegosB))) {
    resultado = resultadoDesdeSets([[Number(r.juegosA), Number(r.juegosB)]]);
  }
  return {
    id: String(doc.id),
    fecha: String(doc.fecha || hoy()).slice(0, 10),
    hora: String(doc.hora || '').slice(0, 5),
    parejaA,
    parejaB,
    resultado,
    pista: doc.pista ?? null,
    ronda: doc.ronda === 'corta' || doc.ronda === 'larga' ? doc.ronda : '',
    origen: doc.origen === 'propuesta' ? 'propuesta' : 'manual',
    sesionId: doc.sesionId || '',
    notas: String(doc.notas || ''),
    creado: doc.creado || '',
  };
}

export function normalizarAjustes(doc) {
  const d = doc || {};
  return {
    grupo: String(d.grupo || 'Cuadra'),
    D: Number(d.D) > 0 ? Number(d.D) : AJUSTES_POR_DEFECTO.D,
    margen: d.margen !== false,
    pistas: Number(d.pistas) > 0 ? Math.floor(Number(d.pistas)) : 0,
  };
}

export class Almacen {
  constructor(remoto) {
    this.remoto = remoto || new Remoto();
    this.jugadores = [];
    this.partidos = [];
    this.sesiones = [];
    this.ajustes = normalizarAjustes(null);
  }

  get cuenta() { return this.remoto.cuenta(); }

  async cargar() {
    const datos = await this.remoto.cargarTodo();
    this.jugadores = (datos.jugadores || []).map(normalizarJugador).filter(Boolean);
    this.partidos = (datos.partidos || []).map(normalizarPartido).filter(Boolean);
    this.sesiones = datos.sesiones || [];
    this.ajustes = normalizarAjustes(datos.ajustes);
    return this;
  }

  async guardarJugador(jugador) {
    const doc = normalizarJugador(jugador);
    await this.remoto.escribir('jugadores', doc.id + '.json', doc);
    const i = this.jugadores.findIndex((j) => j.id === doc.id);
    if (i >= 0) this.jugadores.splice(i, 1, doc);
    else this.jugadores.push(doc);
    return doc;
  }

  async borrarJugador(id) {
    await this.remoto.borrar('jugadores', id + '.json');
    this.jugadores = this.jugadores.filter((j) => j.id !== id);
  }

  async guardarPartido(partido) {
    const doc = normalizarPartido(partido);
    await this.remoto.escribir('partidos', doc.id + '.json', doc);
    const i = this.partidos.findIndex((p) => p.id === doc.id);
    if (i >= 0) this.partidos.splice(i, 1, doc);
    else this.partidos.push(doc);
    return doc;
  }

  async borrarPartido(id) {
    await this.remoto.borrar('partidos', id + '.json');
    this.partidos = this.partidos.filter((p) => p.id !== id);
  }

  async guardarAjustes(ajustes) {
    const doc = normalizarAjustes(ajustes);
    await this.remoto.escribir('', 'ajustes.json', doc);
    this.ajustes = doc;
    return doc;
  }

  async guardarSesion(sesion) {
    const doc = { ...sesion, guardada: new Date().toISOString() };
    await this.remoto.escribir('sesiones', doc.id + '.json', doc);
    return doc;
  }
}
