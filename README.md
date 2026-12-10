# MPX Player para Hisense Smart TV (VIDAA OS)

**Es la misma app de Vega OS, Tizen OS y webOS** (`src/`, React Native) corriendo en el navegador del televisor
Hisense con [react-native-web](https://necolas.github.io/react-native-web/). Salió de la rama `webOS` (1.4.6): mismo
panel, mismo diseño Netflix y mismas funciones (inicio de sesión con el panel, Verificar activación, Autodemo, perfiles,
control parental, TV en vivo con guía, películas, series, Continuar viendo, Mi lista, Deportes, distribuidores). Solo
cambian las piezas propias del equipo y la forma de publicarla. Un cambio en `src/` de `webOS` / `tizenOS` / `vega-os`
se trae aquí con un `git merge`.

## Cómo es una app de VIDAA

- (1.4.3) **DNS y puerta del panel:** la puerta que contestó (dominio o Cloudflare) se guarda en el equipo y el próximo arranque va directo (cada 6 h se vuelve a probar el dominio); primer intento con 8 s y los pedidos simultáneos usan la puerta que encontró el primero; fuera de la carpeta `vidaa/` del panel, con un DNS elegido va primero por Cloudflare (dentro, la página ya viene del panel); servidores DoH por IP; «Automático» prueba Cloudflare y luego Google si la línea http no contesta; el selector dice qué cambia de verdad en este equipo.
- (1.4.2) **Explorar: géneros también por TMDB:** «Netflix + Terror» o «Netflix + Anime» ya no salen vacíos cuando las películas solo están en la carpeta «Netflix»: al abrir Explorar se piden en segundo plano los géneros de TMDB de todo el tipo visible (primero la plataforma o carpeta abierta) a `api/genres.php` del panel (mismo pedido que `kids_rate.php`), se guardan por distribuidor (`genre_rate`, 30 días; 7 si no está en TMDB) y un título entra en el género también si TMDB se lo da; los chips de géneros cuentan esos géneros (`data/genrerate.ts`, `data/catalog.ts`). Las reglas de antes siguen.
- (1.4.1) **Ya no sale «No se pudo conectar con el panel» cuando sí hay internet:** si el dominio del panel no responde (DNS del proveedor, IP bloqueada en el hosting, certificado), la app prueba la puerta pública del panel (`mpxplayer.work`, Cloudflare) y se queda con la que funcione; una página de firewall o de error del hosting ya no se toma por respuesta del panel; un pedido que el panel toma por repetido se manda otra vez; el mensaje lleva la causa entre paréntesis (`panel()` en `src/api/panel.ts`).
- (1.4.0) **Ya no se queda en «El servidor no aceptó la conexión (código 200)»:** si el servidor de la línea que da el panel contesta sin la cuenta (no la rechaza), se prueban también los otros DNS del panel y, si uno entra, el panel lo guarda para la próxima vez. Antes el distribuidor tenía que borrar la línea para que el cliente volviera a entrar.
- (1.3.9) **Tema de prueba con diseño nuevo:** tablero de colores en Inicio y secciones claras con pestañas.
- (1.3.8) **Explorar filtra por género dentro de una plataforma:** Netflix + Acción ya no da «No encontramos títulos». La plataforma sigue por categoría y el género va por título, como el web player: carpeta del género (`category_id` / `category_ids`), campo `genre` del servidor, mismo título en una carpeta del género, o «anime» en el nombre (`data/catalog.ts`).
- (1.3.7) **El aviso de bienvenida / vencimiento siempre con el foco:** el cartel de la campanita podía quedarse con el foco y «Entendido» no se podía pulsar; ahora el botón del aviso toma el foco al aparecer (y lo vuelve a pedir durante 1,5 s, `components/AlertDialog.tsx`, `nodeRef` de `Button`) y la campanita se esconde en el mismo momento (`App.tsx`).
- (1.3.2) **Guía sin solapes:** cada programa termina, como mucho, cuando empieza el siguiente (`cleanGuide` en `api/xtream.ts`, también en la guía del panel y en la completa de la guía dentro del canal): un programa de las 23:00 con un fin equivocado ya no queda «en vivo» a la 1 de la mañana. Prueba nueva en `tools/test-interface.cjs`.
- (1.3.3) **Deportes: canal del país de la emisión:** el panel manda el país de cada canal que transmite («ESPN 2» + «Honduras»); entre los canales del cliente con el mismo nombre se elige el de ese país, por su nombre o su carpeta (`preferCountry` en `data/sports.ts`). Antes ganaba el de nombre más corto, de otro país, y un partido de fútbol abría un canal que daba otra cosa (MotoGP). Las horas siguen siendo las del dispositivo (el panel manda la hora en UTC).
- (1.3.4) **Mi lista sin canales en vivo y avisos de programas:** la sección Mi lista del menú muestra solo películas y series (los canales marcados se ven en los favoritos de TV en vivo, `screens/MyList.tsx`); cada pedido a `api/alerts.php` lleva la app (`platform`, en `cloud()` de `api/panel.ts`): con un token viejo sin ella el panel contestaba «enabled: false» y el aviso de un programa no se guardaba.
- (1.3.5) **Reparto y títulos en cualquier escritura:** 26 fuentes Noto más dentro de la app (`fonts/intl-<id>.woff2`, con su `unicode-range` en `index.html`): tibetano, mongol, siríaco, thaana, n'ko, tifinagh, vai, adlam, bamum, cheroqui, silábico canadiense, yi, ol chiki, javanés, balinés, sundanés, meitei, tai viet, cham, tai le, nuevo tai lue, tai tham, lepcha, limbu, buginés y batak; solo se cargan si un texto las usa.
- (1.3.6) **En vivo ahora, campanita y Deportes:** las tarjetas de «En vivo ahora» se ven como cancha con escudos y marcador (antes salían como carátulas vacías: `isItem` tomaba por título cualquier cosa de tipo `live`; ahora solo las que tienen `id`); la campanita del menú de arriba se puede elegir (la lupa ya no corta la derecha: la campanita es la última, `Main.tsx` / `Bell.tsx`); en Deportes, Atrás desde la lista lleva al menú de arriba, abajo lleva a Hoy / Mañana / Finalizados y las disciplinas, y abajo otra vez vuelve al evento donde estaba (`focusKey` en `Sports.tsx`), como Roku y Android.
- (1.3.1) **Guía en vivo sin la lista al ver la programación:** en la guía dentro del canal (◀ en un canal), al pasar a la programación con ▶ la columna de canales de la carpeta se esconde: la programación y los días pasan a la izquierda y la descripción del programa queda más ancha; ◀ vuelve a la lista con el foco en el canal (`LiveGuidePanel.tsx`). Un canal sin programación deja la lista a la vista.
- (1.3.0) **Guía dentro del canal en una sola vista:** ▶ desde un canal ya no cambia de pantalla: pasa el foco a lo de ahora en su programación (de ayer a pasado mañana); recorriéndola, la marca de color de los días sigue al día del programa (bajar a mañana marca Mañana) y elegir un día lleva la lista a ese día; ◀ vuelve al mismo canal. Las barras de avance y la marca usan el color del panel (distribuidor o dueño) y EN VIVO va al final de la fila. OK: el de ahora pone el canal, uno terminado dice «Este programa ya terminó» y uno que viene activa su aviso en la nube como los partidos (`setProgramReminder`, id `tv:canal:inicio:fin`): avisan el celular y Windows, y la campanita lo muestra (empieza en N min, empezó, terminó).
- (1.2.9) **Guía dentro del canal, como Android TV:** ◀ en un canal abre tres columnas sobre el video: los canales de la carpeta (su nombre arriba) con el logo, el número, lo que da cada uno ahora en amarillo («Sin información» sin guía) y su avance; al centro la programación del canal enfocado (lo de ahora en amarillo, con el día cuando cambia) y a la derecha el recuadro con la descripción (título, horario, avance, minutos que quedan y sinopsis). ▶ sobre un canal abre su guía: los programas del día (el de ahora con ▶ EN VIVO), la columna de días (de ayer a pasado mañana, hoy marcado) y la descripción del elegido; ◀ o Atrás vuelven a la lista y OK ve el canal (`components/LiveGuidePanel.tsx`; lo de ahora sale de la guía del panel por lotes de 400 canales y la completa de `get_simple_data_table`, `data/liveGuide.ts`; pruebas en `tools/test-interface.cjs`).
- (1.2.8) **Atrás desde las filas, como Android TV:** con perfiles, recorriendo las filas de Inicio / Series / Películas el menú de arriba sigue escondido y queda solo la fila; Atrás ahora además lleva el contenido de vuelta al destacado (antes quedaba abajo y al bajar desde el menú se volvía a las filas): baja el menú con el foco y desde ahí se llega a los botones del destacado (`Main.tsx` pasa `back` a `Browse.tsx`, que llama a `toHero`).
- (1.2.7) **Deportes: sin recordatorio en los partidos en vivo:** «Recordarme este partido» solo aparece antes de que empiece (uno que ya se juega no tiene nada que recordar; `remindOpt` en `Sports.tsx`).
- (1.2.6) **Carga del perfil con porcentaje, como Roku:** el circulito muestra el **porcentaje** (películas, series y canales, un tercio cada uno; `ProfileEnter.tsx`) y la carga espera a que esté todo, como mucho 90 s (antes 15): al entrar no queda nada cargando. El catálogo ya empieza a bajar con la pantalla de perfiles. El ojito de la contraseña ya alternaba bien (al lado del campo y «Mostrar / Ocultar» en el teclado).
- (1.2.5) **instalar.html sin notas internas:** la página ya no menciona el README ni la rama; si el televisor no da `Hisense_installApp` (solo lo da a páginas que Hisense autoriza, nunca a la dirección del panel), explica eso y lleva a abrir la app en el navegador y guardarla en favoritos.
- (1.2.4) **Entrada al perfil:** la carga del perfil elegido pasa a ser una capa de la app (`ProfileEnterLayer` en `App.tsx`, `src/components/ProfileEnter.tsx`): el avatar va al centro con el circulito mientras todo se arma y, con todo listo, Inicio aparece por debajo y el avatar va animado a su lugar en la barra (arriba a la izquierda) mientras el fondo se desvanece (antes la pantalla de carga se quitaba de golpe).
- (1.2.3) **Detrás del Worker del panel:** dentro de la carpeta `vidaa/` (en el hosting o en `http://mpxplayer.work/vidaa/`) la app pide el panel a la carpeta `api/` de al lado, en la misma dirección que la página (`pagePanelApi` en `src/lib/http.ts`), aunque la dirección guardada sea la del hosting: así el navegador del televisor no pide permiso CORS (`login.php` no lo da). Fuera de `vidaa/`, la de siempre. `tools/relay.test.js`.
- (1.2.2) **Acerca de y letras de todas las escrituras:** **Cuenta › Acerca de** (al final) con los términos y condiciones de MPX Player en los 4 idiomas (solo un reproductor: no da listas ni contenido; cada distribuidor responde por lo que transmite y las denuncias van al servidor que lo transmite; `src/components/AboutModal.tsx`). Títulos, sinopsis, reparto y biografías en cualquier escritura (chino, japonés, coreano, árabe, hebreo, hindi, tailandés…): fuentes Noto en `vidaa/fonts/` (`index.html`) que el televisor solo carga para las letras que su fuente no tiene; ya no se ven cuadritos.
- (1.2.1) **Deportes: los favoritos primero y más canales:** los partidos **en vivo** de los **Eventos favoritos** (Cuenta) salen primero, después los del **Deporte favorito** y luego todo lo demás, cada grupo en su orden; con el chip de un deporte, sus eventos favoritos primero (`favoritesFirst` en `src/data/liveTv.ts`; no se quita nada, solo con perfiles; `tools/favfirst.test.js`). Más partidos en vivo con canal gracias al panel: con la clave de pago de TheSportsDB consulta la API v2 (todo lo televisado del día y de los países de los clientes, y cada partido en vivo sin canales uno por uno).
- (1.2.0) **Deporte y eventos favoritos en la nube, partidos terminados y títulos limpios para TMDB:** Cuenta › **Deporte favorito** y **Eventos favoritos** se guardan en la nube del panel por línea y perfil (`api/alerts.php` `prefs`, `savePrefs` en `src/data/liveTv.ts`): lo elegido en Roku, Android, el celular o la computadora aparece aquí y al revés (la primera vez se sube lo que la TV tenía; Cuenta e Inicio piden lo último, también al cambiar de perfil). Los partidos terminados (después de penales, cancelados, abandonados…) ya no salen «EN VIVO». Los fondos, la sinopsis y el reparto de TMDB buscan el título limpio como el panel, Roku y Android (`src/lib/tmdbTitle.ts`: «NETFLIX - …», «|LAT| …», temporadas, emojis; 24 casos en `tools/title_clean_vectors.json`) y, si no lo encuentran entero, sin el subtítulo.
- (1.1.9) **Deportes con todos los deportes del panel, en un recuadro:** los filtros de Deportes ya no salen solo de los partidos de hoy (fútbol, béisbol y básquetbol casi siempre): aparecen **todas las disciplinas que encendió el dueño o el distribuidor** (`sports` de `api/sports.php`: rugby, hockey sobre hielo, snowboard…), primero las que tienen partidos. En vez de una fila larga van en un **recuadro translúcido**, en varias líneas, con botones rectangulares como en el escritorio; el control se mueve entre ellos con las flechas y baja a los partidos como siempre.
- (1.1.8) **Eventos favoritos, Explorar y tarjetas translúcidas:** «Ligas favoritas» pasa a **Eventos favoritos** y también trae las copas internacionales y de selecciones que manda el panel (`cups` de `api/sports.php`: Champions, Europa League, Libertadores, CONCACAF, Mundial FIFA…) aunque esa semana no jueguen; sin deporte favorito pide elegirlo primero. Explorar ya no tiene el botón «Categorías» (una carpeta solo llega por su «Ver todo») y el orden suma **Z - A**. La tarjeta «Ver todo» del final de las filas es translúcida con borde fino (no un bloque sólido) y «Ir a Deportes» es el estadio de Deportes en miniatura, translúcido, con el texto encima.
- (1.1.7) **Campanita con aviso y OK:** al entrar a la app, al volver a ella y al pasar de una página a otra, si hay un aviso nuevo de hoy de un equipo favorito o de un partido marcado, baja desde la campanita un cartelito con una flechita, los avisos y **OK**: el foco va a OK y, con OK o Atrás, el cartel se va y el foco vuelve exactamente a donde estaba (el menú o la carátula). Cada aviso sale una vez por fase (el mismo partido vuelve a avisar cuando empieza y cuando termina), nunca encima del aviso del panel ni con una ficha o el reproductor abiertos. Con OK sobre la campanita se abre **Notificaciones** con los avisos de hoy o «No hay notificaciones.»; al cerrarla el foco vuelve a la campanita. Antes el mensajito salía una sola vez, 7 segundos, sin poder enfocarlo, y Atrás no cerraba la lista en la TV web.
- (1.1.6) **«Ver todo» lleva a Explorar, como el web player:** cada fila abre Explorar con su filtro (Top 10 = «Mejor valorados», películas / series recientes = «Agregados recientemente», «Lo mejor de…» y las tarjetas de plataforma = esa plataforma, los géneros = ese género, una carpeta = esa carpeta); el Top 10 ganó su «Ver todo». Continuar viendo y Mi lista siguen con su cuadrícula y «Series / Películas para ti» abren su sección. Explorar tiene el selector **Ordenar** con solo las tres opciones del web player: Agregados recientemente, A - Z y Mejor valorados. Abierta desde «Ver todo», Atrás vuelve a la fila.
- (1.1.5) **Deportes en la hora del equipo:** la hora de cada partido, Hoy / Mañana / Finalizados, Equipos / Selecciones y la campanita siempre en la zona horaria de la TV; si un panel viejo o una agenda guardada traen la zona del panel (`o` / `tzo`) se ignora, así nadie ve el horario corrido.
- (1.1.5) **Ligas favoritas:** en Cuenta, debajo de «Deporte favorito», se eligen varias ligas (las de la agenda y las de los próximos 21 días; primero las que juegan hoy, con cuántos partidos tienen; con un deporte favorito, solo las de ese). Con alguna elegida, «En vivo ahora» de Inicio solo muestra partidos de esas ligas (por línea y perfil; al cambiar de deporte se quitan las de otro).
- (1.1.4) **Géneros de Películas con su fondo:** con el foco en un género cuyo destacado todavía no tiene imagen horizontal se queda el último fondo (y su carátula a la derecha) hasta que llega la de TMDB; antes se estiraba su carátula de fondo y en Películas se veía borrosa.
- (1.1.3) **La tarjeta del partido abre el menú de canales y un buscador de canales más preciso:** en Inicio, al presionar una tarjeta de «En vivo ahora» se abre el **mismo menú que en Deportes** (el canal automático, los canales que lo transmiten, los de la guía, el de los equipos, buscar canales por equipo y escribir otro nombre; `src/components/LiveMenu.tsx`); antes abría solo la primera coincidencia. La **píldora roja del minuto** queda en una línea y nunca se sale. **Buscador de canales** (`src/data/sports.ts`, ideas de los emparejadores de IPTV como Stream-Mapparr): «+» es «plus» («ESPN+» ya no da «ESPN»; «Movistar+ LaLiga» encuentra «Movistar LaLiga»), números en palabra como cifra, más etiquetas que no cuentan (HDR, FD, 2160p, 1080i, Full HD, East/West, ENG, RAW) y, como último recurso, el parecido de Levenshtein entre las palabras ordenadas («TyC Sport» = «TyC Sports») solo con los mismos números y más estricto con los nombres cortos. Pruebas: `tools/channels.test.js`.
- (1.1.2) **Deporte favorito, géneros con dibujo y plataformas sin parpadeo:** **Cuenta › Deporte favorito** (solo con perfiles): «Todos los deportes» o una de las disciplinas que da el panel; «En vivo ahora» de Inicio solo con esa (por línea y perfil). **Agregar equipo** con todas las disciplinas, ordenadas. En **Películas** y **Series** las tarjetas de **Géneros** llevan un dibujo de líneas del género (`assets/image/genre_*.png`), el nombre abajo a la izquierda y el **póster del título más destacado** del género (Top de la semana de TMDB o el mejor calificado), que va de fondo con el foco. Con perfiles y partidos en vivo del panel, **las tarjetas de plataformas ya no aparecen al entrar para irse después** (hasta que el panel contesta vale lo de la última vez). Eventos de Deportes un poco translúcidos. Explorar guarda las fichas ya armadas (la lupa abre al momento). `src/version.ts` vuelve a decir la versión real .
- (1.1.1) **Peleas y carreras siempre con su póster:** combate, boxeo, lucha (WWE), motor, golf, ciclismo y atletismo van siempre como evento en «En vivo ahora» (la disciplina, el nombre y su póster, sin marcador), también cuando TheSportsDB pone a los dos boxeadores como local y visitante.
- (1.1.0) **Carga al elegir el perfil, Explorar con Categorías, «En vivo ahora» después del Top 10 y eventos sin equipos:** al elegir el perfil el avatar queda al centro con el circulito **al menos 5 s** (si el catálogo todavía carga, hasta que termine, como mucho 15 s) mientras se preparan «En vivo ahora» (apenas hay canales) y Explorar; al entrar, Inicio y la lupa salen al momento. **Explorar:** el orden de cada combinación queda en memoria hasta que cambie el catálogo; «Agregados recientemente» pasa a ser **«Categorías»**, que despliega las carpetas del servidor IPTV (con «Todo», las de películas y las de series) y la cuadrícula muestra esa carpeta, como el selector de Películas / Series del web player (sin géneros ni plataformas mientras hay una elegida). **Inicio:** «En vivo ahora» va **después del Top 10**; las plataformas, si se habilitan en Cuenta, vuelven a su lugar de siempre (antes del Top 10). **Eventos sin equipos** (peleas, boxeo, WWE, carreras): la tarjeta muestra la disciplina y el nombre del evento, con su póster en pequeño si lo tiene, sin escudos ni marcador; con el foco el póster va en grande de fondo (sin póster, el estadio solo, sin «VS»).
- (1.0.9) **Explorar, Equipos favoritos, campanita y mejor canal para cada partido:** con perfiles la lupa abre **Explorar**, igual que `browse.php` del web player en horizontal (título y subtítulo sobre el degradado, Todo / Películas / Series, Agregados recientemente / A - Z / Mejor valorados, «Filtrar por título…», total, chips de géneros y de plataformas y la grilla); al abrirla el foco entra en «Filtrar por título…», de vuelta de una ficha queda en la carátula que se abrió y Atrás lo devuelve a la lupa de la barra. **Cuenta › Equipos favoritos** (solo con perfiles, no infantil): la lista (OK quita uno) y «+ Agregar equipo» (deporte → liga o selecciones → equipo, de `api/sports_fixtures.php` y la tabla), guardados en la nube con `api/alerts.php` `set_teams`; avisa que las notificaciones solo las da la app del celular (Android o iOS). **Campanita** en la barra junto a la lupa: al entrar, si hoy juega un equipo favorito o un partido marcado, baja un mensajito 7 s («¡En vivo! Real Madrid 1-0 Barcelona», «Hoy 20:00: …», «Final: …»), punto rojo mientras haya avisos y con OK la lista de hoy (se vuelve a mirar cada 10 min). Deportes: «ESPN» encuentra «ESPN 1» y, sin canal de transmisión, el partido usa los canales que **suelen transmitir** a su local o su liga (`tvh` del panel, «suele transmitirlo»), nunca en «En vivo ahora».
- (1.0.8) **Fondo al enfocar un partido:** con el foco en un partido de «En vivo ahora» la portada muestra la imagen del evento (TheSportsDB) y, si no la hay, el estadio sin personas con los dos escudos grandes y «VS» (antes la cancha dibujada): nunca queda en negro ni con el último póster de una película.
- (1.0.7) **Marcador siempre en una línea:** en la lista de Deportes y en «En vivo ahora» el marcador («2 - 1», «102 - 98») queda siempre entero entre los dos equipos, nunca un número encima del otro; si no cabe, se acortan los nombres de los equipos.
- (1.0.6) **20 partidos, Finalizados y recordatorio con tiempo (solo con perfiles):** «En vivo ahora» trae hasta **20** partidos, primero los que se juegan y después los **próximos** de las 24 h siguientes con su hora (`api/sports_live.php?next=1`), y al final la tarjeta **Ir a Deportes** (estadio con el color de la app; abre Deportes). Un partido que termina sale de la fila. En Deportes, junto a Hoy / Mañana, la pestaña **Finalizados** con los eventos de hoy ya terminados (el último primero; se vacía a las 00:00 de la zona del panel) y **Hoy** queda con los que se juegan y los que no empiezan. «Recordarme este partido» solo se activa si faltan **más de 5 minutos** (si no, lo explica; el panel también responde 409 `too_late`).
- (1.0.5) **Deportes con perfiles (todo solo con los perfiles activos):** fila **«En vivo ahora»** en Inicio (en el lugar de las plataformas) con los partidos que se juegan y los que empiezan en 5 minutos o menos (`api/sports_live.php?soon=1`), y con equipos favoritos (los que se eligen en el celular o la computadora) todos los de hoy de esos equipos; cada tarjeta con la cancha del deporte, escudos, marcador, minuto y el canal exacto del cliente (OK lo abre). Con el foco en un partido la portada muestra su imagen o la cancha con los dos escudos lado a lado (sin nada de eso, el último fondo). **Recordatorio en la nube:** en Deportes, al elegir un partido, «🔔 Recordarme este partido» (también para los de otro día) lo guarda en el panel (`api/alerts.php`, por línea y perfil) y avisa que hay que tener la app de la marca (la del distribuidor o la del dueño) en el celular, que es la que notifica. **Cuenta › Habilitar tarjetas de plataformas** (si el distribuidor las tiene): vuelven debajo de «En vivo ahora». **Fondo de Deportes:** estadio de noche en 4K sin personas (`assets/image/sports_bg.jpg`) bajo el color de la app. Código: `src/data/liveTv.ts`, `src/components/LiveTile.tsx`.
- (1.0.4) **Elegir perfil:** al elegir un perfil su avatar va al centro de la pantalla con el nombre y el circulito girando, y recién entonces se arma lo de ese perfil (en el infantil, el filtro del catálogo, lo que más tarda): la pantalla ya no queda trabada un par de segundos (`src/components/ProfileEnter.tsx`, `src/screens/Profiles.tsx`).

VIDAA OS (Linux de Hisense) no instala paquetes como LG (`.ipk`) o Samsung (`.wgt`): sus apps son **páginas web que el
televisor abre desde una dirección**, en su propio navegador y a pantalla completa. Por eso esta app se publica como
una carpeta de archivos (`index.html`, `app.js`, imágenes) en un servidor web, y el televisor la abre desde ahí.

Lo propio de VIDAA (todo en `web/` y `src/lib/`):

| Pieza | Archivo | Qué hace |
|---|---|---|
| Datos del televisor | `src/lib/platform.ts` | `Hisense_GetDeviceID` (id fijo del equipo, de ahí sale la MAC del panel), `Hisense_GetModelName`, `Hisense_GetOSVersion` |
| Control remoto | `web/remote.ts` | Flechas, OK, Atrás (8, 461 o 10009 según el modelo), canal +/- (427/428), rojo y verde = audio y subtítulos |
| Salir | `web/back.ts` | `Hisense_Exit()` (en VIDAA `window.close()` no siempre hace nada) |
| Reproductor | `web/shims/w3cmedia.tsx` | El `<video>` del televisor abre todo primero (HLS, MP4, MKV); el motor de audio del panel (`api/media_vidaa.php`) para lo que no decodifica |
| Datos del servidor IPTV | `src/lib/http.ts` | Ver «CORS» abajo |
| Pantalla | `src/theme.ts` | La interfaz se escala sola: algunos VIDAA dan una página de 1280x720 y otros de 1920x1080 |

Fuera de un televisor (un navegador de computadora) la app funciona igual para probar, con los lectores de video de la
app como en el simulador de LG.

### CORS: por qué la app va dentro del panel

Al ser una página, el navegador del televisor no deja leer las respuestas de otros servidores que no lo permiten
(CORS). Por eso:

- **El panel**: la app se sube a la carpeta `vidaa/` del mismo panel (junto a `api/`) y le pide al panel en la misma
  dirección que la página. Así `login.php`, `progress.php`, perfiles, guía, deportes, etc. funcionan sin cambiar nada.
- **El servidor IPTV** (`player_api.php`: cuenta, categorías, listas, guía corta): la app lo pide primero directo y, si
  el navegador no lo deja, por **`api/xtream_relay.php`** del panel. El relevo solo pasa `player_api.php` de servidores
  que están en **Servidores DNS** del panel (nunca otra dirección) y **nunca video ni audio**.
- **El video** lo abre el `<video>` del televisor directo desde el servidor IPTV (el navegador no le pide CORS al
  video). No pasa por el panel ni por ningún hosting.

## Descarga

Pestaña **Releases › vidaa-latest** de este repositorio: `MPXPlayer-VIDAA.zip`. GitHub Actions la compila sola en cada
cambio de la rama `vidaaOS` (workflow `App VIDAA (Hisense)`), con la llave del panel del secreto `PANEL_KEY` (la misma
de webOS, Tizen, Vega OS e iOS; ver `config/README.md`).

## Publicarla (una vez por versión)

1. Descomprime `MPXPlayer-VIDAA.zip` en una carpeta **`vidaa/` dentro del panel**, al lado de `api/`
   (por ejemplo `public_html/vidaa/` si el panel está en `public_html/`). Quedan `vidaa/index.html`, `vidaa/app.js`,
   `vidaa/img/`, `vidaa/instalar.html`, los iconos y `vidaa/.htaccess` (hace que el televisor tome la versión nueva
   apenas se sube).
2. En el panel deben estar `api/xtream_relay.php` y `api/media_vidaa.php` (vienen con el panel).
3. Prueba en una computadora: `http://TU-PANEL/vidaa/` debe mostrar el inicio de sesión de MPX Player. Con el panel detrás de su
   Worker de Cloudflare la dirección es la del Worker (por ejemplo `http://mpxplayer.work/vidaa/`; ver `tools/cloudflare/README.md` del panel).
4. Distribuidores: VIDAA es una app más del panel. Un distribuidor que ya existía la recibe **apagada**; el dueño la
   enciende en **Distribuidores** (y su motor de audio, si corresponde). Sin ella el distribuidor recibe
   «Error: código no vinculado a esta app».

**Usa `http://`** para abrir la app en el televisor (no `https://`): casi todos los servidores IPTV dan el video por
`http`, y una página `https` no puede abrir video `http`. Si el hosting obliga a `https`, usa un subdominio sin esa
regla para la carpeta `vidaa/`.

## Instalarla en el televisor

VIDAA no tiene una tienda abierta: la **VIDAA Store** oficial solo recibe apps de socios de Hisense (portal de
desarrolladores con acceso). Mientras tanto, hay tres formas:

1. **Navegador (todos los modelos):** abre el navegador del televisor, entra a `http://TU-PANEL/vidaa/` y guárdala en
   favoritos. Se abre desde ahí.
2. **Como app en el inicio (modelos que lo permiten):** el televisor solo deja instalar una app desde páginas de su
   confianza. La comunidad lo hace cambiando el DNS del televisor para que una de esas páginas responda desde una
   computadora de la casa, con una página que llama a `Hisense_installApp(...)`. `instalar.html` es esa página: cópiala
   en esa computadora y pon `APP_URL = 'http://TU-PANEL/vidaa/'` al principio de su script (los iconos se toman de
   ahí), o ábrela directo desde el panel (`http://TU-PANEL/vidaa/instalar.html`) en los modelos que permiten instalar
   desde cualquier página. Pasos y herramientas de la comunidad: [vidaa-appstore](https://github.com/trialuser/vidaa-appstore),
   [hisense_vidaa](https://github.com/ztomer/hisense_vidaa). Depende del modelo y del firmware de VIDAA.
3. **VIDAA Store oficial:** pedir el alta como socio a Hisense (VIDAA Partner) y subir la dirección de la app.

## Limitaciones conocidas

- **No se probó en un televisor Hisense real**: se probó en Chromium contra un panel de prueba con las funciones
  `Hisense_*` simuladas (inicio de sesión, activación, catálogo por el relevo, Atrás, Salir, 1920x1080 y 1280x720).
  Qué formatos abre el `<video>` de cada modelo (MKV, audio AC-3 / E-AC-3, DTS) depende del televisor; lo que no
  abre lo prepara el motor del panel si el dueño lo tiene encendido.
- **La llave del panel queda en `app.js`**, que cualquiera puede descargar desde `http://TU-PANEL/vidaa/app.js` (en
  las otras apps también va dentro del paquete, pero aquí es una dirección pública).
- **Servidores IPTV que bloquean la IP del hosting**: si el servidor no da permiso CORS y además bloquea al hosting del
  panel, el relevo no llega y la app no puede leer sus listas (el video no tiene ese problema).
- El relevo pasa por el hosting del panel solo los datos de `player_api.php` (las listas de un proveedor grande pueden
  pesar varios MB cada vez que se abre la app); nunca el video.
- `Hisense_GetDeviceID` no existe en el navegador común de algunos modelos: ahí la app usa un número al azar guardado,
  como las demás apps cuando el equipo no da su id (el panel lo reconoce igual mientras no se borren los datos).

## Desarrollo

```bash
npm ci
npm run typecheck      # TypeScript
npm test               # pruebas (incluye tools/relay.test.js: panel en la misma dirección y relevo de player_api.php)
npm run build          # dist/ (la carpeta que se sube a vidaa/ del panel)
node tools/test-player.cjs && node tools/test-interface.cjs && node tools/test-deviceid.cjs
```

Para probar en la computadora sirve cualquier servidor web sobre `dist/` (por ejemplo
`python3 -m http.server -d dist 8080`); el panel y el relevo funcionan cuando la carpeta está dentro del panel.

El historial de cambios de la base (1.3.x y 1.4.x) está en el README de la rama `webOS`.
