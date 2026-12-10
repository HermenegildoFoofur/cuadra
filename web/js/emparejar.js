/* Cuadrar los partidos de un día.
 *
 * La idea, que manda sobre todo lo demás: **cada pista junta a gente de nivel parecido**.
 * Un partido de los buenos y un partido de los no tan buenos es normal y deseable; lo que
 * no se hace es meter a alguien con dos niveles de diferencia para que las medias cuadren.
 *
 * Cómo se arma:
 *  1. Se ordenan los jugadores por nivel y se cortan en bloques de cuatro consecutivos: los
 *     cuatro más flojos juegan entre ellos, los cuatro siguientes entre ellos, y así. En una
 *     lista ordenada, los bloques consecutivos son la forma de repartir que deja cada pista
 *     lo más apretada posible; no hay otra combinación con menos diferencia dentro del grupo.
 *  2. Dentro de cada pista se prueban las tres formas de hacer dos parejas y se queda la que
 *     deja **las dos parejas con la misma media**. Con 1, 2, 2 y 3, eso es 3+1 contra 2+2
 *     (2,0 y 2,0), no 2+1 contra 2+3 (1,5 y 2,5). La otra formación, la que no puede ser
 *     igual de buena, es el partido corto; la más igualada, el largo.
 *  3. Cambiar de pareja entre los dos partidos es obligatorio, y en un grupo de cuatro sale
 *     solo: cualquier otra formación cambia las dos parejas.
 *  4. Los jugadores del mismo nivel (o a menos de una décima) se barajan con la semilla: así
 *     «otra propuesta» cambia parejas sin cambiar los grupos.
 *
 * Cuando los niveles no dan, no se disimula: se dice qué pista queda desparejada y cuánto.
 */
const REPARTOS = [
  [[0, 1], [2, 3]],
  [[0, 2], [1, 3]],
  [[0, 3], [1, 2]],
];

const PESO_CORTA = 0.85;
/* Cuánto pesa que una pista sea apretada frente a que sus dos partidos estén igualados.
 * Alto a propósito: primero que jueguen entre iguales; después, el reparto. */
const PESO_APRETADO = 6;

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

/** Lo que abarca un grupo: de su nivel más bajo a su nivel más alto. */
const rangoDe = (grupo) => {
  const niveles = grupo.map(nivelDe);
  return niveles.length ? Math.max(...niveles) - Math.min(...niveles) : 0;
};

function diferencia(grupo, reparto) {
  const [a, b] = reparto;
  const ma = (nivelDe(grupo[a[0]]) + nivelDe(grupo[a[1]])) / 2;
  const mb = (nivelDe(grupo[b[0]]) + nivelDe(grupo[b[1]])) / 2;
  return Math.abs(ma - mb);
}

/**
 * Los dos partidos de un grupo de cuatro: el más igualado (largo) y el otro (corto).
 * `azar` solo sirve para elegir entre formaciones prácticamente empatadas.
 */
export function mejorReparto(grupo, azar = null) {
  const opciones = [];
  for (let i = 0; i < REPARTOS.length; i++) {
    const difLarga = diferencia(grupo, REPARTOS[i]);
    let corta = null;
    for (let k = 0; k < REPARTOS.length; k++) {
      if (k === i) continue;
      const d = diferencia(grupo, REPARTOS[k]);
      if (!corta || d < corta.dif) corta = { reparto: REPARTOS[k], dif: d };
    }
    opciones.push({
      coste: difLarga ** 2 + PESO_CORTA * corta.dif ** 2,
      uno: { reparto: REPARTOS[i], dif: difLarga },
      otro: corta,
    });
  }
  opciones.sort((a, b) => a.coste - b.coste);
  let elegido = opciones[0];
  if (azar && opciones.length > 1) {
    const limite = opciones[0].coste + Math.max(0.004, opciones[0].coste * 0.05);
    const empatadas = opciones.filter((o) => o.coste <= limite);
    elegido = empatadas[Math.floor(azar() * empatadas.length) % empatadas.length];
  }

  const larga = elegido.uno.dif <= elegido.otro.dif ? elegido.uno : elegido.otro;
  const corta = larga === elegido.uno ? elegido.otro : elegido.uno;
  const armar = (x) => ({
    parejaA: [grupo[x.reparto[0][0]], grupo[x.reparto[0][1]]],
    parejaB: [grupo[x.reparto[1][0]], grupo[x.reparto[1][1]]],
    dif: x.dif,
  });
  return { larga: armar(larga), corta: armar(corta) };
}

