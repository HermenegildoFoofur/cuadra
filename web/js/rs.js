/* Cliente de remoteStorage, a mano y en pequeño.
 *
 * El permiso se pide con `response_type=code` + PKCE (S256), que es el flujo que aguanta
 * una PWA instalada; el del fragmento (`#access_token`) se pierde al recargar y acaba
 * pidiendo la contraseña en bucle. El viaje es el mismo que ya funciona en las otras
 * apps de casa (descubrir → autorizar → canjear → guardar el token).
 *
 * Todo lo que habla con el servidor está aquí; la app no sabe de URLs ni de ETags.
 * `fetch`, `localStorage` y `location` se pueden inyectar, que es lo que usan las pruebas.
 */
export const CARPETA = 'cuadra';
const CLAVE_CUENTA = 'cuadra:cuenta';
const CLAVE_PENDIENTE = 'cuadra:pendiente';
const CLAVE_CACHE = 'cuadra:cache:';

export function b64url(bytes) {
  let s = '';
  const vista = new Uint8Array(bytes);
  for (let i = 0; i < vista.length; i++) s += String.fromCharCode(vista[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function almacenLocal() {
  try { return window.localStorage; } catch { return memoria(); }
}

function memoria() {
  const datos = new Map();
  return {
    getItem: (k) => (datos.has(k) ? datos.get(k) : null),
    setItem: (k, v) => datos.set(k, String(v)),
    removeItem: (k) => datos.delete(k),
    key: (i) => [...datos.keys()][i] ?? null,
    get length() { return datos.size; },
  };
}

export function partirDireccion(dir) {
  const limpio = String(dir || '').trim();
  const trozo = limpio.split('@');
  if (trozo.length !== 2 || !trozo[0] || !trozo[1] || !trozo[1].includes('.')) {
    throw new Error('La dirección es usuario@dominio (por ejemplo herme@mi-servidor.com).');
  }
  return { usuario: trozo[0], host: trozo[1] };
}

/** Lectura del webfinger: el almacén y su endpoint de autorización. */
export function leerWebfinger(wf, dir) {
  const enlaces = (wf && wf.links) || [];
  const rel = (l) => String((l && l.rel) || '').toLowerCase();
  const almacen = enlaces.find((l) => rel(l) === 'remotestorage');
  if (!almacen || !almacen.href) throw new Error('Esa dirección no anuncia remoteStorage.');
  const autoriza = enlaces.find((l) => {
    const p = (l && l.properties) || {};
    return p['auth-endpoint'] || p['http://tools.ietf.org/html/rfc6749#section-4.2'];
  }) || enlaces.find((l) => /\/oauth\//.test(String((l && l.href) || '')));

  const props = (autoriza && autoriza.properties) || {};
  const usuario = partirDireccion(dir).usuario;
  const href = String(almacen.href).replace(/\/+$/, '');
  const auth = String(
    props['auth-endpoint']
    || props['http://tools.ietf.org/html/rfc6749#section-4.2']
    || (autoriza && autoriza.href)
    || href.replace(/\/storage\/[^/]+\/?$/, `/oauth/${usuario}`),
  );
  const version = (almacen.properties && almacen.properties['http://remotestorage.io/spec/version'])
    || 'draft-dejong-remotestorage-22';
  return { href, auth, version };
}

/** El canje vive en el mismo prefijo: `/oauth/usuario` → `/oauth/token`. */
export function urlToken(auth) {
  return String(auth).replace(/\/oauth\/[^/]+\/?$/, '/oauth/token');
}

export function urlAutorizar({ auth, base, reto, estado, scope = `${CARPETA}:rw` }) {
  const u = new URL(auth);
  u.searchParams.set('client_id', base);
  u.searchParams.set('redirect_uri', base);
  u.searchParams.set('scope', scope);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('state', estado);
  u.searchParams.set('code_challenge', reto);
  u.searchParams.set('code_challenge_method', 'S256');
  return u.toString();
}

/** El listado puede venir como `{items:{…}}` o ser el mapa de items directamente. */
export function leerListado(json) {
  if (!json) return {};
  return json.items || json;
}

export class Remoto {
  constructor(entorno = {}) {
    this.fetch = entorno.fetch || ((...a) => fetch(...a));
    this.storage = entorno.storage || almacenLocal();
    this.location = entorno.location || window.location;
    this.history = entorno.history || window.history;
    this.cripto = entorno.cripto || globalThis.crypto;
  }

  /** URL de la app sin query ni fragmento: es el client_id y el redirect_uri. */
  base() {
    const href = String(this.location.href || '');
    return href.split('#')[0].split('?')[0];
  }

  cuenta() {
    try {
      const c = JSON.parse(this.storage.getItem(CLAVE_CUENTA) || 'null');
      return c && c.token && c.href ? c : null;
    } catch { return null; }
  }

  guardarCuenta(cuenta) {
    this.storage.setItem(CLAVE_CUENTA, JSON.stringify(cuenta));
  }

  desconectar() {
    this.storage.removeItem(CLAVE_CUENTA);
    this.storage.removeItem(CLAVE_PENDIENTE);
    for (const k of this.clavesCache()) this.storage.removeItem(k);
  }

  clavesCache() {
    const claves = [];
    for (let i = 0; i < this.storage.length; i++) {
      const k = this.storage.key(i);
      if (k && k.startsWith(CLAVE_CACHE)) claves.push(k);
    }
    return claves;
  }

  /** Descubre y navega a la pantalla de permiso. Vuelve con ?code=…&state=… */
  async conectar(dir) {
    const { href, auth, version } = await descubrir(dir, { fetch: this.fetch });
    const verifier = b64url(this.cripto.getRandomValues(new Uint8Array(48)));
    const digest = await this.cripto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const reto = b64url(new Uint8Array(digest));
    const estado = b64url(this.cripto.getRandomValues(new Uint8Array(16)));
    const base = this.base();
    const autorizar = urlAutorizar({ auth, base, reto, estado });
    this.storage.setItem(CLAVE_PENDIENTE, JSON.stringify({ dir, href, auth, version, verifier, estado, base, autorizar }));
    this.location.assign(autorizar);
    return autorizar;
  }

  /** Al volver: canjea el código y guarda el permiso. Devuelve true si entró. */
  async recogerVuelta() {
    const params = new URLSearchParams(String(this.location.search || ''));
    const code = params.get('code');
    if (!code) return false;
    const estado = params.get('state');
    let pend = null;
    try { pend = JSON.parse(this.storage.getItem(CLAVE_PENDIENTE) || 'null'); } catch { pend = null; }

    /* El `state` puede faltar en servidores viejos; si viene, tiene que cuadrar. */
    if (pend && pend.estado && estado && estado !== pend.estado) {
      this.storage.removeItem(CLAVE_PENDIENTE);
      throw new Error('La vuelta del permiso no coincide con la petición (state). Vuelve a conectar.');
    }
    if (!pend) throw new Error('No encuentro el permiso pendiente; vuelve a pulsar Conectar.');

    const cuerpo = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: pend.verifier,
      client_id: pend.base || this.base(),
      redirect_uri: pend.base || this.base(),
    });
    const r = await this.fetch(urlToken(pend.auth), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: cuerpo.toString(),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      throw new Error(`El servidor no dio permiso (HTTP ${r.status}${j.error ? ': ' + j.error : ''}).`);
    }
    this.guardarCuenta({
      dir: pend.dir,
      href: String(pend.href).replace(/\/+$/, ''),
      auth: pend.auth,
      version: pend.version,
      token: j.access_token,
      scope: j.scope || `${CARPETA}:rw`,
      desde: new Date().toISOString(),
    });
    this.storage.removeItem(CLAVE_PENDIENTE);
    try { this.history.replaceState({}, '', this.base()); } catch { /* da igual */ }
    return true;
  }

  cabeceras(extra = {}) {
    const c = this.cuenta();
    if (!c) throw new Error('No hay ninguna cuenta conectada.');
    return { Authorization: `Bearer ${c.token}`, ...extra };
  }

  url(carpeta, nombre) {
    const c = this.cuenta();
    const raiz = String(c.href).replace(/\/+$/, '');
    const ruta = [CARPETA, carpeta].filter(Boolean).join('/');
    return `${raiz}/${ruta}/${nombre || ''}`;
  }

  fallo(r, que) {
    const e = new Error(r.status === 401 || r.status === 403
      ? 'El servidor no acepta el permiso guardado. Vuelve a conectar tu cuenta.'
      : `No se pudo ${que} (HTTP ${r.status}).`);
    e.status = r.status;
    e.auth = r.status === 401 || r.status === 403;
    return e;
  }

  /** Listado de una carpeta. 404 = carpeta todavía sin documentos. */
  async listar(carpeta) {
    const r = await this.fetch(this.url(carpeta), {
      headers: this.cabeceras({ Accept: 'application/ld+json' }),
    });
    if (r.status === 404) return {};
    if (!r.ok) throw this.fallo(r, 'leer la lista de ' + carpeta);
    const j = await r.json().catch(() => ({}));
    return leerListado(j);
  }

  async leer(carpeta, nombre) {
    const clave = CLAVE_CACHE + carpeta + '/' + nombre;
    const r = await this.fetch(this.url(carpeta, nombre), { headers: this.cabeceras({ Accept: 'application/json' }) });
    if (r.status === 404) return null;
    if (!r.ok) throw this.fallo(r, 'leer ' + nombre);
    const doc = await r.json();
    /* Se guarda con el ETag para no volver a bajarlo si no ha cambiado. */
    this.storage.setItem(clave, JSON.stringify({ etag: r.headers.get('ETag') || '', doc }));
    return doc;
  }

  leerCache(carpeta, nombre) {
    try {
      const x = JSON.parse(this.storage.getItem(CLAVE_CACHE + carpeta + '/' + nombre) || 'null');
      return x && x.doc ? x : null;
    } catch { return null; }
  }

  async escribir(carpeta, nombre, doc) {
    const r = await this.fetch(this.url(carpeta, nombre), {
      method: 'PUT',
      headers: this.cabeceras({ 'Content-Type': 'application/json; charset=utf-8' }),
      body: JSON.stringify(doc),
    });
    if (!r.ok) throw this.fallo(r, 'guardar ' + nombre);
    const etag = r.headers.get('ETag') || '';
    this.storage.setItem(CLAVE_CACHE + carpeta + '/' + nombre, JSON.stringify({ etag, doc }));
    return doc;
  }

  async borrar(carpeta, nombre) {
    const r = await this.fetch(this.url(carpeta, nombre), { method: 'DELETE', headers: this.cabeceras() });
    if (!r.ok && r.status !== 404) throw this.fallo(r, 'borrar ' + nombre);
    this.storage.removeItem(CLAVE_CACHE + carpeta + '/' + nombre);
  }

  /**
   * Trae jugadores, partidos, sesiones y ajustes. Solo baja el documento cuyo ETag
   * cambió: la lista ya dice cuáles se tocaron.
   */
  async cargarTodo() {
    const salida = { jugadores: [], partidos: [], sesiones: [], ajustes: null };
    const lista = async (carpeta) => {
      const items = await this.listar(carpeta);
      const docs = [];
      for (const [nombre, meta] of Object.entries(items || {})) {
        if (!nombre.endsWith('.json')) continue;
        const guardado = this.leerCache(carpeta, nombre);
        const etagLista = String((meta && meta.ETag) || '');
        if (guardado && etagLista && guardado.etag === etagLista) {
          docs.push(guardado.doc);
          continue;
        }
        const doc = await this.leer(carpeta, nombre);
        if (doc) docs.push(doc);
      }
      return docs;
    };
    salida.jugadores = await lista('jugadores');
    salida.partidos = await lista('partidos');
    salida.sesiones = await lista('sesiones');
    salida.ajustes = await this.leer('', 'ajustes.json').catch(() => null);
    return salida;
  }
}

/** Webfinger de una cuenta. Se separa para poder probarlo sin navegador. */
export async function descubrir(dir, opciones = {}) {
  const fetchFn = opciones.fetch || ((...a) => fetch(...a));
  const { host } = partirDireccion(dir);
  let r;
  try {
    r = await fetchFn(`https://${host}/.well-known/webfinger?resource=acct:${encodeURIComponent(dir)}`, {
      headers: { Accept: 'application/json' },
    });
  } catch (e) {
    throw new Error(`No llego a ${host}. Comprueba la conexión (y Tailscale, si es de casa).`);
  }
  if (!r.ok) throw new Error(`El servidor de ${host} contestó ${r.status}; revisa la dirección.`);
  const wf = await r.json();
  return { dir, ...leerWebfinger(wf, dir) };
}
