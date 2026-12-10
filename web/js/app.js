/* Cuadra — la app (Vue 3, sin compilar).
 *
 * Regla de la casa: la propuesta es una propuesta. Ella puede cambiar los cuatro
 * jugadores de cualquier partido, añadir partidos que no salieron del reparto, o meter
 * un partido suelto de otro día. Todo lo que se guarda son partidos; los niveles se
 * recalculan desde ellos en cada cambio.
 */
import { Almacen, jugadorNuevo, idNuevo, hoy, normalizarPartido, resultadoDesdeSets } from './almacen.js';
import { AJUSTES_POR_DEFECTO, etapaDe, textoNivel, textoDelta, limitarNivel, calcularNiveles, equilibrioDe } from './niveles.js';
import { emparejar } from './emparejar.js';
import { estadisticasDe, puntosSerie, fechaCorta, conComa } from './estadisticas.js';
import { leerRuta, rutaDe, tituloDe } from './rutas.js';

const CLAVE_ELEGIDOS = 'cuadra:elegidos';
const CLAVE_DIR = 'cuadra:dir';

const { createApp } = window.Vue;

/** Un set vacío de un partido nuevo: dos casillas sin rellenar. */
const setsVacios = () => [['', ''], ['', '']];

createApp({
  data() {
    return {
      pestanas: [
        { clave: 'jugadores', nombre: 'Jugadores' },
        { clave: 'cuadrar', nombre: 'Cuadrar' },
        { clave: 'partidos', nombre: 'Partidos' },
        { clave: 'ajustes', nombre: 'Ajustes' },
      ],
      pestana: 'jugadores',
      tema: document.documentElement.getAttribute('data-theme') || 'light',

      cuenta: null,
      cargando: true,
      conectando: false,
      guardando: false,
      mensaje: '',
      aviso: '',
      dir: '',

      jugadores: [],
      partidos: [],
      ajustes: { ...AJUSTES_POR_DEFECTO, grupo: 'Cuadra', margen: true },

      nuevoJugador: { nombre: '', nivel: 3 },
      editando: '',
      formNivel: { valor: 3, desdeAhora: true },
      borrando: '',

      elegidos: [],
      fecha: hoy(),
      hora: '',
      semilla: 1,
      propuesta: null,
      borradores: [],

      editor: null,
      filtro: '',
      jugadorAbierto: '',
    };
  },

  computed: {
    calculo() {
      return calcularNiveles({ jugadores: this.jugadores, partidos: this.partidos, ajustes: this.ajustes });
    },
    porJugador() { return this.calculo.porJugador; },
    porPartido() { return this.calculo.porPartido; },

    filasJugadores() {
      return this.jugadores
        .map((j) => {
          const f = this.porJugador[j.id] || {
            nivel: j.nivelInicial, partidos: 0, victorias: 0, derrotas: 0,
            deltaUltimo: 0, fiabilidad: 0, etapa: etapaDe(j.nivelInicial),
          };
          return { ...j, ...f, nivel: f.nivel };
        })
        .sort((a, b) => b.nivel - a.nivel || String(a.nombre).localeCompare(String(b.nombre)));
    },

    jugadoresOrdenados() {
      return this.filasJugadores.map((f) => ({ id: f.id, nombre: f.nombre, nivel: f.nivel }));
    },

    opcionesJugador() {
      return this.filasJugadores.map((f) => ({ id: f.id, nombre: f.nombre, nivel: textoNivel(f.nivel) }));
    },

    pistas() { return Math.floor(this.elegidos.length / 4); },

    rondas() {
      const defs = [
        { clave: 'corta', titulo: 'Primera media hora', detalle: 'El partido corto: la segunda formación más igualada' },
        { clave: 'larga', titulo: 'La hora', detalle: 'El partido largo: la formación más afinada al nivel' },
      ];
      return defs
        .map((d) => ({
          ...d,
          partidos: this.borradores.filter((b) => b.ronda === d.clave).sort((a, b) => a.pista - b.pista),
        }))
        .filter((r) => r.partidos.length);
    },

    textoCalidad() {
      const c = this.propuesta && this.propuesta.calidad;
      if (!c) return '';
      return `Dentro de cada pista ≤ ${textoNivel(c.peorRango)} · largo ${textoNivel(c.difLarga)} · corto ${textoNivel(c.difCorta)}`;
    },

    pastillaCalidad() {
      const c = this.propuesta && this.propuesta.calidad;
      if (!c) return '';
      if (c.peorRango <= 0.6) return 'pastilla-bien';
      if (c.peorRango > 1.0) return 'pastilla-mal';
      return '';
    },

    avisosPropuesta() { return (this.propuesta && this.propuesta.avisos) || []; },

    descartados() {
      const d = (this.propuesta && this.propuesta.descansan) || [];
      return d.map((j) => j.nombre).join(', ');
    },

    ficha() {
      if (!this.jugadorAbierto) return null;
      return estadisticasDe(this.jugadorAbierto, {
        jugadores: this.jugadores,
        partidos: this.partidos,
        calculo: this.calculo,
        ajustes: this.ajustes,
        nombres: (id) => this.nombreDe(id),
      });
    },

    puntosFicha() {
      return this.ficha ? puntosSerie(this.ficha.serie) : '';
    },

    partidosPorFecha() {
      const q = this.filtro.trim().toLowerCase();
      const lista = this.partidos.filter((p) => {
        if (!q) return true;
        return [...p.parejaA, ...p.parejaB].some((id) => this.nombreDe(id).toLowerCase().includes(q));
      });
      const mapa = new Map();
      for (const p of lista) {
        const f = p.fecha || 'sin fecha';
        if (!mapa.has(f)) mapa.set(f, []);
        mapa.get(f).push(p);
      }
      return [...mapa.entries()]
        .map(([fecha, partidos]) => ({
          fecha,
          partidos: partidos.sort((a, b) => String(b.hora || '').localeCompare(String(a.hora || ''))
            || String(b.creado || '').localeCompare(String(a.creado || ''))),
        }))
        .sort((a, b) => b.fecha.localeCompare(a.fecha));
    },
  },

  async mounted() {
    this.almacen = new Almacen();
    try { this.elegidos = JSON.parse(localStorage.getItem(CLAVE_ELEGIDOS) || '[]'); } catch { this.elegidos = []; }
    this.aplicarRuta();
    window.addEventListener('popstate', this.aplicarRuta);
    const cargando = document.getElementById('cargando');
    if (cargando) cargando.remove();
    await this.arrancar();
  },

  watch: {
    pestana: 'actualizarTitulo',
    jugadorAbierto: 'actualizarTitulo',
    /* El título de la app es el de la pestaña del navegador: si se cambia en Ajustes,
     * se tiene que ver al momento, aunque todavía no se haya guardado. */
    'ajustes.grupo': 'actualizarTitulo',
  },

  methods: {
    etapaDe,
    textoNivel,
    textoDelta,
    conComa,
    fechaCorta,
    rutaDe,

    /* --------------------------------------------------------------- rutas */

    /** La dirección manda: al abrir y al volver con el botón del navegador. */
    aplicarRuta() {
      const { vista, id } = leerRuta(window.location.pathname);
      this.pestana = vista;
      this.jugadorAbierto = vista === 'jugador' ? id : '';
      this.actualizarTitulo();
    },

    actualizarTitulo() {
      const j = this.jugadores.find((x) => x.id === this.jugadorAbierto);
      document.title = tituloDe(this.pestana, j ? j.nombre : '', this.ajustes.grupo);
    },

    /** Cambia de sección y deja la dirección a la vista, sin recargar. */
    irA(vista, id = '') {
      const ruta = rutaDe(vista, id);
      try {
        const destino = new URL(ruta, document.baseURI).pathname;
        if (window.location.pathname.replace(/\/+$/, '') !== destino.replace(/\/+$/, '')) {
          window.history.pushState({}, '', destino);
        }
      } catch { /* sin history, la app sigue funcionando */ }
      this.pestana = vista;
      this.jugadorAbierto = vista === 'jugador' ? id : '';
      this.editando = '';
      this.borrando = '';
      this.actualizarTitulo();
      try { window.scrollTo({ top: 0 }); } catch { /* da igual */ }
    },

    /* ------------------------------------------------------------- conexión */

    async arrancar() {
      this.cargando = true;
      try {
        const volvio = await this.almacen.remoto.recogerVuelta();
        this.cuenta = this.almacen.remoto.cuenta();
        if (this.cuenta) {
          await this.sincronizar(true);
          if (volvio) this.avisar('Permiso concedido. Ya puedes usar Cuadra.');
        } else {
          this.dir = localStorage.getItem(CLAVE_DIR) || '';
          if (volvio) this.mensaje = 'Se ha vuelto del permiso pero no hay ninguna cuenta guardada. Prueba otra vez.';
        }
      } catch (e) {
        this.mensaje = e.message || String(e);
      } finally {
        this.cargando = false;
      }
    },

    async conectar() {
      this.conectando = true;
      this.mensaje = '';
      try {
        localStorage.setItem(CLAVE_DIR, this.dir);
        await this.almacen.remoto.conectar(this.dir);
      } catch (e) {
        this.mensaje = e.message || String(e);
        this.conectando = false;
      }
    },

    desconectar() {
      this.almacen.remoto.desconectar();
      this.cuenta = null;
      this.jugadores = [];
      this.partidos = [];
      this.borradores = [];
      this.propuesta = null;
      this.mensaje = '';
      this.avisar('Desconectado. Los datos siguen en tu almacén.');
    },

    async sincronizar(silencioso = false) {
      if (!this.cuenta) return;
      this.cargando = true;
      if (!silencioso) this.mensaje = '';
      try {
        await this.almacen.cargar();
        this.jugadores = [...this.almacen.jugadores];
        this.partidos = [...this.almacen.partidos];
        this.ajustes = { ...AJUSTES_POR_DEFECTO, ...this.almacen.ajustes };
        if (!silencioso) this.avisar(`Leídos ${this.jugadores.length} jugadores y ${this.partidos.length} partidos.`);
      } catch (e) {
        if (e.auth) {
          this.almacen.remoto.desconectar();
          this.cuenta = null;
          this.mensaje = e.message;
        } else {
          this.mensaje = e.message || String(e);
        }
      } finally {
        this.cargando = false;
      }
    },

    avisar(texto) {
      this.aviso = texto;
      clearTimeout(this._aviso);
      this._aviso = setTimeout(() => { this.aviso = ''; }, 5000);
    },

    alternarTema() {
      this.tema = this.tema === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', this.tema);
      try { localStorage.setItem('cuadra:tema', this.tema); } catch { /* da igual */ }
    },

    /* ------------------------------------------------------------ jugadores */

    nombreDe(id) {
      const j = this.jugadores.find((x) => x.id === id);
      return j ? j.nombre : 'alguien que ya no está';
    },

    nombresEquipo(ids) {
      return (ids || []).map((id) => this.nombreDe(id)).join(' y ');
    },

    async altaJugador() {
      try {
        const doc = jugadorNuevo({ nombre: this.nuevoJugador.nombre, nivel: this.nuevoJugador.nivel });
        await this.almacen.guardarJugador(doc);
        this.jugadores = [...this.almacen.jugadores];
        this.nuevoJugador.nombre = '';
        this.avisar(`${doc.nombre} añadido con nivel ${textoNivel(doc.nivelInicial)}.`);
      } catch (e) {
        this.mensaje = e.message || String(e);
      }
    },

    verJugador(id) {
      this.irA('jugador', id);
    },

    editarPartidoDesdeFicha(partidoId) {
      const p = this.partidos.find((x) => x.id === partidoId);
      if (!p) return;
      this.editarPartido(p);
      this.irA('partidos');
    },

    abrirNivel(f) {
      this.borrando = '';
      this.editando = f.id;
      this.formNivel = { valor: Number(f.nivel.toFixed(1)), desdeAhora: true };
    },

    /* Si ya hay partidos hoy, «desde ahora» empieza mañana; si no, hoy sigue contando. */
    corteDesdeAhora(id) {
      const jugoHoy = this.partidos.some((p) => p.fecha === hoy() && [...p.parejaA, ...p.parejaB].includes(id));
      if (jugoHoy) return hoy();
      const ayer = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      return ayer;
    },

    async guardarNivel(f) {
      try {
        const original = this.jugadores.find((j) => j.id === f.id);
        const corte = this.formNivel.desdeAhora ? this.corteDesdeAhora(f.id) : '';
        await this.almacen.guardarJugador({
          ...original,
          nivelInicial: limitarNivel(this.formNivel.valor),
          corte,
        });
        this.jugadores = [...this.almacen.jugadores];
        this.editando = '';
        this.avisar(`Nivel de ${original.nombre} actualizado.`);
      } catch (e) {
        this.mensaje = e.message || String(e);
      }
    },

    async borrarJugador(f) {
      try {
        await this.almacen.borrarJugador(f.id);
        this.jugadores = [...this.almacen.jugadores];
        this.elegidos = this.elegidos.filter((id) => id !== f.id);
        this.guardarElegidos();
        this.borrando = '';
        if (this.pestana === 'jugador' && this.jugadorAbierto === f.id) this.irA('jugadores');
        this.avisar(`${f.nombre} borrado. Los partidos en los que estaba dejan de contar.`);
      } catch (e) {
        this.mensaje = e.message || String(e);
      }
    },

    /* -------------------------------------------------------------- cuadrar */

    guardarElegidos() {
      try { localStorage.setItem(CLAVE_ELEGIDOS, JSON.stringify(this.elegidos)); } catch { /* da igual */ }
    },

    alternarElegido(id) {
      const i = this.elegidos.indexOf(id);
      if (i >= 0) this.elegidos.splice(i, 1);
      else this.elegidos.push(id);
      this.guardarElegidos();
    },

    cuadrar(otra) {
      if (otra) this.semilla = Math.floor(Math.random() * 1000000) + 1;
      const gente = this.filasJugadores
        .filter((f) => this.elegidos.includes(f.id))
        .map((f) => ({ id: f.id, nombre: f.nombre, nivel: f.nivel, partidos: f.partidos }));

      const p = emparejar(gente, { semilla: this.semilla });
      this.propuesta = p;

      const lista = [];
      for (const pista of p.pistas) {
        for (const ronda of ['corta', 'larga']) {
          const m = pista[ronda];
          lista.push({
            clave: idNuevo('b'),
            fecha: this.fecha,
            hora: this.hora,
            pista: pista.numero,
            ronda,
            parejaA: m.parejaA.map((j) => j.id),
            parejaB: m.parejaB.map((j) => j.id),
            sets: setsVacios(),
          });
        }
      }
      this.borradores = lista.sort((a, b) => (a.ronda === b.ronda ? a.pista - b.pista : (a.ronda === 'corta' ? -1 : 1)));
      this.mensaje = '';
      if (!lista.length) this.mensaje = (p.avisos || []).join(' ') || 'No se pudo cuadrar nada.';
    },

    aplicarFechaHora() {
      for (const b of this.borradores) {
        b.fecha = this.fecha;
        b.hora = this.hora;
      }
    },

    quitarBorrador(clave) {
      this.borradores = this.borradores.filter((b) => b.clave !== clave);
    },

    descartarBorradores() {
      this.borradores = [];
      this.propuesta = null;
    },

    aplica(ids) {
      return (ids || []).filter(Boolean);
    },

    repetidoEn(o) {
      const ids = [...this.aplica(o.parejaA), ...this.aplica(o.parejaB)];
      return new Set(ids).size !== ids.length;
    },

    mediaDe(ids) {
      const niveles = this.aplica(ids).map((id) => (this.porJugador[id] ? this.porJugador[id].nivel : null))
        .filter((n) => n !== null);
      if (!niveles.length) return null;
      return niveles.reduce((s, n) => s + n, 0) / niveles.length;
    },

    diferenciaDe(o) {
      if (this.aplica(o.parejaA).length !== 2 || this.aplica(o.parejaB).length !== 2) return null;
      return Math.abs(this.mediaDe(o.parejaA) - this.mediaDe(o.parejaB));
    },

    textoDiferencia(o) {
      const d = this.diferenciaDe(o);
      return d === null ? '—' : textoNivel(d);
    },

    claseEquilibrio(o) {
      const d = this.diferenciaDe(o);
      if (d === null) return '';
      const e = equilibrioDe(d);
      if (e.tono === 'bien') return 'pastilla-bien';
      if (e.tono === 'mal') return 'pastilla-mal';
      return '';
    },

    resultadoDe(o) {
      const r = resultadoDesdeSets(o.sets);
      if (!r) return 'sin marcador';
      return `${r.setsA}–${r.setsB} en sets`;
    },

    ganadorDe(o) {
      const r = resultadoDesdeSets(o.sets);
      if (!r) return '';
      return r.ganador === 'A' ? 'gana la pareja A' : 'gana la pareja B';
    },

    setsTexto(sets) {
      return (sets || []).map(([a, b]) => `${a}-${b}`).join(', ');
    },

    agregarSet(o) {
      if (!Array.isArray(o.sets)) o.sets = setsVacios();
      if (o.sets.length < 9) o.sets.push(['', '']);
    },

    quitarSet(o, i) {
      if (Array.isArray(o.sets) && o.sets.length > 1) o.sets.splice(i, 1);
    },

    docDeBorrador(b, sesionId) {
      return normalizarPartido({
        id: idNuevo('p'),
        fecha: b.fecha || hoy(),
        hora: b.hora || '',
        parejaA: [...b.parejaA],
        parejaB: [...b.parejaB],
        pista: b.pista,
        ronda: b.ronda,
        origen: 'propuesta',
        sesionId,
        resultado: resultadoDesdeSets(b.sets),
        creado: new Date().toISOString(),
      });
    },

    async guardarBorradores() {
      this.mensaje = '';
      const malos = this.borradores.filter((b) => this.aplica(b.parejaA).length !== 2
        || this.aplica(b.parejaB).length !== 2 || this.repetidoEn(b));
      if (malos.length) {
        this.mensaje = 'Hay partidos incompletos o con alguien repetido. Complétalos o quítalos antes de guardar.';
        return;
      }
      this.guardando = true;
      try {
        const sesionId = idNuevo('s');
        for (const b of this.borradores) {
          await this.almacen.guardarPartido(this.docDeBorrador(b, sesionId));
        }
        await this.almacen.guardarSesion({
          id: sesionId,
          fecha: this.fecha,
          hora: this.hora,
          jugadores: [...this.elegidos],
          pistas: (this.propuesta && this.propuesta.pistas.length) || 0,
        });
        this.partidos = [...this.almacen.partidos];
        const n = this.borradores.length;
        this.borradores = [];
        this.propuesta = null;
        this.irA('partidos');
        this.avisar(`${n} partidos guardados. Niveles recalculados.`);
      } catch (e) {
        this.mensaje = e.message || String(e);
      } finally {
        this.guardando = false;
      }
    },

    /* -------------------------------------------------------------- partidos */

    nuevoPartidoManual() {
      this.mensaje = '';
      this.editor = {
        id: '', fecha: hoy(), hora: '', parejaA: ['', ''], parejaB: ['', ''],
        sets: setsVacios(), origen: 'manual', pista: null, ronda: '', sesionId: '',
      };
    },

    editarPartido(p) {
      this.mensaje = '';
      this.editor = {
        id: p.id,
        fecha: p.fecha,
        hora: p.hora,
        parejaA: [...p.parejaA],
        parejaB: [...p.parejaB],
        sets: p.resultado && p.resultado.sets && p.resultado.sets.length
          ? p.resultado.sets.map(([a, b]) => [a, b])
          : setsVacios(),
        origen: p.origen,
        pista: p.pista,
        ronda: p.ronda,
        sesionId: p.sesionId,
      };
    },

    async guardarEditor() {
      const e = this.editor;
      if (!e) return;
      if (this.aplica(e.parejaA).length !== 2 || this.aplica(e.parejaB).length !== 2 || this.repetidoEn(e)) {
        this.mensaje = 'Un partido necesita cuatro jugadores distintos.';
        return;
      }
      if (!e.fecha) {
        this.mensaje = 'Ponle fecha al partido.';
        return;
      }
      this.guardando = true;
      this.mensaje = '';
      try {
        const doc = normalizarPartido({
          id: e.id || idNuevo('p'),
          fecha: e.fecha,
          hora: e.hora || '',
          parejaA: [...e.parejaA],
          parejaB: [...e.parejaB],
          pista: e.pista,
          ronda: e.ronda,
          origen: e.origen || 'manual',
          sesionId: e.sesionId,
          resultado: resultadoDesdeSets(e.sets),
          creado: new Date().toISOString(),
        });
        await this.almacen.guardarPartido(doc);
        this.partidos = [...this.almacen.partidos];
        this.editor = null;
        this.avisar(doc.resultado
          ? 'Partido guardado. Los niveles ya están recalculados.'
          : 'Partido guardado sin marcador: no mueve niveles hasta que lo pongas.');
      } catch (err) {
        this.mensaje = err.message || String(err);
      } finally {
        this.guardando = false;
      }
    },

    async borrarEditor() {
      if (!this.editor || !this.editor.id) return;
      this.guardando = true;
      try {
        await this.almacen.borrarPartido(this.editor.id);
        this.partidos = [...this.almacen.partidos];
        this.editor = null;
        this.avisar('Partido borrado y niveles recalculados.');
      } catch (e) {
        this.mensaje = e.message || String(e);
      } finally {
        this.guardando = false;
      }
    },

    fechaLarga(fecha) {
      if (!fecha || fecha === 'sin fecha') return 'Sin fecha';
      const d = new Date(fecha + 'T12:00:00');
      if (Number.isNaN(d.getTime())) return fecha;
      return new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
    },

    resumenCambios(p) {
      const c = this.porPartido[p.id];
      if (!c) return '';
      return Object.entries(c.cambios)
        .map(([id, x]) => `${this.nombreDe(id)} ${textoDelta(x.delta)}`)
        .join(' · ');
    },

    /* -------------------------------------------------------------- ajustes */

    async guardarAjustes() {
      try {
        await this.almacen.guardarAjustes(this.ajustes);
        this.avisar('Ajustes guardados en tu almacén.');
      } catch (e) {
        this.mensaje = e.message || String(e);
      }
    },

    restablecerAjustes() {
      this.ajustes = { ...AJUSTES_POR_DEFECTO, grupo: this.ajustes.grupo, margen: true };
      this.avisar('Valores de siempre en pantalla; pulsa Guardar para dejarlos así.');
    },
  },
}).mount('#app');
