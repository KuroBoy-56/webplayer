# MPX Player para Samsung Smart TV (Tizen OS)

**Es la misma app de Vega OS** (`src/`, React Native) corriendo en el navegador del televisor Samsung con
[react-native-web](https://necolas.github.io/react-native-web/). Solo cambian las piezas propias de cada
equipo, que viven en `web/`: el reproductor (AVPlay), el control remoto, el botón Atrás y el
almacenamiento. Mismo panel, mismo diseño Netflix y mismas funciones que la web, Android, Android TV,
Windows, Roku y Vega OS. Un cambio en `src/` de la rama `vega-os` se trae aquí con un `git merge`.

**Descarga:** pestaña **Releases › tizen-latest** de este repositorio (`MPXPlayer.wgt`). GitHub Actions la
compila sola en cada cambio de la rama `tizenOS` (workflow `App Tizen OS (Samsung)`), con la llave del panel
del secreto `PANEL_KEY` (la misma de Vega OS e iOS).

## Novedades de la 1.3.0 (lo mismo que webOS 1.4.0)

- (1.9.0) **Multilistas y Explorar por partes (lo mismo que MPX Station 1.6.9 / 1.7.0).** Si el dueño las enciende en el panel (Perfiles › Multilistas), Ajustes muestra «Agregar / cambiar de lista de reproducción»: un recuadro por lista del equipo para cargarla, cambiarle el usuario y la contraseña o eliminarla (`src/screens/Lists.tsx`, acción `lists` de `login.php`). Explorar muestra primero la barra, después las carátulas y el resto al bajar (antes armaba todo el catálogo de golpe y el control se trababa). Con una ventana abierta, Atrás cierra solo la ventana (`Modal` en `web/shims/react-native.tsx`); con perfiles, Atrás en Cuenta lleva el foco a «Inicio» de la barra y abajo vuelve al primer ajuste. Con el ID del dueño sale el logo de la app (`tenant.own`).
- (1.8.9) **Filtro de canales en vivo:** un canal favorito de una categoría para adultos o bloqueada ya no sale en «Favoritos» ni se abre sin el PIN (como su categoría), y «Todos los canales» cuenta solo los canales que muestra (`liveCats` / `liveChannels` en `src/data/catalog.ts`; prueba en `tools/livefilter.test.js`).
- (1.8.8) **Canales en vivo con el reproductor del navegador del televisor, no con AVPlay.** En los Samsung AVPlay dejó de abrir los canales (se quedaba cargando, también con la 1.7.9). Ahora la miniatura y la pantalla grande de TV en vivo usan el `<video>` del navegador con el lector HLS de la app por MSE (el mismo camino que LG y el navegador; si el equipo no lo acepta, Shaka): `new VideoPlayer(true)` en `src/components/LivePreview.tsx` y `src/screens/Player.tsx`. Películas y series siguen en AVPlay. Prueba en `tools/avplay.test.js`.
- (1.8.7) **Canales en vivo: el idioma se elige al momento, como hasta la 1.7.9.** Desde la 1.8.1 el cambio de pista de audio o subtítulos esperaba a que el video empezara; en un canal eso caía justo dentro de `play()` de AVPlay, en pleno arranque. Ahora en vivo se aplica en cuanto se pide (`select` en `web/shims/w3cmedia.tsx`); películas y series siguen esperando a que el video avance. Prueba en `tools/avplay.test.js`.
- (1.8.6) **Carátulas primero del servidor IPTV:** la carátula de películas y series se pide primero a la dirección que da el servidor IPTV; la copia del panel (`api/imgc`) y `api/img.php` (que la busca en TMDB por el título) quedan como respaldo si esa falla o no hay. Así casi ninguna carátula pasa por el hosting del panel. Las de TMDB y los logos de canales siguen directo, como antes.
- (1.8.5) **Menos pedidos al panel (para que el hosting no bloquee la IP del cliente):** los géneros de Explorar (`api/genres.php`) y el filtro del perfil infantil (`api/kids_rate.php`) se piden de a un lote de 400 por vuelta, nunca los dos a la vez y nada con la app en segundo plano; la vuelta siguiente va a los 15 s si el panel contestó todo y, con títulos «wait», error o sin respuesta, a los 60 s (o el `retry` del panel), el doble en cada vuelta sin nada nuevo, hasta 10 min (`src/data/ratequeue.ts`). «En vivo ahora» sigue el `ttl` del panel, como mínimo 60 s (antes 20–30 s), y no pregunta con la app en segundo plano; el progreso mientras se reproduce se guarda como mucho cada 60 s por título (antes 30; al pausar, salir, terminar o cambiar de episodio, como siempre); el mismo GET al panel ya en curso (progreso, `sports_live`, `alerts`) se comparte en vez de mandarse otra vez (`cloud()` en `src/api/panel.ts`). Lo que se ve no cambia. Pruebas en `tools/genres.test.js`.
- (1.8.4) **Canales en vivo abren otra vez:** el margen de 4 s que la 1.8.0 le ponía a AVPlay en los canales (`setBufferingParam`) los dejaba sin abrir; se quitó y AVPlay vuelve a su margen de fábrica (abren como en la 1.7.9). Películas y series no cambian — `web/shims/w3cmedia.tsx`.
- (1.8.3) **Episodios en negro en 00:00 desde el principio:** AVPlay avisaba 0 ms sin mostrar nada; cuenta como empezado recién cuando el tiempo pasa de 0 y, si a los 4 s / 10 s no avanza, salta 1 s / 2 s (con Continuar viendo, que salta, sí arrancaba) — `web/shims/w3cmedia.tsx`.
- (1.8.3) **El panel solo por su dominio:** la app ya no usa la puerta pública de Cloudflare (`mpxplayer.work`, un Worker solo para que los revendedores entren al panel, que puede cambiar o desaparecer): llama únicamente al dominio original del panel (guardado cifrado en la app), https y, si no contesta, http; se recuerda en el equipo el esquema que respondió (una puerta pública recordada de antes se ignora). Con un DNS elegido el panel también va por su dominio. Un POST por http que la redirección http→https del hosting reenvía sin cuerpo (400 `{"error":"Missing parameters"}`, el «Missing parameters» del login) ya no se toma como respuesta del panel: se sigue con el otro intento y no se recuerda ese esquema (`panel()` en `src/api/panel.ts`, pruebas en `tools/door.test.js`).
- (1.8.2) **Canales en vivo que no abrían (1.8.1):** con «playing» recién al avanzar el tiempo, en vivo AVPlay no siempre avisa `oncurrentplaytime` y el canal quedaba conectando hasta el plazo. En vivo (`liveHint`) vuelve a contar como empezado apenas `play()` arranca (`web/shims/w3cmedia.tsx`); las películas y series siguen esperando a que el video avance.
- (1.8.2) **«No se pudo continuar donde quedó» con el episodio sonando:** después de saltar al segundo guardado AVPlay junta otra vez su margen; en un servidor lento pasaba de 15 s, saltaban el plazo de arranque de Player y el de `resumeDog`, la app probaba los otros pasos y dejaba el aviso encima del video que terminaba sonando. Ahora `resumeDog` cuenta como llegado el video que ya avanza cerca del segundo guardado y, si todavía no avanza, espera de a 5 s hasta 45 s; el plazo general de Player no corta mientras ese plazo corre (`resumeWaiting`), y cuando el video suena se quita cualquier aviso que quedó (`Player.tsx`).
- (1.8.1) **Episodios en negro con 00:00 en Samsung:** el shim de AVPlay avisaba «playing» apenas se llamaba a `play()`, aunque AVPlay siguiera juntando datos: se quitaba el «cargando», se apagaba el vigilante de arranque y, si AVPlay no arrancaba, quedaba la pantalla en negro con la duración y 00:00 para siempre. Además el idioma guardado (p. ej. español en un archivo DUAL con inglés primero) se elegía con `setSelectTrack` a los 0,7 s, en pleno arranque, lo que puede trabar AVPlay (las películas con el idioma ya bien no lo llamaban). Ahora «playing» se avisa cuando el video avanza de verdad (primer `oncurrentplaytime`; en vivo también con el búfer lleno) y los cambios de pista pedidos antes quedan pendientes y se aplican al empezar (`web/shims/w3cmedia.tsx`, prueba en `tools/avplay.test.js`).
- (1.8.0) **Aviso «Contenido no compatible» con la película sonando:** si una película o episodio tardaba más de 20 s en empezar (MP4 grande con el índice al final), el vigilante le preguntaba al servidor y, aunque mientras tanto AVPlay ya había empezado, al volver la respuesta seguía con los pasos de error y dejaba el aviso encima del video (y mandaba un reporte «No se pudo reproducir» al panel). Ahora, si ya suena cuando vuelve la respuesta del servidor, no pasa nada (`Player.tsx`).
- (1.8.0) **Canales en vivo más rápidos en Samsung:** AVPlay espera por defecto 10 s de video antes de empezar; en los canales (`liveHint`, que marca `playback.ts`) ahora empieza con 4 s y retoma tras una pausa de carga con 5 s (`setBufferingParam` antes de `prepareAsync`, `web/shims/w3cmedia.tsx`; quitado en la 1.8.4 porque los canales dejaban de abrir). Películas y series siguen con el margen de siempre.
- (1.7.9) **Pantalla sin diseño en Tizen (emulador Tizen 10 y televisores):** sin una política de seguridad propia el televisor aplica una por defecto con `style-src 'self'`, que bloquea la hoja de estilos que react-native-web arma al vuelo (`insertRule` en `<style id="react-native-stylesheet">`) y los `style=""`: la app salía con el logo y los textos chicos y encimados arriba a la izquierda sobre negro (se reproduce en Chromium con esa política). `tizen/config.xml` ahora declara `tizen:content-security-policy` con `'unsafe-inline'` en `style-src` y `script-src`, `connect-src`/`img-src`/`media-src` abiertos (servidores IPTV, panel, TMDB) y `object-src *` (el `<object>` de AVPlay). Id `MPXplayer0.MPXPlayer` y paquete `MPXplayer0` sin cambios. Prueba: `tools/csp.test.js`.
  **Diagnóstico en el televisor** (`web/diag.ts`, sin Web Inspector): la **tecla amarilla** del control abre y cierra un cuadro con el equipo, la pantalla (`innerWidth`, `devicePixelRatio`, `visualViewport`), el tamaño de la raíz, `ResizeObserver`, AVPlay, las reglas de react-native-web, lo que bloqueó la política de seguridad y los errores de JS. Sale solo si a los 6 s la app no tiene estilos. Usa solo `element.style` (que la política nunca bloquea).
- (1.7.8) **DNS y puerta del panel:** la puerta que contestó (dominio o Cloudflare) se guarda en el equipo y el próximo arranque va directo (cada 6 h se vuelve a probar el dominio); primer intento con 8 s y los pedidos simultáneos usan la puerta que encontró el primero; con un DNS elegido el panel iba primero por Cloudflare (desde la 1.8.3 solo se recuerda el esquema del dominio); servidores DoH por IP; «Automático» prueba Cloudflare y luego Google si la línea http no contesta; el selector dice qué cambia de verdad en este equipo.
- (1.7.7) **Explorar: géneros también por TMDB:** «Netflix + Terror» o «Netflix + Anime» ya no salen vacíos cuando las películas solo están en la carpeta «Netflix»: al abrir Explorar se piden en segundo plano los géneros de TMDB de todo el tipo visible (primero la plataforma o carpeta abierta) a `api/genres.php` del panel (mismo pedido que `kids_rate.php`), se guardan por distribuidor (`genre_rate`, 30 días; 7 si no está en TMDB) y un título entra en el género también si TMDB se lo da; los chips de géneros cuentan esos géneros (`data/genrerate.ts`, `data/catalog.ts`). Las reglas de antes siguen.
- (1.7.6) **Ya no sale «No se pudo conectar con el panel» cuando sí hay internet:** si el dominio del panel no responde (DNS del proveedor, IP bloqueada en el hosting, certificado), la app prueba la puerta pública del panel de Cloudflare y se queda con la que funcione (desde la 1.8.3 ya no: solo el dominio del panel); una página de firewall o de error del hosting ya no se toma por respuesta del panel; un pedido que el panel toma por repetido se manda otra vez; el mensaje lleva la causa entre paréntesis (`panel()` en `src/api/panel.ts`).
- (1.7.5) **Ya no se queda en «El servidor no aceptó la conexión (código 200)»:** si el servidor de la línea que da el panel contesta sin la cuenta (no la rechaza), se prueban también los otros DNS del panel y, si uno entra, el panel lo guarda para la próxima vez. Antes el distribuidor tenía que borrar la línea para que el cliente volviera a entrar.
- (1.7.4) **Tema de prueba en colores sólidos:** sin degradados en los bloques ni en el destacado, para la revisión de la tienda Samsung.
- (1.7.3) **Tema de prueba con diseño nuevo:** tablero de colores en Inicio y secciones claras con pestañas.
- (1.7.2) **Explorar filtra por género dentro de una plataforma:** Netflix + Acción ya no da «No encontramos títulos». La plataforma sigue por categoría y el género va por título, como el web player: carpeta del género (`category_id` / `category_ids`), campo `genre` del servidor, mismo título en una carpeta del género, o «anime» en el nombre (`data/catalog.ts`).
- (1.7.1) **El aviso de bienvenida / vencimiento siempre con el foco:** el cartel de la campanita podía quedarse con el foco y «Entendido» no se podía pulsar; ahora el botón del aviso toma el foco al aparecer (y lo vuelve a pedir durante 1,5 s, `components/AlertDialog.tsx`, `nodeRef` de `Button`) y la campanita se esconde en el mismo momento (`App.tsx`).
- (1.6.6) **Guía sin solapes:** cada programa termina, como mucho, cuando empieza el siguiente (`cleanGuide` en `api/xtream.ts`, también en la guía del panel y en la completa de la guía dentro del canal): un programa de las 23:00 con un fin equivocado ya no queda «en vivo» a la 1 de la mañana. Prueba nueva en `tools/test-interface.cjs`.
- (1.6.7) **Deportes: canal del país de la emisión:** el panel manda el país de cada canal que transmite («ESPN 2» + «Honduras»); entre los canales del cliente con el mismo nombre se elige el de ese país, por su nombre o su carpeta (`preferCountry` en `data/sports.ts`). Antes ganaba el de nombre más corto, de otro país, y un partido de fútbol abría un canal que daba otra cosa (MotoGP). Las horas siguen siendo las del dispositivo (el panel manda la hora en UTC).
- (1.6.8) **Mi lista sin canales en vivo y avisos de programas:** la sección Mi lista del menú muestra solo películas y series (los canales marcados se ven en los favoritos de TV en vivo, `screens/MyList.tsx`); cada pedido a `api/alerts.php` lleva la app (`platform`, en `cloud()` de `api/panel.ts`): con un token viejo sin ella el panel contestaba «enabled: false» y el aviso de un programa no se guardaba.
- (1.6.9) **Reparto y títulos en cualquier escritura:** 26 fuentes Noto más dentro de la app (`fonts/intl-<id>.woff2`, con su `unicode-range` en `index.html`): tibetano, mongol, siríaco, thaana, n'ko, tifinagh, vai, adlam, bamum, cheroqui, silábico canadiense, yi, ol chiki, javanés, balinés, sundanés, meitei, tai viet, cham, tai le, nuevo tai lue, tai tham, lepcha, limbu, buginés y batak; solo se cargan si un texto las usa.
- (1.7.0) **En vivo ahora, campanita y Deportes:** las tarjetas de «En vivo ahora» se ven como cancha con escudos y marcador (antes salían como carátulas vacías: `isItem` tomaba por título cualquier cosa de tipo `live`; ahora solo las que tienen `id`); la campanita del menú de arriba se puede elegir (la lupa ya no corta la derecha: la campanita es la última, `Main.tsx` / `Bell.tsx`); en Deportes, Atrás desde la lista lleva al menú de arriba, abajo lleva a Hoy / Mañana / Finalizados y las disciplinas, y abajo otra vez vuelve al evento donde estaba (`focusKey` en `Sports.tsx`), como Roku y Android.
- (1.6.5) **Guía en vivo sin la lista al ver la programación:** en la guía dentro del canal (◀ en un canal), al pasar a la programación con ▶ la columna de canales de la carpeta se esconde: la programación y los días pasan a la izquierda y la descripción del programa queda más ancha; ◀ vuelve a la lista con el foco en el canal (`LiveGuidePanel.tsx`). Un canal sin programación deja la lista a la vista.
- (1.6.4) **Guía dentro del canal en una sola vista:** ▶ desde un canal ya no cambia de pantalla: pasa el foco a lo de ahora en su programación (de ayer a pasado mañana); recorriéndola, la marca de color de los días sigue al día del programa (bajar a mañana marca Mañana) y elegir un día lleva la lista a ese día; ◀ vuelve al mismo canal. Las barras de avance y la marca usan el color del panel (distribuidor o dueño) y EN VIVO va al final de la fila. OK: el de ahora pone el canal, uno terminado dice «Este programa ya terminó» y uno que viene activa su aviso en la nube como los partidos (`setProgramReminder`, id `tv:canal:inicio:fin`): avisan el celular y Windows, y la campanita lo muestra (empieza en N min, empezó, terminó).
- (1.6.3) **Guía dentro del canal, como Android TV:** ◀ en un canal abre tres columnas sobre el video: los canales de la carpeta (su nombre arriba) con el logo, el número, lo que da cada uno ahora en amarillo («Sin información» sin guía) y su avance; al centro la programación del canal enfocado (lo de ahora en amarillo, con el día cuando cambia) y a la derecha el recuadro con la descripción (título, horario, avance, minutos que quedan y sinopsis). ▶ sobre un canal abre su guía: los programas del día (el de ahora con ▶ EN VIVO), la columna de días (de ayer a pasado mañana, hoy marcado) y la descripción del elegido; ◀ o Atrás vuelven a la lista y OK ve el canal (`components/LiveGuidePanel.tsx`; lo de ahora sale de la guía del panel por lotes de 400 canales y la completa de `get_simple_data_table`, `data/liveGuide.ts`; pruebas en `tools/test-interface.cjs`).
- (1.6.2) **Atrás desde las filas, como Android TV:** con perfiles, recorriendo las filas de Inicio / Series / Películas el menú de arriba sigue escondido y queda solo la fila; Atrás ahora además lleva el contenido de vuelta al destacado (antes quedaba abajo y al bajar desde el menú se volvía a las filas): baja el menú con el foco y desde ahí se llega a los botones del destacado (`Main.tsx` pasa `back` a `Browse.tsx`, que llama a `toHero`).
- (1.6.1) **Deportes: sin recordatorio en los partidos en vivo:** «Recordarme este partido» solo aparece antes de que empiece (uno que ya se juega no tiene nada que recordar; `remindOpt` en `Sports.tsx`).
- (1.6.0) **Carga del perfil con porcentaje, como Roku:** el circulito muestra el **porcentaje** (películas, series y canales, un tercio cada uno; `ProfileEnter.tsx`) y la carga espera a que esté todo, como mucho 90 s (antes 15): al entrar no queda nada cargando. El catálogo ya empieza a bajar con la pantalla de perfiles. El ojito de la contraseña ya alternaba bien (al lado del campo y «Mostrar / Ocultar» en el teclado).
- (1.5.9) **Entrada al perfil:** la carga del perfil elegido pasa a ser una capa de la app (`ProfileEnterLayer` en `App.tsx`, `src/components/ProfileEnter.tsx`): el avatar va al centro con el circulito mientras todo se arma y, con todo listo, Inicio aparece por debajo y el avatar va animado a su lugar en la barra (arriba a la izquierda) mientras el fondo se desvanece (antes la pantalla de carga se quitaba de golpe).
- (1.5.8) **Acerca de y letras de todas las escrituras:** **Cuenta › Acerca de** (al final) con los términos y condiciones de MPX Player en los 4 idiomas (solo un reproductor: no da listas ni contenido; cada distribuidor responde por lo que transmite y las denuncias van al servidor que lo transmite; `src/components/AboutModal.tsx`). Títulos, sinopsis, reparto y biografías en cualquier escritura (chino, japonés, coreano, árabe, hebreo, hindi, tailandés…): fuentes Noto en `tizen/fonts/` (`index.html`) que el televisor solo carga para las letras que su fuente no tiene; ya no se ven cuadritos.
- (1.5.7) **Deportes: los favoritos primero y más canales:** los partidos **en vivo** de los **Eventos favoritos** (Cuenta) salen primero, después los del **Deporte favorito** y luego todo lo demás, cada grupo en su orden; con el chip de un deporte, sus eventos favoritos primero (`favoritesFirst` en `src/data/liveTv.ts`; no se quita nada, solo con perfiles; `tools/favfirst.test.js`). Más partidos en vivo con canal gracias al panel: con la clave de pago de TheSportsDB consulta la API v2 (todo lo televisado del día y de los países de los clientes, y cada partido en vivo sin canales uno por uno).
- (1.5.6) **Deporte y eventos favoritos en la nube, partidos terminados y títulos limpios para TMDB:** Cuenta › **Deporte favorito** y **Eventos favoritos** se guardan en la nube del panel por línea y perfil (`api/alerts.php` `prefs`, `savePrefs` en `src/data/liveTv.ts`): lo elegido en Roku, Android, el celular o la computadora aparece aquí y al revés (la primera vez se sube lo que la TV tenía; Cuenta e Inicio piden lo último, también al cambiar de perfil). Los partidos terminados (después de penales, cancelados, abandonados…) ya no salen «EN VIVO». Los fondos, la sinopsis y el reparto de TMDB buscan el título limpio como el panel, Roku y Android (`src/lib/tmdbTitle.ts`: «NETFLIX - …», «|LAT| …», temporadas, emojis; 24 casos en `tools/title_clean_vectors.json`) y, si no lo encuentran entero, sin el subtítulo.
- (1.5.5) **Deportes con todos los deportes del panel, en un recuadro:** los filtros de Deportes ya no salen solo de los partidos de hoy (fútbol, béisbol y básquetbol casi siempre): aparecen **todas las disciplinas que encendió el dueño o el distribuidor** (`sports` de `api/sports.php`: rugby, hockey sobre hielo, snowboard…), primero las que tienen partidos. En vez de una fila larga van en un **recuadro translúcido**, en varias líneas, con botones rectangulares como en el escritorio; el control se mueve entre ellos con las flechas y baja a los partidos como siempre.
- (1.5.4) **Eventos favoritos, Explorar y tarjetas translúcidas:** «Ligas favoritas» pasa a **Eventos favoritos** y también trae las copas internacionales y de selecciones que manda el panel (`cups` de `api/sports.php`: Champions, Europa League, Libertadores, CONCACAF, Mundial FIFA…) aunque esa semana no jueguen; sin deporte favorito pide elegirlo primero. Explorar ya no tiene el botón «Categorías» (una carpeta solo llega por su «Ver todo») y el orden suma **Z - A**. La tarjeta «Ver todo» del final de las filas es translúcida con borde fino (no un bloque sólido) y «Ir a Deportes» es el estadio de Deportes en miniatura, translúcido, con el texto encima.
- (1.5.3) **Campanita con aviso y OK:** al entrar a la app, al volver a ella y al pasar de una página a otra, si hay un aviso nuevo de hoy de un equipo favorito o de un partido marcado, baja desde la campanita un cartelito con una flechita, los avisos y **OK**: el foco va a OK y, con OK o Atrás, el cartel se va y el foco vuelve exactamente a donde estaba (el menú o la carátula). Cada aviso sale una vez por fase (el mismo partido vuelve a avisar cuando empieza y cuando termina), nunca encima del aviso del panel ni con una ficha o el reproductor abiertos. Con OK sobre la campanita se abre **Notificaciones** con los avisos de hoy o «No hay notificaciones.»; al cerrarla el foco vuelve a la campanita. Antes el mensajito salía una sola vez, 7 segundos, sin poder enfocarlo, y Atrás no cerraba la lista en la TV web.
- (1.5.2) **«Ver todo» lleva a Explorar, como el web player:** cada fila abre Explorar con su filtro (Top 10 = «Mejor valorados», películas / series recientes = «Agregados recientemente», «Lo mejor de…» y las tarjetas de plataforma = esa plataforma, los géneros = ese género, una carpeta = esa carpeta); el Top 10 ganó su «Ver todo». Continuar viendo y Mi lista siguen con su cuadrícula y «Series / Películas para ti» abren su sección. Explorar tiene el selector **Ordenar** con solo las tres opciones del web player: Agregados recientemente, A - Z y Mejor valorados. Abierta desde «Ver todo», Atrás vuelve a la fila.
- (1.5.1) **Deportes en la hora del equipo:** la hora de cada partido, Hoy / Mañana / Finalizados, Equipos / Selecciones y la campanita siempre en la zona horaria de la TV; si un panel viejo o una agenda guardada traen la zona del panel (`o` / `tzo`) se ignora, así nadie ve el horario corrido.
- (1.5.1) **Ligas favoritas:** en Cuenta, debajo de «Deporte favorito», se eligen varias ligas (las de la agenda y las de los próximos 21 días; primero las que juegan hoy, con cuántos partidos tienen; con un deporte favorito, solo las de ese). Con alguna elegida, «En vivo ahora» de Inicio solo muestra partidos de esas ligas (por línea y perfil; al cambiar de deporte se quitan las de otro).
- (1.5.0) **Géneros de Películas con su fondo:** con el foco en un género cuyo destacado todavía no tiene imagen horizontal se queda el último fondo (y su carátula a la derecha) hasta que llega la de TMDB; antes se estiraba su carátula de fondo y en Películas se veía borrosa.
- (1.4.9) **La tarjeta del partido abre el menú de canales y un buscador de canales más preciso:** en Inicio, al presionar una tarjeta de «En vivo ahora» se abre el **mismo menú que en Deportes** (el canal automático, los canales que lo transmiten, los de la guía, el de los equipos, buscar canales por equipo y escribir otro nombre; `src/components/LiveMenu.tsx`); antes abría solo la primera coincidencia. La **píldora roja del minuto** queda en una línea y nunca se sale. **Buscador de canales** (`src/data/sports.ts`, ideas de los emparejadores de IPTV como Stream-Mapparr): «+» es «plus» («ESPN+» ya no da «ESPN»; «Movistar+ LaLiga» encuentra «Movistar LaLiga»), números en palabra como cifra, más etiquetas que no cuentan (HDR, FD, 2160p, 1080i, Full HD, East/West, ENG, RAW) y, como último recurso, el parecido de Levenshtein entre las palabras ordenadas («TyC Sport» = «TyC Sports») solo con los mismos números y más estricto con los nombres cortos. Pruebas: `tools/channels.test.js`.
- (1.4.8) **Deporte favorito, géneros con dibujo y plataformas sin parpadeo:** **Cuenta › Deporte favorito** (solo con perfiles): «Todos los deportes» o una de las disciplinas que da el panel; «En vivo ahora» de Inicio solo con esa (por línea y perfil). **Agregar equipo** con todas las disciplinas, ordenadas. En **Películas** y **Series** las tarjetas de **Géneros** llevan un dibujo de líneas del género (`assets/image/genre_*.png`), el nombre abajo a la izquierda y el **póster del título más destacado** del género (Top de la semana de TMDB o el mejor calificado), que va de fondo con el foco. Con perfiles y partidos en vivo del panel, **las tarjetas de plataformas ya no aparecen al entrar para irse después** (hasta que el panel contesta vale lo de la última vez). Eventos de Deportes un poco translúcidos. Explorar guarda las fichas ya armadas (la lupa abre al momento). `src/version.ts` vuelve a decir la versión real .
- (1.4.7) **Peleas y carreras siempre con su póster:** combate, boxeo, lucha (WWE), motor, golf, ciclismo y atletismo van siempre como evento en «En vivo ahora» (la disciplina, el nombre y su póster, sin marcador), también cuando TheSportsDB pone a los dos boxeadores como local y visitante.
- (1.4.6) **Carga al elegir el perfil, Explorar con Categorías, «En vivo ahora» después del Top 10 y eventos sin equipos:** al elegir el perfil el avatar queda al centro con el circulito **al menos 5 s** (si el catálogo todavía carga, hasta que termine, como mucho 15 s) mientras se preparan «En vivo ahora» (apenas hay canales) y Explorar; al entrar, Inicio y la lupa salen al momento. **Explorar:** el orden de cada combinación queda en memoria hasta que cambie el catálogo; «Agregados recientemente» pasa a ser **«Categorías»**, que despliega las carpetas del servidor IPTV (con «Todo», las de películas y las de series) y la cuadrícula muestra esa carpeta, como el selector de Películas / Series del web player (sin géneros ni plataformas mientras hay una elegida). **Inicio:** «En vivo ahora» va **después del Top 10**; las plataformas, si se habilitan en Cuenta, vuelven a su lugar de siempre (antes del Top 10). **Eventos sin equipos** (peleas, boxeo, WWE, carreras): la tarjeta muestra la disciplina y el nombre del evento, con su póster en pequeño si lo tiene, sin escudos ni marcador; con el foco el póster va en grande de fondo (sin póster, el estadio solo, sin «VS»).
- (1.4.5) **Explorar, Equipos favoritos, campanita y mejor canal para cada partido:** con perfiles la lupa abre **Explorar**, igual que `browse.php` del web player en horizontal (título y subtítulo sobre el degradado, Todo / Películas / Series, Agregados recientemente / A - Z / Mejor valorados, «Filtrar por título…», total, chips de géneros y de plataformas y la grilla); al abrirla el foco entra en «Filtrar por título…», de vuelta de una ficha queda en la carátula que se abrió y Atrás lo devuelve a la lupa de la barra. **Cuenta › Equipos favoritos** (solo con perfiles, no infantil): la lista (OK quita uno) y «+ Agregar equipo» (deporte → liga o selecciones → equipo, de `api/sports_fixtures.php` y la tabla), guardados en la nube con `api/alerts.php` `set_teams`; avisa que las notificaciones solo las da la app del celular (Android o iOS). **Campanita** en la barra junto a la lupa: al entrar, si hoy juega un equipo favorito o un partido marcado, baja un mensajito 7 s («¡En vivo! Real Madrid 1-0 Barcelona», «Hoy 20:00: …», «Final: …»), punto rojo mientras haya avisos y con OK la lista de hoy (se vuelve a mirar cada 10 min). Deportes: «ESPN» encuentra «ESPN 1» y, sin canal de transmisión, el partido usa los canales que **suelen transmitir** a su local o su liga (`tvh` del panel, «suele transmitirlo»), nunca en «En vivo ahora».
- (1.4.4) **Fondo al enfocar un partido:** con el foco en un partido de «En vivo ahora» la portada muestra la imagen del evento (TheSportsDB) y, si no la hay, el estadio sin personas con los dos escudos grandes y «VS» (antes la cancha dibujada): nunca queda en negro ni con el último póster de una película.
- (1.4.3) **Marcador siempre en una línea:** en la lista de Deportes y en «En vivo ahora» el marcador («2 - 1», «102 - 98») queda siempre entero entre los dos equipos, nunca un número encima del otro; si no cabe, se acortan los nombres de los equipos.
- (1.4.2) **20 partidos, Finalizados y recordatorio con tiempo (solo con perfiles):** «En vivo ahora» trae hasta **20** partidos, primero los que se juegan y después los **próximos** de las 24 h siguientes con su hora (`api/sports_live.php?next=1`), y al final la tarjeta **Ir a Deportes** (estadio con el color de la app; abre Deportes). Un partido que termina sale de la fila. En Deportes, junto a Hoy / Mañana, la pestaña **Finalizados** con los eventos de hoy ya terminados (el último primero; se vacía a las 00:00 de la zona del panel) y **Hoy** queda con los que se juegan y los que no empiezan. «Recordarme este partido» solo se activa si faltan **más de 5 minutos** (si no, lo explica; el panel también responde 409 `too_late`).
- (1.4.1) **Deportes con perfiles (todo solo con los perfiles activos):** fila **«En vivo ahora»** en Inicio (en el lugar de las plataformas) con los partidos que se juegan y los que empiezan en 5 minutos o menos (`api/sports_live.php?soon=1`), y con equipos favoritos (los que se eligen en el celular o la computadora) todos los de hoy de esos equipos; cada tarjeta con la cancha del deporte, escudos, marcador, minuto y el canal exacto del cliente (OK lo abre). Con el foco en un partido la portada muestra su imagen o la cancha con los dos escudos lado a lado (sin nada de eso, el último fondo). **Recordatorio en la nube:** en Deportes, al elegir un partido, «🔔 Recordarme este partido» (también para los de otro día) lo guarda en el panel (`api/alerts.php`, por línea y perfil) y avisa que hay que tener la app de la marca (la del distribuidor o la del dueño) en el celular, que es la que notifica. **Cuenta › Habilitar tarjetas de plataformas** (si el distribuidor las tiene): vuelven debajo de «En vivo ahora». **Fondo de Deportes:** estadio de noche en 4K sin personas (`assets/image/sports_bg.jpg`) bajo el color de la app. Código: `src/data/liveTv.ts`, `src/components/LiveTile.tsx`.
- (1.4.0) **Elegir perfil:** al elegir un perfil su avatar va al centro de la pantalla con el nombre y el circulito girando, y recién entonces se arma lo de ese perfil (en el infantil, el filtro del catálogo, lo que más tarda): la pantalla ya no queda trabada un par de segundos (`src/components/ProfileEnter.tsx`, `src/screens/Profiles.tsx`).
- (1.3.9) **Actualizar catálogo (como Roku):** Cuenta › «Actualizar catálogo» (antes «Recargar catálogo») vuelve a bajar películas, series y canales del servidor IPTV sin vaciar lo que se ve: cada lista se cambia al llegar y, si el servidor no contesta una, se conserva la anterior; avisa «Actualizando el catálogo…» y al terminar «Catálogo actualizado» (`reloadCatalog()` en `src/state.ts`). Antes la pantalla quedaba vacía cargando todo de nuevo.
- (1.3.8) **Perfil infantil con la lista de títulos para niños (reglas v3 del panel):** las reglas traen `kids_titles` (unos 700 títulos: Shrek, Toy Story, Paw Patrol, Bob Esponja, Pokémon…): un título así cuenta como de una categoría de niños aunque esté en «Estrenos», sin ganar nunca a las listas de bloqueo ni al «no» de TMDB. Se mira solo sin género o con género de niños, familia o animación (o en una categoría de Disney o familia) y se guarda por nombre (`kidsTitle()` en `src/lib/kids.ts`). La copia de fábrica `src/lib/kidsrules.ts` es la v3 del panel, generada desde `includes/kids_rules.php`.
- (1.3.7) **Logo de la marca en los canales sin logo:** un canal en vivo sin logo, o cuyo logo no carga, muestra el logo de la marca en la lista de canales, la vista previa y el reproductor: el de la app sin distribuidor, el del distribuidor con su número y ninguno si el distribuidor no tiene logo, como la web player y Android (`ChannelLogo` en `src/components/ui.tsx`).
- (1.3.6) **Cerrar sesión no vuelve a entrar solo y botón «Verificar activación» (como Roku):** después de cerrar sesión
  (Cuenta, «Salir» de «¿Quién está viendo?» o el tema de prueba) el inicio de sesión no le pregunta al panel ni entra
  solo; la entrada automática solo pasa al abrir la app. **Verificar activación** pregunta al panel (`check_mac`) si el
  equipo tiene una línea y, si la tiene, entra; si no, avisa que el equipo aún no está activado. Al entrar escribiendo
  usuario y contraseña la app manda `replace: 1` en `submit_url` y el panel deja la MAC solo con el usuario nuevo
  (`signedOutByHand` / `logoutByHand` en `src/state.ts`, `src/screens/Login.tsx`, `panelSubmit` en `src/api/panel.ts`).
  Probado en Chromium contra un panel de prueba (abrir, sin activar, activar, cerrar sesión, otro usuario, volver a abrir).
- (1.3.5) **Avatares redondeados:** el avatar del perfil de la barra, los de «¿Quién está viendo?» y los del editor llevan el
  radio también en la imagen (`borderRadius` en el `Image`): en Vega la caja redondeada con `overflow: hidden` no
  siempre recortaba la imagen de adentro y el avatar se veía cuadrado. El oscurecido de «Administrar perfiles» y la
  etiqueta «Niños» siguen la misma curva.
- (1.3.4) **Foco del menú de arriba que se iba a las filas:** después de bajar por las filas y volver al menú con Atrás,
  izquierda desde «Inicio» bajaba a una carátula (las filas de arriba quedan detrás de la barra, a la misma altura y más
  cerca que el avatar) y para llegar al avatar (Cambiar perfil, Administrar perfiles, Cuenta) había que subir toda la
  página. Ahora izquierda desde «Inicio» va siempre al avatar y derecha desde el avatar a «Inicio» (`Focusable` con
  `nextLeft` / `nextRight`: en Vega el `nextFocusLeft/Right` del foco del sistema, en webOS y Tizen `data-next-*` que lee
  `web/spatial.ts`). En los extremos del menú (sin avatar a la izquierda; la lupa o el usuario a la derecha) el foco se
  queda en el menú en vez de bajar a una carátula escondida.
- (1.3.3) **Fondo de «¿Quién está viendo?» como Netflix en el televisor:** la imagen vuelve a ocupar toda la pantalla
  (en una caja arriba a la derecha quedaba chica y con demasiado color liso). El color del tema entra con un degradado
  suave desde el borde izquierdo (más oscuro en el borde; detrás de los perfiles la imagen se sigue viendo, más oscura)
  hasta el 65 % del ancho, y abajo y arriba solo un sombreado leve. El título y los nombres de los perfiles llevan una
  sombra para leerse siempre. En Vega los degradados usan imágenes blancas con la misma curva suave que la web
  (`assets/image/shade_*.png`, teñidas con el color del tema). Sigue cada 10 s.
- (1.3.2) **Fondo de «¿Quién está viendo?» más chico, con degradado y cada 10 s:** la imagen ya no cubre toda la
  pantalla: va en una caja de 1320×742 (16:9) arriba a la derecha y el color del tema entra suave por su borde izquierdo
  (donde están los perfiles), por abajo y un poco por arriba; la versión y el nombre del destacado quedan sobre el color
  liso. En Vega los degradados no se veían: `Shade` dibujaba la imagen del paquete con la medida de su archivo (4 px de
  alto o de ancho) cuando el estilo no traía alto y ancho; ahora va dentro de una caja con el tamaño pedido (eso también
  arregla el degradado de la barra de arriba en Vega). Cada destacado se ve **10 s** (antes 5).
- (1.3.1) **Fondo de «¿Quién está viendo?» sin bordes rectos y con los destacados de la semana:** la imagen cubre toda la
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
  perfiles apagados). Probado en Chromium con la versión de webOS (el mismo código); falta verlo en un televisor Samsung.

