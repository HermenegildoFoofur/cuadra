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

## Reparto: pistas apretadas, no medias iguales

La primera versión repartía en serpentina (el mejor con el peor de cada pista) buscando que
todas las pistas tuvieran la misma media. Se descartó: iguala el marcador, pero mete en la
misma pista a gente con dos niveles de diferencia, y jugar con o contra alguien muy por
encima o muy por debajo no le divierte a nadie. La regla que manda es la contraria: **cada
pista junta a gente del mismo nivel**, y que haya un partido de los buenos y otro de los no
tan buenos es lo normal.

El reparto es entonces casi obligado: ordenar por nivel y cortar en bloques de cuatro
consecutivos. En una lista ordenada, los bloques consecutivos son la partición que deja los
grupos más apretados posibles (minimiza la dispersión interna), así que no hace falta buscar:
los intercambios entre pistas solo sirven para resolver empates de nivel, y se aceptan
únicamente si dejan las dos pistas más apretadas.

Dentro de cada pista, el criterio es que **las dos parejas tengan la misma media**: con
1, 2, 2 y 3, eso es 3+1 contra 2+2, no 2+1 contra 2+3. El partido largo es el más igualado
de los dos y el corto el otro. Que nadie repita pareja sale solo: en un grupo de cuatro,
cualquier otra formación cambia las dos parejas.

Cuando los niveles no dan (cuatro jugadores de 6, 6, 6 y 2), no se disimula: se avisa de qué
pista abarca cuánto y se deja decidir a la persona.

## Partidos por sets, y el margen

Un partido no es un marcador suelto: son sets, los que se jueguen (dos, tres o más). Gana quien
gana más sets y, si quedan empatados, el partido no cuenta. El documento guarda los sets tal cual
(`[[6,4],[2,6],[6,0]]`), los sets ganados por cada pareja, los totales de juegos y el ganador; los
documentos anteriores, con un solo `juegosA`/`juegosB`, se leen como un set de un partido, así que
no hubo que migrar nada.

El nivel no se mueve solo por ganar o perder: el factor de margen sale de **la parte de juegos que
se lleva el ganador sobre el total del partido**, sumando todos los sets, de 0,8 (ajustado) a 1,2
(paliza). Perder 0-6 0-6 0-6 mueve el nivel mucho más que perder 4-6 6-2 0-6, y ganar 6-0 6-0 más
que 7-6 7-6. No se usa el número de sets como factor porque ganar 2-0 siempre da «todos los sets»
y exageraría un partido igualado.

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
