# Cuadra

Niveles de pádel y emparejamientos para un grupo de gente. La app es una página estática
(Vue 3 + Tailwind 4, sin compilación en el navegador) y **los datos viven en el remoteStorage de
quien la usa**, no en un servidor nuestro.

**En línea:** https://hermenegildofoofur.github.io/cuadra/

## Qué hace

- **Jugadores con nivel de 0 a 7**, como la escala de Playtomic, con sus siete etapas.
- **Niveles que se mueven con los resultados**: cada partido compara la media de las dos parejas
  y ajusta el nivel según lo esperado y el marcador. Quien lleva pocos partidos se mueve mucho;
  a partir de unos quince se asienta. Está explicado con un ejemplo en
  [`como-funciona.html`](web/como-funciona.html).
- **Ficha de cada jugador**: su nivel, de dónde parte, victorias y victorias esperadas, juegos,
  nivel de sus rivales, cuánto le mueve cada partido, la evolución partido a partido y con quién
  y contra quién ha jugado.
- **Cuadrar la tarde**: eliges quién juega y la app junta en cada pista a gente del mismo nivel
  (un partido de los buenos y otro de los no tan buenos, no una mezcla: jugar con gente muy por
  encima o muy por debajo no es divertido). Dentro de cada pista salen dos formaciones —media hora
  y luego la hora— con parejas distintas y las dos parejas con la misma media; el partido largo es
  el más igualado y el corto el otro.
- **Todo editable**: la propuesta es solo una propuesta. Se puede cambiar a cualquiera en
  cualquier partido, añadir partidos de cualquier día y corregir marcadores. Los niveles se
  recalculan desde el historial completo.

## Datos

Carpeta `cuadra/` del almacén de la persona:

- `cuadra/jugadores/<id>.json` — una persona: nombre, nivel de partida y, si se corrigió a mano,
  la fecha desde la que cuenta.
- `cuadra/partidos/<id>.json` — un partido: fecha, hora, las dos parejas y el marcador por sets
  (`sets: [[6,4],[2,6],[6,0]]`, más `setsA`, `setsB`, totales de juegos y ganador). Los documentos
  antiguos con un solo `juegosA`/`juegosB` se leen como un set de un partido.
- `cuadra/sesiones/<id>.json` — la huella de una tarde cuadrada.
- `cuadra/ajustes.json` — título y exigencia del cálculo.

El permiso que se pide es `cuadra:rw` con OAuth `code` + PKCE (sin biblioteca: son unas sesenta
líneas y así se evita el flujo del fragmento, que se pierde en una PWA instalada). No hay
servidor propio ni cuentas: si no conectas un almacén, la app no guarda nada.

## Rutas

La navegación va por la dirección, sin `#`:

| Dirección | Qué se ve |
|---|---|
| `/cuadra/` | Jugadores |
| `/cuadra/cuadrar` | Quién juega hoy y la propuesta |
| `/cuadra/partidos` | Partidos guardados |
| `/cuadra/ajustes` | Almacén y ajustes |
| `/cuadra/jugador/<id>` | Ficha de un jugador |
| `/cuadra/como-funciona.html` | Explicación del cálculo |

En GitHub Pages las direcciones profundas no existen como ficheros: la publicación copia
`index.html` a `404.html` y Pages sirve esa copia, que arranca la app con la dirección intacta.
`<base>` se calcula en el `<head>` para que los recursos se pidan a la raíz de la app.

## Desarrollo

```bash
npm install
npm run css     # web/estilos.css -> web/tailwind.css (se versiona)
npm start       # http://127.0.0.1:8784
npm test        # niveles, reparto, estadísticas y rutas (node:test)
npm run prueba-dom   # monta la interfaz en jsdom con un almacén simulado
```

El servidor de `src/index.js` es solo para probar en local (sirve `web/` y devuelve la portada en
las rutas de la app). En producción no hace falta: es una página estática.

Variables del servidor local: `CUADRA_PUERTO` (8784), `CUADRA_HOST` (127.0.0.1), `CUADRA_RUTA`
(por si se prueba detrás de un prefijo).

## Publicación

GitHub Pages desde `main` con `.github/workflows/pages.yml`, que publica la carpeta `web/` y
genera el `404.html` que hace funcionar las rutas. Cada `push` a `main` despliega.

## Licencia

MIT. Ver `LICENSE`.
