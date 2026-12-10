# Decisiones

## Por qué una app estática y sin base de datos

Los datos son de un grupo pequeño y de una sola persona. Guardarlos en su remoteStorage
significa que no hay copia en el servidor, que se ven desde cualquier móvil con la misma
cuenta y que borrar la app no borra nada. El servidor Node solo entrega ficheros: si se
cae, se puede seguir leyendo lo que ya está descargado en el móvil y nada se pierde.

## Por qué los niveles se recalculan y no se guardan

La tentación es guardar `nivel` en el documento del jugador y actualizarlo partido a
partido. Se descartó: en cuanto se corrige un marcador, se cambia un jugador de un partido
o se borra uno mal metido, los niveles guardados dejan de cuadrar con el historial y no hay
forma de saber qué partido provocó la diferencia. Recalcular desde cero es barato (unos
cientos de partidos son microsegundos) y hace que cualquier edición sea segura.

El precio es que el nivel no es «histórico inmutable»: si se edita un partido de hace tres
meses, cambian también los niveles posteriores. Es lo que se quiere al corregir un error.

## Cómo se parece a Playtomic y en qué no

Se parecen: escala 0–7 con dos decimales y siete etapas; el nivel se mueve por resultado y
por nivel de los rivales; quien lleva pocos partidos se mueve más (fiabilidad); el
marcador pesa; los partidos amistosos o sin resultado no cuentan.

No se parecen: Playtomic usa un modelo propio con «reliability» y ajustes por pareja que no
están publicados; aquí se usa un Elo con D = 1,5 y K entre 0,45 y 0,10, que da un
comportamiento verosímil. Tampoco se modela la sinergia de una pareja concreta ni el
historial de cada jugador contra cada rival.

## Reparto: por qué serpentina y luego intercambios

Con 24 jugadores hay muchísimas formas de hacer seis pistas. Se empieza ordenando por nivel
y repartiendo en serpentina (el mejor con el peor de cada grupo, etc.), que ya deja medias
parecidas. Después se prueban intercambios de dos jugadores entre pistas y se aceptan solo
si mejora el conjunto: la suma de las diferencias al cuadrado de los dos partidos de cada
pista, más una penalización por que las medias de las pistas se separen. Se repite con
varios repartos de partida (semilla) y se queda el mejor.

El partido largo es el más igualado de los dos; el corto, el otro. La restricción de que
nadie repita pareja sale sola: en un grupo de cuatro, los tres emparejamientos posibles
siempre dan parejas nuevas, así que basta con no elegir el mismo dos veces.

## «Fijar el nivel desde ahora»

Al corregir un nivel a mano se guarda el valor y una fecha de corte: los partidos anteriores
a esa fecha no cuentan para esa persona, los posteriores sí. Si ya había jugado hoy, el
corte es hoy (los de hoy dejan de contar); si no, el corte es ayer, para que la tarde que
empieza esta noche sí cuente. Así el gesto «le pongo 4,5» hace lo que se espera sin tener
que borrar historial.

## Por qué PKCE a mano y no la biblioteca

La biblioteca oficial de remoteStorage trae un widget que autoriza con el flujo del
fragmento (`response_type=token`), que se pierde en una PWA instalada y acaba pidiendo
permiso en bucle. El flujo a mano son unas sesenta líneas y es el mismo que ya funciona en
las otras apps de casa: descubrir con WebFinger, autorizar con `code` + PKCE (S256),
canjear en `/oauth/token` y guardar el permiso por cuenta.

## Rutas sin `#` en una página estática

La navegación tenía que quedar en la dirección para poder enlazar una sección o la ficha de un
jugador. Se descartó el router completo (Vue Router son ~30 kB y aquí hay cinco rutas) y el
`#`: en GitHub Pages, una dirección que no existe se sirve con `404.html`, así que publicando
una copia de la portada como `404.html` la app arranca con la dirección intacta y decide qué
pintar. En local hace lo mismo el servidor de `src/index.js` con cualquier ruta sin extensión.

El detalle que rompe esto si se olvida: en `/cuadra/jugador/j-1`, un `href="tailwind.css"`
resuelve a `/cuadra/jugador/tailwind.css`. Por eso el `<head>` calcula la raíz de la app
(lo que va antes de la primera sección conocida) y la pone en un `<base>`, y todas las rutas y
recursos se escriben relativos a ella. Añadir una sección nueva obliga a meterla en esa lista
(`web/index.html`, el `regex` de `<base>`, y `web/js/rutas.js`).

## Por qué la app es pública y se sirve en Pages

El código no guarda secretos: cada persona conecta su almacén y los datos no pasan por el
servidor de la página. Publicarla en GitHub Pages (MIT) quita de en medio un servidor que
mantener y permite compartirla con el grupo. Los documentos de operación no llevan direcciones
privadas: cualquiera puede leerlos.