## Novedades de la 1.2.8

- **La lupa de las plataformas abre el teclado de la app** («Ver todo» de Netflix, Disney+, etc.), como Buscar e Iniciar sesión. Era el último lugar con el campo de texto del televisor Samsung: el teclado del sistema se quedaba con las flechas y, al volver a la lupa con el control, podía abrirse solo (el mismo error que se vio en Android TV). Ahora: OK en la lupa abre el teclado de la app, las carátulas se filtran mientras se escribe y, al cerrarlo con Listo o con Atrás, el foco baja a la primera; lo escrito queda junto a la lupa (✕ lo borra). `Grid.tsx` (`KeyboardModal`, `focusFirst`). Probado en Chromium con la pantalla real y el control simulado: ningún campo del sistema en todo el recorrido. Falta verlo en un televisor Samsung.

## Novedades de la 1.2.7

- **TV en vivo como Roku y Vega OS: la pantalla grande hereda la miniatura y al salir vuelve a ella, sin cortes.** OK en un canal lo pone en la miniatura; OK otra vez lo abre en pantalla grande con **el mismo reproductor** (AVPlay no se detiene ni se vuelve a abrir: solo cambia el rectángulo donde se ve, también si la miniatura todavía conectaba). Al salir con Atrás, ese mismo reproductor vuelve a la miniatura del canal que sonaba (también si se cambió con ▲▼ o con la lista de la carpeta ◀ dentro de la pantalla grande) y el foco queda en ese canal. Antes la miniatura se cerraba al abrir la pantalla grande y el canal se volvía a conectar dos veces (al entrar y al salir).
- Cómo: `src/player/preview-session.ts` (`handPreview` / `offerPreview` / `takePreview` al agrandar, `offerReturn` / `takeReturn` / `dropReturn` al volver, `markLiveOrigin` / `takeLiveOrigin`), `LivePreview.tsx` (entrega y recibe el reproductor), `Player.tsx` (lo hereda, `setHooks`, y al cerrarse lo devuelve; Atrás ya no lo pausa), `Live.tsx` (lo mismo que webOS 1.3.18). En `web/shims/w3cmedia.tsx`: AVPlay tiene un dueño (el último `VideoPlayer` que lo abrió); uno viejo que se cierra después no lo detiene, no lo pausa ni vuelve a tapar la pantalla transparente del dueño; `clearSurfaceHandle` solo actúa en su propia superficie y la capa de subtítulos pasa a la superficie nueva. En el navegador (`<video>`), `park()` deja el video en la página mientras cambia de superficie, como en webOS.
- Arreglo de la miniatura: ahora avisa al reproductor que ya suena (`onPlaying`); antes, a los 12 s, el respaldo del lector de la app reabría un canal que el televisor ya estaba mostrando.
- Probado: las pantallas reales (TV en vivo + reproductor) en Chromium contra un servidor IPTV de prueba (un solo reproductor en todo el recorrido, sin pausas ni recargas), `tools/preview.test.js` y `tools/avplay-handoff.test.js` (AVPlay simulado: el traspaso no llama a `stop` / `close` / `open`). Falta verlo en un televisor Samsung.

