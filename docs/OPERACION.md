# Operación

La app es estática: el despliegue es GitHub Pages y no hay servidor ni base de datos.

## Publicar

- Ramas: `main` publica. Cada `push` a `main` lanza `.github/workflows/pages.yml`.
- El flujo copia `web/index.html` a `web/404.html` antes de subir el artefacto: es lo que hace
  que las direcciones profundas (`/cuadra/jugador/…`, `/cuadra/partidos`) funcionen en Pages.
- Si se toca el CSS hay que recompilar y commitear (`npm run css`): el `tailwind.css` servido es
  el del repositorio. El HTML lo enlaza con `?v=<versión>`, así que un despliegue no se queda con
  el CSS viejo en el móvil.

## Probar en local

```bash
npm install
npm run css
npm start        # http://127.0.0.1:8784
curl -s 127.0.0.1:8784/salud
```

El servidor local devuelve la portada en cualquier ruta sin extensión, igual que el `404.html` de
Pages, así que las rutas se pueden probar ahí.

## Comprobaciones tras publicar

```bash
for u in / /partidos /jugador/nada /tailwind.css /js/app.js /como-funciona.html; do
  printf '%-24s ' "$u"; curl -s -o /dev/null -w '%{http_code}\n' "https://<usuario>.github.io/cuadra$u"
done
```

Las rutas de la app responden 200 en local y 404 en Pages (es la copia de la portada: el navegador
pinta igual, pero un `curl` ve el 404). Los recursos, siempre 200.

## Si algo falla

- **La página carga sin estilos**: el `tailwind.css` del repositorio está atrasado. `npm run css`,
  commit y push; comprobar que el `<link>` lleva la versión nueva.
- **Al abrir una ruta profunda sale la página de GitHub sin la app**: falta `web/404.html` en el
  artefacto publicado. Mirar el paso que lo copia en el flujo de Pages.
- **«No llego a …» al conectar**: el navegador no alcanza el servidor del almacén (red privada,
  VPN, dominio mal escrito).
- **«El servidor no acepta el permiso guardado»**: el permiso se revocó. En Ajustes, Desconectar y
  volver a conectar; los datos siguen en el almacén.
- **No aparecen los jugadores**: el listado de `cuadra/jugadores/` está vacío (una carpeta sin
  documentos responde 404 y la app lo trata como vacía, no como error de permiso).

## Datos

No hay copia en el servidor: lo que hay es lo que está en el remoteStorage de la persona, y desde
el panel de su almacén puede descargar la carpeta `cuadra/` entera.