/* Coste de una pista, siempre calculado igual (sin azar): primero que esté apretada,
 * después que sus dos partidos estén igualados. */
function costeGrupo(grupo) {
  const { larga, corta } = mejorReparto(grupo);
  return PESO_APRETADO * rangoDe(grupo) ** 2 + larga.dif ** 2 + PESO_CORTA * corta.dif ** 2;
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
  const azar = mulberry32(opciones.semilla || 1);

  /* Orden por nivel; entre los del mismo nivel (o a menos de una décima), la semilla decide.
   * Es lo que hace que «otra propuesta» cambie parejas sin romper los grupos. */
  const conSuerte = juegan.map((j) => ({ j, suerte: azar() }));
  conSuerte.sort((a, b) => {
    if (Math.abs(a.j.nivel - b.j.nivel) > 0.05) return a.j.nivel - b.j.nivel;
    return a.suerte - b.suerte;
  });

  const grupos = [];
  for (let i = 0; i < conSuerte.length; i += 4) {
    grupos.push(conSuerte.slice(i, i + 4).map((x) => x.j));
  }

  /* Último repaso: si cambiar dos jugadores entre dos pistas las deja más apretadas, se
   * hace. Los bloques consecutivos ya son lo mejor en una lista ordenada, así que aquí solo
   * se resuelven empates de nivel; nunca se cambia un grupo apretado por uno mezclado. */
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    let cambiado = false;
    for (let i = 0; i < grupos.length; i++) {
      for (let k = i + 1; k < grupos.length; k++) {
        for (let a = 0; a < grupos[i].length; a++) {
          for (let b = 0; b < grupos[k].length; b++) {
            const gi = grupos[i].slice();
            const gk = grupos[k].slice();
            [gi[a], gk[b]] = [gk[b], gi[a]];
            const antes = costeGrupo(grupos[i]) + costeGrupo(grupos[k]);
            const despues = costeGrupo(gi) + costeGrupo(gk);
            if (despues < antes - 1e-9) {
              grupos[i] = gi;
              grupos[k] = gk;
              cambiado = true;
            }
          }
        }
      }
    }
    if (!cambiado) break;
  }

  const conReparto = grupos
    .map((grupo) => ({ grupo, reparto: mejorReparto(grupo, azar), media: mediaDe(grupo), rango: rangoDe(grupo) }))
    .sort((a, b) => b.media - a.media)
    .map((x, i) => ({
      numero: i + 1,
      media: x.media,
      rango: x.rango,
      jugadores: x.grupo,
      larga: x.reparto.larga,
      corta: x.reparto.corta,
    }));

  const mediaLarga = conReparto.reduce((s, p) => s + p.larga.dif, 0) / conReparto.length;
  const mediaCorta = conReparto.reduce((s, p) => s + p.corta.dif, 0) / conReparto.length;
  const peor = Math.max(...conReparto.map((p) => Math.max(p.larga.dif, p.corta.dif)));
  const peorRango = Math.max(...conReparto.map((p) => p.rango));

  /* Se avisa solo cuando la pista abarca un nivel entero o más (dos niveles de diferencia
   * son los que duelen). Que dos pistas de 1,1,2,2 y 3,3,4,4 abarquen 1,00 es lo mejor que
   * se puede hacer con esos ocho: avisar de eso sería ruido. */
  for (const p of conReparto) {
    if (p.rango > 1.0) {
      avisos.push(`La pista ${p.numero} abarca ${p.rango.toFixed(2).replace('.', ',')} de nivel: con los que hay hoy no se puede apretar más sin dejar a alguien fuera.`);
    }
  }

  return {
    pistas: conReparto,
    descansan,
    avisos,
    calidad: {
      difLarga: mediaLarga,
      difCorta: mediaCorta,
      peor,
      peorRango,
      rangoMedio: conReparto.reduce((s, p) => s + p.rango, 0) / conReparto.length,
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
    { clave: 'larga', titulo: 'La hora', detalle: 'El partido largo: la formación más igualada', partidos: larga },
  ];
}