## Novedades de la 1.2.6

- **Número del equipo que no cambia al reinstalar**: el número («MAC») que queda registrado en el panel sale del **DUID** de Samsung (`webapis.productinfo.getDuid()`, el «Unique ID» de Soporte › Acerca del televisor; permiso `productinfo` en `config.xml`), que no lo guarda la app: es el mismo aunque se desinstale y se vuelva a instalar. Cambios de esta versión (`src/lib/deviceid.ts`):
  - Si el televisor no daba su identificador en la primera apertura, la app creaba un número al azar y **lo dejaba para siempre** (cambiaba al reinstalar y el cliente creía que le habían borrado la cuenta). Ahora ese número queda marcado y, en cuanto el televisor da el suyo (y todavía no se inició sesión), se cambia por el fijo. De respaldo, la app manda al panel una segunda clave (el Tizen ID del sistema, `tvAltKey`) por si el DUID no está disponible.
  - **Con el panel** (`api/login.php` acción `device_id`, `includes/device_alias.php`): el identificador del televisor es su «clave fija». La app ya instalada la deja anotada junto al número que usa (también si es uno al azar de una versión anterior) y una instalación nueva pregunta con esa clave y recibe el número con el que el televisor ya estaba registrado: entra con su línea sin escribir usuario y contraseña. Una consulta por clave, distribuidor y número (como mucho 4 s antes del primer `check_mac`); con un panel sin la función todo sigue como antes.
  - El número ya guardado nunca se cambia por otro: el panel lo tiene registrado. Prueba: `node --test tools/test-deviceid.cjs`.

