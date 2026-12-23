# MPX Player para LG Smart TV (webOS)

**Es la misma app de Vega OS y Tizen OS** (`src/`, React Native) corriendo en el navegador del televisor LG con
[react-native-web](https://necolas.github.io/react-native-web/). Salió de la rama `tizenOS`; solo cambian las
piezas propias del equipo, que viven en `web/`: el reproductor (`<video>` de webOS), el control remoto LG, el
botón Atrás, el id del televisor y el empaquetado. Mismo panel, mismo diseño Netflix y mismas funciones que la
web, Android, Android TV, iOS, Windows, Roku, Vega OS y Tizen OS. Un cambio en `src/` de `vega-os` / `tizenOS`
se trae aquí con un `git merge`.

**Descarga:** pestaña **Releases › webos-latest** de este repositorio (`MPXPlayer.ipk`). GitHub Actions la
compila sola en cada cambio de la rama `webOS` (workflow `App webOS (LG)`), con la llave del panel del secreto
`PANEL_KEY` (la misma de Vega OS, Tizen e iOS).

**Dos versiones para la tienda de LG** (LG pide subir la Full HD y la HD), las dos de la misma rama y en el mismo
workflow, con la misma app (`com.mpxplayer.app`) y la misma versión:

| Versión | Release | Archivo | `resolution` en `appinfo.json` |
|---|---|---|---|
| Full HD | `webos-latest` | `MPXPlayer.ipk` | `1920x1080` |
| HD | `webos-hd-latest` | `MPXPlayer-HD.ipk` | `1280x720` |

La HD es el mismo `app.js`: la interfaz se escala sola al tamaño de la pantalla (`src/theme.ts`). Solo cambian
`appinfo.json` y el `viewport` de `index.html`, que `npm run build:hd` (`tools/build-webos.js --hd`) deja en
`dist-hd/`. `npm run build` sigue armando la Full HD en `dist/`.

## Novedades de la 1.4.0

- (1.9.3) **Multilistas y Explorar por partes (lo mismo que MPX Station 1.6.9 / 1.7.0).** Si el dueño las enciende en el panel (Perfiles › Multilistas), Ajustes muestra «Agregar / cambiar de lista de reproducción»: un recuadro por lista del equipo para cargarla, cambiarle el usuario y la contraseña o eliminarla (`src/screens/Lists.tsx`, acción `lists` de `login.php`). Explorar muestra primero la barra, después las carátulas y el resto al bajar (antes armaba todo el catálogo de golpe y el control se trababa). Con una ventana abierta, Atrás cierra solo la ventana (`Modal` en `web/shims/react-native.tsx`); con perfiles, Atrás en Cuenta lleva el foco a «Inicio» de la barra y abajo vuelve al primer ajuste. Con el ID del dueño sale el logo de la app (`tenant.own`).
- (1.9.2) **Filtro de canales en vivo:** un canal favorito de una categoría para adultos o bloqueada ya no sale en «Favoritos» ni se abre sin el PIN (como su categoría), y «Todos los canales» cuenta solo los canales que muestra (`liveCats` / `liveChannels` en `src/data/catalog.ts`; prueba en `tools/livefilter.test.js`).
- (1.9.1) **Carátulas primero del servidor IPTV:** la carátula de películas y series se pide primero a la dirección que da el servidor IPTV; la copia del panel (`api/imgc`) y `api/img.php` (que la busca en TMDB por el título) quedan como respaldo si esa falla o no hay. Así casi ninguna carátula pasa por el hosting del panel. Las de TMDB y los logos de canales siguen directo, como antes.
- (1.9.0) **Menos pedidos al panel (para que el hosting no bloquee la IP del cliente):** los géneros de Explorar (`api/genres.php`) y el filtro del perfil infantil (`api/kids_rate.php`) se piden de a un lote de 400 por vuelta, nunca los dos a la vez y nada con la app en segundo plano; la vuelta siguiente va a los 15 s si el panel contestó todo y, con títulos «wait», error o sin respuesta, a los 60 s (o el `retry` del panel), el doble en cada vuelta sin nada nuevo, hasta 10 min (`src/data/ratequeue.ts`). «En vivo ahora» sigue el `ttl` del panel, como mínimo 60 s (antes 20–30 s), y no pregunta con la app en segundo plano; el progreso mientras se reproduce se guarda como mucho cada 60 s por título (antes 30; al pausar, salir, terminar o cambiar de episodio, como siempre); el mismo GET al panel ya en curso (progreso, `sports_live`, `alerts`) se comparte en vez de mandarse otra vez (`cloud()` en `src/api/panel.ts`). Lo que se ve no cambia. Pruebas en `tools/genres.test.js`.
- (1.8.9) **El panel solo por su dominio:** la app ya no usa la puerta pública de Cloudflare (`mpxplayer.work`, un Worker solo para que los revendedores entren al panel, que puede cambiar o desaparecer): llama únicamente al dominio original del panel (guardado cifrado en la app), https y, si no contesta, http; se recuerda en el equipo el esquema que respondió (una puerta pública recordada de antes se ignora). Con un DNS elegido el panel también va por su dominio. Un POST por http que la redirección http→https del hosting reenvía sin cuerpo (400 `{"error":"Missing parameters"}`, el «Missing parameters» del login) ya no se toma como respuesta del panel: se sigue con el otro intento y no se recuerda ese esquema (`panel()` en `src/api/panel.ts`, pruebas en `tools/door.test.js`).
- (1.8.8) **DNS y puerta del panel:** la puerta que contestó (dominio o Cloudflare) se guarda en el equipo y el próximo arranque va directo (cada 6 h se vuelve a probar el dominio); primer intento con 8 s y los pedidos simultáneos usan la puerta que encontró el primero; con un DNS elegido el panel iba primero por Cloudflare (desde la 1.8.9 solo se recuerda el esquema del dominio); servidores DoH por IP; «Automático» prueba Cloudflare y luego Google si la línea http no contesta; el selector dice qué cambia de verdad en este equipo.
- (1.8.7) **Explorar: géneros también por TMDB:** «Netflix + Terror» o «Netflix + Anime» ya no salen vacíos cuando las películas solo están en la carpeta «Netflix»: al abrir Explorar se piden en segundo plano los géneros de TMDB de todo el tipo visible (primero la plataforma o carpeta abierta) a `api/genres.php` del panel (mismo pedido que `kids_rate.php`), se guardan por distribuidor (`genre_rate`, 30 días; 7 si no está en TMDB) y un título entra en el género también si TMDB se lo da; los chips de géneros cuentan esos géneros (`data/genrerate.ts`, `data/catalog.ts`). Las reglas de antes siguen.
- (1.8.6) **Ya no sale «No se pudo conectar con el panel» cuando sí hay internet:** si el dominio del panel no responde (DNS del proveedor, IP bloqueada en el hosting, certificado), la app prueba la puerta pública del panel de Cloudflare y se queda con la que funcione (desde la 1.8.9 ya no: solo el dominio del panel); una página de firewall o de error del hosting ya no se toma por respuesta del panel; un pedido que el panel toma por repetido se manda otra vez; el mensaje lleva la causa entre paréntesis (`panel()` en `src/api/panel.ts`).
- (1.8.5) **Ya no se queda en «El servidor no aceptó la conexión (código 200)»:** si el servidor de la línea que da el panel contesta sin la cuenta (no la rechaza), se prueban también los otros DNS del panel y, si uno entra, el panel lo guarda para la próxima vez. Antes el distribuidor tenía que borrar la línea para que el cliente volviera a entrar.
- (1.8.4) **Tema de prueba en colores sólidos:** sin degradados en los bloques ni en el destacado, para la revisión de la tienda LG.
- (1.8.3) **Tema de prueba con diseño nuevo:** tablero de colores en Inicio y secciones claras con pestañas.
- (1.8.2) **Explorar filtra por género dentro de una plataforma:** Netflix + Acción ya no da «No encontramos títulos». La plataforma sigue por categoría y el género va por título, como el web player: carpeta del género (`category_id` / `category_ids`), campo `genre` del servidor, mismo título en una carpeta del género, o «anime» en el nombre (`data/catalog.ts`).
- (1.8.1) **El aviso de bienvenida / vencimiento siempre con el foco:** el cartel de la campanita podía quedarse con el foco y «Entendido» no se podía pulsar; ahora el botón del aviso toma el foco al aparecer (y lo vuelve a pedir durante 1,5 s, `components/AlertDialog.tsx`, `nodeRef` de `Button`) y la campanita se esconde en el mismo momento (`App.tsx`).
- (1.7.6) **Guía sin solapes:** cada programa termina, como mucho, cuando empieza el siguiente (`cleanGuide` en `api/xtream.ts`, también en la guía del panel y en la completa de la guía dentro del canal): un programa de las 23:00 con un fin equivocado ya no queda «en vivo» a la 1 de la mañana. Prueba nueva en `tools/test-interface.cjs`.
- (1.7.7) **Deportes: canal del país de la emisión:** el panel manda el país de cada canal que transmite («ESPN 2» + «Honduras»); entre los canales del cliente con el mismo nombre se elige el de ese país, por su nombre o su carpeta (`preferCountry` en `data/sports.ts`). Antes ganaba el de nombre más corto, de otro país, y un partido de fútbol abría un canal que daba otra cosa (MotoGP). Las horas siguen siendo las del dispositivo (el panel manda la hora en UTC).
- (1.7.8) **Mi lista sin canales en vivo y avisos de programas:** la sección Mi lista del menú muestra solo películas y series (los canales marcados se ven en los favoritos de TV en vivo, `screens/MyList.tsx`); cada pedido a `api/alerts.php` lleva la app (`platform`, en `cloud()` de `api/panel.ts`): con un token viejo sin ella el panel contestaba «enabled: false» y el aviso de un programa no se guardaba.
- (1.7.9) **Reparto y títulos en cualquier escritura:** 26 fuentes Noto más dentro de la app (`fonts/intl-<id>.woff2`, con su `unicode-range` en `index.html`): tibetano, mongol, siríaco, thaana, n'ko, tifinagh, vai, adlam, bamum, cheroqui, silábico canadiense, yi, ol chiki, javanés, balinés, sundanés, meitei, tai viet, cham, tai le, nuevo tai lue, tai tham, lepcha, limbu, buginés y batak; solo se cargan si un texto las usa.
- (1.8.0) **En vivo ahora, campanita y Deportes:** las tarjetas de «En vivo ahora» se ven como cancha con escudos y marcador (antes salían como carátulas vacías: `isItem` tomaba por título cualquier cosa de tipo `live`; ahora solo las que tienen `id`); la campanita del menú de arriba se puede elegir (la lupa ya no corta la derecha: la campanita es la última, `Main.tsx` / `Bell.tsx`); en Deportes, Atrás desde la lista lleva al menú de arriba, abajo lleva a Hoy / Mañana / Finalizados y las disciplinas, y abajo otra vez vuelve al evento donde estaba (`focusKey` en `Sports.tsx`), como Roku y Android.
- (1.7.5) **Guía en vivo sin la lista al ver la programación:** en la guía dentro del canal (◀ en un canal), al pasar a la programación con ▶ la columna de canales de la carpeta se esconde: la programación y los días pasan a la izquierda y la descripción del programa queda más ancha; ◀ vuelve a la lista con el foco en el canal (`LiveGuidePanel.tsx`). Un canal sin programación deja la lista a la vista.
- (1.7.4) **Guía dentro del canal en una sola vista:** ▶ desde un canal ya no cambia de pantalla: pasa el foco a lo de ahora en su programación (de ayer a pasado mañana); recorriéndola, la marca de color de los días sigue al día del programa (bajar a mañana marca Mañana) y elegir un día lleva la lista a ese día; ◀ vuelve al mismo canal. Las barras de avance y la marca usan el color del panel (distribuidor o dueño) y EN VIVO va al final de la fila. OK: el de ahora pone el canal, uno terminado dice «Este programa ya terminó» y uno que viene activa su aviso en la nube como los partidos (`setProgramReminder`, id `tv:canal:inicio:fin`): avisan el celular y Windows, y la campanita lo muestra (empieza en N min, empezó, terminó).
- (1.7.3) **Guía dentro del canal, como Android TV:** ◀ en un canal abre tres columnas sobre el video: los canales de la carpeta (su nombre arriba) con el logo, el número, lo que da cada uno ahora en amarillo («Sin información» sin guía) y su avance; al centro la programación del canal enfocado (lo de ahora en amarillo, con el día cuando cambia) y a la derecha el recuadro con la descripción (título, horario, avance, minutos que quedan y sinopsis). ▶ sobre un canal abre su guía: los programas del día (el de ahora con ▶ EN VIVO), la columna de días (de ayer a pasado mañana, hoy marcado) y la descripción del elegido; ◀ o Atrás vuelven a la lista y OK ve el canal (`components/LiveGuidePanel.tsx`; lo de ahora sale de la guía del panel por lotes de 400 canales y la completa de `get_simple_data_table`, `data/liveGuide.ts`; pruebas en `tools/test-interface.cjs`).
- (1.7.2) **Atrás desde las filas, como Android TV:** con perfiles, recorriendo las filas de Inicio / Series / Películas el menú de arriba sigue escondido y queda solo la fila; Atrás ahora además lleva el contenido de vuelta al destacado (antes quedaba abajo y al bajar desde el menú se volvía a las filas): baja el menú con el foco y desde ahí se llega a los botones del destacado (`Main.tsx` pasa `back` a `Browse.tsx`, que llama a `toHero`).
- (1.7.1) **Deportes: sin recordatorio en los partidos en vivo:** «Recordarme este partido» solo aparece antes de que empiece (uno que ya se juega no tiene nada que recordar; `remindOpt` en `Sports.tsx`).
- (1.7.0) **Carga del perfil con porcentaje, como Roku:** el circulito muestra el **porcentaje** (películas, series y canales, un tercio cada uno; `ProfileEnter.tsx`) y la carga espera a que esté todo, como mucho 90 s (antes 15): al entrar no queda nada cargando. El catálogo ya empieza a bajar con la pantalla de perfiles. El ojito de la contraseña ya alternaba bien (al lado del campo y «Mostrar / Ocultar» en el teclado).
- (1.6.9) **Entrada al perfil:** la carga del perfil elegido pasa a ser una capa de la app (`ProfileEnterLayer` en `App.tsx`, `src/components/ProfileEnter.tsx`): el avatar va al centro con el circulito mientras todo se arma y, con todo listo, Inicio aparece por debajo y el avatar va animado a su lugar en la barra (arriba a la izquierda) mientras el fondo se desvanece (antes la pantalla de carga se quitaba de golpe).
- (1.6.8) **Acerca de y letras de todas las escrituras:** **Cuenta › Acerca de** (al final) con los términos y condiciones de MPX Player en los 4 idiomas (solo un reproductor: no da listas ni contenido; cada distribuidor responde por lo que transmite y las denuncias van al servidor que lo transmite; `src/components/AboutModal.tsx`). Títulos, sinopsis, reparto y biografías en cualquier escritura (chino, japonés, coreano, árabe, hebreo, hindi, tailandés…): fuentes Noto en `webos/fonts/` (`index.html`) que el televisor solo carga para las letras que su fuente no tiene; ya no se ven cuadritos.
- (1.6.7) **Deportes: los favoritos primero y más canales:** los partidos **en vivo** de los **Eventos favoritos** (Cuenta) salen primero, después los del **Deporte favorito** y luego todo lo demás, cada grupo en su orden; con el chip de un deporte, sus eventos favoritos primero (`favoritesFirst` en `src/data/liveTv.ts`; no se quita nada, solo con perfiles; `tools/favfirst.test.js`). Más partidos en vivo con canal gracias al panel: con la clave de pago de TheSportsDB consulta la API v2 (todo lo televisado del día y de los países de los clientes, y cada partido en vivo sin canales uno por uno).
- (1.6.6) **Deporte y eventos favoritos en la nube, partidos terminados y títulos limpios para TMDB:** Cuenta › **Deporte favorito** y **Eventos favoritos** se guardan en la nube del panel por línea y perfil (`api/alerts.php` `prefs`, `savePrefs` en `src/data/liveTv.ts`): lo elegido en Roku, Android, el celular o la computadora aparece aquí y al revés (la primera vez se sube lo que la TV tenía; Cuenta e Inicio piden lo último, también al cambiar de perfil). Los partidos terminados (después de penales, cancelados, abandonados…) ya no salen «EN VIVO». Los fondos, la sinopsis y el reparto de TMDB buscan el título limpio como el panel, Roku y Android (`src/lib/tmdbTitle.ts`: «NETFLIX - …», «|LAT| …», temporadas, emojis; 24 casos en `tools/title_clean_vectors.json`) y, si no lo encuentran entero, sin el subtítulo.
- (1.6.5) **Deportes con todos los deportes del panel, en un recuadro:** los filtros de Deportes ya no salen solo de los partidos de hoy (fútbol, béisbol y básquetbol casi siempre): aparecen **todas las disciplinas que encendió el dueño o el distribuidor** (`sports` de `api/sports.php`: rugby, hockey sobre hielo, snowboard…), primero las que tienen partidos. En vez de una fila larga van en un **recuadro translúcido**, en varias líneas, con botones rectangulares como en el escritorio; el control se mueve entre ellos con las flechas y baja a los partidos como siempre.
- (1.6.4) **Eventos favoritos, Explorar y tarjetas translúcidas:** «Ligas favoritas» pasa a **Eventos favoritos** y también trae las copas internacionales y de selecciones que manda el panel (`cups` de `api/sports.php`: Champions, Europa League, Libertadores, CONCACAF, Mundial FIFA…) aunque esa semana no jueguen; sin deporte favorito pide elegirlo primero. Explorar ya no tiene el botón «Categorías» (una carpeta solo llega por su «Ver todo») y el orden suma **Z - A**. La tarjeta «Ver todo» del final de las filas es translúcida con borde fino (no un bloque sólido) y «Ir a Deportes» es el estadio de Deportes en miniatura, translúcido, con el texto encima.
- (1.6.3) **Campanita con aviso y OK:** al entrar a la app, al volver a ella y al pasar de una página a otra, si hay un aviso nuevo de hoy de un equipo favorito o de un partido marcado, baja desde la campanita un cartelito con una flechita, los avisos y **OK**: el foco va a OK y, con OK o Atrás, el cartel se va y el foco vuelve exactamente a donde estaba (el menú o la carátula). Cada aviso sale una vez por fase (el mismo partido vuelve a avisar cuando empieza y cuando termina), nunca encima del aviso del panel ni con una ficha o el reproductor abiertos. Con OK sobre la campanita se abre **Notificaciones** con los avisos de hoy o «No hay notificaciones.»; al cerrarla el foco vuelve a la campanita. Antes el mensajito salía una sola vez, 7 segundos, sin poder enfocarlo, y Atrás no cerraba la lista en la TV web.
- (1.6.2) **«Ver todo» lleva a Explorar, como el web player:** cada fila abre Explorar con su filtro (Top 10 = «Mejor valorados», películas / series recientes = «Agregados recientemente», «Lo mejor de…» y las tarjetas de plataforma = esa plataforma, los géneros = ese género, una carpeta = esa carpeta); el Top 10 ganó su «Ver todo». Continuar viendo y Mi lista siguen con su cuadrícula y «Series / Películas para ti» abren su sección. Explorar tiene el selector **Ordenar** con solo las tres opciones del web player: Agregados recientemente, A - Z y Mejor valorados. Abierta desde «Ver todo», Atrás vuelve a la fila.
- (1.6.1) **Deportes en la hora del equipo:** la hora de cada partido, Hoy / Mañana / Finalizados, Equipos / Selecciones y la campanita siempre en la zona horaria de la TV; si un panel viejo o una agenda guardada traen la zona del panel (`o` / `tzo`) se ignora, así nadie ve el horario corrido.
- (1.6.1) **Ligas favoritas:** en Cuenta, debajo de «Deporte favorito», se eligen varias ligas (las de la agenda y las de los próximos 21 días; primero las que juegan hoy, con cuántos partidos tienen; con un deporte favorito, solo las de ese). Con alguna elegida, «En vivo ahora» de Inicio solo muestra partidos de esas ligas (por línea y perfil; al cambiar de deporte se quitan las de otro).
- (1.6.0) **Géneros de Películas con su fondo:** con el foco en un género cuyo destacado todavía no tiene imagen horizontal se queda el último fondo (y su carátula a la derecha) hasta que llega la de TMDB; antes se estiraba su carátula de fondo y en Películas se veía borrosa.
- (1.5.9) **La tarjeta del partido abre el menú de canales y un buscador de canales más preciso:** en Inicio, al presionar una tarjeta de «En vivo ahora» se abre el **mismo menú que en Deportes** (el canal automático, los canales que lo transmiten, los de la guía, el de los equipos, buscar canales por equipo y escribir otro nombre; `src/components/LiveMenu.tsx`); antes abría solo la primera coincidencia. La **píldora roja del minuto** queda en una línea y nunca se sale. **Buscador de canales** (`src/data/sports.ts`, ideas de los emparejadores de IPTV como Stream-Mapparr): «+» es «plus» («ESPN+» ya no da «ESPN»; «Movistar+ LaLiga» encuentra «Movistar LaLiga»), números en palabra como cifra, más etiquetas que no cuentan (HDR, FD, 2160p, 1080i, Full HD, East/West, ENG, RAW) y, como último recurso, el parecido de Levenshtein entre las palabras ordenadas («TyC Sport» = «TyC Sports») solo con los mismos números y más estricto con los nombres cortos. Pruebas: `tools/channels.test.js`.
- (1.5.8) **Deporte favorito, géneros con dibujo y plataformas sin parpadeo:** **Cuenta › Deporte favorito** (solo con perfiles): «Todos los deportes» o una de las disciplinas que da el panel; «En vivo ahora» de Inicio solo con esa (por línea y perfil). **Agregar equipo** con todas las disciplinas, ordenadas. En **Películas** y **Series** las tarjetas de **Géneros** llevan un dibujo de líneas del género (`assets/image/genre_*.png`), el nombre abajo a la izquierda y el **póster del título más destacado** del género (Top de la semana de TMDB o el mejor calificado), que va de fondo con el foco. Con perfiles y partidos en vivo del panel, **las tarjetas de plataformas ya no aparecen al entrar para irse después** (hasta que el panel contesta vale lo de la última vez). Eventos de Deportes un poco translúcidos. Explorar guarda las fichas ya armadas (la lupa abre al momento). `src/version.ts` vuelve a decir la versión real (decía 1.5.4).
- (1.5.7) **Peleas y carreras siempre con su póster:** combate, boxeo, lucha (WWE), motor, golf, ciclismo y atletismo van siempre como evento en «En vivo ahora» (la disciplina, el nombre y su póster, sin marcador), también cuando TheSportsDB pone a los dos boxeadores como local y visitante.
- (1.5.6) **Carga al elegir el perfil, Explorar con Categorías, «En vivo ahora» después del Top 10 y eventos sin equipos:** al elegir el perfil el avatar queda al centro con el circulito **al menos 5 s** (si el catálogo todavía carga, hasta que termine, como mucho 15 s) mientras se preparan «En vivo ahora» (apenas hay canales) y Explorar; al entrar, Inicio y la lupa salen al momento. **Explorar:** el orden de cada combinación queda en memoria hasta que cambie el catálogo; «Agregados recientemente» pasa a ser **«Categorías»**, que despliega las carpetas del servidor IPTV (con «Todo», las de películas y las de series) y la cuadrícula muestra esa carpeta, como el selector de Películas / Series del web player (sin géneros ni plataformas mientras hay una elegida). **Inicio:** «En vivo ahora» va **después del Top 10**; las plataformas, si se habilitan en Cuenta, vuelven a su lugar de siempre (antes del Top 10). **Eventos sin equipos** (peleas, boxeo, WWE, carreras): la tarjeta muestra la disciplina y el nombre del evento, con su póster en pequeño si lo tiene, sin escudos ni marcador; con el foco el póster va en grande de fondo (sin póster, el estadio solo, sin «VS»).
- (1.5.5) **Explorar, Equipos favoritos, campanita y mejor canal para cada partido:** con perfiles la lupa abre **Explorar**, igual que `browse.php` del web player en horizontal (título y subtítulo sobre el degradado, Todo / Películas / Series, Agregados recientemente / A - Z / Mejor valorados, «Filtrar por título…», total, chips de géneros y de plataformas y la grilla); al abrirla el foco entra en «Filtrar por título…», de vuelta de una ficha queda en la carátula que se abrió y Atrás lo devuelve a la lupa de la barra. **Cuenta › Equipos favoritos** (solo con perfiles, no infantil): la lista (OK quita uno) y «+ Agregar equipo» (deporte → liga o selecciones → equipo, de `api/sports_fixtures.php` y la tabla), guardados en la nube con `api/alerts.php` `set_teams`; avisa que las notificaciones solo las da la app del celular (Android o iOS). **Campanita** en la barra junto a la lupa: al entrar, si hoy juega un equipo favorito o un partido marcado, baja un mensajito 7 s («¡En vivo! Real Madrid 1-0 Barcelona», «Hoy 20:00: …», «Final: …»), punto rojo mientras haya avisos y con OK la lista de hoy (se vuelve a mirar cada 10 min). Deportes: «ESPN» encuentra «ESPN 1» y, sin canal de transmisión, el partido usa los canales que **suelen transmitir** a su local o su liga (`tvh` del panel, «suele transmitirlo»), nunca en «En vivo ahora».
- (1.5.4) **Fondo al enfocar un partido:** con el foco en un partido de «En vivo ahora» la portada muestra la imagen del evento (TheSportsDB) y, si no la hay, el estadio sin personas con los dos escudos grandes y «VS» (antes la cancha dibujada): nunca queda en negro ni con el último póster de una película.
- (1.5.3) **Marcador siempre en una línea:** en la lista de Deportes y en «En vivo ahora» el marcador («2 - 1», «102 - 98») queda siempre entero entre los dos equipos, nunca un número encima del otro; si no cabe, se acortan los nombres de los equipos.
- (1.5.2) **20 partidos, Finalizados y recordatorio con tiempo (solo con perfiles):** «En vivo ahora» trae hasta **20** partidos, primero los que se juegan y después los **próximos** de las 24 h siguientes con su hora (`api/sports_live.php?next=1`), y al final la tarjeta **Ir a Deportes** (estadio con el color de la app; abre Deportes). Un partido que termina sale de la fila. En Deportes, junto a Hoy / Mañana, la pestaña **Finalizados** con los eventos de hoy ya terminados (el último primero; se vacía a las 00:00 de la zona del panel) y **Hoy** queda con los que se juegan y los que no empiezan. «Recordarme este partido» solo se activa si faltan **más de 5 minutos** (si no, lo explica; el panel también responde 409 `too_late`). Código: `src/data/liveTv.ts`, `src/components/LiveTile.tsx`, `src/lib/goto.ts`.
- (1.5.1) **Deportes con perfiles (todo solo con los perfiles activos):** fila **«En vivo ahora»** en Inicio (en el lugar de las plataformas) con los partidos que se juegan y los que empiezan en 5 minutos o menos (`api/sports_live.php?soon=1`), y con equipos favoritos (los que se eligen en el celular o la computadora) todos los de hoy de esos equipos; cada tarjeta con la cancha del deporte, escudos, marcador, minuto y el canal exacto del cliente (OK lo abre). Con el foco en un partido la portada muestra su imagen o la cancha con los dos escudos lado a lado (sin nada de eso, el último fondo). **Recordatorio en la nube:** en Deportes, al elegir un partido, «🔔 Recordarme este partido» (también para los de otro día) lo guarda en el panel (`api/alerts.php`, por línea y perfil) y avisa que hay que tener la app de la marca (la del distribuidor o la del dueño) en el celular, que es la que notifica. **Cuenta › Habilitar tarjetas de plataformas** (si el distribuidor las tiene): vuelven debajo de «En vivo ahora». **Fondo de Deportes:** estadio de noche en 4K sin personas (`assets/image/sports_bg.jpg`) bajo el color de la app. Código: `src/data/liveTv.ts`, `src/components/LiveTile.tsx`.
- (1.5.0) **Elegir perfil:** al elegir un perfil su avatar va al centro de la pantalla con el nombre y el circulito girando, y recién entonces se arma lo de ese perfil (en el infantil, el filtro del catálogo, lo que más tarda): la pantalla ya no queda trabada un par de segundos (`src/components/ProfileEnter.tsx`, `src/screens/Profiles.tsx`).
- (1.4.10) **Revisión de LG QA2026111927245 («App icon background color and tile color do not match», 1.3.11):** el
  `appinfo.json` y los iconos del paquete ya coincidían (`iconColor` #000000 y fondo #000000), pero en LG Apps el mosaico
  usa el **icono de 400x400 que se sube en Seller Lounge**, no los del `.ipk`, y ese no estaba en el repositorio. Ahora
  los tres salen del mismo generador (`tools/lg-icons/make-lg-icons.py`, logo con colores planos y el nombre en Inter
  Bold sobre el color exacto de `iconColor`): `webos/icon.png` 80x80, `webos/largeIcon.png` 130x130 y
  `webos/store/appIcon-400.png` 400x400 (PNG RGB opacos, sin perfil de color). `npm test` comprueba que el fondo de los
  tres sea `iconColor` (`tools/lg-icons.test.js`) y el workflow publica `appIcon-400.png` junto al `.ipk`. **En Seller
  Lounge hay que reemplazar el App Icon por `appIcon-400.png`**; sin eso LG vuelve a ver el fondo anterior.
- (1.4.9) **Actualizar catálogo (como Roku):** Cuenta › «Actualizar catálogo» (antes «Recargar catálogo») vuelve a bajar películas, series y canales del servidor IPTV sin vaciar lo que se ve: cada lista se cambia al llegar y, si el servidor no contesta una, se conserva la anterior; avisa «Actualizando el catálogo…» y al terminar «Catálogo actualizado» (`reloadCatalog()` en `src/state.ts`). Antes la pantalla quedaba vacía cargando todo de nuevo.
- (1.4.8) **Perfil infantil con la lista de títulos para niños (reglas v3 del panel):** las reglas traen `kids_titles` (unos 700 títulos: Shrek, Toy Story, Paw Patrol, Bob Esponja, Pokémon…): un título así cuenta como de una categoría de niños aunque esté en «Estrenos», sin ganar nunca a las listas de bloqueo ni al «no» de TMDB. Se mira solo sin género o con género de niños, familia o animación (o en una categoría de Disney o familia) y se guarda por nombre (`kidsTitle()` en `src/lib/kids.ts`). La copia de fábrica `src/lib/kidsrules.ts` es la v3 del panel, generada desde `includes/kids_rules.php`.
- (1.4.7) **Logo de la marca en los canales sin logo:** un canal en vivo sin logo, o cuyo logo no carga, muestra el logo de la marca en la lista de canales, la vista previa y el reproductor: el de la app sin distribuidor, el del distribuidor con su número y ninguno si el distribuidor no tiene logo, como la web player y Android (`ChannelLogo` en `src/components/ui.tsx`).
- (1.4.6) **Cerrar sesión no vuelve a entrar solo y botón «Verificar activación» (como Roku):** después de cerrar sesión
  (Cuenta, «Salir» de «¿Quién está viendo?» o el tema de prueba) el inicio de sesión no le pregunta al panel ni entra
  solo; la entrada automática solo pasa al abrir la app. **Verificar activación** pregunta al panel (`check_mac`) si el
  equipo tiene una línea y, si la tiene, entra; si no, avisa que el equipo aún no está activado. Al entrar escribiendo
  usuario y contraseña la app manda `replace: 1` en `submit_url` y el panel deja la MAC solo con el usuario nuevo
  (`signedOutByHand` / `logoutByHand` en `src/state.ts`, `src/screens/Login.tsx`, `panelSubmit` en `src/api/panel.ts`).
  Probado en Chromium contra un panel de prueba (abrir, sin activar, activar, cerrar sesión, otro usuario, volver a abrir).
- (1.4.5) **Avatares redondeados:** el avatar del perfil de la barra, los de «¿Quién está viendo?» y los del editor llevan el
  radio también en la imagen (`borderRadius` en el `Image`): en Vega la caja redondeada con `overflow: hidden` no
  siempre recortaba la imagen de adentro y el avatar se veía cuadrado. El oscurecido de «Administrar perfiles» y la
  etiqueta «Niños» siguen la misma curva.
- (1.4.4) **Foco del menú de arriba que se iba a las filas:** después de bajar por las filas y volver al menú con Atrás,
  izquierda desde «Inicio» bajaba a una carátula (las filas de arriba quedan detrás de la barra, a la misma altura y más
  cerca que el avatar) y para llegar al avatar (Cambiar perfil, Administrar perfiles, Cuenta) había que subir toda la
  página. Ahora izquierda desde «Inicio» va siempre al avatar y derecha desde el avatar a «Inicio» (`Focusable` con
  `nextLeft` / `nextRight`: en Vega el `nextFocusLeft/Right` del foco del sistema, en webOS y Tizen `data-next-*` que lee
  `web/spatial.ts`). En los extremos del menú (sin avatar a la izquierda; la lupa o el usuario a la derecha) el foco se
  queda en el menú en vez de bajar a una carátula escondida.
- (1.4.3) **Fondo de «¿Quién está viendo?» como Netflix en el televisor:** la imagen vuelve a ocupar toda la pantalla
  (en una caja arriba a la derecha quedaba chica y con demasiado color liso). El color del tema entra con un degradado
  suave desde el borde izquierdo (más oscuro en el borde; detrás de los perfiles la imagen se sigue viendo, más oscura)
  hasta el 65 % del ancho, y abajo y arriba solo un sombreado leve. El título y los nombres de los perfiles llevan una
  sombra para leerse siempre. En Vega los degradados usan imágenes blancas con la misma curva suave que la web
  (`assets/image/shade_*.png`, teñidas con el color del tema). Sigue cada 10 s.
- (1.4.2) **Fondo de «¿Quién está viendo?» más chico, con degradado y cada 10 s:** la imagen ya no cubre toda la
  pantalla: va en una caja de 1320×742 (16:9) arriba a la derecha y el color del tema entra suave por su borde izquierdo
  (donde están los perfiles), por abajo y un poco por arriba; la versión y el nombre del destacado quedan sobre el color
  liso. En Vega los degradados no se veían: `Shade` dibujaba la imagen del paquete con la medida de su archivo (4 px de
  alto o de ancho) cuando el estilo no traía alto y ancho; ahora va dentro de una caja con el tamaño pedido (eso también
  arregla el degradado de la barra de arriba en Vega). Cada destacado se ve **10 s** (antes 5).
- (1.4.1) **Fondo de «¿Quién está viendo?» sin bordes rectos y con los destacados de la semana:** la imagen cubre toda la
  pantalla (antes medía 1600×900 pegada arriba a la derecha y en el televisor se veían sus bordes izquierdo e inferior como
  líneas rectas) y el color del tema entra suave desde la izquierda, abajo y arriba (`Shade`). Van pasando **15 a 20
  títulos** del trending semanal de TMDB (películas y series con fondo, sin repetir; la página 2 solo si en la 1 no
  llegan a 15), **5 s cada uno**, con un fundido de 0,7 s que empieza cuando la imagen nueva ya cargó, y después del
  último vuelve el primero (`src/components/BackdropSlides.tsx`, `weekHighlights` en `src/api/tmdb.ts`). El nombre y la
  calificación de abajo a la derecha son los del fondo que se ve. Prueba: `npm test (tools/highlights.test.js)`.
- **Perfiles como Netflix** (con los perfiles encendidos en el panel y una línea de 2 o más conexiones; contrato en
  `docs/PERFILES.md` del panel). Al entrar, **«¿Quién está viendo?»**: perfiles en columna a la izquierda (los 5 entran),
  el título arriba al centro, «Salir» arriba a la izquierda, el logo arriba a la derecha, «Administrar perfiles» debajo
  de los perfiles, de fondo lo más destacado de la semana de TMDB con solo su nombre y su calificación, y la versión
  abajo a la izquierda. El foco empieza en el último perfil usado en el televisor. Todo con el control: el PIN con un
  teclado numérico de la app y el nombre con `KeyboardModal` (nunca un campo del sistema).
  - **PIN de 4 números** (se comprueba en el panel y nunca se guarda en el televisor) y «¿Olvidaste el PIN?» con la
    contraseña de la línea. **Administrar:** nombre, avatar (la lista del panel), bloquear / cambiar / quitar el PIN y
    eliminar (nunca el principal; se recupera 7 días con el mismo nombre exacto). «Agregar perfil» solo si la línea
    admite más.
  - **Cada perfil con lo suyo:** `profile` en cada llamada a `progress.php` (`cloud()` en `src/api/panel.ts`);
    Continuar viendo y Mi lista se leen otra vez al cambiar. Si el perfil ya no existe (eliminado en otro equipo) el
    panel contesta 410 y la app vuelve a «¿Quién está viendo?».
  - **Perfil infantil** (solo al crear): solo contenido para niños y de Disney en Inicio, Películas, Series, búsqueda,
    Top 10 y actores; TV en vivo solo con las categorías de niños (si no hay, desaparece) y sin Deportes. Lo que no pasa
    el filtro no se abre aunque llegue por otro camino. Las listas las manda el panel (`kidsRules`, con una copia de
    fábrica en `src/lib/kidsrules.ts`) y lo dudoso se ve solo con el visto bueno de TMDB (`api/kids_rate.php`, en
    segundo plano: `src/data/kidsrate.ts`). El catálogo guardado es siempre el completo; el filtro es una vista aparte
    (`catalog.kidsOn`), así el principal nunca ve el catálogo recortado.
  - **Barra con perfiles:** el avatar del perfil a la izquierda («Cambiar perfil», «Administrar perfiles», «Cuenta»), el
    menú al centro y el logo a la derecha. Con los perfiles apagados, una conexión o una DEMO, la app es la de siempre.
- **Barra de arriba sin franja negra** (solo con los perfiles encendidos por el dueño en el panel): en Inicio, Series y
  Películas el menú va encima del destacado solo con un degradado suave detrás de las letras (como Android TV) y **se
  esconde al bajar** a las filas (sube y se desvanece); vuelve al subir o con Atrás.
- **Todo lo nuevo solo con los perfiles encendidos:** apagados (o una línea DEMO), la app, la barra (con su franja) y
  el inicio de sesión son los de siempre. Si la última vez estaban apagados, después de iniciar sesión la app entra a
  Inicio enseguida (sin esperar al panel) y lo que conteste el panel vale para el próximo inicio: si el dueño los
  enciende, se ven desde la próxima vez que se abra la app, nunca con un salto en pleno uso (`pf_on|<línea>`).
- **Inicio de sesión de a una DNS** (regla de `docs/LOGIN-SERVIDORES.md` del panel, para que XUI no bloquee la IP):
  primero la DNS con la que ese usuario entró la última vez en el televisor, después de a una y parando en la primera
  que acepta, una vez por servidor, https solo si en http no contestó nadie, y pasados 20 s lo que falta a la vez. Si
  no contesta ninguna, se avisa al panel (Errores de las apps). Antes probaba todas las DNS, en http y https, a la vez.
- Pruebas: `tools/profiles.test.js` (filtro infantil con los ejemplos del panel e inicio de sesión de a una DNS) y la
  app compilada en Chromium contra un panel de prueba (pantalla, agregar con el teclado de la app, perfil infantil,
  `profile` en `progress.php`, PIN equivocado y correcto, Mi lista por perfil, perfil eliminado en otro equipo,
  perfiles apagados). Falta verlo en un televisor LG.

## Novedades de la 1.3.19

- **La lupa de las plataformas abre el teclado de la app** («Ver todo» de Netflix, Disney+, etc.), como Buscar e Iniciar sesión. Era el último lugar con el campo de texto del televisor LG: el teclado del sistema se quedaba con las flechas y, al volver a la lupa con el control, podía abrirse solo (el mismo error que se vio en Android TV). Ahora: OK en la lupa abre el teclado de la app, las carátulas se filtran mientras se escribe y, al cerrarlo con Listo o con Atrás, el foco baja a la primera; lo escrito queda junto a la lupa (✕ lo borra). `Grid.tsx` (`KeyboardModal`, `focusFirst`). Probado en Chromium con la pantalla real y el control simulado: ningún campo del sistema en todo el recorrido. Falta verlo en un televisor LG.

## Novedades de la 1.3.18

- **TV en vivo como Roku y Vega OS: la pantalla grande hereda la miniatura y al salir vuelve a ella, sin cortes.** OK en un canal lo pone en la miniatura; OK otra vez lo abre en pantalla grande con **el mismo reproductor** (no se cierra ni se vuelve a pedir el canal: la imagen y el sonido siguen, también si la miniatura todavía conectaba). Al salir con Atrás, ese mismo reproductor vuelve a la miniatura del canal que sonaba (también si se cambió con ▲▼ o con la lista de la carpeta ◀ dentro de la pantalla grande) y el foco queda en ese canal. Antes la miniatura se cerraba al abrir la pantalla grande y el canal se volvía a conectar dos veces (al entrar y al salir).
- Cómo: `src/player/preview-session.ts` (`handPreview` / `offerPreview` / `takePreview` al agrandar, `offerReturn` / `takeReturn` / `dropReturn` al volver, `markLiveOrigin` / `takeLiveOrigin`), `LivePreview.tsx` (entrega y recibe el reproductor), `Player.tsx` (lo hereda, `setHooks`, y al cerrarse lo devuelve; Atrás ya no lo pausa), `Live.tsx`. El `<video>` nunca sale de la página en el traspaso: `VideoPlayer.park()` (`web/shims/w3cmedia.tsx`) lo deja «estacionado» en el mismo lugar y tamaño mientras la otra pantalla se dibuja y la superficie nueva lo mueve con un solo `appendChild` (quitarlo de la página lo pausa); `clearSurfaceHandle` solo lo quita de su propia superficie. Si nadie lo toma, se oculta a los 1,5 s y se cierra a los 4 s.
- Arreglo de la miniatura: ahora avisa al reproductor que ya suena (`onPlaying`); antes, a los 12 s, el respaldo del lector de la app reabría un canal que el televisor ya estaba mostrando.
- Probado en Chromium con las pantallas reales (TV en vivo + reproductor) contra un servidor IPTV de prueba: un solo `<video>` en todo el recorrido miniatura → pantalla grande → ▼ / lista de la carpeta → miniatura, sin pausas, recargas ni esperas y el tiempo del canal corriendo sin saltos; pruebas de `preview-session.ts` en `tools/preview.test.js`. Falta verlo en un televisor LG.

## Novedades de la 1.3.17

- **Buscar como en Vega, Tizen y Android:** el recuadro ya no es el campo de texto del televisor (el teclado de LG se quedaba con «Siguiente» / «Listo» y no se cerraba, y al volver con Atrás el foco bajaba por la pantalla sin quedar en nada). Ahora abre el teclado de la app: los resultados aparecen mientras se escribe y, al cerrarlo con Listo o con Atrás, el foco queda en el primer resultado. Al abrir un resultado y volver, el foco regresa a ese mismo resultado (también en «Ver todo»). `Search.tsx`, `KeyboardModal.tsx` (`onChange`), `ItemGrid` en `Grid.tsx`, `preferred` en `PosterTile`.

## Novedades de la 1.3.16

- **Número del equipo que no cambia al reinstalar**: el número («MAC») que queda registrado en el panel sale del **LGUDID** de LG (`luna://com.webos.service.sm/deviceid/getIDs`, la función oficial de LG para identificar el televisor, webOS TV 3.0 o posterior), que no lo guarda la app: es el mismo aunque se desinstale y se vuelva a instalar. Cambios de esta versión (`src/lib/deviceid.ts`):
  - Si el televisor no daba su identificador en la primera apertura, la app creaba un número al azar y **lo dejaba para siempre** (cambiaba al reinstalar y el cliente creía que le habían borrado la cuenta). Ahora ese número queda marcado y, en cuanto el televisor da el suyo (y todavía no se inició sesión), se cambia por el fijo. Si el televisor no contesta al abrir, se le vuelve a pedir en segundo plano (3 intentos, `platform.ts`).
  - **Con el panel** (`api/login.php` acción `device_id`, `includes/device_alias.php`): el identificador del televisor es su «clave fija». La app ya instalada la deja anotada junto al número que usa (también si es uno al azar de una versión anterior) y una instalación nueva pregunta con esa clave y recibe el número con el que el televisor ya estaba registrado: entra con su línea sin escribir usuario y contraseña. Una consulta por clave, distribuidor y número (como mucho 4 s antes del primer `check_mac`); con un panel sin la función todo sigue como antes.
  - El número ya guardado nunca se cambia por otro: el panel lo tiene registrado. Prueba: `node --test tools/test-deviceid.cjs`.

## Novedades de la 1.3.15

- **Índice compartido (más rápido):** en películas y capítulos MP4 con el índice (moov) al final, el lector de la app (cambio de audio y subtítulos, `mp4mse.ts`) y la lectura de los idiomas (`probe.ts`) usan el índice que otro equipo (Vega, Roku, Android, la web) dejó en la VPS / VDS de la línea (`api/vidx.php` del panel, `sharedindex.ts`): al servidor IPTV no se le piden los 3-10 MB del final del archivo. Si no lo tiene, el que lee la app se le deja para los demás. Un índice de otro archivo (otro tamaño) se descarta. El reproductor del televisor lee el archivo él mismo (eso no cambia); sin VPS / VDS todo sigue igual.

## Novedades de la 1.3.14

- **Plataformas**: el logo de cada plataforma se ve con las esquinas redondas y el borde de selección queda encima del logo (antes el logo, de tamaño fijo, tapaba el borde y se veía cuadrado; `Tiles.tsx`).

## Novedades de la 1.3.13

- **Control parental como Roku** (Cuenta): «Canales y categorías para adultos» (Ocultos / Visibles; mostrarlos pide el PIN), «Bloquear categorías» (con el PIN, una lista por Películas, Series y TV en vivo: OK bloquea o desbloquea; las bloqueadas se ocultan y piden el PIN, `CategoryLock.tsx`, `blocked_cats`) y «Contenido protegido en esta sesión» (Bloqueado / Desbloqueado: con el PIN se ve todo hasta cerrar la app). Mostrar adultos ya no desbloquea todo de paso. El PIN es el del panel (0000 de fábrica), también con distribuidor.

## Novedades de la 1.3.12

- **Control parental:** el diálogo del PIN de control parental (Cuenta › «Ocultar contenido para adultos» y categorías bloqueadas de TV en vivo) se cierra después de la tecla OK / Aceptar, no dentro de ella. En Roku cerrarlo dentro de la tecla del teclado numérico sacaba de la app con el PIN correcto; aquí es preventivo (`PinDialog.tsx`). El PIN sigue siendo el del panel (0000 de fábrica), también con distribuidor.

## Novedades de la 1.3.11

Con número de distribuidor la app sacaba al cliente a los ~10 minutos y pedía otra vez usuario y contraseña (el panel no
devolvía la línea de un cliente que su distribuidor había quitado de Clientes aunque volviera a iniciar sesión; arreglado
en el panel, que hay que actualizar). En la app: la sesión abierta solo se cierra cuando el panel **deja de dar** una
línea que antes dio para este televisor, o lo bloquea (`lineLost`, `src/api/panel.ts`), y el rechazo del número de
distribuidor se confirma con una segunda consulta antes de borrar el número y la sesión (`runCheck`, `src/state.ts`).
El identificador del televisor (LGUDID de LG) es el mismo siempre, también al reinstalar la app.

## Novedades de la 1.3.10

Sin la pantalla de carga fija de LG (`splashBackground`) que puso la 1.3.8: mostraba el logo del dueño a todos los
distribuidores. Al abrir, la pantalla de inicio vuelve a ser la de la app, con el logo y los colores que cada
distribuidor configura en el panel.

## Novedades de la 1.3.9

Los dos defectos de la revisión previa de LG (Seller Lounge, QA202611090926466 y QA202611090926467): el icono tenía degradado y su fondo
no era del color de la tarjeta. Ahora `webos/icon.png` y `largeIcon.png` llevan solo colores planos (rojo, amarillo,
azul y blanco, sin sombras ni degradados) sobre negro exacto (#000000), el mismo `iconColor` de `appinfo.json`.

## Novedades de la 1.3.8

Imágenes nuevas para la revisión de LG (Seller Lounge rechazó la 1.3.7 en la prueba previa): icono del menú
(`webos/icon.png` 80x80 y `largeIcon.png` 130x130) con el logo y el nombre «MPX Player» sobre negro (`iconColor`
#000000). También traía una pantalla de carga fija de LG con el logo del dueño; la 1.3.10 la quita.

## Novedades de la 1.3.7

El reproductor del tema de prueba del dueño vuelve a ser el de la 1.3.4 (sin aviso de códec ni copia en el panel): el
video de muestra lo prueban en un televisor LG, que decodifica H.264 y H.265.

## Novedades de la 1.3.5

**MKV con la extensión .mp4** (servidores IPTV que los etiquetan mal; el reporte lo delata con códecs de Matroska como
`A_AC3`): si el lector de MP4 no encuentra el índice, se mira la cabecera del archivo y, si es MKV, lo abre el lector de
MKV (`asMkv`, `isMkv()` en `src/player/playback.ts`). Así los idiomas y los subtítulos de texto (también los forzados)
salen del archivo en el equipo, sin servidor. Antes iba «directo» y todo cambio pasaba al servidor. El audio Dolby
(AC-3) sigue sin poder decodificarse en el simulador de LG (el Chrome de la computadora no lo trae); en la tele sí.

## Novedades de la 1.3.4

**El simulador de LG como Vega.** Ahí el `<video>` no anuncia `nativeFiles`: MP4 y MKV los lee la app desde el
principio (`mp4mse.ts`, `mkvmse.ts`). El cambio de idioma es en el equipo, con el índice ya leído, y Continuar viendo
empieza directo en el segundo guardado (antes se abría desde el principio y se saltaba, y ese salto fallaba). Los
subtítulos de texto del MKV los lee la app; los del MP4 los prepara el servidor.

**Continuar viendo en la tele:** el reproductor de LG empieza en el segundo guardado con `mediaOption`
`option.transmission.playTime.start` (`startAt` en el `<video>`, `web/shims/w3cmedia.tsx`). Si no lo tomó, salta en
`loadedmetadata`, antes de sonar. Cuenta como «ya suena» cuando avanza pasado ese segundo, con 15 s de plazo
(`resumeDog`); si no, siguen los pasos de siempre.

**Audio que prepara el panel:** `PanelHls.supported()` pedía MPEG-TS por MSE (o HLS de la tele) aunque el lector
convierte los segmentos del panel a MP4. En el simulador el idioma Dolby (AC-3) que el equipo no decodifica salía como
«el equipo no puede reproducir el audio que prepara el panel». Ahora basta con MP4. **MP4 de editores tipo QuickTime:**
el AAC de una descripción de audio versión 1 / 2 o dentro de una caja `wave` también se lee (`soundKids`, `audioCfg`).
Antes ese idioma no cambiaba. La redirección de `prefetch.ts` en el navegador también se sigue (como `livehls.ts`).

**Deportes:** el canal de cada partido ya era igual a Roku (`source/Sports.brs`: mismas reglas, índice y puntuación;
el buscador de canales igual a `sportsChans`). Ahora también las palabras candidatas de un equipo son las de Roku
(`nfPrepTeam`: las palabras comunes se usan cuando ninguna tiene 4 letras).

**Portada:** la descripción del destacado va en su lugar (3 líneas; 2 con el foco en las filas), en un bloque de alto
fijo, y si no cabe sube sola como la de TV en vivo (`ScrollingText`). Ya no baja hasta las filas.

## Novedades de la 1.3.3

**Simulador de webOS (en la computadora).** El simulador de LG tiene `PalmSystem` pero reproduce con el Chrome de la
computadora: no tiene el reproductor por hardware (no abre HLS ni MPEG-TS, no cambia pistas, sin `com.webos.media`). Se
reconoce por el modelo (`tvSimulator()` en `src/lib/platform.ts`: «WEBOS22_SIMULATOR»). Ahí el `<video>` no anuncia
`nativeLive` (desde la 1.3.4 tampoco `nativeFiles`): todo va con los lectores de la app, como en Vega. En la tele no
cambia nada: primero el reproductor de LG.

**Lector de canales sin MPEG-TS por MSE.** `LiveHls.supported()` pedía `video/mp2t` por MSE, que Chrome, el simulador y
algunas teles no tienen, aunque el lector convierte cada segmento a MP4. Ahora basta con MP4 (`avc1`); el MPEG-TS queda
como respaldo solo donde existe (`LiveHls.tsSupported()`; los reintentos de congelado y de MP4 rechazado no lo usan si no
está).

**Cambio de idioma con el lector de la app:** «Cambiando a …» queda a la vista mientras lee el índice (un MP4 con el
índice al final puede tardar) y el idioma pedido queda marcado. Otro idioma elegido mientras tanto cambia el pedido sin
empezar de nuevo (`Mp4Mse.want` / `MkvMse.want`; antes iba al servidor y salía «encender el servidor»). Al sonar,
«Audio: …». Si el servidor no entrega el índice (20 s sin datos o 2 min), vuelve el video como estaba y ese idioma queda
para el servidor (apagado: el aviso).

**Interfaz:** en TV en vivo la descripción del programa va en su propio lugar (`src/components/ScrollingText.tsx`). Si no
cabe, sube sola hasta la última línea y vuelve a empezar, en líneas enteras, sin tapar lo que sigue ni «Agregar a
favoritos» (los textos de la guía ya no se encogen). En la ficha, volver con ▲ a Reproducir / Mi lista sube la ficha
entera otra vez. Sin barras de desplazamiento en la tele (`webos/index.html`; la barra gris bajo el Reparto). Al volver
del reproductor, el foco llega al canal aunque esté lejos en la lista: se vuelve a ir a él hasta que su fila tiene el foco
y `web/spatial.ts` espera dos vueltas sin foco antes de ponerlo en otro lado.

## Novedades de la 1.3.2

**TV en vivo como en Vega y Roku.** En la lista, pasar por las carpetas y los canales no abre nada. OK en una carpeta
muestra sus canales. OK en un canal lo pone en la miniatura (punto rojo) y OK otra vez lo abre en pantalla grande. En
pantalla grande: OK o ▶ muestran la información del canal, ◀ abre la lista de canales de la carpeta (▶ o Atrás la
cierran) y Atrás oculta lo que está a la vista; con todo oculto, Atrás sale del canal. Al salir, el foco vuelve al canal
que sonaba, también si se cambió con ▲▼ (`src/screens/Player.tsx`, `src/screens/Live.tsx`).

## Novedades de la 1.3.1

**El reproductor de LG de verdad.** webOS solo usa su reproductor por hardware (HLS, MPEG-TS, MKV, Dolby, DTS donde
la tele lo trae, varias pistas de audio en `audioTracks`, `mediaId` para `com.webos.media`) si el `<video>` lleva el
tipo del archivo en un `<source>`. Con solo `src`, el webOS 7 abría los videos con el motor de Chromium: los canales
fallaban con «DEMUXER_ERROR_COULD_NOT_OPEN: FFmpegDemuxer: open context failed» y el cambio de idioma de un MP4 caía al
lector de la app y al servidor («No compatible con el dispositivo»). Ahora `web/shims/w3cmedia.tsx` (`tvType`,
`tvSource`) pone en la tele el `<source>` con su tipo y su `mediaOption` (`mediaTransportType` HLS para el `.m3u8` y el
HLS del panel, URI para lo demás). Si la tele no reconoce el tipo, va el genérico `video/mp4`. El error de un `<source>`
(que no llega al `<video>`) se pasa al `<video>` con su motivo. Un archivo (MP4, MKV…) que no abre así se prueba una vez
como antes, sin tipo.

**TV en vivo en la tele, en este orden:** `.m3u8` con el reproductor de LG, `.ts` con el reproductor de LG, el lector
de la app (el de Vega con el `.m3u8`: descarga, descifra AES y entrega MP4 por MSE; `Playback.liveReader`), la dirección
corta y después el otro protocolo y el DNS. El reproductor de LG tiene 12 s (10 s más si ya está cargando) y el lector
25 s (15 s más si sigue llegando video). Al cambiar de canal se empieza por el formato que funcionó
(`liveFormatStart`). Un servidor que solo se vio con el lector va directo a él en esta sesión (`readerHosts`). La
miniatura hace lo mismo a los 12 s. En el navegador de la tele el lector deja que el navegador siga la redirección de
Xtream (`redirect: 'manual'` llega vacía en un navegador). El reporte dice en cada intento si fue «(reproductor LG)» o
«(lector de la app)».

**Películas y series:** primero la tele (audio y subtítulos con `audioTracks` y `com.webos.media`). Si la tele no abre el
MP4 / MKV por ningún camino, va el lector de la app antes del servidor. Un audio que el equipo no decodifica deja el video
sin ese audio, con «Audio no compatible con este equipo: es necesario encender el servidor.» (una vez por video). Si la
tele ordena sus pistas distinto que el archivo, el idioma se elige por su nombre.

**Diseño:** los degradados de la portada, la ficha y «Ver todo» son degradados CSS con curva suave
(`src/components/Shade.tsx`). La imagen teñida de react-native-web es un filtro SVG que la tele dibujaba con líneas
rectas y recuadros sombreados. Las carátulas desenfocadas se recortan por fuera (`ChainImage`), así el borde borroso no
deja un marco oscuro. En Vega todo queda igual.

**Círculo de carga que gira:** la animación iba como estilo en línea y react-native-web la descartaba. Ahora va en
`StyleSheet.create` con el giro como texto (`src/components/ui.tsx`).

**Tema de prueba del dueño:** el video de muestra va por el reproductor de LG, con el protocolo con el que la tele llega
al panel. Si no abre, se prueba una vez con el otro (`src/screens/Review.tsx`).

**De Vega (1.0.56 a 1.0.60):** TV en vivo con OK (miniatura con punto rojo, pantalla grande con OK otra vez y el foco
vuelve al canal que sonaba), canales con audio MP2 / MP3 / AC-3 en el lector, imagen trabada que salta al siguiente
cuadro clave y canal congelado que se reabre sin pantalla de error.

Pruebas: `npm run test:player` (casos «LG:»), `npm run test:interface` y `npm test`.

## Novedades de la 1.3.0 (traídas de Vega OS 1.0.29 a 1.0.55, más lo propio de LG)

**Reproducción en el televisor: el servidor es el último recurso.** Todo lo abre primero el reproductor por hardware
del televisor LG (MP4, MKV, MOV, TS y HLS; Dolby y DTS los decodifica la tele). Para cambiar de idioma o de subtítulo,
en este orden y solo si el paso anterior no puede:

1. **Las pistas del `<video>`** (`audioTracks` / `textTracks`): el cambio se comprueba a los 1,5 s.
2. **El servicio de medios del televisor** (`luna://com.webos.media/selectTrack` con el `mediaId` del `<video>`;
   `setSubtitleEnable` para los subtítulos): para los archivos en los que el `<video>` no informa sus pistas. El índice
   es el orden de la pista en el archivo, el mismo de la cabecera que lee la app. Los subtítulos de imagen (PGS) también
   los dibuja la tele por aquí. Código: `web/shims/w3cmedia.tsx` (`tvSelectTrack`, `tvSubtitleOff`).
3. **El lector propio de la app** (el de Vega: `src/player/mp4mse.ts`, `mkvmse.ts`): reabre el video en el mismo
   segundo leyendo el archivo y entregándolo por MSE con el audio elegido; los subtítulos de texto del MKV (SRT, ASS,
   WebVTT) los lee la app.
4. **El servidor** (VPS / VDS, `media_webos.php`); si está apagado o sin permiso: «Audio no compatible con este
   equipo: es necesario encender el servidor.» (y lo mismo para subtítulos y video), con el reporte al panel.

Cómo se decide (sin `if` de plataforma en `src/`): el `<video>` del televisor anuncia `nativeFiles` (y `nativeHls`);
`src/player/playback.ts` con `nativeFiles` no usa los lectores de Vega para abrir (`tvNative()`), deja los canales al
reproductor del televisor (no `livehls.ts`) y sigue la cadena de arriba (`tvAudio`, `tvSub`). En Vega esos campos no
existen y todo sigue igual que allá. Pruebas: `npm run test:player` (casos «LG:»).

**Más de Vega (1.0.29 a 1.0.55):**
- **Controles del reproductor**: sin botones de adelantar, atrasar ni pausa en pantalla (◀ ▶ y OK del control); en
  series solo capítulo anterior |◀ y siguiente ▶| (▲ los elige; dibujados, sin símbolos de texto). Sin el botón «Audio»
  de arriba: ▼ o los botones rojo / verde abren idiomas y subtítulos.
- **Top 10 de la semana** (`api/top10.php`: lo más popular de la semana en TMDB cruzado con el catálogo; lo que falte,
  de lo mejor calificado, distinto cada semana).
- **Lista negra del panel**: un televisor bloqueado ve «Este equipo está bloqueado…», no entra ni vincula cuenta y la
  sesión abierta se cierra.
- **Interruptor de la conversión de audio del distribuidor** (`features.ffmpeg`): apagado, solo el audio que reproduce
  la tele.
- Avisos claros cuando hace falta el servidor; filas de Inicio sin animación; círculo de carga que gira; teclado de la
  app corregido; reportes de error con el archivo y lo que contestó el servidor.
- **Fluidez en la tele**: el foco crece al instante (sin animación cuadro por cuadro en JavaScript) y el círculo de
  carga gira con CSS (`src/components/ui.tsx`, `Platform.OS === 'web'`).
- Lo que es solo de Vega queda fuera en LG: **Shaka** (motor HLS / DASH con parches de Amazon; no corre en webOS 4.x y
  la tele abre HLS sola: `tools/build-webos.js` pone `web/shims/shaka.ts`), el **lector de canales** (`livehls.ts`; desde
  la 1.3.1 es el respaldo cuando el reproductor de LG no abre el canal) y el pedido adelantado del video (`prefetch.ts`:
  en la tele sería una conexión de más).
- **Tema de prueba del dueño** (estilo IBO Player, con Omitir, cuando el panel lo ofrece): ya estaba desde la 1.2.4; el
  panel lo da también para `webos` (`includes/review_theme.php`).

### Guía para Tizen OS (Samsung), la siguiente

Mismo camino que aquí: `git merge` de `vega-os` en `tizenOS`, conflictos solo en versiones y README, y en `web/` lo
propio del equipo. Puntos a revisar:
1. **No perder lo propio del equipo en el merge**: buscar en `src/player/playback.ts` las condiciones de plataforma
   (aquí se perdió el `PalmSystem` que dejaba los canales al reproductor de la tele) y pasarlas a capacidades del
   reproductor (`nativeFiles`, `nativeHls`, `tvSelectTrack`) en `web/shims/w3cmedia.tsx` del equipo.
2. **Samsung reproduce con AVPlay** (`webapis.avplay`), que sí tiene pistas: `getTotalTrackInfo()` para listarlas y
   `setSelectTrack('AUDIO' | 'TEXT', index)` para cambiarlas. Implementar `tvSelectTrack` con eso (paso 2 de la cadena).
3. **Shaka fuera** con el mismo plugin de `tools/build-webos.js` (Tizen viejos tampoco lo corren).
4. `hls.ts`: el campo `watch` de Vega choca con el `watch()` de la tele; aquí se llamó `gapTimer`.
5. Pruebas: `npm run typecheck`, `npm run test:player`, `npm run test:interface`, el build y abrir `dist/index.html`
   en Chromium (debe salir el número de distribuidor sin errores en la consola).

## Novedades de la 1.2.0 (traídas de Vega OS 1.0.12 a 1.0.21)

- **Portada como Roku**: degradados a la izquierda y abajo con el color del tema; los destacados van pasando solos
  cada 8 s (con puntos); la ficha con el fondo a la derecha y el degradado como Roku; carátulas que siempre cargan
  (si una no responde en 6 s, la siguiente).
- **Usuario y contraseña con el teclado de la app** (como Roku), con el ojo para ver la contraseña.
- **TV en vivo**: al quedarse 2,5 s sobre un canal se ve su **vista previa** en el cuadro de la derecha; en el
  reproductor solo OK, ▲ y ▼ (OK abre la lista de canales de la carpeta a la izquierda). Un canal que ya se estaba
  viendo y se corta (token vencido del servidor, red) **se vuelve a conectar solo**, igual que estaba, hasta 5 veces
  seguidas («Reconectando…», un aviso al panel), sin pasar por los otros formatos como un canal que no abre.
- **Idiomas como Roku**: se piden al panel (`api/tracks.php`) apenas se abre la ficha de la película o serie (y el
  episodio enfocado, y el siguiente mientras suena el actual); al pulsar Reproducir el video empieza con el idioma
  elegido (si no llegaron, se espera como mucho 2 s). En la tele solo se recuerdan mientras la app está abierta; lo
  que dura lo guarda el panel por distribuidor.
- **Películas**: un formato que la tele no abre va directo al panel sin vueltas extra, y la tele recuerda los
  archivos que solo pudo ver por el panel (la próxima vez abren por ahí); el cambio de idioma por el panel sigue
  sonando con el actual hasta que el otro está listo.
- **«¿Salir del video?»** se ve al frente del aviso de error, con el foco en sus botones.
- El lector propio de canales (descifrado AES, segmentos pegados) es solo de Vega: en LG el `<video>` del televisor
  abre el `.m3u8` solo.

## Novedades de la 1.1.1

- La portada del destacado busca su propio fondo; sin fondo usa su carátula (nunca el fondo de otro título).
- Continuar viendo y Mi lista solo en Inicio. En la ficha, la foto del reparto enfocada ya no se corta arriba.
- Las películas y capítulos abren al momento (los idiomas llegan a la vez, sin esperar).

## Novedades de la 1.1.0 (traídas de Vega OS 1.0.10 y de Roku)

- **Continuar viendo por pasos** (como Roku): directo en el segundo guardado; si no suena, el motor del panel lo
  prepara desde ese segundo; si tampoco, otra vez directo 10 s después. **Nunca empieza solo desde el principio**.
- **Cuando un video no abre** se le pregunta una vez al servidor (código, cuenta con `user_info`, si la película
  sigue con `get_vod_info`) y el aviso dice el motivo: video no disponible, otra extensión (se abre con la de
  verdad), línea no activa, línea en uso en otro equipo, 403 (espera 10 s y reintenta una vez). Los servidores
  **XUI.one en «Debug Mode»** contestan 200 con una página: se lee su código (`INVALID_STREAM_ID`,
  `BLOCKED_USER_AGENT`…) y no se insiste (muchos intentos seguidos hacían que el servidor bloqueara el equipo).
- **Conversión de video en el panel** (`v=1`): si la tele no abre el video ni con el audio preparado por el panel,
  la VPS / VDS lo convierte a H.264 (solo si el dueño o el distribuidor tienen encendido el interruptor de
  conversión de video para LG). Antes, el panel por http (`plain=1`) si falla su certificado. Motor:
  `api/media_webos.php` (el panel ya lo tiene).
- **Idiomas**: antes de abrir el video solo lo ya sabido (este equipo o `api/tracks.php`, 3 s como mucho); con el
  video abierto se lee la cabecera del archivo y se reintenta hasta tener los idiomas. Menú de audio con
  **Audio predeterminado** arriba y todos los idiomas del archivo por el panel (también el que suena por defecto:
  volver a él ya no deja el video sin sonido).
- **TV en vivo**: primero `.m3u8` (lo abre el `<video>` de webOS), después `.ts` y la dirección corta, el otro
  protocolo y el DNS elegido; 25 s por intento. Si no abre, el aviso dice el motivo y al panel va cada intento.
- **Interfaz como Roku**: menú de arriba con la lupa, el ícono del perfil y la hora (sin «Cuenta» ni «Salir»);
  perfil con la línea a la izquierda y los ajustes a la derecha; **Atrás** dentro de una sección sube al menú y en
  el menú pregunta si salir; la portada sigue al título enfocado (busca su fondo en el servidor y en TMDB, 7 días
  guardado); plataformas con fondo liso y del tamaño correcto.
- **Errores al panel** con la versión real de la app, el modelo de la tele y cada intento.
- **Borrado de caché del panel**: una orden reciente se aplica aunque la app esté recién instalada
  (`cache_clear_at`); la consulta de cada 10 min va con `poll: 1`; viendo un video espera a que se cierre.
- **Carátulas por la caché del panel** (como Roku); si el dueño la apaga, directo al servidor IPTV y a TMDB.

## Qué trae

- **Inicio de sesión** solo con usuario y contraseña: se prueba a la vez en todos los DNS
  del panel y entra en el que coincida. Si el panel tiene una cuenta asignada a este equipo
  aparece un botón para entrar con ella. Fondo con carteles de estreno (TMDB del panel).
- **Manda el panel (lo que se aprendió en Roku):** al abrir se pide primero `check_mac` (la línea que el panel le
  da hoy a esta MAC, demo vigente incluida con su marca DEMO); `auth.php` solo sin llave o si `check_mac` no da
  línea. Cada servidor tiene hasta **30 s** para contestar (XUI lentos). Si la línea del panel (o de la Autodemo)
  no contesta, la misma cuenta se prueba en los DNS del panel y, si ningún servidor la **rechazó** (solo no
  contestaron), se entra con ella igual: el catálogo lo vuelve a intentar. Solo un rechazo del servidor (usuario o
  contraseña, vencida, bloqueada) deja en el inicio de sesión.
- **Cualquier formato:** si el televisor no abre el archivo (contenedor o códec que no reconoce), el **motor del
  panel** lo convierte (video sin cambios, audio en AAC) desde donde iba antes de dar el error (solo si la línea
  tiene permiso del motor; sin permiso, el error normal).
- **El progreso se guarda siempre** con su duración: con el motor del panel (que no la sabe) se usa la del servidor.
- **Botón DNS** (como Android e iOS): Automático, Cloudflare, Google, Quad9, AdGuard, NextDNS u OpenDNS.
  Si el DNS de la red no encuentra el servidor IPTV (bloqueo del proveedor de internet), la app lo resuelve
  con DNS sobre HTTPS y se conecta a esa IP: catálogo, inicio de sesión y reproductor (una vez por video).
  Solo para servidores http (https necesita el nombre para el certificado). `src/lib/securedns.ts`.
  Si las opciones no caben en la pantalla, la lista se desplaza (con las flechas del control).
- **Botón Autodemo**: solo si el panel tiene una demo en «Configurar Demo» (`login.php` acción
  `features`, `features.demo`, al abrir el inicio de sesión). Sin respuesta o con un panel viejo:
  con distribuidor vale `tenant_config.features.demo`; con *Omitir* se muestra. Sin llave, nunca.
- **Autodemo con código de revendedor**: si en *Contraseña* hay un código de 6 letras y números
  (con al menos una letra, p. ej. `RV7K2M`), *Autodemo* lo envía en mayúsculas (`reseller` dentro de
  `auto_demo`) y la demo queda a nombre de ese revendedor en el panel. Solo números o cualquier otra
  cosa no se envía. Código que no existe: se muestra el aviso del panel y la demo sigue disponible.
- **Autodemo, entrada**: se entra con la línea de `auto_demo` (usuario, contraseña y `url`, el servidor de la demo) más las líneas del equipo y los DNS del panel. `503` = el panel no pudo confirmar la demo con el servidor IPTV (no se registra nada).
- **http / https**: el panel (https) manda los servidores IPTV con `https://` y muchos solo responden en http. `loginAll` prueba cada servidor con los dos protocolos a la vez y la sesión se queda con el que respondió.
- **Modo DEMO**: la sesión es DEMO si salió del botón *Autodemo* o si el panel responde `"demo": true`
  (en `check_mac`, en el `auth` de `progress.php` o en su GET `?v=2`); un inicio de sesión normal lo
  quita. En la DEMO nunca se muestran el usuario ni la contraseña de la línea (*Cuenta* dice
  «Usuario: DEMO» con la marca «Cuenta DEMO»; el código del equipo sí se ve), no hay Continuar viendo
  ni Mi lista y no se envía nada a `progress.php` (`save`, `delete`, `fav_add`, `fav_remove`): al
  pulsar *Mi lista* o *Agregar a favoritos* sale el aviso «No disponible en la DEMO».
- **Vencimiento de la DEMO**: *Cuenta* solo muestra «Vence:» con el fin que dice el panel
  (`demo_expires` de `check_mac` / `auto_demo`, fecha y hora exactas) y «Cuenta DEMO · 2 horas»
  (`demo_duration`); nunca el servidor, la fecha ni las conexiones de la línea demo del servidor IPTV.
  No hay textos de «24 horas»: la duración siempre sale del panel.
- **Fondo del inicio de sesión**: carátulas de TMDB pedidas por `api/tmdb.php` del panel (clave del
  distribuidor o del dueño); sin clave no hay carrusel (fondo liso, nada guardado ni otra clave).
- **Borrado de caché desde el panel** (`cache_clear.php`): `check_mac` lleva `cc` (última orden
  aplicada, `cache_clear_seen` por distribuidor) y responde `cache_clear` (orden más nueva). Sin nada
  guardado se guarda en silencio; si llega una mayor se guarda, sale 3 s «Tu proveedor actualizó la
  aplicación…», se borra la caché (catálogo, EPG, TMDB, deportes, motor, lista de servidores, clave
  TMDB) y la app arranca otra vez (`window.location.reload()`) y entra
  sola. Se quedan sesión, distribuidor, ajustes y PIN. `src/lib/cacheclear.ts` (`tools/cacheclear.test.js`).
- **Audio y subtítulos del panel**: `media_webos.php?do=status&token=` — si el dueño desactivó ffmpeg
  para el distribuidor de la línea, el panel responde `ffmpeg:false` y se queda el audio original.
  La respuesta se guarda por línea (una pregunta por sesión). Sin permiso (`ffmpeg:false`,
  `features.ffmpeg: false` de `tenant_config` o un 503 del motor), al elegir una pista que necesita el motor
  sale una vez por video el texto del panel («Sin permisos» / «No compatible con el dispositivo») y el
  video sigue directo: sin recargar, sin «preparando», sin reintentos ni pasos automáticos por el motor.
- **Botones iguales a Roku, Windows y la web**: un solo componente en toda la app (inicio de sesión,
  distribuidor, avisos, diálogos, Cuenta y menú del reproductor). Principal = color del distribuidor
  (rojo sin distribuidor) con texto de contraste; secundario = blanco translúcido con borde fino; con
  el foco del control, borde de 3 px y crece un poco con una animación corta. El foco (bordes y
  realce) es blanco sin distribuidor y su color de acento con distribuidor (aclarado si casi no se ve
  sobre su fondo).
- **Inicio estilo Netflix**: portada grande, Continuar viendo, Mi lista, Top 10,
  plataformas (Netflix, Disney+, HBO Max, Prime, Marvel, Navidad, Halloween…) y géneros
  (Acción, Suspenso, Aventura, Anime, Drama…), igual que la web. En la portada, en lugar de la «N»
  de Netflix va la inicial de la marca (distribuidor; con *Omitir*, «M» de MPX Player) en su color de
  acento. Con `features.platforms: false` (`tenant_config`) no hay fila ni filas de plataformas. Al
  cambiar de sección o abrir una plataforma/género la última portada queda de fondo (nunca negro).
- **Cuenta** muestra también cuánto contenido tiene el servidor: canales en vivo, películas y series
  («…» mientras se carga esa lista).
- **Menú superior**: Inicio, Series, Películas, TV en vivo, Deportes, Mi lista, Buscar, Cuenta.
  *Atrás* vuelve a Inicio y, en Inicio, pregunta si quieres salir.
- **Ficha** con sinopsis, reparto, temporadas, episodios con su avance y "Más títulos como este".
- **Actores**: en la ficha, el reparto (fotos de TMDB) abre la página del actor con su filmografía, solo los títulos que el servidor tiene (título normalizado y año ±1, como la app de Windows y la web). Clave TMDB del panel o la incorporada.
- **Reproductor del televisor (`<video>` de webOS, por hardware)**: MP4, MKV, MOV, MPEG-TS y HLS sin límite de
  resolución ni de bitrate (4K / HDR si el televisor y el archivo lo tienen): continuar donde quedó, ◀▶ 10 s, OK
  pausa, ▼ o los botones rojo / verde para audio y subtítulos, idioma preferido automático y siguiente episodio solo.
- **Cualquier formato, en este orden:** el video directo con el reproductor del televisor → el otro protocolo
  (http ↔ https) → la IP del DNS elegido → **el motor del panel** (`api/media_webos.php`: video sin cambios y audio
  en AAC, en HLS que el televisor abre directo) cuando el televisor no abre el archivo (AVI, MKV o códecs que no
  reconoce) o no decodifica su audio (DTS, TrueHD…). Solo si todo eso falla sale el error.
- **El progreso se guarda siempre** (cada pocos segundos, al pausar, salir y terminar), también con el motor del
  panel: como ese HLS no sabe la duración total, se usa la del servidor (`serverDurationSec`), así Continuar
  viendo muestra el avance en todas las apps.
- **Audio y subtítulos como en Roku**: se lee la cabecera del MKV/MP4 para listar todas las pistas
  con su idioma (Español latino, Inglés…) y su códec. El cambio de audio se comprueba en el
  reproductor; si el equipo no lo toma o no decodifica ese audio (DTS, TrueHD…), lo prepara el
  **motor del panel** (`api/media_webos.php`: video sin cambios + ese audio en AAC, HLS que el
  televisor abre directo desde el segundo actual). Los subtítulos de texto del archivo se eligen en el
  reproductor o, si el equipo no los muestra, el panel los convierte a WebVTT y se dibujan encima del
  video. *Desactivados* los quita. El panel necesita ffmpeg (Guía EPG).
- **TV en vivo**: categorías, canales, guía EPG (proveedor y, si no hay, la del panel),
  favoritos, cambio de canal con ▲▼ dentro del reproductor.
- **Deportes**: partidos de hoy y mañana con el canal encontrado automáticamente
  (mismas reglas `match` de `api/sports.php`). Debajo de cada partido, **En TV:** los canales que lo
  transmiten (panel: `tv`). Al pulsarlo sale el menú **Ver el evento** (automático), cada canal y
  **Buscar por equipos**; un canal se busca por su nombre sin calidad ni país (`ESPN 2` encuentra
  `MX: ESPN 2 HD`, nunca `ESPN` ni `ESPN 3`) y, si no lo tienes, se busca el evento por equipos o nombre en
  las carpetas de eventos. Un índice de palabras de los canales evita comparar todos contra todos.
- **Progreso y Mi lista sincronizados** con `api/progress.php`: lo que ves en la TV sigue en la web y el móvil, aunque cada app haya entrado por otra DNS del mismo servicio (el panel los une). Se vuelven a leer al regresar a la app.
- **Aviso del panel al abrir la app** (`api/alerta.php?format=json`, página **Alertas** del panel): bienvenida con el texto general y la imagen, o aviso de vencimiento con el texto de 3, 2, 1 o 0 días. Una vez por arranque y otra vez tras iniciar sesión; botón **Entendido** enfocado, *Atrás* también lo cierra.
- **Número de distribuidor** (primera vez, sin pantalla de inicio antes: el logo de inicio es el del distribuidor elegido, o el de la app con *Omitir*): 6 dígitos con teclado en pantalla. Con número, la
  app usa el logo, el nombre y los colores de ese distribuidor (`login.php` acción
  `tenant_config`, app `webos`) y todas las llamadas al panel llevan `tenant` + `app` (DNS,
  demo, registro, progreso, EPG, deportes y `alerta.php?t=`). **Omitir** deja la app como
  siempre. No vuelve a preguntar: abre en el inicio de sesión o directo en Inicio. Al abrir, al
  volver a la app y cada 6 h se revisa el número: si venció, está suspendido o ya no vale se
  borra (con la sesión) y vuelve a pedirlo con el motivo; sin conexión sigue con lo guardado
  hasta 72 h. **Cambiar distribuidor** (siempre abajo del inicio de sesión y en Cuenta) cierra
  sesión, olvida la marca y la clave TMDB del anterior y pide otro número. Necesita la
  llave del panel (sin llave, *Continuar* avisa y *Omitir* sigue funcionando).
  Con distribuidor, todo sigue su marca: pantalla de inicio (su fondo con su logo al centro; sin logo,
  su nombre), menú superior, inicio de sesión, Cuenta, avisos, reproductor, anillos de foco y barras
  de progreso. Con *Omitir* todo queda como siempre.
- **Control parental** (siempre activo): oculta adultos; se desbloquea con el PIN del panel (`check_mac` →
  `pin`, o `parent_control` de `auth.php`; 0000 de fábrica). **Cuenta › PIN de control parental** lo cambia:
  pide el actual y lo guarda en el panel (`login.php` acción `set_pin`); solo si el panel lo acepta cambia.
- **Sin usuario ni contraseña guardados**: la sesión vive solo en memoria. Cada vez que se abre la app se le
  pide la línea al panel y se comprueba en el servidor IPTV; con una sola línea entra sola. Si el equipo no
  está registrado o la línea venció, se queda en el inicio de sesión. Con la app abierta se pregunta otra vez
  cada 10 min (y al volver a la app, como mucho cada 15 min): si el dueño quitó la línea del equipo o la demo
  venció, vuelve al inicio de sesión; la demo además se corta a su hora exacta (`demo_expires`).
  Usuario y contraseña escritos a mano entran solo si el panel los registra (`submit_url`, Cuentas
  oficiales); si el panel los rechaza (línea demo de otro equipo, vencida…) no entra. La línea de Autodemo
  no se vuelve a registrar (el panel ya la tiene en el historial de demos).

## Tema de prueba (estilo IBO Player, 1.2.4)

Si el panel lo ofrece (Pantalla Falsa › «Tema de prueba», solo con **Omitir**: `features.review`, `panelFeatures` en
`src/api/panel.ts`), el inicio de sesión queda sencillo (usuario, contraseña, Ingresar y Autodemo; sin DNS ni código
del equipo). **Autodemo** o una cuenta del tema (`panelReview`, `login.php review_login`) abren `src/screens/Review.tsx`:
Películas a la izquierda, Series al lado y Ajustes (solo «Cerrar sesión»), con los videos de la carpeta player del
panel en un reproductor sencillo (sin sesión, progreso ni caché). No registra nada en el panel ni vence. Un usuario y
contraseña que no son del tema entran como siempre (línea IPTV). Viene de Vega 1.0.28 (merge de `vega-os`, que trae
también el arreglo de Continuar viendo de la 1.0.27).

## Idiomas

- La app está en **español, inglés, portugués (Brasil) y francés**. La primera vez (y con *Automático*)
  usa el idioma del televisor (`navigator.language`, que en webOS es el idioma del menú del televisor; las 2
  primeras letras; shim `web/shims/kepler.ts`); si no es uno de esos cuatro, español.
- **Cuenta › Idioma de la app**: Automático (idioma del equipo), Español, English, Português o Français.
  Se guarda en el equipo (`pref_app_lang`) y se aplica enseguida, sin cerrar sesión.
- Textos: `src/lib/i18n.ts` (`t('Texto en español')`, con `{x}` para los valores) y los diccionarios
  `src/i18n/en.ts`, `pt.ts` y `fr.ts`. `npm run typecheck` falla si a un diccionario le falta un texto y
  `npm test` (`tools/i18n.test.js`) revisa el idioma automático, el elegido, las fechas y los `{valores}`.
- No se traducen los títulos y nombres del servidor o de TMDB (películas, series, canales, categorías),
  los textos del panel (avisos, errores, pantalla falsa) ni las marcas. Las palabras clave de
  plataformas y géneros (`src/data/catalog.ts`, `kw`) siguen en español porque buscan en los nombres de
  categoría del servidor; solo cambia el nombre que se ve.
- Cada pedido al panel lleva el idioma (`?lang=`; en `login.php`, `"lang"` dentro del JSON cifrado) para
  que el panel traduzca sus mensajes y el aviso de `alerta.php`. TMDB: la búsqueda y el emparejamiento con
  el catálogo siguen en es-MX; reparto, biografía y carátulas del inicio de sesión van en el idioma de la
  app (es-MX, en-US, pt-BR o fr-FR). En inglés, portugués o francés la ficha muestra la sinopsis de TMDB
  (`movie|tv/{id}` en ese idioma) en lugar de la del servidor; si TMDB no la tiene, no hay coincidencia o
  no hay clave, queda la del servidor. En español no cambia nada.

## Panel: dispositivo, pantalla falsa y errores

- Todo lo que va a `login.php` lleva `"platform": "webos"` (Clientes MAC › Dispositivo: «LG Smart TV (webOS)»),
  `"enc": 1` y `"ts"` (verificador antihack); con distribuidor `"tenant"` + `"app": "webos"`.
  `progress.php` lleva `platform` y `device`.
- **Código del equipo (MAC)**: `AA:BB:CC:DD:EE:FF` armado con el **LGUDID** del televisor
  (`luna://com.webos.service.sm/deviceid/getIDs`, SHA-256): es el mismo aunque se desinstale y se vuelva a
  instalar la app, así el registro del panel no se pierde (`src/lib/platform.ts`). Se pide antes de mostrar la
  app (`web/index.tsx`); sin respuesta en 3 s queda un código al azar guardado en el equipo.
- **Permisos de webOS** (`requiredACG` en `webos/appinfo.json`): `deviceinfo.query` (LGUDID) y
  `systemconfig.query` (modelo y versión). Sin ellos los webOS nuevos niegan esas llamadas.
- **Pantalla falsa** (`src/components/FakeScreen.tsx`): calculadora (funciona de verdad), carrusel, imagen,
  **video** (en bucle, sin sonido) y **web**.
- **Errores al panel** (`api/report.php`, cifrado) con el modelo del televisor (`modelName`) y la versión de webOS.
- **Aviso del panel** (`src/api/alerts.ts`, `src/components/AlertDialog.tsx` → `api/alerta.php`): con varias imágenes
  en **Alertas** (`images`, en orden) cambian cada `interval` segundos (3) en el mismo lugar, todas cargadas de
  inicio; con una sola o con paneles anteriores (`image` / `image_path`), como antes. El encabezado no cambia (desde 1.2.1).
- **Audio como Roku (desde 1.2.2)**: todo título empieza con su audio predeterminado, directo del servidor IPTV; el panel
  (VPS / VDS) prepara otro idioma solo cuando el usuario lo elige, y esa elección se recuerda para ese título
  («Continuar viendo» sigue en ese idioma). Ajustes ya no tiene «Idioma de audio preferido».
- **Barra de avance** del reproductor pintada en píxeles (desde 1.2.2). El arreglo de los canales de Vega 1.0.25 (huecos
  entre segmentos) está en `src/player/livehls.ts`, que en LG no se usa: webOS abre el HLS de los canales con su propio
  reproductor.
- **1.2.3**: trae de Vega 1.0.26 el lector de canales que convierte cada segmento a MP4 de corrido (`src/lib/tsmux.ts`);
  como `livehls.ts`, en LG no se usa (los canales los abre el reproductor de webOS).

## Cómo está hecha

| Pieza de Vega | En webOS (`web/`) |
| --- | --- |
| `react-native` | `react-native-web` + `BackHandler` con el botón Atrás del control LG (keyCode 461; `disableBackHistoryAPI` en `appinfo.json`) y `hasTVPreferredFocus` |
| `@amazon-devices/react-native-w3cmedia` (`VideoPlayer`) | `web/shims/w3cmedia.tsx`: el `<video>` de webOS (reproductor por hardware del televisor, pistas de audio con `audioTracks`, HLS directo) |
| `@amazon-devices/react-native-kepler` | `useTVEventHandler` con las teclas del control LG (flechas, OK, ▶ ❚❚ ■ ⏪ ⏩, CH+ / CH− = 33 / 34, INFO, rojo / verde = menú de audio y subtítulos) |
| Foco del control (nativo en Vega) | `web/spatial.ts`: las flechas van al botón más cercano en esa dirección; el puntero del Magic Remote también hace clic |
| AsyncStorage | `localStorage` del televisor (se borra al desinstalar la app) |
| HLS del motor del panel por MSE | el `<video>` de webOS lo abre directo (`src/player/hls.ts`, modo `nativeHls`) |
| Lectores propios de Vega (MP4 / MKV / canales) y Shaka | el reproductor del televisor abre todo (`nativeFiles`); los lectores solo para cambiar audio o subtítulos si la tele no puede; Shaka fuera del paquete (`web/shims/shaka.ts`) |
| Cambio de pista de Vega | `audioTracks` / `textTracks` y, si no informan, `luna://com.webos.media/selectTrack` (`tvSelectTrack` en `web/shims/w3cmedia.tsx`) |
| Televisores viejos | `web/polyfills.ts`: `globalThis`, `padStart`, `Promise.finally`, `Object.entries` y un `AbortController` que sí corta las peticiones (webOS 4.x, Chromium 53) |

`tools/build-webos.js` compila todo con esbuild en `dist/` (`app.js` para Chromium 53 = webOS 4.0, televisores LG
2018 en adelante) y copia `webos/index.html`, `appinfo.json`, iconos y la pantalla de carga. `ares-package dist`
(CLI oficial de LG, `@webos-tools/cli`) arma el `.ipk`.

El build también copia `app.js` e `img/` a `webos/` (sin subir a git): el simulador de LG abierto en `webos/`
quedaba en negro porque ahí no estaba `app.js`. Si algo falla al arrancar, `index.html` muestra el error en
pantalla en lugar de dejarla negra. No hay pantalla de carga fija de LG (`splashBackground`): la de inicio la arma la
app con el logo y los colores que el distribuidor configura en el panel (o los de MPX Player con Omitir), y sin
distribuidor elegido lo primero es el número de distribuidor. Solo el icono y el nombre son fijos.
El icono del menú de LG (`webos/icon.png`, `largeIcon.png`) y el de Seller Lounge (`webos/store/appIcon-400.png`) son
el logo con el nombre sobre negro, y `iconColor` de `appinfo.json` también es negro (#000000). Se generan juntos con
`python3 tools/lg-icons/make-lg-icons.py` (Pillow), que toma el fondo de `iconColor`: si cambia el color del mosaico,
se vuelven a generar los tres y se sube el de 400x400 a Seller Lounge.

## Instalarla en tu televisor LG

LG instala apps propias con la app **Developer Mode** (gratis con una cuenta de LG):

1. En el televisor abre **LG Content Store**, instala **Developer Mode** y entra con tu cuenta de LG
   (créala en [webostv.developer.lge.com](https://webostv.developer.lge.com)). Activa **Dev Mode Status** y
   **Key Server**; el televisor se reinicia. La sesión dura 50 h y se renueva con *Extend* (o sola si el
   televisor tiene internet).
2. En tu PC: `npm i -g @webos-tools/cli` y agrega el televisor con `ares-setup-device` (IP del televisor, usuario
   `prisoner`); trae la llave con `ares-novacom --device <nombre> --getkey` (la frase que muestra Developer Mode).
3. Instala: `ares-install --device <nombre> MPXPlayer.ipk` y ábrela desde el menú de apps (o
   `ares-launch --device <nombre> com.mpxplayer.app`).

## Compilar y probar en tu PC

```sh
npm ci
npm run typecheck && npm test
npm run build            # dist/ (con config/panel.key incluye Autodemo, DNS y registro del equipo)
npx @webos-tools/cli ares-package -o out dist   # o: npm run package (con la CLI instalada)
```

`dist/index.html` se abre en Chrome para probar (flechas = cruceta, Enter = OK, Esc = Atrás; en el navegador el
HLS del panel va por MSE).

## Límites conocidos

- Probada en Chromium (con el panel real y un bus de servicios de webOS simulado): distribuidor, inicio de sesión,
  código del equipo con el LGUDID y el control remoto. **No se ha probado todavía en un televisor LG real.**
- Televisores LG de 2018 o más nuevos (webOS 4.0+).
- El tipo «Player» y «Obligar» de la pantalla falsa no aplican (igual que en Roku, Tizen y la web player).
- TV en vivo: si un canal falla se prueba `.m3u8`, `.ts` y la dirección corta sin `/live/`
  (`LIVE_FORMATS` en `src/api/xtream.ts`).