## Novedades de la 1.2.5

- **Índice compartido (más rápido):** en películas y capítulos MP4 con el índice (moov) al final, el lector de la app (cambio de audio y subtítulos, `mp4mse.ts`) y la lectura de los idiomas (`probe.ts`) usan el índice que otro equipo (Vega, Roku, Android, la web) dejó en la VPS / VDS de la línea (`api/vidx.php` del panel, `sharedindex.ts`): al servidor IPTV no se le piden los 3-10 MB del final del archivo. Si no lo tiene, el que lee la app se le deja para los demás. Un índice de otro archivo (otro tamaño) se descarta. El reproductor del televisor lee el archivo él mismo (eso no cambia); sin VPS / VDS todo sigue igual.

## Novedades de la 1.2.4

- **Plataformas**: el logo de cada plataforma se ve con las esquinas redondas y el borde de selección queda encima del logo (antes el logo, de tamaño fijo, tapaba el borde y se veía cuadrado; `Tiles.tsx`).

## Novedades de la 1.2.3

- **Control parental como Roku** (Cuenta): «Canales y categorías para adultos» (Ocultos / Visibles; mostrarlos pide el PIN), «Bloquear categorías» (con el PIN, una lista por Películas, Series y TV en vivo: OK bloquea o desbloquea; las bloqueadas se ocultan y piden el PIN, `CategoryLock.tsx`, `blocked_cats`) y «Contenido protegido en esta sesión» (Bloqueado / Desbloqueado: con el PIN se ve todo hasta cerrar la app). Mostrar adultos ya no desbloquea todo de paso. El PIN es el del panel (0000 de fábrica), también con distribuidor.

## Novedades de la 1.2.2

- **Control parental:** el diálogo del PIN de control parental (Cuenta › «Ocultar contenido para adultos» y categorías bloqueadas de TV en vivo) se cierra después de la tecla OK / Aceptar, no dentro de ella. En Roku cerrarlo dentro de la tecla del teclado numérico sacaba de la app con el PIN correcto; aquí es preventivo (`PinDialog.tsx`). El PIN sigue siendo el del panel (0000 de fábrica), también con distribuidor.

## Novedades de la 1.2.1

Con número de distribuidor la app sacaba al cliente a los ~10 minutos y pedía otra vez usuario y contraseña (el panel no
devolvía la línea de un cliente que su distribuidor había quitado de Clientes aunque volviera a iniciar sesión; arreglado
en el panel, que hay que actualizar). En la app: la sesión abierta solo se cierra cuando el panel **deja de dar** una
línea que antes dio para este televisor, o lo bloquea (`lineLost`, `src/api/panel.ts`), y el rechazo del número de
distribuidor se confirma con una segunda consulta antes de borrar el número y la sesión (`runCheck`, `src/state.ts`).
El identificador del televisor (DUID de Samsung) es el mismo siempre, también al reinstalar la app.

## Novedades de la 1.2.0 (webOS 1.3.1 a 1.3.7, Vega OS 1.0.56 a 1.0.60 y los arreglos de interfaz de Vega hasta la 2.0.11)

- **Todo lo de webOS hasta la 1.3.7** (merge de la rama `webOS`): TV en vivo como Vega y Roku (OK miniatura y punto
  rojo, OK otra vez pantalla grande, el foco vuelve al canal que sonaba), canales con audio MP2 / MP3 / AC-3, imagen
  trabada que salta al cuadro clave siguiente, Deportes igual a Roku (filtro de canales por los canales que pasan el
  partido, por las reglas del panel y por los equipos; Tablas, Selecciones y Equipos; el foco vuelve al evento al
  cerrar el canal), descripción de la portada que sube sola, ficha que vuelve arriba, MKV con extensión .mp4.
- **AVPlay sigue siendo el reproductor** (`web/shims/w3cmedia.tsx`): abre MP4, MKV, TS y HLS por hardware, con los
  idiomas y subtítulos del archivo (`tvSelectTrack`). Ahora anuncia `nativeLive`: los canales también los abre el
  televisor; los caminos del lector de canales de LG no se usan en Samsung (`noMse`).
- **Último recurso, en este orden**: el televisor (AVPlay) → el servidor convierte solo el audio → el video copiado
  como HLS → el video convertido. Con la conversión del servidor apagada (`features.ffmpeg` / motor sin permiso): «Audio
  no compatible con este equipo», «Subtítulo no compatible…» o «Contenido no compatible con este equipo» (sin pedir
  encender el servidor); el detalle completo va en el reporte al panel.
- **Buscar como Vega**: el recuadro abre el teclado de la app (texto centrado), los resultados se arman mientras se
  escribe (primero los títulos que empiezan por lo buscado), al cerrar el teclado (Listo o Atrás) el foco baja a la
  primera carátula y al volver de una ficha o de un canal el foco vuelve a la carátula elegida (`ItemGrid`,
  `src/screens/Grid.tsx`; también en «Ver todo»).
- **El foco vuelve a donde estaba** al cerrar una pantalla (`web/spatial.ts` recuerda lo último con foco), en
  Inicio, Películas, Series, TV en vivo, Deportes, Buscar y «Ver todo». La portada de Inicio, Películas y Series queda
  fija: solo se mueven las filas de abajo.
- **Carátulas**: se recuerda qué dirección cargó cada imagen (`src/lib/imagememory.ts`), la ficha sin fondo lo busca
  en TMDB por el título, y Continuar viendo / Mi lista no redibujan todas las filas mientras suena un video.

## Novedades de la 1.1.0 (traídas de Vega OS 1.0.25 a 1.0.55 por la rama `webOS`, más lo propio de Samsung)

**Reproducción: el servidor es el último recurso.** Todo lo abre primero **AVPlay** (el reproductor por hardware del
televisor: MP4, MKV, AVI, MOV, TS y HLS; Dolby y DTS los decodifica la tele). Para cambiar de idioma o de subtítulo,
en este orden y solo si el paso anterior no puede:

1. **Las pistas de AVPlay** (`audioTracks` / `textTracks` del adaptador, con `setSelectTrack`): el cambio se comprueba
   a los 1,5 s.
2. **`tvSelectTrack`** (`web/shims/w3cmedia.tsx`): la pista *n* del archivo (el orden de la cabecera que lee la app) se
   busca en `getTotalTrackInfo()` y se elige con `setSelectTrack('AUDIO' | 'TEXT', índice de AVPlay)`; los subtítulos
   se encienden con `setSilentSubtitle(false)` y se apagan con `tvSubtitleOff`. AVPlay también dibuja los de imagen (PGS).
3. **El servidor** (VPS / VDS, `media_tizen.php`); si está apagado o sin permiso: «Audio no compatible con este
   equipo: es necesario encender el servidor.» (y lo mismo para subtítulos y video), con el reporte al panel.

A diferencia de LG, aquí no hay paso del lector propio de la app (`mp4mse.ts` / `mkvmse.ts`): AVPlay no recibe un
MediaSource, así que el adaptador anuncia `noMse` y `playback.ts` lo salta (`readerCan()`).

Cómo se decide (sin `if` de plataforma en `src/`): el adaptador de AVPlay anuncia `nativeFiles`, `nativeHls` y `noMse`;
`src/player/playback.ts` con `nativeFiles` no usa los lectores de Vega para abrir (`tvNative()`), deja los canales a
AVPlay (no `livehls.ts`) y sigue la cadena de arriba (`tvAudio`, `tvSub`). En Vega esos campos no existen y todo sigue
igual que allá. Pruebas: `npm run test:player` (casos «Samsung:») y `tools/avplay.test.js` (el adaptador con un AVPlay
simulado: la pista 2 del archivo es el índice correcto de AVPlay).

**Más de Vega (1.0.25 a 1.0.55):**
- **Controles del reproductor**: sin botones de adelantar, atrasar ni pausa en pantalla (◀ ▶ y OK del control siguen
  funcionando); en series solo capítulo anterior |◀ y siguiente ▶| (▲ los elige). Sin el botón «Audio» de arriba:
  ▼ o TOOLS abren idiomas y subtítulos.
- **Top 10 de la semana** (`api/top10.php`: lo más popular de la semana en TMDB cruzado con el catálogo; lo que falte,
  de lo mejor calificado, distinto cada semana).
- **Lista negra del panel**: un televisor bloqueado ve «Este equipo está bloqueado…», no entra ni vincula cuenta y la
  sesión abierta se cierra.
- **Interruptor de la conversión de audio del distribuidor** (`features.ffmpeg`): apagado, solo el audio que reproduce
  la tele.
- **Deportes nuevo**: agenda con canales del cliente, Tablas, Equipos y Selecciones (`SportsTables.tsx`,
  `SportsTeams.tsx`); carátulas por la caché del panel (`img.php` / `imgc`), vista previa del canal en TV en vivo,
  Cuenta nueva, teclado de la app, idiomas de cada video recordados por el panel (`tracks.php`).
- Avisos claros cuando hace falta el servidor; filas de Inicio sin animación; el foco crece al instante y el círculo de
  carga gira con CSS (`src/components/ui.tsx`, `Platform.OS === 'web'`); reportes de error con la versión real
  (`src/version.ts`).
- Lo que es solo de Vega queda fuera: **Shaka** (`tools/build-tizen.js` pone `web/shims/shaka.ts`: AVPlay abre HLS /
  DASH solo), el lector de canales (`livehls.ts`), los lectores MP4 / MKV y el pedido adelantado del video
  (`prefetch.ts`: en la tele sería una conexión de más).
- **Tema de prueba del dueño** (estilo IBO Player, con Omitir, cuando el panel lo ofrece): ya estaba desde la 1.0.2; el
  panel lo da para `tizen` (`includes/review_theme.php`).
- Se queda lo de Samsung: `APP_ID` `tizen`, `media_tizen.php`, id del televisor (DUID, `src/lib/platform.ts`), teclas
  registradas con `tizen.tvinputdevice`, Atrás 10009, `tizen/config.xml` y la firma `.wgt`.

## Qué trae

- **Inicio de sesión** solo con usuario y contraseña: se prueba a la vez en todos los DNS
  del panel y entra en el que coincida. Si el panel tiene una cuenta asignada a este equipo
  aparece un botón para entrar con ella. Fondo con carteles de estreno (TMDB del panel).
- **Manda el panel (lo que se aprendió en Roku):** al abrir se pide primero `check_mac` (la línea que el panel le
  da hoy a esta MAC, demo vigente incluida con su marca DEMO); `auth.php` solo sin llave o si `check_mac` no da
  línea. Cada servidor tiene hasta **30 s** para contestar. Si la línea del panel (o de la Autodemo) no contesta, la
  misma cuenta se prueba en los DNS del panel y, si ningún servidor la **rechazó** (solo no contestaron), se entra
  con ella igual. Solo un rechazo del servidor deja en el inicio de sesión.
- **Cualquier formato:** si el televisor no abre el archivo (contenedor o códec que no reconoce), el **motor del
  panel** lo convierte (video sin cambios, audio en AAC) desde donde iba antes de dar el error (solo si la línea
  tiene permiso del motor; sin permiso, el error normal).
- **Último recurso para un video que no abre (1.0.3, como webOS / Vega / Roku):** si la copia del panel (video sin
  cambios) tampoco abre, se pide por http cuando el certificado de la VPS / VDS falló y después con el video convertido
  a H.264 (`&v=1`, solo en la VPS / VDS con el interruptor del dueño o del distribuidor); si tampoco, el error.
- **El progreso se guarda siempre** con su duración: con el motor del panel (que no la sabe) se usa la del servidor.
- **Televisores 2018–2020** (Tizen 4.0–5.5): `web/polyfills.ts` les da `globalThis`, `padStart`, `Promise.finally`
  y un `AbortController` que sí corta las peticiones (sin eso la app no abría en esos modelos).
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
- **Audio y subtítulos del panel**: `media_tizen.php?do=status&token=` — si el dueño desactivó ffmpeg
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
- **Reproductor del televisor (AVPlay de Samsung)**: MP4, MKV, AVI, MOV, MPEG-TS y HLS sin límite de
  resolución ni de bitrate (4K si el televisor y el archivo lo tienen): continuar donde quedó, ◀▶ del control 10 s, OK pausa,
  ▼ o MENÚ para audio y subtítulos, siguiente episodio solo. Audio como Roku: todo título empieza con su audio predeterminado, directo
  del servidor IPTV; el panel prepara otro idioma solo cuando el usuario lo elige, y esa elección se recuerda
  para ese título (Continuar viendo). La barra de avance se pinta en píxeles.
- **Audio y subtítulos como en Roku**: se lee la cabecera del MKV/MP4 para listar todas las pistas
  con su idioma (Español latino, Inglés…) y su códec. El cambio de audio se comprueba en el
  reproductor; si el equipo no lo toma o no decodifica ese audio (DTS, TrueHD…), lo prepara el
  **motor del panel** (`api/media_tizen.php`: video sin cambios + ese audio en AAC, HLS que AVPlay abre
  directo desde el segundo actual). Los subtítulos de texto del archivo se eligen en el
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
- **Aviso del panel al abrir la app** (`api/alerta.php?format=json`, página **Alertas** del panel): bienvenida con el texto general y las imágenes del registro de Alertas (varias cambian cada `interval` s, 3, en el mismo lugar), o aviso de vencimiento con el texto de 3, 2, 1 o 0 días. Una vez por arranque y otra vez tras iniciar sesión; botón **Entendido** enfocado, *Atrás* también lo cierra.
- **Número de distribuidor** (primera vez, sin pantalla de inicio antes: el logo de inicio es el del distribuidor elegido, o el de la app con *Omitir*): 6 dígitos con teclado en pantalla. Con número, la
  app usa el logo, el nombre y los colores de ese distribuidor (`login.php` acción
  `tenant_config`, app `tizen`) y todas las llamadas al panel llevan `tenant` + `app` (DNS,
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

## Tema de prueba (estilo IBO Player, 1.0.2)

Si el panel lo ofrece (Pantalla Falsa › «Tema de prueba», solo con **Omitir**: `features.review`, `panelFeatures` en
`src/api/panel.ts`), el inicio de sesión queda sencillo (usuario, contraseña, Ingresar y Autodemo; sin DNS ni código
del equipo). **Autodemo** o una cuenta del tema (`panelReview`, `login.php review_login`) abren `src/screens/Review.tsx`
(el mismo de Vega): Películas a la izquierda, Series al lado y Ajustes (solo «Cerrar sesión»), con los videos de la
carpeta player del panel en un reproductor sencillo (AVPlay por el adaptador de `web/shims/w3cmedia.tsx`; sin sesión,
progreso ni caché). No registra nada en el panel ni vence. Un usuario y contraseña que no son del tema entran como
siempre (línea IPTV).

## Idiomas

- La app está en **español, inglés, portugués (Brasil) y francés**. La primera vez (y con *Automático*)
  usa el idioma del televisor (`LOCALE` de `tizen.systeminfo` o `navigator.language`, las 2 primeras
  letras; shim `web/shims/kepler.ts`); si no es uno de esos cuatro, español.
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

- Todo lo que va a `login.php` lleva `"platform": "tizen"` (Clientes MAC › Dispositivo: «Samsung Smart TV
  (Tizen OS)»), `"enc": 1` y `"ts"` (verificador antihack); con distribuidor `"tenant"` + `"app": "tizen"`.
  `progress.php` lleva `platform` y `device`.
- **Código del equipo (MAC)**: `AA:BB:CC:DD:EE:FF` armado con el id del televisor
  (`webapis.productinfo.getDuid()`, SHA-256): es el mismo aunque se desinstale y se vuelva a instalar la
  app, así el registro del panel no se pierde (`src/lib/platform.ts`).
- **Pantalla falsa** (`src/components/FakeScreen.tsx`): calculadora (funciona de verdad), carrusel, imagen y,
  como el televisor sí tiene navegador y reproductor, también **video** (en bucle, sin sonido) y **web**.
- **Errores al panel** (`api/report.php`, cifrado) con el modelo real del televisor (`getRealModel`) y la
  versión de Tizen.

## Cómo está hecha

| Pieza de Vega | En Tizen (`web/`) |
| --- | --- |
| `react-native` | `react-native-web` + `BackHandler` con el botón Atrás del control (keyCode 10009) y `hasTVPreferredFocus` |
| `@amazon-devices/react-native-w3cmedia` (`VideoPlayer`) | `web/shims/w3cmedia.tsx`: el mismo `VideoPlayer` sobre **AVPlay** (`webapis.avplay`): anuncia `nativeFiles` / `nativeHls` / `noMse`, pistas de audio y subtítulos del archivo (`getTotalTrackInfo` / `setSelectTrack`, también `tvSelectTrack` / `tvSubtitleOff`), subtítulos dibujados encima, `suspend`/`restore` al pasar a segundo plano y la página transparente sobre el video. En un navegador usa `<video>` |
| `@amazon-devices/react-native-kepler` | `useTVEventHandler` con las teclas del control (flechas, OK, ▶❚❚, ⏪⏩, CH+/CH−, INFO, TOOLS y colores, registradas con `tizen.tvinputdevice.registerKey`) |
| Foco del control (nativo en Vega) | `web/spatial.ts`: las flechas van al botón más cercano en esa dirección (misma fila o columna, sin saltos en diagonal), siempre hay algo con foco y al volver a una pantalla se vuelve al último botón |
| AsyncStorage | `localStorage` del televisor (se borra al desinstalar la app) |
| HLS del motor del panel por MSE | AVPlay lo abre directo (`src/player/hls.ts`, modo `nativeHls`) |

`tools/build-tizen.js` compila todo con esbuild en `dist/` (`app.js` para Chromium 56 = Tizen 4.0, televisores
2018 en adelante) y copia `tizen/index.html`, `tizen/config.xml` e `icon.png`. `tools/sign-tizen.sh` lo firma
como `.wgt` con la CLI de Tizen Studio.

## Instalarla en tu televisor Samsung

Samsung solo instala apps firmadas con un **certificado Samsung** que incluye el id (DUID) de tus televisores.
Es gratis con una cuenta de Samsung. Se hace una vez:

1. En el televisor: **Apps**, marca **1 2 3 4 5** con el control, activa **Developer mode** y escribe la IP de
   tu PC. Reinicia el televisor.
2. En el PC instala [Tizen Studio](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html)
   con la extensión **Samsung Certificate Extension** (Package Manager › Extension SDK).
3. **Device Manager** › conecta el televisor por IP. **Certificate Manager** › nuevo perfil **Samsung**
   (inicia sesión con tu cuenta; el DUID del televisor conectado se agrega solo).
4. Instala: `tizen install -n MPXPlayer.wgt -t <nombre del televisor>` (o arrastra el `.wgt` en Device Manager).
   Si el `.wgt` de GitHub no está firmado con tu certificado, vuelve a firmar `MPXPlayer-web.zip`
   (descomprímelo y `tizen package -t wgt -s <tu perfil> -- carpeta`).

**Para que GitHub la firme sola con tu certificado** (y el `.wgt` de Releases se instale directo), guarda en
el repositorio (*Settings › Secrets and variables › Actions*) estos secretos con los archivos de tu perfil
Samsung (están en `~/SamsungCertificate/<perfil>/`):

| Secreto | Valor |
| --- | --- |
| `TIZEN_AUTHOR_P12` | `author.p12` en base64 (`base64 -w0 author.p12`) |
| `TIZEN_AUTHOR_PASS` | contraseña del certificado de autor |
| `TIZEN_DISTRIBUTOR_P12` | `distributor.p12` en base64 |
| `TIZEN_DISTRIBUTOR_PASS` | contraseña del certificado de distribuidor |

Sin esos secretos GitHub firma con un certificado de autor nuevo y el distribuidor público de Tizen (sirve
para el emulador de Tizen o para volver a firmar).

## Compilar y probar en tu PC

```sh
npm ci
npm run typecheck && npm test && npm run test:player && npm run test:interface
npm run build            # dist/ (con config/panel.key incluye Autodemo, DNS y registro del equipo)
```

`dist/index.html` se abre en Chrome para probar (flechas = cruceta, Enter = OK, Esc = Atrás; en el
navegador el video va por `<video>`). Para el televisor: `tools/sign-tizen.sh` con la CLI de Tizen Studio.

## Límites conocidos

- Probada en Chromium (con un servidor Xtream de prueba y un AVPlay simulado): inicio de sesión, inicio,
  ficha, reproductor, menú de audio y subtítulos, TV en vivo y el control remoto. **No se ha probado todavía
  en un televisor Samsung real.**
- Televisores de 2018 o más nuevos (Tizen 4.0+). Los de 2015–2017 tienen un navegador demasiado viejo.
- El tipo «Player» y «Obligar» de la pantalla falsa no aplican (igual que en Roku y la web player).
- TV en vivo: si un canal falla se prueba `.ts`, `.m3u8` y la dirección corta sin `/live/`
  (`LIVE_FORMATS` en `src/api/xtream.ts`; LG empieza por `.m3u8`).
