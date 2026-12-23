# MPX Player para Fire TV con Vega OS

**Marca:** la app se llama **MPX Player** (`title` en `manifest.toml` y `APP_NAME` en `src/lib/tenant.ts`; el id sigue siendo `com.latmpx.player.tv`). Logo, icono (`app_icon.png`) e imágenes de las plataformas (Netflix, Disney+, HBO Max, Prime Video, Marvel, Apple TV+, Paramount+, DC, Navidad, Halloween) están en `assets/image/`.

App de la webplayer para los Fire TV nuevos con **Vega OS** (Fire TV Stick 4K Select y
siguientes). Está hecha en React Native para Vega y usa el mismo panel y el mismo diseño
Netflix que la web, Android, Android TV, Windows y Roku.

**Descarga:** pestaña **Releases › vega-latest** de este repositorio (archivos `.vpkg`).
GitHub Actions la compila sola en cada cambio de la rama `vega-os`.

## Qué trae

- (3.3.9) **Multilistas y Explorar por partes (lo mismo que MPX Station).** Si el dueño las enciende en el panel (Perfiles › Multilistas), Ajustes muestra «Agregar / cambiar de lista de reproducción»: un recuadro por lista del equipo para cargarla, cambiarle el usuario y la contraseña o eliminarla (`src/screens/Lists.tsx`, acción `lists` de `login.php`). Explorar muestra primero la barra, después las carátulas y el resto al bajar (de a 84, 2000 como mucho): `catalog.exploreList` arma la lista en trozos de 8 ms, sigue ocupando 4 bytes por título y ya no guarda 2000 fichas en memoria. Con perfiles, Atrás en Cuenta lleva el foco a «Inicio» de la barra. Con el ID del dueño sale el logo de la app (`tenant.own`).
- (3.3.8) **Filtro de canales en vivo:** un canal favorito de una categoría para adultos o bloqueada ya no sale en «Favoritos» ni se abre sin el PIN (como su categoría), y «Todos los canales» cuenta solo los canales que muestra (`liveCats` / `liveChannels` en `src/data/catalog.ts`; prueba en `tools/livefilter.test.js`).
- (3.3.7) **Menos pedidos al panel** (el hosting bloqueaba la IP de algunos clientes por pedidos seguidos; lo que se ve y cada pedido quedan igual): los géneros de Explorar (`genres.php`) y la clasificación del perfil infantil (`kids_rate.php`) van de a un lote de 400 por vuelta (antes hasta 3 seguidos), nunca los dos a la vez y nada con la app en segundo plano; la vuelta siguiente va a los 15 s si el panel contestó todo y, con «wait» o sin respuesta, a `max(60, retry)` s, el doble (hasta 10 min) mientras no llegue nada nuevo (`data/ratepace.ts`). «En vivo ahora» pregunta cada `ttl` del panel con un mínimo de 60 s (antes 30) y no pregunta en segundo plano; el avance de un video se guarda como mucho cada 60 s (antes 30; al pausar, salir o terminar, igual que siempre); la campanita y la fila en vivo comparten el pedido de `alerts.php` y `sports_live.php` que ya está en curso. Prueba en `tools/test-genres.cjs`.

- (3.3.6) **La ficha con sus imágenes al volver del video:** al cerrar el reproductor, Inicio (que sigue montado debajo de la ficha) pedía de golpe todas sus carátulas; como está antes en la pantalla, se ponía primero en la fila de imágenes (`lib/imagegate.ts`, 6 a la vez) y la ficha que se estaba viendo quedaba sin fondo, episodios ni pósters hasta salir a Inicio. Ahora una pantalla tapada no pide turno para imágenes nuevas (lo ya dibujado se queda) y las pide al volver a verse (`Behind` en `components/ChainImage.tsx`, dado por `App.tsx`). Prueba en `tools/test-interface.cjs`.

- (3.3.5) **Un video que falla ya no cierra la app** (reportes 3.3.2 y 3.3.3: «error del reproductor», «soltar fuente» y la app muerta, también con el cambio de la 3.3.3): cuando el lector de la app (MSE) recibe el evento `error`, al soltar la fuente ya no se le pide `pause()` + `removeAttribute('src')` + `load()` al reproductor de Amazon que acaba de fallar (el `load()` nativo ya cerró la app en la 3.1.7); queda detenido por el error y la fuente siguiente lo reemplaza. Todo lo demás de la reproducción igual que en la 3.3.2/3.3.4 (el de Amazon con error 4 se suelta como siempre). La caja negra anota «fuente soltada» para confirmar que pasó ese punto (`releaseVodSource` en `player/playback.ts`, prueba en `tools/test-player.cjs`).

- (3.3.4) **Reproducción otra vez como en la 3.3.2:** con la 3.3.3 la app se cerraba al reproducir (sin reporte). Se deshizo todo el cambio del reproductor de la 3.3.3 (reproductor nuevo tras un error, `readerLost`, `broken`, panel en un reproductor nuevo, pasos «siguiente:» de la caja negra): `player/playback.ts`, `screens/Player.tsx` y `tools/test-player.cjs` quedan exactamente como en la 3.3.2. Se queda solo el fondo de los destacados de Inicio leyendo la cabecera de la serie (no toca la reproducción).

- (3.3.3, el cambio del reproductor deshecho en la 3.3.4) **Un error del reproductor ya no cierra la app:**
  - Reporte 3.3.2 (capítulo `.mp4` desde 0): a los 23 s «error del reproductor», «soltar fuente» y la app muerta. Tras un error del lector de la app, el reproductor de Amazon se abría al instante en el **mismo** VideoPlayer que acababa de fallar (el lector todavía soltaba lo suyo): dos fuentes seguidas en un equipo de 1 GB. Ahora, después de un error del reproductor (evento `error`), el intento siguiente (lector ↔ Amazon, desde el principio) va en un **VideoPlayer nuevo** que espera el cierre real del anterior y 3 s más, como al cambiar de canal desde 3.2.5 (`waitPlayersClosed`); el archivo se recuerda para no volver al camino que falló (`readerLost` / `nativeLost` en `player/playback.ts`). Con http rechazado al instante (Vega OS antes de 2.0) sigue en el mismo, como siempre.
  - **Revisión con el servidor** (`recoverVod` en `screens/Player.tsx`): «Reintentando…» y «Preparando el video en el panel…» también van en un reproductor nuevo (antes en el que falló); el panel arranca con `Playback.load(…, panel)`. Un fallo al abrir o al seguir se atrapa y muestra el aviso (antes podía quedar como error suelto).
  - **Caja negra:** después de «soltar fuente» se anota el paso siguiente (`siguiente: reproductor de Amazon desde 0s`, `siguiente: reproductor nuevo …`, `siguiente: revisar el video con el servidor`, `siguiente: el panel …`): el próximo reporte dice dónde murió.
  - **Inicio después de la carga** («hilo trabado 2.0s en main/home» a los 15 s): el fondo de los destacados (y de la serie enfocada) pedía `get_series_info` entero y lo leía con un solo `JSON.parse` (una novela de cientos de capítulos son MB). Ahora se lee solo la cabecera `info` de la respuesta (`jsonField` en `lib/jsonarray.ts`, `seriesHead` en `api/xtream.ts`); si no cuadra, la respuesta entera como antes. La ficha sigue leyendo los episodios.
  - Reporte 3.2.9 («la sesión anterior quedó abierta» al entrar a Inicio): ya cubierto por 3.3.0 (Inicio recién cargado más liviano) y 3.3.1 (listas por trozos, de a una).
  - Pruebas: `tools/test-player.cjs` (error del lector → Amazon en un reproductor nuevo; el panel en uno nuevo), `tools/test-jsonarray.cjs` (`jsonField`).

- (3.3.2) **El panel solo por su dominio y canales pesados al modo liviano antes:**
  - **Sin la puerta pública:** la app ya no llega al panel por la puerta de Cloudflare (ya no se usa; es solo para que los revendedores entren al panel): va únicamente al dominio del panel guardado en la app, https y, si no contesta el panel, http; el esquema que respondió se recuerda en el equipo (6 h) y una puerta pública guardada por versiones anteriores se ignora (`panel()` en `src/api/panel.ts`). El botón DNS sigue igual para los servidores IPTV.
  - **«Missing parameters» en el login:** un POST por http que la redirección http→https del hosting reenvía sin cuerpo recibe 400 `{"error":"Missing parameters"}`; ya no se toma como respuesta del panel: se sigue con el siguiente intento y ese esquema no se recuerda.
  - **Canales con conversión pesada** (reporte 3.2.9, Fire TV en México: cálculo del mux de 787 / 580 / 622 / 1372 ms en un canal AES y la app cerrada): un segmento con más de 1 s de cálculo (mux + AES en JavaScript) cuenta doble y uno de 0,5-0,8 s ya no corta la racha, así el canal pasa al modo liviano (sin convertir, en el mismo reproductor) con dos segmentos muy lentos o uno muy lento y otro lento (`muxSlowRun` en `lib/stalls.ts`). El mux ya cedía el turno en cada etapa: el tramo más largo de corrido es ~15-20 % del cálculo del segmento, no se parte más.
  - Pruebas: `tools/test-door.cjs` (solo el dominio, puerta vieja ignorada, «Missing parameters»), `tools/test-stalls.cjs`.

- (3.3.1) **Sin cierres en «¿Quién está viendo?» mientras se baja el catálogo:**
  - Reporte 3.2.9 (México, dos veces seguidas): la app moría en perfiles, antes de elegir, sin «hilo trabado» anotado (la traba nunca terminó). Ahí se bajan películas, series y canales (de a una desde 3.2.4; sigue igual) y cada lista es un JSON de decenas de MB.
  - **Lectura por trozos** (`lib/jsonarray.ts`): la lista ya no se lee con un solo `JSON.parse` que traba el hilo varios segundos; se corta en trozos de ~512 KB entre elementos y se cede el turno cada ~30 ms. Un corte solo vale si el trozo es JSON válido (un `},{` dentro de un nombre o de un objeto anidado se salta); si algo no cuadra se lee entera como antes. Mismo resultado que `JSON.parse` (`npm run test:jsonarray`).
  - **Memoria:** el texto de la lista se suelta apenas se leyó, y el Blob nativo que deja `fetch` (whatwg-fetch baja todo como Blob) se cierra en el momento (`lib/http.ts`); antes quedaba fuera del montón de JavaScript hasta que Hermes recogiera el objeto, una copia más de cada lista. Cuenta › «Actualizar catálogo» también baja las listas de a una (antes las tres a la vez, con el catálogo anterior en memoria).
  - **Caja negra:** la carga anota su avance en una línea que se reescribe y se guarda al momento (`traceProgress` en `lib/runtrace.ts`): `carga películas 31200 (14s) · series leyendo 38MB heap=…`, y `lento catalog.set …` si armar una lista pasa de 300 ms. El próximo reporte dice en qué lista y en qué paso murió.
  - El fondo de destacados ya usaba 1280 px (TMDB `w1280` o `img.php?w=1280` del panel) y como mucho 2 imágenes durante el fundido: sin cambios.

- (3.3.0) **Menos cierres al entrar a Inicio y en canales cifrados largos:**
  - **Inicio recién cargado** (la app se cerraba justo al dibujarlo, tras perfiles): al elegir el perfil se suelta el fondo de «¿Quién está viendo?» (2-3 imágenes Full HD y la siguiente pedida por adelantado) mientras la capa del perfil lo tapa; Explorar se arma 6 s después de entrar (antes en el mismo momento que las filas). En Inicio, Películas y Series se montan 2 filas (antes 4) y en los primeros 4 s las demás de a una cada 0,7 s; los destacados que van pasando empiezan a los 2,5 s y «En vivo ahora» a los 1,5 s. Toda la app pide como mucho 6 imágenes a la vez (`lib/imagegate.ts`, `ChainImage`): las demás esperan su turno y un lugar se suelta al cargar, al fallar, al desmontarse o a los 2,5 s. Continuar viendo / Mi lista no se piden otra vez al entrar si se leyeron hace menos de 1 min (al elegir el perfil) y el aviso del panel sale 4 s después.
  - **Canales cifrados (AES-128):** con el canal sonando horas, un segmento que el nativo no podía descifrar (relleno inválido: el servidor cambió la llave al renovar la lista) apagaba el AES nativo el resto de la sesión y todo seguía en JavaScript, cada vez más lento (reporte: 0,5 s → 5,2 s por segmento y la app cerrada). Ahora, si el nativo ya funcionó, ese error es del segmento: se mira solo el principio (8 KB) en JavaScript y, si tampoco da MPEG-TS, se pide la llave otra vez sin descifrar el segmento entero en JavaScript; el nativo solo se apaga si el principio en JavaScript sí da el video (`lib/aesnative.ts`, `player/livehls.ts`). El AES en JavaScript es propio (`lib/aescbc.ts`: tablas T con `Uint32Array`, la llave expandida una vez, nada creado por bloque; @noble creaba un objeto por cada bloque de 16 bytes) y cede el turno cada ~10 ms de cálculo; mismo resultado que antes (vectores de NIST, `node:crypto` y el @noble de antes: `npm run test:aes`). La caja negra anota `lento canal aes … cálculo=… llave=… nativo|js …KB`. Su cálculo cuenta en la regla de los 3 segmentos lentos: convirtiendo a MP4 el canal se abre otra vez sin convertir; en MPEG-TS sigue sonando y los canales siguientes eligen <= 720p.
  - Pruebas: `tools/test-aes.cjs` (nueva), `test-interface.cjs` (llave cambiada, imágenes a la vez, Inicio), `test-catalog.cjs` (tiempo de «filas home» con 40 000 películas y 15 000 series).
- (3.2.9) **Menos cierres en canales, al cambiar de perfil y al volver a la app:**
  - **15 min fuera = la app muerta:** al pasar a segundo plano se suelta lo que trabaja (el canal abierto se cierra como con Atrás, la miniatura de TV en vivo, la descarga de las listas, los sondeos del panel y de la campanita) y a los 15 min se cierra el proceso (`BackHandler.exitApp`). Si el sistema no corrió ese temporizador, al volver con 15 min o más fuera la app se desmonta entera, espera a que se suelten los reproductores y arranca de cero como al abrirla (inicio de sesión → perfiles / Inicio), conservando las listas IPTV ya bajadas en memoria (con otra línea se bajan de nuevo) y lo guardado en el equipo y en la nube. Con menos de 15 min, como antes (5–15 min con una película: vuelve a la ficha). La salida queda en la caja negra («salida por N min fuera» / «arranque limpio tras N min fuera») y no llega al panel como «La sesión anterior quedó abierta en primer plano» (`lib/away.ts`, `App.tsx`). Si el proceso se cerró de verdad, las listas se bajan otra vez (no se guardan en el equipo: serializarlas trabaría el hilo de JS).
  - **Canales en vivo:** la conversión a MP4 (`lib/tsmux.ts`) cede el turno en cada etapa, también al leer los cuadros, entre video y audio y al copiar el video (antes solo en el demux): el tramo más largo de corrido es de 3 a 6 veces menor (prueba en `tools/test-tsmux.cjs`). El video se copia una vez menos (init + video + audio van directo a un solo buffer, sin `concat`). La caja negra anota además el cálculo sin esperas (`lento canal mux 1661ms cálculo=…ms`). Si la conversión pasa de 1,2 s (o 0,8 s de cálculo) en 3 segmentos seguidos, el resto de la sesión los canales van en MPEG-TS sin convertir (modo liviano) y ese canal se abre otra vez así en el mismo reproductor («modo liviano: mux lento…» en la caja negra); un canal que no se ve en MPEG-TS sigue en MP4 (antes el modo liviano lo hacía ir y volver sin fin).
  - **Cambiar de perfil:** elegir otro perfil con el mismo filtro (principal → principal) ya no tira los índices, las filas de Inicio / Películas / Series ni Explorar (`catalog.setKids` no hace nada si no cambia): la línea es la misma, solo cambian progreso y favoritos.
  - **Volver de un segundo plano largo con una película:** el reproductor nuevo (Continuar en la ficha) espera el cierre real del anterior aunque su tope haya vencido mientras la app dormía, y 3 s más para el sistema (`afterLongBackground` en `player/preview-session.ts`); un reproductor que se abre en segundo plano ya no cuenta al volver como un segundo plano larguísimo.
- (3.2.8) **DNS y puerta del panel** (la de Cloudflare ya no se usa desde 3.3.2): la puerta que contestó (dominio o Cloudflare) se guarda en el equipo y el próximo arranque va directo (cada 6 h se vuelve a probar el dominio); primer intento con 8 s y los pedidos simultáneos usan la puerta que encontró el primero; con un DNS elegido el panel va primero por Cloudflare; servidores DoH por IP; «Automático» prueba Cloudflare y luego Google si la línea http no contesta; el selector dice qué cambia de verdad en este equipo (Vega no deja cambiar el DNS del sistema). Nada nuevo corre con el video sonando: solo cuando un pedido falla. `npm run test:door`.
- (3.2.7) **Menos cierres y trabas con el video:** con el video sonando ya no se rehace el índice del MP4 para guardarlo en el equipo (no se guardaba desde 3.1.7 y con 9 MB trababa el hilo de JS 2-3 s, `player/mp4mse.ts`); el equipo solo sube a la VPS índices de hasta 3 MB y lo hace 10 s después de cerrar el reproductor, no 3 (`membudget.ts`); el idioma del título que llega con el video ya avanzado ya no pasa solo del reproductor de Amazon al lector en un VideoPlayer nuevo (solo en los primeros 20 s; desde el menú sigue igual, `autoSwitchOk` en `player/playback.ts`); las colas de géneros y de TMDB infantil esperan a que no haya video (`data/genrerate.ts`, `data/kidsrate.ts`); Inicio no se rehace debajo del reproductor o de la ficha (`screens/Browse.tsx`), se rehace una sola vez cuando terminan los índices de la semana de películas y series, y el destacado y las filas «para ti» son los mismos en cada armado de la sesión (antes cada armado cargaba otra tanda de carátulas, `data/catalog.ts`); la caja negra anota «reproduciendo» una vez por apertura (`screens/Player.tsx`). Pruebas en `tools/test-player.cjs`, `test-catalog.cjs`, `test-genres.cjs` y `test-interface.cjs`.
- (3.2.6) **Explorar: géneros también por TMDB:** «Netflix + Terror» o «Netflix + Anime» ya no salen vacíos cuando las películas solo están en la carpeta «Netflix»: al abrir Explorar se piden en segundo plano los géneros de TMDB de todo el tipo visible (primero la plataforma o carpeta abierta) a `api/genres.php` del panel (mismo pedido que `kids_rate.php`), se guardan por distribuidor (`genre_rate`, 30 días; 7 si no está en TMDB, solo clave → géneros) y un título entra en el género también si TMDB se lo da; los chips de géneros cuentan esos géneros (`data/genrerate.ts`, `data/catalog.ts`, prueba `npm run test:genres`). Las reglas de antes siguen.
- (3.2.5) **Un solo reproductor al cambiar de canal:** al cambiar de canal con ▲▼ se espera de verdad a que se cierre el anterior antes de abrir el nuevo (así el equipo de 1 GB no se queda con dos decodificadores y la app no se cierra); la miniatura de TV en vivo ya no abre un reproductor por cada canal que se recorre (espera 0,7 s en el canal); y la app no entra a Inicio, Películas ni Series hasta tener las películas, las series y los canales.
- (3.2.4) **Dos cierres corregidos:** al abrir, las listas (películas, series y canales) se bajan de una en una y ya no a la vez, así el equipo de 1 GB no se queda sin memoria en la pantalla de perfiles; si una película o serie estuvo 5 minutos o más en segundo plano, al volver la app te deja en la ficha (con «Continuar», la posición ya está guardada) en vez de crear otro reproductor, que era lo que se cerraba al apretar Atrás. En vivo no cambia.
- (3.2.3) **Ya no sale «No se pudo conectar con el panel» cuando sí hay internet:** si el dominio del panel no responde (DNS del proveedor, IP bloqueada en el hosting, certificado), la app probaba la puerta pública del panel (Cloudflare; ya no se usa desde 3.3.2); una página de firewall o de error del hosting ya no se toma por respuesta del panel; un pedido que el panel toma por repetido se manda otra vez; el mensaje lleva la causa entre paréntesis (`panel()` en `src/api/panel.ts`).
- (3.2.2) **Ya no se queda en «El servidor no aceptó la conexión (código 200)»:** si el servidor de la línea que da el panel contesta sin la cuenta (no la rechaza), se prueban también los otros DNS del panel y, si uno entra, el panel lo guarda para la próxima vez. Antes el distribuidor tenía que borrar la línea para que el cliente volviera a entrar.
- (3.2.1) **Menos cierres en maratones de series:** el episodio siguiente o anterior se abre en el mismo VideoPlayer cuando suena el reproductor de Amazon y el nuevo irá por él (antes se destruía y se creaba otro entre episodios), y si el de Amazon solo tarda («sin imagen en 13 s») ya no se abre un VideoPlayer nuevo con el lector: se comprueba el servidor y se reintenta en el mismo. El VideoPlayer nuevo con el lector queda solo para errores reales del reproductor.
- (3.2.0) **Tema de prueba con diseño nuevo:** tablero de colores en Inicio y secciones claras con pestañas.
- (3.1.9) **Canales en vivo sin trabas del hilo de JS:** en el Fire TV cada segmento HLS trababa el hilo 1,7–3 s (miles de subarrays por paquete TS y ~5 copias del segmento). Ahora el demux guarda solo posiciones y arma un buffer por PES (`Demuxer` en `lib/tsdemux.ts`), el fragmento moof+mdat se escribe en un solo buffer (`fragmentSized` en `lib/mp4box.ts`, `TsMux.videoFrag`/`audioFrags`) y `TsMux.pushAsync` cede el turno entre etapas y cada 2000 paquetes (`player/livehls.ts`). Salida idéntica byte a byte (`tools/test-tsmux.cjs`, golden en `tools/test-tsmux.golden.json`). La bitácora anota `lento canal mux / aes / append / vigia`.
- (3.1.8) **Explorar filtra por género dentro de una plataforma:** Netflix + Acción ya no da «No encontramos títulos». La plataforma sigue por categoría y el género va por título, como el web player: carpeta del género (`category_id` / `category_ids`), campo `genre` del servidor, mismo título en una carpeta del género, o «anime» en el nombre (`data/catalog.ts`).
- (3.0.7) **Guía sin solapes:** cada programa termina, como mucho, cuando empieza el siguiente (`cleanGuide` en `api/xtream.ts`, también en la guía del panel y en la completa de la guía dentro del canal): un programa de las 23:00 con un fin equivocado ya no queda «en vivo» a la 1 de la mañana. Prueba nueva en `tools/test-interface.cjs`.
- (3.0.8) **Deportes: canal del país de la emisión:** el panel manda el país de cada canal que transmite («ESPN 2» + «Honduras»); entre los canales del cliente con el mismo nombre se elige el de ese país, por su nombre o su carpeta (`preferCountry` en `data/sports.ts`). Antes ganaba el de nombre más corto, de otro país, y un partido de fútbol abría un canal que daba otra cosa (MotoGP). Las horas siguen siendo las del dispositivo (el panel manda la hora en UTC).
- (3.0.9) **Mi lista sin canales en vivo y avisos de programas:** la sección Mi lista del menú muestra solo películas y series (los canales marcados se ven en los favoritos de TV en vivo, `screens/MyList.tsx`); cada pedido a `api/alerts.php` lleva la app (`platform`, en `cloud()` de `api/panel.ts`): con un token viejo sin ella el panel contestaba «enabled: false» y el aviso de un programa no se guardaba.
- (3.1.0) **En vivo ahora, campanita y Deportes:** las tarjetas de «En vivo ahora» se ven como cancha con escudos y marcador (antes salían como carátulas vacías: `isItem` tomaba por título cualquier cosa de tipo `live`; ahora solo las que tienen `id`); la campanita del menú de arriba se puede elegir (la lupa ya no corta la derecha: la campanita es la última, `Main.tsx` / `Bell.tsx`); en Deportes, Atrás desde la lista lleva al menú de arriba, abajo lleva a Hoy / Mañana / Finalizados y las disciplinas, y abajo otra vez vuelve al evento donde estaba (`focusKey` en `Sports.tsx`), como Roku y Android.
- (3.1.7) **Sin trabas del hilo de JS ni índices en el equipo:** la bitácora del equipo real mostraba el hilo trabado 5–6 s al entrar a Inicio (el sistema mataba la app) y 1,5–4,4 s en Perfiles, Películas y la ficha. Inicio se arma una sola vez al terminar películas y series (`state.ts`), con un caché por armado de filas (`data/catalog.ts`); el índice de títulos de la semana y la vista del perfil infantil se arman por trozos en segundo plano (`lib/titles.ts`, `kidsViewChunked`); «En vivo ahora» guarda el emparejamiento de canales y espera al menos 30 s (`data/sports.ts`, `data/liveTv.ts`); `Main` ya no se redibuja con cada cambio de catálogo. Los índices de video (moov) **nunca se guardan en el equipo** ni se precargan: viven en la VPS (`sharedindex`, `api/vidx.php`) y en memoria solo el del video abierto (`player/indexstore.ts`, `warm.ts`, `idxwarm.ts`); los que había se borran poco a poco al arrancar. Al abrir: pasos inmediatos en la bitácora (cargar / soltar video anterior / hls / ext) y, si un título cerró la app al abrirse con reanudar, la vez siguiente abre en modo seguro (reproductor nativo, sin índice). La bitácora anota `lento <cálculo> <ms>ms` si algo pasa de 300 ms (`lib/runtrace.ts`).
- (3.1.6) **El aviso de bienvenida / vencimiento siempre con el foco:** salía casi a la vez que el cartel de la campanita y, al cerrarse ese cartel, el foco volvía a la pantalla de atrás: «Entendido» no se podía pulsar. Ahora el botón del aviso toma el foco a mano al aparecer (y lo vuelve a pedir durante 1,5 s, `components/AlertDialog.tsx`, `nodeRef` de `Button` en `components/ui.tsx`) y la campanita se esconde en el mismo momento en que llega el aviso (`App.tsx`).
- (3.1.5) **Vigía del hilo de JS:** en el Fire TV real (no en el emulador, que tiene la RAM y la CPU de la computadora) el sistema cierra la app si el hilo de JS queda trabado; ahora la bitácora de «Errores de las apps» anota «hilo trabado N s en <pantalla>» (`lib/runtrace.ts`), para saber si un cierre fue por memoria o por un bloqueo y en qué pantalla.
- (3.1.4) **Sin cierres por memoria en 1 GB:** el fondo del estadio iba en 3840×2160 en cada tarjeta de «En vivo ahora» y de Deportes (≈33 MB por tarjeta al decodificarse); ahora 480×270 en las tarjetas y 1280×720 de fondo (`assets/image/sports_bg_card.jpg`, `sports_bg_1280.jpg`). Destacado a 1280 px y carátulas a 342 px (`lib/images.ts`); filas con `windowSize` 2 y como mucho 6 filas montadas (`components/Tiles.tsx`, `lib/rowwindow.ts`); el aviso de memoria baja también vacía la caché de imágenes (`App.tsx`); Deportes no vuelve a emparejar canales si no cambió nada (`screens/Sports.tsx`). Reproductor: el adelanto respeta el presupuesto de 40 MB también en archivos 4K pesados (`player/membudget.ts`), y si el de Amazon no da imagen se le dan 3 s para soltar el decodificador antes del lector MP4 (`screens/Player.tsx`); la bitácora dice por qué se rindió el de Amazon (`player/playback.ts`). Sin cambios en el diseño ni en cómo se reproduce.
- (3.1.3) **El catálogo vuelve a cargar y menos cierres en 1 GB:** el aviso de memoria baja ya no borra qué dirección cargó cada carátula (en equipos de 1 GB llega seguido y todas volvían a la copia lenta del panel, `App.tsx`); las memorias de carátulas, fondos y TMDB recuperan su tamaño (3000 carátulas, 2000 fallos, 200 fondos, `lib/imagememory.ts`, `lib/images.ts`, `api/tmdb.ts`; 400 fondos guardados en `data/heroart.ts`); las categorías del servidor IPTV se piden hasta 2 veces como las listas (con un fallo las filas quedaban vacías, `api/xtream.ts`); películas y series se descargan primero y los canales empiezan al terminar la primera, para no tener tres JSON enormes en RAM a la vez (`state.ts`); con aviso de memoria reciente el lector MP4 guarda por delante la mitad (12/10 MB, `player/readahead.ts`). El «adelanto=…MB» de la bitácora es lo bajado en total, no lo retenido. Sin cambios en la reproducción, la interfaz ni el diseño.
- (3.0.6) **Guía en vivo sin la lista al ver la programación:** en la guía dentro del canal (◀ en un canal), al pasar a la programación con ▶ la columna de canales de la carpeta se esconde: la programación y los días pasan a la izquierda y la descripción del programa queda más ancha; ◀ vuelve a la lista con el foco en el canal (`LiveGuidePanel.tsx`). Un canal sin programación deja la lista a la vista.
- (3.0.5) **Guía dentro del canal en una sola vista:** ▶ desde un canal ya no cambia de pantalla: pasa el foco a lo de ahora en su programación (de ayer a pasado mañana); recorriéndola, la marca de color de los días sigue al día del programa (bajar a mañana marca Mañana) y elegir un día lleva la lista a ese día; ◀ vuelve al mismo canal. Las barras de avance y la marca usan el color del panel (distribuidor o dueño) y EN VIVO va al final de la fila. OK: el de ahora pone el canal, uno terminado dice «Este programa ya terminó» y uno que viene activa su aviso en la nube como los partidos (`setProgramReminder`, id `tv:canal:inicio:fin`): avisan el celular y Windows, y la campanita lo muestra (empieza en N min, empezó, terminó).
- (3.0.4) **Guía dentro del canal, como Android TV:** ◀ en un canal abre tres columnas sobre el video: los canales de la carpeta (su nombre arriba) con el logo, el número, lo que da cada uno ahora en amarillo («Sin información» sin guía) y su avance; al centro la programación del canal enfocado (lo de ahora en amarillo, con el día cuando cambia) y a la derecha el recuadro con la descripción (título, horario, avance, minutos que quedan y sinopsis). ▶ sobre un canal abre su guía: los programas del día (el de ahora con ▶ EN VIVO), la columna de días (de ayer a pasado mañana, hoy marcado) y la descripción del elegido; ◀ o Atrás vuelven a la lista y OK ve el canal (`components/LiveGuidePanel.tsx`; lo de ahora sale de la guía del panel por lotes de 400 canales y la completa de `get_simple_data_table`, `data/liveGuide.ts`; pruebas en `tools/test-interface.cjs`).
- (3.0.3) **Atrás desde las filas, como Android TV:** con perfiles, recorriendo las filas de Inicio / Series / Películas el menú de arriba sigue escondido y queda solo la fila; Atrás ahora además lleva el contenido de vuelta al destacado (antes quedaba abajo y al bajar desde el menú se volvía a las filas): baja el menú con el foco y desde ahí se llega a los botones del destacado (`Main.tsx` pasa `back` a `Browse.tsx`, que llama a `toHero`).
- (3.0.2) **Deportes: sin recordatorio en los partidos en vivo:** «Recordarme este partido» solo aparece antes de que empiece (uno que ya se juega no tiene nada que recordar; `remindOpt` en `Sports.tsx`).
- (3.0.1) **Carga del perfil con porcentaje, como Roku:** el circulito muestra el **porcentaje** (películas, series y canales, un tercio cada uno; `ProfileEnter.tsx`) y la carga espera a que esté todo, como mucho 90 s (antes 15): al entrar no queda nada cargando. El catálogo ya empieza a bajar con la pantalla de perfiles. El ojito de la contraseña ya alternaba bien (al lado del campo y «Mostrar / Ocultar» en el teclado).
- (3.0.0) **Entrada al perfil:** la carga del perfil elegido pasa a ser una capa de la app (`ProfileEnterLayer` en `App.tsx`, `src/components/ProfileEnter.tsx`): el avatar va al centro con el circulito mientras todo se arma y, con todo listo, Inicio aparece por debajo y el avatar va animado a su lugar en la barra (arriba a la izquierda) mientras el fondo se desvanece (antes la pantalla de carga se quitaba de golpe).
- (2.9.9) **Acerca de y letras de todas las escrituras:** **Cuenta › Acerca de** (al final) con los términos y condiciones de MPX Player en los 4 idiomas (solo un reproductor: no da listas ni contenido; cada distribuidor responde por lo que transmite y las denuncias van al servidor que lo transmite; `src/components/AboutModal.tsx`).
- (2.9.8) **Deportes: los favoritos primero y más canales:** los partidos **en vivo** de los **Eventos favoritos** (Cuenta) salen primero, después los del **Deporte favorito** y luego todo lo demás, cada grupo en su orden; con el chip de un deporte, sus eventos favoritos primero (`favoritesFirst` en `src/data/liveTv.ts`; no se quita nada, solo con perfiles; `tools/favfirst.test.js`). Más partidos en vivo con canal gracias al panel: con la clave de pago de TheSportsDB consulta la API v2 (todo lo televisado del día y de los países de los clientes, y cada partido en vivo sin canales uno por uno).
- (2.9.7) **Deporte y eventos favoritos en la nube, partidos terminados y títulos limpios para TMDB:** Cuenta › **Deporte favorito** y **Eventos favoritos** se guardan en la nube del panel por línea y perfil (`api/alerts.php` `prefs`, `savePrefs` en `src/data/liveTv.ts`): lo elegido en Roku, Android, el celular o la computadora aparece aquí y al revés (la primera vez se sube lo que la TV tenía; Cuenta e Inicio piden lo último, también al cambiar de perfil). Los partidos terminados (después de penales, cancelados, abandonados…) ya no salen «EN VIVO». Los fondos, la sinopsis y el reparto de TMDB buscan el título limpio como el panel, Roku y Android (`src/lib/tmdbTitle.ts`: «NETFLIX - …», «|LAT| …», temporadas, emojis; 24 casos en `tools/title_clean_vectors.json`) y, si no lo encuentran entero, sin el subtítulo.
- (2.9.6) **Deportes con todos los deportes del panel, en un recuadro:** los filtros de Deportes ya no salen solo de los partidos de hoy (fútbol, béisbol y básquetbol casi siempre): aparecen **todas las disciplinas que encendió el dueño o el distribuidor** (`sports` de `api/sports.php`: rugby, hockey sobre hielo, snowboard…), primero las que tienen partidos. En vez de una fila larga van en un **recuadro translúcido**, en varias líneas, con botones rectangulares como en el escritorio; el control se mueve entre ellos con las flechas y baja a los partidos como siempre.
- (2.9.5) **Eventos favoritos, Explorar y tarjetas translúcidas:** «Ligas favoritas» pasa a **Eventos favoritos** y también trae las copas internacionales y de selecciones que manda el panel (`cups` de `api/sports.php`: Champions, Europa League, Libertadores, CONCACAF, Mundial FIFA…) aunque esa semana no jueguen; sin deporte favorito pide elegirlo primero. Explorar ya no tiene el botón «Categorías» (una carpeta solo llega por su «Ver todo») y el orden suma **Z - A**. La tarjeta «Ver todo» del final de las filas es translúcida con borde fino (no un bloque sólido) y «Ir a Deportes» es el estadio de Deportes en miniatura, translúcido, con el texto encima.
- (2.9.4) **Campanita con aviso y OK:** al entrar a la app, al volver a ella y al pasar de una página a otra, si hay un aviso nuevo de hoy de un equipo favorito o de un partido marcado, baja desde la campanita un cartelito con una flechita, los avisos y **OK**: el foco va a OK y, con OK o Atrás, el cartel se va y el foco vuelve exactamente a donde estaba (el menú o la carátula). Cada aviso sale una vez por fase (el mismo partido vuelve a avisar cuando empieza y cuando termina), nunca encima del aviso del panel ni con una ficha o el reproductor abiertos. Con OK sobre la campanita se abre **Notificaciones** con los avisos de hoy o «No hay notificaciones.»; al cerrarla el foco vuelve a la campanita. Antes el mensajito salía una sola vez, 7 segundos, sin poder enfocarlo, y Atrás no cerraba la lista en la TV web.
- (2.9.3) **«Ver todo» lleva a Explorar, como el web player:** cada fila abre Explorar con su filtro (Top 10 = «Mejor valorados», películas / series recientes = «Agregados recientemente», «Lo mejor de…» y las tarjetas de plataforma = esa plataforma, los géneros = ese género, una carpeta = esa carpeta); el Top 10 ganó su «Ver todo». Continuar viendo y Mi lista siguen con su cuadrícula y «Series / Películas para ti» abren su sección. Explorar tiene el selector **Ordenar** con solo las tres opciones del web player: Agregados recientemente, A - Z y Mejor valorados. Abierta desde «Ver todo», Atrás vuelve a la fila.
- (2.9.2) **Deportes en la hora del equipo:** la hora de cada partido, Hoy / Mañana / Finalizados, Equipos / Selecciones y la campanita siempre en la zona horaria de la TV; si un panel viejo o una agenda guardada traen la zona del panel (`o` / `tzo`) se ignora, así nadie ve el horario corrido.
- (2.9.2) **Ligas favoritas:** en Cuenta, debajo de «Deporte favorito», se eligen varias ligas (las de la agenda y las de los próximos 21 días; primero las que juegan hoy, con cuántos partidos tienen; con un deporte favorito, solo las de ese). Con alguna elegida, «En vivo ahora» de Inicio solo muestra partidos de esas ligas (por línea y perfil; al cambiar de deporte se quitan las de otro).
- (2.9.1) **Géneros de Películas con su fondo:** con el foco en un género cuyo destacado todavía no tiene imagen horizontal se queda el último fondo (y su carátula a la derecha) hasta que llega la de TMDB; antes se estiraba su carátula de fondo y en Películas se veía borrosa.
- (2.9.0) **La tarjeta del partido abre el menú de canales y un buscador de canales más preciso:** en Inicio, al presionar una tarjeta de «En vivo ahora» se abre el **mismo menú que en Deportes** (el canal automático, los canales que lo transmiten, los de la guía, el de los equipos, buscar canales por equipo y escribir otro nombre; `src/components/LiveMenu.tsx`); antes abría solo la primera coincidencia. La **píldora roja del minuto** queda en una línea y nunca se sale. **Buscador de canales** (`src/data/sports.ts`, ideas de los emparejadores de IPTV como Stream-Mapparr): «+» es «plus» («ESPN+» ya no da «ESPN»; «Movistar+ LaLiga» encuentra «Movistar LaLiga»), números en palabra como cifra, más etiquetas que no cuentan (HDR, FD, 2160p, 1080i, Full HD, East/West, ENG, RAW) y, como último recurso, el parecido de Levenshtein entre las palabras ordenadas («TyC Sport» = «TyC Sports») solo con los mismos números y más estricto con los nombres cortos. Pruebas: `tools/channels.test.js`.
- (2.8.9) **Deporte favorito, géneros con dibujo y plataformas sin parpadeo:** **Cuenta › Deporte favorito** (solo con perfiles): «Todos los deportes» o una de las disciplinas que da el panel; «En vivo ahora» de Inicio solo con esa (por línea y perfil). **Agregar equipo** con todas las disciplinas, ordenadas. En **Películas** y **Series** las tarjetas de **Géneros** llevan un dibujo de líneas del género (`assets/image/genre_*.png`), el nombre abajo a la izquierda y el **póster del título más destacado** del género (Top de la semana de TMDB o el mejor calificado), que va de fondo con el foco. Con perfiles y partidos en vivo del panel, **las tarjetas de plataformas ya no aparecen al entrar para irse después** (hasta que el panel contesta vale lo de la última vez). Eventos de Deportes un poco translúcidos. Explorar guarda las fichas ya armadas (la lupa abre al momento). `src/version.ts` vuelve a decir la versión real .
- (2.8.8) **Peleas y carreras siempre con su póster:** combate, boxeo, lucha (WWE), motor, golf, ciclismo y atletismo van siempre como evento en «En vivo ahora» (la disciplina, el nombre y su póster, sin marcador), también cuando TheSportsDB pone a los dos boxeadores como local y visitante.
- (2.8.7) **Carga al elegir el perfil, Explorar con Categorías, «En vivo ahora» después del Top 10 y eventos sin equipos:** al elegir el perfil el avatar queda al centro con el circulito **al menos 5 s** (si el catálogo todavía carga, hasta que termine, como mucho 15 s) mientras se preparan «En vivo ahora» (apenas hay canales) y Explorar; al entrar, Inicio y la lupa salen al momento. **Explorar:** el orden de cada combinación queda en memoria hasta que cambie el catálogo; «Agregados recientemente» pasa a ser **«Categorías»**, que despliega las carpetas del servidor IPTV (con «Todo», las de películas y las de series) y la cuadrícula muestra esa carpeta, como el selector de Películas / Series del web player (sin géneros ni plataformas mientras hay una elegida). **Inicio:** «En vivo ahora» va **después del Top 10**; las plataformas, si se habilitan en Cuenta, vuelven a su lugar de siempre (antes del Top 10). **Eventos sin equipos** (peleas, boxeo, WWE, carreras): la tarjeta muestra la disciplina y el nombre del evento, con su póster en pequeño si lo tiene, sin escudos ni marcador; con el foco el póster va en grande de fondo (sin póster, el estadio solo, sin «VS»).
- (2.8.6) **Explorar, Equipos favoritos, campanita y mejor canal para cada partido:** con perfiles la lupa abre **Explorar**, igual que `browse.php` del web player en horizontal (título y subtítulo sobre el degradado, Todo / Películas / Series, Agregados recientemente / A - Z / Mejor valorados, «Filtrar por título…», total, chips de géneros y de plataformas y la grilla); al abrirla el foco entra en «Filtrar por título…», de vuelta de una ficha queda en la carátula que se abrió y Atrás lo devuelve a la lupa de la barra. **Cuenta › Equipos favoritos** (solo con perfiles, no infantil): la lista (OK quita uno) y «+ Agregar equipo» (deporte → liga o selecciones → equipo, de `api/sports_fixtures.php` y la tabla), guardados en la nube con `api/alerts.php` `set_teams`; avisa que las notificaciones solo las da la app del celular (Android o iOS). **Campanita** en la barra junto a la lupa: al entrar, si hoy juega un equipo favorito o un partido marcado, baja un mensajito 7 s («¡En vivo! Real Madrid 1-0 Barcelona», «Hoy 20:00: …», «Final: …»), punto rojo mientras haya avisos y con OK la lista de hoy (se vuelve a mirar cada 10 min). Deportes: «ESPN» encuentra «ESPN 1» y, sin canal de transmisión, el partido usa los canales que **suelen transmitir** a su local o su liga (`tvh` del panel, «suele transmitirlo»), nunca en «En vivo ahora».
- (2.8.5) **Fondo al enfocar un partido:** con el foco en un partido de «En vivo ahora» la portada muestra la imagen del evento (TheSportsDB) y, si no la hay, el estadio sin personas con los dos escudos grandes y «VS» (antes la cancha dibujada): nunca queda en negro ni con el último póster de una película.
- (2.8.4) **Marcador siempre en una línea:** en la lista de Deportes y en «En vivo ahora» el marcador («2 - 1», «102 - 98») queda siempre entero entre los dos equipos, nunca un número encima del otro; si no cabe, se acortan los nombres de los equipos.
- (2.8.3) **20 partidos, Finalizados y recordatorio con tiempo (solo con perfiles):** «En vivo ahora» trae hasta **20** partidos, primero los que se juegan y después los **próximos** de las 24 h siguientes con su hora (`api/sports_live.php?next=1`), y al final la tarjeta **Ir a Deportes** (estadio con el color de la app; abre Deportes). Un partido que termina sale de la fila. En Deportes, junto a Hoy / Mañana, la pestaña **Finalizados** con los eventos de hoy ya terminados (el último primero; se vacía a las 00:00 de la zona del panel) y **Hoy** queda con los que se juegan y los que no empiezan. «Recordarme este partido» solo se activa si faltan **más de 5 minutos** (si no, lo explica; el panel también responde 409 `too_late`).
- (2.8.2) **Deportes con perfiles (todo solo con los perfiles activos):** fila **«En vivo ahora»** en Inicio (en el lugar de las plataformas) con los partidos que se juegan y los que empiezan en 5 minutos o menos (`api/sports_live.php?soon=1`), y con equipos favoritos (los que se eligen en el celular o la computadora) todos los de hoy de esos equipos; cada tarjeta con la cancha del deporte, escudos, marcador, minuto y el canal exacto del cliente (OK lo abre). Con el foco en un partido la portada muestra su imagen o la cancha con los dos escudos lado a lado (sin nada de eso, el último fondo). **Recordatorio en la nube:** en Deportes, al elegir un partido, «🔔 Recordarme este partido» (también para los de otro día) lo guarda en el panel (`api/alerts.php`, por línea y perfil) y avisa que hay que tener la app de la marca (la del distribuidor o la del dueño) en el celular, que es la que notifica. **Cuenta › Habilitar tarjetas de plataformas** (si el distribuidor las tiene): vuelven debajo de «En vivo ahora». **Fondo de Deportes:** estadio de noche en 4K sin personas (`assets/image/sports_bg.jpg`) bajo el color de la app. Código: `src/data/liveTv.ts`, `src/components/LiveTile.tsx`.
- (2.8.1) **Elegir perfil:** al elegir un perfil su avatar va al centro de la pantalla con el nombre y el circulito girando, y recién entonces se arma lo de ese perfil (en el infantil, el filtro del catálogo, lo que más tarda): la pantalla ya no queda trabada un par de segundos (`src/components/ProfileEnter.tsx`, `src/screens/Profiles.tsx`).

- **Inicio de sesión** solo con usuario y contraseña: se prueba a la vez en todos los DNS
  del panel y entra en el que coincida. Si el panel tiene una cuenta asignada a este equipo
  aparece un botón para entrar con ella. Fondo con carteles de estreno (TMDB del panel).
- **Manda el panel (lo que se aprendió en Roku):** al abrir se pide primero `check_mac` (la línea que el panel le
  da hoy a esta MAC, demo vigente incluida con su marca DEMO); `auth.php` solo sin llave o si `check_mac` no da
  línea. Cada servidor tiene hasta **30 s** para contestar. Si la línea del panel (o de la Autodemo) no contesta, la
  misma cuenta se prueba en los DNS del panel y, si ningún servidor la **rechazó** (solo no contestaron), se entra
  con ella igual. Solo un rechazo del servidor deja en el inicio de sesión.
- **Cualquier formato:** si el equipo no abre el archivo (contenedor o códec que no reconoce), el **motor del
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
  TMDB) y la app arranca otra vez (Vega: se vuelve a montar la raíz; web: `location.reload()`) y entra
  sola. Se quedan sesión, distribuidor, ajustes y PIN. `src/lib/cacheclear.ts`.
- **Audio y subtítulos del panel**: `media_vega.php?do=status&token=` — si el dueño desactivó ffmpeg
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
- **Inicio, Películas y Series como Roku y Netflix**: la portada grande queda fija arriba y solo se
  mueven las filas (arriba/abajo/lados); al enfocar una carátula la portada muestra ese título (fondo,
  nombre, año y sinopsis). Orden de Inicio igual que Roku: plataformas, Continuar viendo, Mi lista,
  «Top 10 de hoy» (películas y series juntas), Películas agregadas recientemente, Series nuevas,
  «Lo mejor de…» de las plataformas, Series para ti, géneros (Acción, Suspenso, Aventura, Anime,
  Drama…) y Películas para ti. En Películas el Top 10 es solo de películas y en Series solo de series.
  Cada fila (también Continuar viendo y Mi lista) termina con «Ver todo». Plataformas en mosaicos 16:9
  como Roku (imagen entera, fondo oscuro y borde fino). La interfaz se escala al tamaño que mide la
  vista raíz de la app (base 1920×1080; no se dibuja nada hasta medirla): al volver a abrir la app el
  equipo podía informar mal `Dimensions` y todo se veía enorme. En la portada, en lugar de la «N»
  de Netflix va la inicial de la marca (distribuidor; con *Omitir*, «M» de MPX Player) en su color de
  acento. Con `features.platforms: false` (`tenant_config`) no hay fila ni filas de plataformas. Al
  cambiar de sección o abrir una plataforma/género la última portada queda de fondo (nunca negro).
- **Perfil** (ícono de la derecha del menú), como Roku: a la izquierda la línea (inicial, usuario, cuenta activa /
  vence pronto / DEMO, vencimiento, conexiones, desde, servidor, canales, películas, series, distribuidor y el
  código del equipo) y a la derecha los ajustes (idioma de la app, audio, subtítulos, control parental, adultos,
  registrar el equipo, recargar, distribuidor, cerrar sesión).
- **Menú superior** como Roku: Inicio, Series, Películas, TV en vivo, Deportes y Mi lista; a la derecha la lupa del
  buscador, el ícono del perfil (color del distribuidor) y la hora. *Atrás* dentro de una sección sube al menú (a la
  sección actual); *Atrás* en el menú pregunta si quieres salir («¿Salir de …?», «Puedes volver cuando quieras.»,
  Salir / Cancelar). En el reproductor *Atrás* cierra el menú de audio o pregunta si salir del video.
  Todo el Atrás pasa por `BackHandler` de React Native: `useKeplerBackHandler` crea un segundo receptor que, sin
  manejadores propios, cerraba la app con cada Atrás aunque la pantalla ya lo hubiera atendido (no usarlo).
- **Portada que sigue al foco** (como Roku): en Inicio, Series y Películas la portada muestra el título enfocado; si el
  servidor no trae fondo se busca tras una pausa breve (`get_vod_info` / `get_series_info` y, si no hay, TMDB por el
  panel; `src/data/heroart.ts`), se guarda en el equipo 7 días y la próxima vez sale al instante. El destacado de
  cada sección también busca su fondo; un título sin fondo usa su propia carátula agrandada y oscurecida (nunca el
  fondo de otro título). Continuar viendo y Mi lista salen solo en Inicio.
- **Degradados de la portada como Roku**: a la izquierda (1500×1080 al 92 %) y abajo (1920×520) con el color de
  fondo del tema (el del distribuidor o el original), para que los textos se lean sobre cualquier imagen; el fondo
  sigue siendo el Full HD del panel. Con ancho y alto fijos: Vega dibujaba el degradado a su tamaño real (4 px).
- **Destacados que van pasando** (como Roku): Inicio toma 4 películas y 4 series nuevas al azar (Películas / Series, 8
  de ese tipo), busca su fondo uno tras otro y se queda con hasta 6 que lo tengan; cambian cada 8 s mientras la portada
  está a la vista, con puntos a la derecha.
- **Ficha como Roku**: la imagen arriba a la derecha (1440×810), color liso a la izquierda con degradado sobre la
  imagen, degradado abajo y color liso debajo; usa el fondo ya encontrado por la portada si el servidor no trae.
- **Carátulas que siempre cargan**: si una dirección no carga en 6 s se pasa a la siguiente (copia del panel →
  `img.php` → original); en Vega una imagen que no existe a veces no avisa el error y la tarjeta quedaba en blanco.
- **Tablas › equipo**: mientras el panel trae la ficha sale «Cargando…» y, sin datos, «No hay información de este
  equipo» (antes no se veía nada).
- **«¿Salir del video?» siempre al frente** con fondo oscuro y el foco en sus botones (antes el aviso de error se
  dibujaba encima y los textos se mezclaban). Una página del servidor sin código de XUI ya no corta: se siguen
  probando las otras formas y su texto va en el reporte.
- **Abrir una película o capítulo es inmediato**: ya no se espera a los idiomas (antes hasta 3 s); llegan a la vez y
  el video suena con su audio predeterminado, directo del servidor IPTV, sin pasar por el panel. En las páginas de
  plataformas el fondo es liso (sin la portada fija de Inicio).
- **Plataformas** con ancho y alto fijos (Vega dibuja las imágenes del paquete a su tamaño real si solo se estiran)
  e **ícono de la app** con el logo centrado en la franja 16:9 que muestra el Fire TV (512×512).
- **Usuario y contraseña con el teclado de la app** (como Roku, `src/components/KeyboardModal.tsx`): los campos son
  botones y al pulsarlos sale un teclado en pantalla (letras, números, símbolos, mayúsculas, espacio, ⌫, Borrar,
  Mostrar/Ocultar y Listo). En algunos Fire TV y en el simulador un TextInput enfocado se quedaba con las flechas: el
  foco no llegaba al ojito, Ingresar, DNS ni Cambiar distribuidor, y al salir del campo sonaba el teclado del sistema.
  El ojito va al lado del campo de la contraseña (no encima).
- **Inicio de sesión** con la caja centrada en la pantalla y el texto de Usuario / Contraseña centrado
  a lo alto del campo.
- **Ficha** con sinopsis, reparto, temporadas, episodios con su avance y "Más títulos como este".
- **Actores**: en la ficha, el reparto (fotos de TMDB) abre la página del actor con su filmografía, solo los títulos que el servidor tiene (título normalizado y año ±1, como la app de Windows y la web). Clave TMDB del panel o la incorporada.
- **Reproductor nativo de Vega** (MP4, MKV, AVI, MOV, MPEG-TS) sin límite de resolución ni de
  bitrate (4K si el equipo y el archivo lo tienen): continuar donde quedó, ◀▶ 10 s, OK pausa,
  ▼ o MENÚ para audio y subtítulos y siguiente episodio solo.
- **Audio como Roku (desde 1.0.23)**: todo título empieza directo del servidor IPTV con su audio predeterminado (nunca
  se convierte solo por un idioma preferido). Con dos o más idiomas, el panel (VPS / VDS) prepara otro idioma solo
  cuando el usuario lo elige en el menú; esa elección se recuerda para ese título y se usa al volver a abrirlo
  («Continuar viendo» sigue en ese idioma). «Audio predeterminado» la borra. Un título nuevo siempre empieza con el
  predeterminado. Ajustes ya no tiene «Idioma de audio preferido». **Desde 1.0.33** el panel ya no convierte solo por
  un audio que «no decodifica» (la consulta era la de MSE y el video directo no va por MSE: títulos nuevos salían
  «preparando con el panel»); solo entra solo cuando el archivo no abre directo o para Continuar viendo, y entonces el
  menú marca «Audio predeterminado» (antes marcaba el idioma, p. ej. «Inglés»). Un Continuar viendo por el panel ya no
  deja el título como «solo por el panel» (abría por el panel también desde el principio); las memorias de las
  versiones de prueba se olvidan (`panel_route_2`, `title_audio_2`).
- **Barra de avance del reproductor (1.0.33)**: relleno rojo y resto son dos partes de una fila repartidas con `flex`
  (sin medir ni porcentajes). Sobre el video de Vega un ancho en porcentaje no se aplicaba y el ancho medido
  (`onLayout`, 1.0.24) no llegaba: la barra se veía vacía aunque el tiempo avanzara. **1.0.34 (la causa real):** el
  reproductor de Vega no da la duración de muchos videos (MKV directo, el panel antes de terminar), así que el avance
  era siempre 0 %. Ahora la barra usa la duración del servidor (`QueueEntry.dur`, o la guardada con el avance), como
  ya hacía Continuar viendo. **1.0.35:** barra y relleno con anchos fijos en píxeles (sin porcentajes, flex ni
  medir) y un **punto rojo grande** donde va el video. **Continuar viendo** ya no recuerda por servidor que va por el
  panel (1.0.30 lo hacía y desde entonces gastaba la VPS con el audio predeterminado): siempre prueba primero directo
  del servidor IPTV; el panel entra solo si ese video no salta al segundo guardado.
- **Canales sin el corte de cada segmento (desde 1.0.25)**: en Vega el audio y el video de cada segmento no terminan
  juntos y lo entregado acababa unas décimas antes del segmento siguiente (`buf=[0.0-9.6,9.7-19.2,…]`): el reproductor
  se frenaba en cada unión y saltar ese hueco era un corte de ~1 s cada ~10 s. Ahora, si el segmento nuevo dejaría un
  hueco de hasta medio segundo, se pega al final de lo entregado (`src/player/livehls.ts`, `place`). El reporte del canal
  cuenta esas uniones (`pegados=`); `huecos=` debería quedar en 0.
- **Lista negra del panel (1.0.47)**: si el distribuidor (o el dueño con Omitir) bloqueó este equipo, `login.php` responde
  403 `device_blocked`: el inicio de sesión muestra «Este equipo está bloqueado. Contacta a tu proveedor.», no usa líneas
  guardadas ni la pantalla falsa, no registra la cuenta escrita ni la demo, y una sesión abierta se cierra en la próxima
  consulta al panel (cada 10 min o al volver a la app). `deviceBlocked()` en `src/api/panel.ts`.
- **Reproductor más rápido y fluido (1.0.48)**: películas y series muestran en el centro ◀◀ 10, pausa / reproducir y
  10 ▶▶ (como Android; ◀ ▶ y OK del control los usan y el botón se ilumina). En los canales ya no está el botón «Audio»
  de arriba (▲▼ cambian de canal y MENÚ abre idiomas y subtítulos). El círculo de carga gira (`Loader` en
  `src/components/ui.tsx`, también en el inicio de sesión y las pantallas que cargan). Las filas de Inicio, Películas y
  Series cambian sin animación al subir o bajar. El canal empieza con el primer segmento cuando la lista ya tiene otros
  dos listos (`livehls.ts`); Shaka arranca con 1 s bajado; los idiomas del archivo se leen a los 1,5 s o apenas suena.
  Si el distribuidor apaga el motor del panel para Vega (su Guía EPG), `features.ffmpeg` llega en false y la app usa
  solo los audios que el equipo lee.
- **MKV leído por la app, audio cambiado en el equipo (1.0.49)**: el modo directo de Vega abre el MKV pero no informa sus
  pistas, así que todo cambio de idioma iba al servidor. Ahora la app lee el MKV como ExoPlayer en Android
  (`src/player/mkvmse.ts` + `mkvparse.ts`: cabecera, índice Cues y Cluster con pedidos Range al servidor IPTV) y entrega
  video H.264 / H.265 y el audio elegido (AAC, AC-3, E-AC-3, MP3) como MP4 fragmentado al reproductor nativo por MSE:
  ▼ abre los idiomas y el cambio es local, desde el mismo segundo. Solo si el equipo no decodifica ese audio (DTS,
  TrueHD, o E-AC-3 en algunos Fire TV) se usa el servidor; apagado, la app dice «Audio no compatible con este equipo: es
  necesario encender el servidor.» y lo reporta al panel (Reportes, «Audio no compatible sin servidor»). Si el lector
  propio no puede con el archivo, sigue el modo directo de siempre. Ya no hay botón «Audio» arriba (▲ solo muestra la
  barra). Canales: con segmentos largos (≥ 8 s) el convertidor a MP4 espera 2 segmentos (antes 3) antes de entregar el
  MPEG-TS, y el vigilante da 15 s más si el canal sigue bajando video.
- **Controles de reproductor normales (1.0.50)**: en el centro, dibujados con formas (sin números ni símbolos de texto):
  ◀◀ atrasar, pausa / reproducir y ▶▶ adelantar; en series además |◀ capítulo anterior y ▶| siguiente. ◀ ▶ y OK los usan
  directo (el botón se ilumina); con ▲ se eligen con el control (◀ ▶ para moverse, OK para usar, ▼ o Atrás vuelven).
- **Subtítulos en el equipo y arranque más rápido (1.0.51)**: los subtítulos de texto del MKV (SRT, ASS / SSA, WebVTT)
  los lee la app junto con el video (`MkvMse.subCues`, sin servidor; se conservan al cambiar de audio) y se dibujan
  sobre el video. El servidor solo para subtítulos que la app no puede leer (MP4, modo directo); apagado, «Subtítulo no
  compatible con este equipo: es necesario encender el servidor.» y reporte al panel. Más rápido al abrir: el primer
  pedido del video (lista del canal, cabecera del MKV / MP4) sale mientras el reproductor de Vega se inicia
  (`src/player/prefetch.ts`); el MP4 encuentra su índice en 1-2 pedidos (antes uno por caja); el índice del MKV para
  Continuar viendo en un pedido; el primer tramo del MKV ya leído no se pide dos veces; sin lecturas de cabecera aparte
  que compitan con el video; el canal pide sus dos primeros segmentos a la vez.
- **Top 10 de la semana y videos que siempre intentan abrir (1.0.52)**: el Top 10 ya no es lo mejor calificado del
  catálogo (no cambiaba nunca): es lo más popular de la semana en TMDB que manda el panel (`api/top10.php`,
  `src/data/top10.ts`, cada 12 h) cruzado con el catálogo por título y año (`catalog.weekTop10`), completado con lo
  mejor calificado distinto cada semana (también sin clave de TMDB). Lectores propios (MP4 / MKV): pedidos con plazo
  para contestar (12 s) y para bajar según el tamaño, `Connection: close` tras un pedido sin respuesta, y si el servidor
  ignora el final del Range (manda el resto del archivo) se pasa enseguida al modo directo (`src/player/rangeget.ts`);
  sin el índice en 20 s también (antes 45 s cargando). Si nada abre y el servidor está apagado: «Este video no se puede
  abrir en este equipo: es necesario encender el servidor.»
- **MP4 con el índice al final en servidores lentos y audio de canales sin grumos (1.0.53)**: XUI entrega las películas a
  la velocidad del video y el índice (`moov`) de muchos MP4 está al final y pesa varios MB (3 audios en 2 h: ~5 MB);
  el corte de 20 s de 1.0.52 lo interrumpía. Ahora el índice se pide en partes de 1 MB, de a 3 a la vez (una que el
  servidor rechaza se pide otra vez sola), sin volver a bajar lo ya leído; Player espera mientras el servidor siga
  entregando (hasta ~2 min, `mp4Busy`) y el índice queda guardado para Continuar viendo y el cambio de audio (los 3
  últimos MP4). Plazo de bajada de cada pedido: 15 s + 40 KB/s. Probado con un MP4 de 1 h (índice de 4,7 MB, 3
  audios): 7,4 s a 400 KB/s, 12,8 s con una sola conexión; reabrirlo 0,1 s. Canales: el convertidor a MP4 tolera
  4 cuadros de audio (~85 ms) de desfase antes de corregir con silencio o descartes (antes 1,5: los canales con marcas
  irregulares tenían microcortes).
- **Empieza a verse apenas llega lo mínimo (1.0.54)**: el lector MP4 nunca bajaba el archivo entero (lleva ~40 s de
  ventaja y sigue bajando de a 4 s), pero su primer tramo esperaba al cuadro clave siguiente (hasta 15 s de video,
  varios MB). Ahora el primer tramo es de 1,5 s y los cortes van donde no se parte un grupo de cuadros B (todo lo
  anterior se muestra antes que lo siguiente: sin huecos), sin esperar cuadros clave. En los MP4 con el índice al
  final, el principio del video (2 MB) se pide a la vez que el índice; si la línea rechaza pedidos a la vez, ese
  adelanto se cancela y todo sigue de a uno (`oneConn`).
- (2.8.0) **Sin cierres por memoria al ver películas y series:** Vega cierra la app sin aviso si pasa de 420 MB en primer plano (Low Memory Kill; los Fire TV con Vega OS tienen 1 GB) y la caja negra mostraba solo la memoria de JavaScript (48-68 MB), no lo que se llenaba. (1) El lector entrega por delante como mucho ~40 MB (12-40 s según el archivo; antes 40 s siempre: ~130 MB en un 4K) y borra lo visto pasados 12 s (antes 30 s), también mientras espera (`src/player/membudget.ts`, en `mp4mse.ts`, `mkvmse.ts` y `tsvod.ts`); en el simulador, un 4K de 25 Mbps pasa de 225 MB a 91 MB dentro del reproductor, con el mismo arranque. (2) Guardar el índice en el equipo y subirlo a la VPS (textos de 7-34 MB) esperan a que se cierre el reproductor (`whenNoVideo`): justo 8-15 s después de empezar era cuando la app se cerraba («Los Juegos del Hambre» 9 veces seguidas sin llegar a guardarlo). Índices de más de 12 MB no quedan en memoria y a la VPS solo se suben los de hasta 8 MB. (3) Un título con idioma elegido (series DUAL en latino) abre directo con el lector: antes empezaba con el de Amazon y a los segundos se pasaba al lector en un reproductor nuevo. El reproductor nuevo (episodio siguiente, cambio de reproductor) espera 1 s más a que el anterior suelte el decodificador. (4) Con el reproductor encima, Inicio, la ficha y las cuadrículas no tienen carátulas ni fondos cargados (`ImagesOff` en `ChainImage.tsx`); vuelven al cerrar. (5) Aviso del sistema de memoria baja (`memoryWarning`): queda en la caja negra, la mitad por delante durante 3 min y se sueltan los índices en memoria. (6) Caja negra con `ext=` (memoria fuera del montón de JavaScript) y `video=+Xs/-Ys` en cada paso de posición. Pruebas: `test:vod` (4K), `test:indexstore`, `test:player` (idioma guardado sin reproductor nuevo).
- (2.7.9) **Actualizar catálogo (como Roku):** Cuenta › «Actualizar catálogo» (antes «Recargar catálogo») vuelve a bajar películas, series y canales del servidor IPTV sin vaciar lo que se ve: cada lista se cambia al llegar y, si el servidor no contesta una, se conserva la anterior; avisa «Actualizando el catálogo…» y al terminar «Catálogo actualizado» (`reloadCatalog()` en `src/state.ts`). Antes la pantalla quedaba vacía cargando todo de nuevo.
- (2.7.8) **Perfil infantil con la lista de títulos para niños (reglas v3 del panel):** las reglas traen `kids_titles` (unos 700 títulos: Shrek, Toy Story, Paw Patrol, Bob Esponja, Pokémon…): un título así cuenta como de una categoría de niños aunque esté en «Estrenos», sin ganar nunca a las listas de bloqueo ni al «no» de TMDB. Se mira solo sin género o con género de niños, familia o animación (o en una categoría de Disney o familia) y se guarda por nombre (`kidsTitle()` en `src/lib/kids.ts`). La copia de fábrica `src/lib/kidsrules.ts` es la v3 del panel, generada desde `includes/kids_rules.php`.
- (2.7.7) **Logo de la marca en los canales sin logo:** un canal en vivo sin logo, o cuyo logo no carga, muestra el logo de la marca en la lista de canales, la vista previa y el reproductor: el de la app sin distribuidor, el del distribuidor con su número y ninguno si el distribuidor no tiene logo, como la web player y Android (`ChannelLogo` en `src/components/ui.tsx`).
- (2.7.6) **Cerrar sesión no vuelve a entrar solo y botón «Verificar activación» (como Roku):** después de cerrar sesión
  (Cuenta, «Salir» de «¿Quién está viendo?» o el tema de prueba) el inicio de sesión no le pregunta al panel ni entra
  solo; la entrada automática solo pasa al abrir la app. **Verificar activación** pregunta al panel (`check_mac`) si el
  equipo tiene una línea y, si la tiene, entra; si no, avisa que el equipo aún no está activado. Al entrar escribiendo
  usuario y contraseña la app manda `replace: 1` en `submit_url` y el panel deja la MAC solo con el usuario nuevo
  (`signedOutByHand` / `logoutByHand` en `src/state.ts`, `src/screens/Login.tsx`, `panelSubmit` en `src/api/panel.ts`).
  Mismo cambio que webOS 1.4.6 y Tizen 1.3.6 (probados en Chromium contra un panel de prueba); aquí, typecheck y pruebas.
- (2.7.5) **Avatares redondeados:** el avatar del perfil de la barra, los de «¿Quién está viendo?» y los del editor llevan el
  radio también en la imagen (`borderRadius` en el `Image`): en Vega la caja redondeada con `overflow: hidden` no
  siempre recortaba la imagen de adentro y el avatar se veía cuadrado. El oscurecido de «Administrar perfiles» y la
  etiqueta «Niños» siguen la misma curva.
- (2.7.4) **Foco del menú de arriba que se iba a las filas:** después de bajar por las filas y volver al menú con Atrás,
  izquierda desde «Inicio» bajaba a una carátula (las filas de arriba quedan detrás de la barra, a la misma altura y más
  cerca que el avatar) y para llegar al avatar (Cambiar perfil, Administrar perfiles, Cuenta) había que subir toda la
  página. Ahora izquierda desde «Inicio» va siempre al avatar y derecha desde el avatar a «Inicio» (`Focusable` con
  `nextLeft` / `nextRight`: en Vega el `nextFocusLeft/Right` del foco del sistema, en webOS y Tizen `data-next-*` que lee
  `web/spatial.ts`). En los extremos del menú (sin avatar a la izquierda; la lupa o el usuario a la derecha) el foco se
  queda en el menú en vez de bajar a una carátula escondida.
- (2.7.3) **Fondo de «¿Quién está viendo?» como Netflix en el televisor:** la imagen vuelve a ocupar toda la pantalla
  (en una caja arriba a la derecha quedaba chica y con demasiado color liso). El color del tema entra con un degradado
  suave desde el borde izquierdo (más oscuro en el borde; detrás de los perfiles la imagen se sigue viendo, más oscura)
  hasta el 65 % del ancho, y abajo y arriba solo un sombreado leve. El título y los nombres de los perfiles llevan una
  sombra para leerse siempre. En Vega los degradados usan imágenes blancas con la misma curva suave que la web
  (`assets/image/shade_*.png`, teñidas con el color del tema). Sigue cada 10 s.
- (2.7.2) **Fondo de «¿Quién está viendo?» más chico, con degradado y cada 10 s:** la imagen ya no cubre toda la
  pantalla: va en una caja de 1320×742 (16:9) arriba a la derecha y el color del tema entra suave por su borde izquierdo
  (donde están los perfiles), por abajo y un poco por arriba; la versión y el nombre del destacado quedan sobre el color
  liso. En Vega los degradados no se veían: `Shade` dibujaba la imagen del paquete con la medida de su archivo (4 px de
  alto o de ancho) cuando el estilo no traía alto y ancho; ahora va dentro de una caja con el tamaño pedido (eso también
  arregla el degradado de la barra de arriba en Vega). Cada destacado se ve **10 s** (antes 5).
- (2.7.1) **Fondo de «¿Quién está viendo?» sin bordes rectos y con los destacados de la semana:** la imagen cubre toda la
  pantalla (antes medía 1600×900 pegada arriba a la derecha y en Vega se veían sus bordes izquierdo e inferior como
  líneas rectas) y el color del tema entra suave desde la izquierda, abajo y arriba (`Shade`). Van pasando **15 a 20
  títulos** del trending semanal de TMDB (películas y series con fondo, sin repetir; la página 2 solo si en la 1 no
  llegan a 15), **5 s cada uno**, con un fundido de 0,7 s que empieza cuando la imagen nueva ya cargó, y después del
  último vuelve el primero (`src/components/BackdropSlides.tsx`, `weekHighlights` en `src/api/tmdb.ts`). El nombre y la
  calificación de abajo a la derecha son los del fondo que se ve. Prueba: `npm run test:highlights`.
- (2.7.0) **Perfiles como Netflix** (lo mismo que webOS 1.4.0 y Tizen 1.3.0; contrato en `docs/PERFILES.md` del panel). Con
  los perfiles encendidos en el panel y una línea de 2 o más conexiones, al entrar sale **«¿Quién está viendo?»**:
  perfiles en columna a la izquierda (los 5 entran), el título arriba al centro, «Salir» arriba a la izquierda, el logo
  arriba a la derecha, «Administrar perfiles» debajo, de fondo lo más destacado de la semana de TMDB con solo su nombre y
  su calificación, y la versión abajo a la izquierda; el foco empieza en el último perfil usado en el Fire TV.
  - PIN de 4 números con un teclado numérico de la app (se comprueba en el panel y nunca se guarda en el equipo),
    «¿Olvidaste el PIN?» con la contraseña de la línea; agregar / editar / eliminar con `KeyboardModal` y la lista de
    avatares del panel (`src/screens/Profiles.tsx`, `src/components/ProfileEdit.tsx`, `ProfilePin.tsx`). El teclado y
    el PIN se abren en lugar de la ventana de edición, nunca una ventana dentro de otra.
  - `profile` en cada llamada a `progress.php` (`cloud()` en `src/api/panel.ts`) y 410 → otra vez «¿Quién está
    viendo?»; Continuar viendo y Mi lista por perfil.
  - **Perfil infantil:** vista filtrada del catálogo (`src/lib/kids.ts` con las listas del panel y su copia de fábrica,
    `src/data/kidsrate.ts` con la clasificación de TMDB de `api/kids_rate.php` en segundo plano), sin Deportes, TV en
    vivo solo con categorías de niños, y fichas, reproductor y canales (`PlayerLive`) que no abren lo que no pasa.
  - **Barra:** con perfiles, el avatar a la izquierda («Cambiar perfil», «Administrar perfiles», «Cuenta»), el menú al
    centro y el logo a la derecha. En Inicio, Series y Películas **sin la franja negra** (solo un degradado suave detrás
    de las letras, como Android TV) y **se esconde al bajar** a las filas (sube y se desvanece con el `Animated` nativo);
    vuelve al subir o con Atrás.
  - **Todo lo nuevo solo con los perfiles encendidos por el dueño en el panel:** apagados (o una línea DEMO), la app,
    la barra (con su franja, sin esconderse) y el inicio de sesión son los de siempre. Si la última vez estaban
    apagados, después de iniciar sesión se entra a Inicio enseguida (sin esperar al panel) y lo que conteste vale para
    el próximo inicio, nunca con un salto en pleno uso (`pf_on|<línea>`).
  - **Inicio de sesión de a una DNS** (`loginAll`, regla de `docs/LOGIN-SERVIDORES.md` del panel): la última DNS buena
    primero, de a una, una vez por servidor, https solo si http no contestó, a la vez pasados 20 s y aviso al panel si no
    contesta ninguna. Antes probaba todas las DNS en http y https a la vez.
  - Pruebas: `npm run test:profiles` (nuevo), `test:player` y `test:catalog` con las piezas de prueba de los módulos
    nuevos; el código de Vega compilado con react-native-web y probado en Chromium contra un panel de prueba (los mismos
    recorridos que webOS). Falta verlo en un Fire TV con Vega OS.
- (2.6.12) **La lupa de las plataformas abre el teclado de la app** («Ver todo» de Netflix, Disney+, etc.), como Buscar e
  Iniciar sesión: era el último lugar con un `TextInput` (el campo del sistema se quedaba con las flechas y, al volver a la
  lupa con el control, el teclado podía abrirse solo, el mismo error que se vio en Android TV). OK en la lupa abre
  `KeyboardModal`, las carátulas se filtran mientras se escribe y al cerrarlo (Listo o Atrás) el foco baja a la primera;
  lo escrito queda junto a la lupa (✕ lo borra). `Grid.tsx`. Los `TextInput` que quedan son a propósito: el PIN y
  «Buscar canal…» de Deportes se abren justo para escribir.
- (2.6.11) **Cierres que no eran cierres, un solo reproductor a la vez y navegación más fluida**:
  - Caja negra (`lib/blackbox.ts`): desde la 2.6.5 la limpieza del reproductor al pasar a segundo plano (Inicio del
    control, otra app, el televisor apagado) escribía otra vez la caja («se cierra el reproductor») y, si después el
    Fire TV cerraba la app en segundo plano (normal), en la apertura siguiente llegaba al panel como «La app se cerró
    sola durante la reproducción». Ahora en segundo plano no se guarda nada (los pasos quedan en memoria: «segundo
    plano», «vuelve del segundo plano») y al volver se guarda otra vez: un cierre desde ahí sí es un error.
  - Un solo reproductor a la vez en películas y series (`player/preview-session.ts`, `waitPlayersClosed`): el
    reproductor nuevo (el lector después del de Amazon, reintentar, el episodio siguiente, volver del segundo plano)
    se inicia cuando el anterior terminó de cerrarse de verdad, hasta 15 s (antes como mucho 5 s: con un servidor lento
    el de Amazon tarda más en soltar el archivo y había dos reproductores con un solo decodificador). La caja negra
    anota «reproductor nuevo (esperó …)» y «reproductor nuevo listo». Los canales en vivo siguen igual (5 s).
  - Fluidez: Inicio, Series y Películas se arman una vez por catálogo y se reusan al volver a la sección
    (`catalog.ts`, `memoRows`; se rehacen si cambian las listas, el control parental, la lista de la semana, el idioma
    o el día); «los n primeros» sin ordenar toda la lista (mismo resultado, claves de orden leídas una vez). Con 40.000
    películas y 15.000 series (en la computadora): Inicio 173 → 83 ms la primera vez y ~0 ms al volver; Películas 90 →
    17 ms. Las tarjetas reciben siempre las mismas funciones (`Tiles.tsx`, `Grid.tsx`, agenda de Deportes): al mover el
    foco solo se dibujan las dos que cambian; las filas de carátulas saben dónde va cada tarjeta sin medirlas
    (`getItemLayout`). La portada cambia de fondo cuando el foco se detiene 220 ms (antes 120 ms) y se dibuja solo si
    cambia lo que muestra; de lado en la misma fila no se vuelve a pedir el desplazamiento vertical. Las pantallas
    escuchan solo lo que usan del estado (un aviso ya no vuelve a dibujar Inicio, Deportes, Buscar ni la ficha).
  - Pruebas: `tools/test-blackbox.cjs`, `tools/test-interface.cjs` (espera del reproductor anterior),
    `tools/test-catalog.cjs` (nueva).
- (2.6.10) **Lector de MPEG-TS para películas y series** (`src/player/tsvod.ts`): hay capítulos «.mp4» que por dentro son
  MPEG-TS (los «DUAL», con dos audios); el lector de MP4 no los abría («no es MP4») y solo los abría el reproductor de
  Amazon (en el simulador: cierre, error 4 o audio cortado). El lector de MP4 los reconoce (sincronía 0x47 cada 188
  bytes, `NOT_MP4_TS`) y el reproductor los abre con el lector de MPEG-TS: el mismo conversor de los canales (`TsMux`:
  H.264 + AAC / MP3 / AC-3 a MP4 fragmentado), por pedazos de ~1 MB con pedidos Range (los paquetes del cuadro que queda
  a medias se guardan para el pedazo siguiente: ningún cuadro se pierde), duración por la última marca del archivo,
  salto al segundo guardado por proporción del archivo (con hasta dos ajustes) y la línea de tiempo del archivo
  (`timestampOffset`). Audio que el equipo no acepta (E-AC-3, o el que MSE rechace): solo el video, sin sonido, con un
  aviso; lo mismo en MP4 / MKV con audio que el lector no da y sin la conversión del panel. Un «no es MP4» de otro formato
  lleva sus primeros bytes en el aviso. Pruebas: `tools/test-tsvod.cjs` (MPEG-TS fabricado en la prueba).
- (2.6.9) **En el simulador la app no se cierra al reproducir**: la caja negra mostró que en el Vega Virtual Device el
  reproductor de Amazon cerraba la app justo al entregarle un capítulo que el lector no puede dar (un «.mp4» que no es
  MP4: «0.0s abrir · 2.3s preparando… → cierre»), daba error 4 o cortaba el audio (Dolby). El simulador se reconoce por
  sus propias señales (MAC de los emuladores 02:15:B2:00:00:00 o el identificador de Amazon que no existe,
  `lib/simulator.ts`) y allí las películas y series nunca se le entregan al reproductor de Amazon (`nativeVodAllowed`):
  van con el lector de la app y lo que el lector no puede dar dice que no se puede reproducir (el aviso al panel lo
  marca «simulador»). En un Fire TV no cambia nada.
- (2.6.8) **Menú de idiomas sin «Buscar más pistas en el archivo» y la ficha prepara el video en líneas de una
  conexión**: (1) esa opción pasaba del reproductor de Amazon al lector en un reproductor nuevo y la app se cerraba: ya
  no está; los idiomas que el reproductor detecta salen solos y, si no detecta ninguno, «Audio predeterminado»; (2) en
  líneas de una conexión la ficha ya lee el índice mientras se mira (antes no: al pulsar Reproducir el de Amazon abría
  de cero, tres esperas del servidor), solo si el servidor dice que la línea está libre (`lineFree`, `active_cons`), y
  Reproducir sigue con el lector y lo ya leído (`nativeVodPlanned`); (3) un video que el servidor no tiene (404/410)
  dice «Este video ya no está en el servidor de tu proveedor (404).» (antes «Video no disponible»: parecía de la app).
- (2.6.7) **Continuar viendo con servidores lentos (~9 s por pedido)**: (1) el reproductor de Amazon de respaldo del lector
  espera según la espera del servidor (hasta 45 s; antes 19 s fijos: «sin imagen en 19 s» con un servidor de 9 s) y el
  salto al segundo guardado también (hasta 25 s; antes 9 s); (2) si ya muestra la película pero el salto no se dio, lo
  pide otra vez y, si tampoco, sigue desde donde va con un aviso (antes la película desde 0 con «Preparando desde donde
  quedó…» encima para siempre, o «No se pudo continuar donde quedó»); (3) si sin imagen en su plazo, él mismo desde el
  principio con un aviso (si rechaza el formato, sigue la conversión del panel como antes); (4) los índices de Continuar
  viendo se preparan en segundo plano también en líneas de una conexión, solo si el servidor dice que la línea no tiene
  ninguna conexión en uso (`idxwarm.ts`, `active_cons`): al abrirlos, una sola espera del servidor en vez de tres.
- (2.6.6) **Continuar viendo que no podía y apertura más rápida**: (1) si el lector falla con un error del reproductor al
  continuar desde un segundo guardado (aviso «No se pudo reproducir (movie)»: un MKV de 343 MB sin índice que se pueda
  leer, «motivo=pedido 416», que salta por proporción del archivo), prueba una vez desde el principio con el lector y un
  aviso, antes del reproductor de Amazon (que con MKV daba error 4) — `Playback.fromStart`; (2) el índice (Cues) de un
  MKV que dice estar más allá del final del archivo (archivo incompleto en el servidor) ya no se pide (`cuesIn`: una
  espera de ~2 s para nada); (3) MP4 en líneas de 2-3 conexiones (sin la carrera con el final del archivo): la primera
  tanda del índice lo trae entero (hasta 8 MB; si no, el 85 %) repartido entre las conexiones; con 2 idiomas hacía falta
  ~80 % y con el 40 % quedaba otra espera del servidor (aviso: «indice=4.4MB en 11.2s empezo_con=3.6/4.4MB»).
- (2.6.5) **Películas que cerraban la app: se quita el cambio de la 2.1.7**: desde la 2.1.7, cuando el lector no podía dar
  el audio (Dolby), la app destruía el reproductor y creaba uno nuevo para el de Amazon, y ahí la app se cerraba (en el
  simulador, justo después de empezar la película). Además Continuar viendo de un título con ese audio abría directo con
  el de Amazon, que empieza en 0 y no salta al segundo guardado («Preparando desde donde quedó…» sin fin). `playback.ts`
  vuelve a la 2.1.6 (el de Amazon en el mismo reproductor; Continuar viendo con el lector). La caja negra ya no se
  borraba al cambiar de reproductor (justo antes del cierre): ahora solo al salir de la pantalla.
- (2.6.4) **Un error ya no cierra la app; caja negra del reproductor**: el aviso de errores de JavaScript
  (`installCrashReporter`) llamaba enseguida al manejador de siempre, que cerraba la app antes de que el aviso saliera
  al panel («me bota de la aplicación» sin rastro). Ahora el error va al panel («Errores de las apps», tipo crash, con
  su detalle) y la app vuelve a la pantalla anterior con un aviso (`setRecover`; con más de 3 en 30 s se deja cerrar
  como antes). Un error al dibujar una pantalla también (`components/ScreenGuard.tsx`). Si la app se cierra sola por algo
  que JavaScript no puede atrapar (memoria, el reproductor de Amazon), `lib/blackbox.ts` guarda cada pocos segundos lo
  que hacía el reproductor de películas y series (qué se abrió, pasos, posición, modo y memoria de JavaScript) y en la
  apertura siguiente llega al panel como «La app se cerró sola durante la reproducción». Salir del reproductor o pasar
  a segundo plano no cuenta. Pruebas: `tools/test-blackbox.cjs`.
- (2.6.3) **MAC cortada por Amazon**: `getMacAddress()` además corta la MAC a 17 caracteres («02:15:FFFFFFB2:00»): con un
  par de 80 a FF se pierden los últimos pares, los que distinguen un equipo de otro. Una MAC cortada **no se usa** (varios
  Fire TV tendrían el mismo número): en un equipo real queda el identificador de Amazon. Solo la MAC por defecto de los
  emuladores (02:15:B2:00:00:00, la del Vega Virtual Device, que no tiene identificador de Amazon) se completa. El
  diagnóstico dice «cortada».
- (2.6.2) **La MAC se lee aunque Amazon la escriba mal**: `getMacAddress()` entrega los pares de 80 a FF con signo
  («02:15:FFFFFFB2:00:…» en lugar de «02:15:B2:00:…», visto en el Vega Virtual Device con el diagnóstico de la 2.6.1) y la
  app la descartaba. `macHex` toma los dos últimos dígitos de cada par «FFFFFFxx». En el simulador el identificador de
  Amazon no existe (`NotSupportedError`): por eso las versiones anteriores inventaban un número en cada apertura; ahora
  usa la MAC de su tarjeta virtual.
- (2.6.1) **Vega Virtual Device y diagnóstico del número**: en el simulador la 2.6.0 quedaba sin número («Missing
  device identifier»): el sistema no dio la MAC ni el identificador de Amazon. Ahora: (1) una MAC «administrada
  localmente» (la de la tarjeta de red de una máquina virtual) sirve como último recurso, después de la MAC de fábrica y
  del identificador de Amazon (clave `a…`, no es «hard»); (2) se piden todas las interfaces (Wi-Fi, cable, cualquiera, la
  activa y la 0); (3) el identificador de Amazon se lee en cualquier forma en que llegue (lista, arreglo tipado, objeto
  con índices, texto); (4) sin ningún número, el inicio de sesión y Cuenta muestran qué contestó el sistema
  (`deviceDiag`: «MAC: 3:sin permiso · Amazon: en ceros», etc.) y la pantalla se actualiza sola cuando llega.
- (2.6.0) **El número del equipo es la MAC real del Fire TV; nunca uno inventado**: la app lee la MAC de la tarjeta
  Wi-Fi (o de red por cable si no hay Wi-Fi) con la función oficial de Amazon `NetworkManager.getMacAddress()`
  (`@amazon-devices/keplerscript-netmgr-lib`; en `manifest.toml` el servicio `com.amazon.network.service` y el permiso
  `com.amazon.network.privilege.restricted-net-info`, que según Amazon solo se da a apps firmadas, como las de la
  tienda). Solo sirve una MAC grabada de fábrica (`macId`: ni multicast, ni administrada localmente, ni en ceros; una que
  empieza en `00` pasa a `10` porque el panel quita un `00:` inicial). Si el sistema no da la MAC: el identificador de
  Amazon (`getVendorTrackingId`, solo cambia al restablecer de fábrica). **Ya no existe el número al azar**: sin ninguno
  de los dos no hay número y se sigue intentando cada 3 s. El panel (`device_id` con `"fixed"` y, con la MAC, `"hard"`)
  pasa a la MAC la línea, demo y lista negra que el equipo tenía con un número anterior, y desde entonces el número es
  la MAC aunque se reinstale, se cierre de golpe o se borre todo. El número de Amazon nunca le quita el lugar a una MAC
  real. Pruebas: `tools/test-deviceid.cjs`.
- (2.5.0) **El número del equipo ya no depende de lo guardado en el equipo**: hasta la 2.1.12 la app respetaba el
  número guardado y, si al volver a abrir no lo podía leer (por ejemplo, después de que la app se cerrara de golpe
  cargando un video), armaba otro: el panel no lo conocía y sacaba al cliente al inicio de sesión. Ahora el número sale
  del identificador de vendedor de Amazon (`getVendorTrackingId`; según Amazon solo cambia al restablecer el equipo de
  fábrica) y **en cada inicio** se le pregunta al panel cuál es el número de este equipo (`api/login.php` acción
  `device_id` con `"fixed": 1`, `includes/device_alias.php` `da_resolve_fixed`): contesta el que tiene registrado
  (línea, demo o lista negra), sea el guardado, el que tenía anotado para esa clave o el de Amazon; sin ninguno
  registrado, el de Amazon. Sin poder leer lo guardado no se escribe nada encima; se lee lo guardado hasta 5 veces con
  pausas. Un equipo registrado con un número al azar de una versión anterior lo conserva y lo recupera aunque se borre
  todo. Pruebas: `tools/test-deviceid.cjs` (cierre de golpe, reinstalar, panel viejo, distribuidores).
- (2.1.12) **El número del equipo ya no cambia al reinstalar (corrección de verdad)**: Amazon entrega el identificador
  de vendedor (`KeplerIdentifiers.getVendorTrackingId()`) como un objeto `Uuid` con 16 bytes (`{ bytes: [...] }`), no
  como texto. Desde la 2.1.6 la app lo convertía con `String()` → «[object Object]», lo daba por inválido y **cada
  instalación creaba un número al azar**: al reinstalar el equipo aparecía como otro en el panel (un registro más cada
  vez, agotando los equipos de la línea, y un equipo bloqueado quedaba libre). Ahora se leen sus bytes (`uuidHex`,
  `src/lib/deviceid.ts`) y el número sale siempre del identificador de Amazon: reinstalar da el mismo. Los equipos que
  ya tienen un número al azar registrado lo conservan (no se les cierra la sesión) y dejan anotado en el panel el
  identificador de Amazon: al reinstalar, el panel les devuelve ese mismo número (requiere `api/login.php` e
  `includes/device_alias.php` del 14/11 en el hosting). No se usa el ID de publicidad: la política de Amazon lo permite
  solo para anuncios y estadísticas. Vega no da a las apps ni MAC ni número de serie. Prueba: `tools/test-deviceid.cjs`
  (con el objeto Uuid tal como lo entrega el sistema).
- (2.1.11) **Número del equipo que el panel devuelve al reinstalar**: el número («MAC») sale del identificador que
  Amazon da a las apps del mismo vendedor (Vendor Tracking ID, `@amazon-devices/kepler-identifiers`; Vega no expone el
  número de serie ni la MAC: lo confirma Amazon en su foro de desarrolladores). Desde esta versión ese identificador es
  además la **clave fija** del equipo ante el panel (`api/login.php` acción `device_id`, `includes/device_alias.php`):
  la app ya instalada la deja anotada junto al número que usa (también si es uno al azar de antes de la 2.1.6) y una
  instalación nueva pregunta con esa clave y recibe el número con el que el equipo ya estaba registrado. Reinstalar la
  app ya no cambia el número ni en los equipos registrados con uno al azar. Se consulta una vez por clave, distribuidor
  y número (como mucho 4 s antes del primer `check_mac`); un panel sin la función contesta «Invalid action» y todo
  sigue como antes. `src/lib/deviceid.ts`, `deviceSync` en `src/api/panel.ts`; prueba `tools/test-deviceid.cjs`.
  Límite que no depende de la app: si el usuario apaga o reinicia ese identificador en los ajustes del Fire TV, o
  restablece el equipo de fábrica, Amazon entrega otro.
- (2.1.10) **Plataformas**: el logo de cada plataforma se ve con las esquinas redondas y el borde de selección queda encima del logo (antes el logo, de tamaño fijo, tapaba el borde y se veía cuadrado; `Tiles.tsx`).
- (2.1.9) **Control parental como Roku** (Cuenta): «Canales y categorías para adultos» (Ocultos / Visibles; mostrarlos pide el PIN), «Bloquear categorías» (con el PIN, una lista por Películas, Series y TV en vivo: OK bloquea o desbloquea; las bloqueadas se ocultan y piden el PIN, `CategoryLock.tsx`, `blocked_cats`) y «Contenido protegido en esta sesión» (Bloqueado / Desbloqueado: con el PIN se ve todo hasta cerrar la app). Mostrar adultos ya no desbloquea todo de paso. El PIN es el del panel (0000 de fábrica), también con distribuidor.
- **Control parental (2.1.8)**: el diálogo del PIN de control parental (Cuenta › «Ocultar contenido para adultos» y categorías bloqueadas de TV en vivo) se cierra después de la tecla OK / Aceptar, no dentro de ella. En Roku cerrarlo dentro de la tecla del teclado numérico sacaba de la app con el PIN correcto; aquí es preventivo (`PinDialog.tsx`). El PIN sigue siendo el del panel (0000 de fábrica), también con distribuidor.
- **Continuar viendo con audio Dolby y número del equipo con más intentos (2.1.7)**: cuando el lector no puede dar el
  audio (o el archivo), el reproductor de Amazon abre en un reproductor nuevo y con más tiempo (en el mismo no mostraba
  nada: «sin imagen en 20 s»); el equipo recuerda ese audio y los siguientes van directo al de Amazon. El número del
  equipo se le pide a Vega hasta 3 veces; si se creó al azar porque Vega no contestó, en cada inicio se vuelve a pedir
  y se cambia por el fijo.
- **Número del equipo que no cambia al reinstalar (2.1.6)**: el «MAC» de una instalación nueva sale del identificador
  que Vega OS da a las apps de un mismo vendedor (Vendor Tracking ID, `@amazon-devices/kepler-identifiers`,
  `src/lib/deviceid.ts`): según Amazon se mantiene al desinstalar y volver a instalar, y solo cambia al restablecer el
  equipo de fábrica. Al panel va combinado en 8 pares hex (el UUID no sale del equipo). El número ya guardado en un
  equipo se respeta (el panel lo tiene registrado); sin esa función, uno al azar como antes.
- **Idioma guardado sin el panel (2.1.5)**: Continuar viendo abre con el idioma con que se venía viendo (también el
  elegido en Roku con el audio del panel), puesto en el equipo; si este equipo no reproduce esa pista sigue con el
  audio predeterminado del archivo. El panel solo prepara un idioma elegido en el menú. Ver `INTEGRACION_REPRODUCTOR.md`.
- **Continuar viendo sin pantalla negra (2.1.4)**: Continuar viendo abre con el lector de la app desde el segundo
  guardado (como hasta 2.0.17); el reproductor de Amazon queda de respaldo. Si el de Amazon abrió un video y no pudo,
  el lector va en un reproductor nuevo (en el mismo quedaba en negro con Vega OS 2.0). Ver `INTEGRACION_REPRODUCTOR.md`.
- **Canales con Vega OS 2.0, sesión que no se pierde y películas con el índice leído (2.1.3)**: los canales abren
  primero con el lector de la app (con Vega OS 2.0 el reproductor de Amazon acepta el `.ts` pero no empieza con muchos
  servidores y cada canal esperaba 10-18 s dos veces); el de Amazon queda para el canal que el lector no puede mostrar.
  Una respuesta «sin línea» suelta del panel se confirma a los 2 min antes de cerrar la sesión, el inicio pregunta otra
  vez al panel si no contestó y una cuenta escrita que el panel no pudo registrar se registra más tarde. Películas y
  series con el índice ya leído (ficha o título ya abierto) abren con el lector: una sola espera del servidor. Ver
  `INTEGRACION_REPRODUCTOR.md`.
- **Canales en vivo de la 2.0.17 y el reproductor de películas enviado (2.1.2)**: películas y series con el reproductor
  del archivo `webplayer-vega-os_1.zip` (`playback.ts`, `Player.tsx`); los canales en vivo vuelven a ser los de la
  2.0.17 (`PlayerLive.tsx`, `playback-live.ts`, `nativemode-live.ts`, `livehls.ts`; ver `INTEGRACION_REPRODUCTOR.md`).
  Además, el índice compartido se espera hasta 8 s y el rechazo de http del sistema se reconoce aunque el equipo no
  diga su versión.
- **Lo que mostraron los avisos de 2.1.0 (2.1.1)**: el servidor tarda 6-8 s en contestar cada pedido (no 3,5 s: hasta
  2.0.17 el promedio contaba también los rechazos al instante), más al pedir el final del archivo, y hay índices de 16 MB.
  Simulado así (`npm run test:vod`, caso «2.1.1»), una película nueva tardaba 42 s en verse y Player la daba por perdida
  a los 45 s («lector MP4: sin empezar en 45 s» dos veces):
  - **Sin la espera de colchón**: con el índice leído, 2.1.0 esperaba hasta 10 s más de video antes de arrancar; ahora
    como mucho 4 s bajados y 5 s de espera (`startPlay`). Principio del archivo de 3 MB (antes 1,5 MB, `MP4_HEAD`) y
    primera ventana del video del tamaño justo (`ReadAhead.singleSize`). La misma película: 33 s sin cortes.
  - **Sin empezar todo de nuevo**: con el índice leído, mientras el servidor siga entregando (algo en los últimos 10 s)
    Player espera hasta 2 min en total en lugar de pasar a la vuelta siguiente a los 45 s (`waitStart`).
  - **Todos los idiomas en el menú**: con el índice a medias el menú mostraba solo las pistas leídas; ahora, si el panel
    conoce más (las dejó otro equipo), las muestra todas y elegir una lee lo que falta. El resto del índice se lee en un
    solo pedido apenas el video tiene margen para esa espera (la descarga del video se detiene mientras, `moovGate`); en
    2.1.0 casi nunca había un momento «quieto» y tardaba minutos.
  - **Navegación sin trabas**: convertir lo bajado ocupa la app (todo pasa por JavaScript en Vega). Las teclas se
    juntaban: la lista no se movía y después saltaba dos lugares. Los índices de Continuar viendo en segundo plano ahora
    se leen de a 2 MB y solo cuando no se toca el control (`src/lib/keyidle.ts`, `App.tsx`); la miniatura de los canales
    deja para después la conversión de un segmento mientras se navega (como mucho 1,5 s, `LiveHls.deliver`).
  - **El reproductor de Amazon tiene su tiempo**: en Vega OS 2.0 lee el índice del final del archivo igual que la app; a
    los 12 s se lo daba por perdido y, dos veces así, quedaba apagado para siempre en el equipo. Ahora 30 s para dar
    señales y 20 s más para empezar, y tardar no cuenta como que no sirve (`openNativeVod`, `nativeStarting`).
  - En los avisos: `reproductor_amazon=http_rechazado | error_N | lento | abrio | abre_en_este_equipo | no_probado`
    (http_rechazado = el sistema no admite http en modo directo: Vega OS anterior a 2.0, también el simulador de Vega con
    el sistema 1.x) y, al fallar, lo que hizo el lector (índice, pedidos, espera del servidor).
- **Películas y series rápidas y de corrido sin la VPS (2.1.0)**: todo es tráfico del servidor IPTV; nada de video pasa
  por la VPS / VDS ni por el hosting. Medido con un servidor XUI simulado como el de los avisos (una conexión, 3,5 s de
  espera por pedido, índice al final del archivo; `npm run test:vod`, `node tools/vod-sim/run.cjs`):
  - **«sin índice en 120 s»**: con el índice al final de un archivo grande el servidor puede tardar más de 12 s en
    llegar a esa parte; la app cortaba el pedido a los 12 s y lo pedía otra vez desde cero, para siempre (reproducido:
    «índice: sin contestar en 12 s» a los 118 s). Ahora espera hasta 30 s (`rangeget.ts`): el mismo capítulo abre.
  - **Sin cortes**: en una línea de una conexión cada pedido paga la espera entera del servidor. Las ventanas de video
    eran de ~1,5 MB (el video bajaba apenas más rápido de lo que se veía): ahora salen de la espera y el ritmo medidos
    (4-16 MB, `ReadAhead.singleSize`); el lector entrega lo que ya llegó sin esperar la ventana siguiente entera
    (`ReadAhead.doneUntil`, `Mp4Mse.fitIn`) y el video arranca con el colchón justo para que llegue el pedido
    siguiente (`Mp4Mse.startPlay`, `MkvMse.startPlay`; como ExoPlayer). XUI sigue contando la conexión de un pedido unos cientos de ms
    después de terminarlo: la app aprende cuánto y espera eso en lugar de ser rechazada y reintentar.
  - **Índice de una vez**: el índice entero en un solo pedido si lo que falta baja en menos de lo que tarda otro
    pedido (antes el 40 % y, con 2 idiomas, otro pedido más).
  - **Continuar viendo en ~6 s, aunque se haya empezado en otra app**: mientras se mira el inicio sin ver nada, los
    índices de los primeros 4 de Continuar viendo se leen de a uno y quedan en el equipo (`src/player/idxwarm.ts`); al
    abrirlos solo falta el video. Se detiene al abrir un video, una ficha o una miniatura de canal; nunca en líneas de
    una conexión. Película de 2 h y 5 idiomas, minuto 74: 18 s sin el índice, 6 s con él.
  - **Cambiar de idioma al instante**: los audios de todos los idiomas vienen intercalados con el video; el lector
    guarda ~40 s ya bajados detrás de lo que se ve y cambia la pista sin abrir de nuevo ni pedir nada al servidor
    (`Mp4Mse.switchAudio`). Si no se puede así (índice a medias, otro códec), como antes.
  - **Subtítulos de texto de los MP4 sin la VPS** (tx3g / mov_text, texto de QuickTime y WebVTT, `mp4subs.ts`): salen
    de lo ya bajado, como los del MKV.
  - **Sin el modo directo que nunca abría**: si el lector no puede y el reproductor de Amazon nunca abrió http en el
    equipo (Vega OS antes de 2.0), Player sigue con sus pasos al instante (antes «directo: 4» y 30 s por vuelta). Si
    el sistema rechaza http y no dice su versión, se avisa una vez que actualizar a Vega OS 2.0 lo hace más rápido. En
    equipos donde el reproductor de Amazon sí abrió, también Continuar viendo va con él.
  - **«Could not resume where you left off»**: Vega cierra las apps que ocupan más de 150 MB en segundo plano. Al
    pasar a segundo plano con un video abierto se guarda el avance y se suelta todo (video bajado, índices); al volver
    se abre otra vez en el mismo segundo.
- **El índice compartido se guarda en la VPS / VDS, no en el hosting (2.0.17)**: `api/vidx.php` del panel solo revisa
  la línea y entrega dos enlaces firmados a la máquina (VPS del dueño o VDS propia del distribuidor); la app pregunta,
  baja y sube el índice directo con ella (`src/player/sharedindex.ts`). Un distribuidor sin VDS propia, o un panel sin
  máquina, responde que no y todo sigue como antes (el índice se lee del servidor IPTV). La VPS / VDS necesita
  `includes/vidx_store.php` y el `api/media_worker.php` nuevo (ver `tools/vps/README.md` del panel).
- **Índice compartido por el panel, idiomas con el reproductor nativo y sin choques en la línea (2.0.16)**:
  - **Películas y capítulos que otro equipo ya abrió empiezan con un solo pedido al servidor IPTV**: el primer equipo que
    lee el índice de un MP4 (moov, 3-10 MB al final del archivo; avisos «tardó en empezar» con `indice=8.4MB en 14.3s
    unaConexion=true`) lo deja en el panel (`api/vidx.php`, entero, con todos los idiomas). Los demás lo reciben del
    panel —otro servidor: no ocupa la conexión de la línea— y al servidor IPTV solo le piden el video
    (`src/player/sharedindex.ts`, `Mp4Mse.doPrepare`). Orden: memoria → equipo → panel → servidor IPTV. Un archivo
    que cambió de tamaño se descarta (`sharedStale`) y el índice que lee ese equipo lo reemplaza. En el aviso:
    `indice_panel=true`.
  - **Los idiomas llegan con el reproductor nativo**: el lector propio (MP4 y MKV) deja sus pistas en el panel
    (`tracks.php`, `shareTracks`); antes solo lo hacía la lectura aparte de la cabecera, que en líneas de una conexión
    no se puede hacer con el nativo abierto. Al abrir, la app pide al panel los idiomas sin esperar (`knownTracks`) y
    con el nativo en una línea de una conexión ya no lee la cabecera del servidor IPTV (cortaba el video y se
    reintentaba cada 15 s).
  - **Cambio de idioma con el nativo**: si el reproductor de Vega informa la pista, se cambia ahí mismo
    (`nativeSwitch`, comprobado a los 1,5 s); si no, el lector de la app abre ese audio desde el mismo segundo
    (`toReaderAudio`) y, si el equipo no lo decodifica, el servidor del panel lo convierte o sale el aviso de que hace
    falta encenderlo.
  - **Nativo o lector**: con el índice ya listo (equipo, memoria o panel) y audio AAC abre el lector (un pedido, cambio de
    idioma local). Al abrir con el nativo se corta lo que la ficha estaba preparando con el lector
    (`dropWarm` / `dropMkvWarm`): en una línea de una conexión las dos lecturas chocaban y el video no abría.
  - Versión de Vega OS en los avisos: `keplerOSVersion` (antes tomaba `keplerOSVariant` y decía
    `{"keplerOSVariant":"kepler"}`).
- **Canales en pantalla grande como en la miniatura, películas que abren antes y sin carga infinita, foco al volver (2.0.15)**:
  - **Cambiar de canal en pantalla grande** (▲▼ o la lista de la izquierda): al cambiar rápido, el reproductor anterior
    todavía puede estar soltando el decodificador (Amazon, *Media Player Requirements*: Vega tiene un solo decodificador
    y hay que cerrar el reproductor anterior antes de iniciar el siguiente) o el servidor sigue contando la conexión del
    canal anterior. Ese fallo pasajero se tomaba como «este canal no abre así»: apagaba el reproductor nativo para ese
    canal toda la sesión (y 2 días con dos), un MP4 rechazado apagaba el MP4 para **todos** los canales, y canales como
    HBO terminaban en un modo que Vega no muestra (aviso «sin imagen en 40 s … modo=ts … buf=[] t=0.0») y probaban el otro
    protocolo, que no cambia nada («error 0»). Ahora un fallo suelto se prueba otra vez con un **reproductor nuevo**,
    igual que abre la miniatura; si el lector entrega el canal y el equipo no lo muestra, se nota a los 7 s (no 40) y
    se abre de la otra forma; un MP4 rechazado afecta solo a ese canal; con el servidor contestando no se prueba el otro
    protocolo ni el DNS. La miniatura usa la misma lógica (`Playback.liveNext`).
  - **Películas y series**: el índice del MP4 (al final del archivo; 10,9 MB en el aviso, 20 s) ya no se espera entero:
    se lee en orden y el video empieza apenas llegan la pista del video y la del idioma que suena; el resto (otros
    idiomas) sigue por detrás sin quitarle la conexión al video. Con varias conexiones, a la vez que el principio se pide
    el final del archivo: si el índice cabe ahí (capítulos con 1-3 idiomas), todo llega en una sola espera del servidor.
    Todos los pedidos comparten un tope (las conexiones de la línea, 4 si no se sabe; 1 si el servidor rechazó pedidos a
    la vez): antes podían ir más de los que admite la línea y el servidor los rechazaba.
  - **Líneas de una conexión** (o una línea con las demás conexiones ocupadas por otros equipos: «unaConexion=true …
    de_a_uno» en el aviso): todo va en orden, el primer pedido trae también el principio del video y el servidor queda
    «de a uno» solo 4 minutos (antes toda la sesión).
  - **Carga infinita**: cuando el lector de la app pasaba al modo directo de Vega no quedaba ningún plazo y, si ese modo
    no arrancaba, la pantalla quedaba cargando para siempre. Ahora tiene 30 s y sigue los pasos hasta el aviso.
  - **Foco al volver de la ficha**: en Inicio, Películas y Series el foco vuelve a la tarjeta que se abrió (antes caía
    en el menú de arriba); también en la página del actor.
  - Detalle técnico y medidas: `INTEGRACION_REPRODUCTOR.md` (2.0.15). Pruebas: `tools/test-player.cjs` (canales),
    `tools/test-interface.cjs` (índice por partes), `tools/test-readahead.cjs`, `tools/test-indexstore.cjs`.
- **Películas y series sin trabarse, canales que vuelven a la miniatura e idioma compartido (2.0.14)**:
  - **Por qué se trababa** (avisos «tardó en empezar»: `indice=5.6MB en 24.3s`, `espera_media=6439ms`): los lectores
    propios (MP4 y MKV) pedían el video de a ~4 s, un pedido después del otro, y esos servidores tardan ~6 s en
    contestar **cada** pedido: 4 s de video cada 6-10 s. La película se quedaba quieta una y otra vez («un fotograma
    cada 30 s», sin sonido) y abría tarde (cabecera → índice de 5-8 MB al final del archivo → primer tramo: tres
    esperas seguidas).
  - **Descarga adelantada** (`src/player/readahead.ts`): el archivo se baja por ventanas seguidas, **hasta 3 a la
    vez** y más grandes cuando el servidor tarda (2, 4, 8, 8 s… hasta 16 s de video por pedido), siempre por delante
    de lo que se ve, con ~20 MB de tope. Línea de una sola conexión (el servidor rechaza o corta el segundo pedido):
    se nota sola y sigue de a uno con ventanas más grandes (se recuerda por servidor en la sesión). MP4 y MKV usan lo
    mismo.
  - **Índice guardado en el equipo** (`src/player/indexstore.ts`): el índice de los 8 últimos títulos queda guardado
    (MP4: solo el video y el audio que suena, ~35 % menos; MKV: cabecera y puntos de salto). Continuar viendo y volver
    a abrir un título piden directo el video del segundo guardado. Si el archivo cambió en el servidor (otro tamaño),
    lo guardado se descarta y se lee de nuevo; si el almacenamiento tarda más de 2,5 s, se lee del servidor como antes.
    El borrado de caché del panel también lo borra.
  - **Desde la ficha** (`src/player/warm.ts`): con la ficha abierta 1,2 s (o un capítulo enfocado) se lee el índice y
    el arranque del video que se va a ver (del segundo guardado si es Continuar viendo). Al pulsar Reproducir, ese
    mismo lector ya preparado pasa al reproductor. Al salir de la ficha se corta.
  - **Medido** con un servidor de prueba que tarda 6,4 s en contestar cada pedido y entrega cada conexión a 260 KB/s
    (como los de los avisos), MP4 de 2 h con el índice al final (7,4 MB): con el lector anterior 60 s de video se
    detenían 87,8 s en total; ahora 0,1 s (`tools/test-readahead.cjs`). Continuar viendo con la app recién abierta:
    7,6 s y sin detenerse; Reproducir después de estar en la ficha: 0,9 s (Continuar viendo) y 2,0 s (título nuevo);
    MKV: 15,7 s nuevo y 8,6 s al continuar. Un título nuevo abierto sin esperar en la ficha tarda lo que el servidor
    tarde en dar la cabecera y el índice (24 s en esa prueba; 21 s pulsando a los 3 s de abrir la ficha): eso no lo
    puede acortar la app, pero ya no se detiene después de empezar. Pruebas: `npm run test:readahead` y
    `npm run test:indexstore`.
  - **Canales: la miniatura hereda la pantalla grande** (`src/player/preview-session.ts`): antes solo la pantalla
    grande heredaba la miniatura. Ahora, al salir de la pantalla grande con el canal sonando, ese mismo reproductor
    vuelve a la miniatura de TV en vivo (solo cambia de superficie, como Roku): el canal no se corta ni se abre otra
    vez. Si se cambió de canal con ▲▼ o con la lista, vuelve el que quedó sonando; si nadie lo toma en 4 s (se salió
    de TV en vivo), se cierra.
  - **Canales que el reproductor nativo no abre** (aviso «el equipo no aceptó el MP4 del lector… modo=nativo (.ts
    directo) t=0.0»): el canal que falla dos veces con el nativo sin llegar a sonar se recuerda 2 días y abre directo
    con el lector de la app (`nativeLiveBad`, `src/player/nativemode.ts`): sin el intento fallido cada vez.
  - **Idioma compartido** (`play` de `api/progress.php`; contrato en `docs/AVANCE-COMPARTIDO.md` del panel): el idioma
    elegido para un título va con el avance (`a` = idioma, `ai` = número de pista) y el de otro equipo se toma si este
    no tiene uno propio. Si en el Roku se veía en español (con audio convertido), aquí abre en español con su
    reproductor, **sin conversión**: los lectores eligen esa pista desde el arranque (`wantLang`), en el segundo
    guardado. Al volver al audio predeterminado se manda `"a": ""`.
  - Qué sigue pasando por el panel (último recurso): el archivo o códec que el equipo no reproduce, y los subtítulos
    incrustados en MP4 (los de texto de los MKV se leen en el equipo).
- **La app ya no saca al cliente a los minutos (2.0.13)**: con número de distribuidor, la app cerraba la sesión a los
  ~10 min y pedía otra vez usuario y contraseña. Causa (en el panel): un cliente que su distribuidor había quitado de
  Clientes seguía oculto al volver a iniciar sesión; `submit_url` respondía «ok» pero `check_mac` no daba la línea.
  Arreglado en el panel (hay que actualizarlo) y, en la app:
  - La sesión abierta solo se cierra cuando el panel **deja de dar** una línea que antes dio para este equipo (la quitó
    el dueño, venció la demo) o lo bloqueó (`lineLost`, `src/api/panel.ts`). Si se entró escribiendo usuario y
    contraseña y el panel nunca dio la línea, «sin línea» ya no saca al cliente.
  - El rechazo del número de distribuidor se confirma con una segunda consulta antes de borrar el número y la sesión
    (`runCheck`, `src/state.ts`).
  - **Identificador del equipo** (`src/lib/deviceid.ts`): es el mismo en cada inicio y en cada actualización. Si lo
    guardado no se puede leer al iniciar (se reintenta), no se escribe uno nuevo encima del que el panel ya tiene.
    Vega OS no da a las apps un número propio del equipo (serie o MAC): al **desinstalar** la app el identificador se
    pierde y el equipo aparece como nuevo en el panel (desde 2.1.6 ya no: sale del Vendor Tracking ID de Vega, ver
    arriba).
- **Canales cifrados que se cortaban y Continuar viendo más rápido (2.0.12)**:
  - **Canal cifrado (AES-128) que se cortaba a los ~40 min** (aviso «Canal cortado mientras se veía», `problema=descifrado:
    aes/pcks5: wrong padding`, `renovaciones=1`): al renovar la lista (token vencido) el servidor cifra con otra llave en
    la misma dirección y la app seguía con la guardada: cada segmento fallaba hasta que el canal se volvía a abrir
    entero. Ahora al renovar la lista se olvidan las llaves y, si un segmento no sale con la guardada, la llave se pide
    otra vez y el segmento se descifra con la nueva (`llaves_nuevas=` en el reporte; `src/player/livehls.ts`).
  - **MP4 que tardaba 11-15 s en continuar** (aviso «tardó en empezar», lector mp4 con `índice=7.5MB en 2.4s
    inicio=6.8s`): las tablas del índice se leían para todas las pistas, de a una muestra en listas que crecen (en el
    Fire TV, sin compilación al vuelo, varios segundos con ~1 millón de muestras). Ahora solo las del video y del audio
    elegido, en arreglos de tamaño fijo (`fillTables`; en la prueba con un MP4 de 2 h: 475 → 114 ms sin JIT, mismas
    tablas). Al continuar, el primer tramo se pide mientras se abre el reproductor y llega hasta 1,5 s después del
    segundo guardado (antes 1,5 s desde el cuadro clave anterior, que podía quedar antes y obligaba a otro pedido de
    ~1,7 s; `chunkPlan`, `fromPre` en `src/player/mp4mse.ts`).
- **Línea llena en pantalla grande y sin reaperturas de más (2.0.11)**: los avisos mostraron `conexiones=4/4` (la línea
  sin conexiones libres: otros equipos y canales recién dejados, que XUI sigue contando un rato) y XUI contestaba una
  página vacía; la pantalla grande terminaba en «el equipo no pudo abrir el video» con un canal que sí abre. Ahora, con
  la línea llena, espera una conexión libre y pide otra vez el mismo canal (hasta 2 veces, «Línea ocupada (4/4):
  esperando una conexión libre…»), sin probar el otro protocolo ni el DNS; si sigue llena, «Línea en uso en otro
  equipo». La 2.0.9 volvía a abrir el canal a la primera imagen congelada de los primeros 20 s: cada reapertura es otra
  conexión y llenaba la línea; volvió a ser como antes (3 veces en 30 s). Se mantienen el arranque en IDR y el
  vigilante de cuadros de video (imagen verde o quieta con el audio sonando).
- **Buscar sin quedarse en el teclado (2.0.10)**: los resultados se arman mientras se escribe (como Android); al cerrar
  el teclado con **Listo** o con **Atrás** (que ya no borra lo escrito) el foco baja a la primera carátula, así bajar
  ya no vuelve a abrir el teclado. Al volver de la ficha el foco queda en la carátula que se abrió: la lista se desplaza
  hasta su fila antes de devolverle el foco (antes, si esa fila no estaba montada, el foco subía al buscador). El texto
  del recuadro va centrado a lo alto y a lo ancho. La búsqueda normaliza los títulos una sola vez por catálogo (antes
  en cada tecla) y pone primero lo que empieza por lo buscado (`catalog.search`, `Search.tsx`, `ItemGrid`).
- **Canales sin imagen fija ni pantalla verde al abrir (2.0.9)**: el lector de canales empezaba en el primer cuadro I del
  segmento aunque no fuera un IDR; los cuadros que siguen quedaban sin sus referencias y el decodificador mostraba la
  imagen quieta o verde con el audio sonando hasta el siguiente IDR. Ahora empieza en el primer IDR del segmento si hay
  (`startIndex` en `src/lib/tsmux.ts`; sin IDR, como antes). Además, en los primeros 20 s del canal: el lector mira los
  cuadros de video que decodificó el equipo (`getVideoPlaybackQuality`) y, si en 3,5 s no sumó ninguno mientras el
  reloj avanzó con el audio, vuelve a abrir el canal (`videoStuck`); y la primera imagen congelada ya lo vuelve a abrir
  (después de los 20 s, como antes: 3 veces en 30 s). Antes se veía varios segundos la imagen quieta, o la pantalla
  verde sin salir nunca.
- **Cambio rápido con ▲▼ sin pantalla negra (2.0.8)**: cada canal de pantalla grande abre con un reproductor nuevo y
  espera a que se cierre el anterior (un solo decodificador). Se esperaba solo el último cierre: al pasar rápido por
  varios canales, el de paso (que no llegó a iniciarse) se cerraba al instante y el siguiente arrancaba mientras el
  anterior todavía se cerraba; el canal quedaba en negro y se volvía a cargar. Ahora se esperan todos los cierres
  pendientes, cada uno como mucho 5 s (`playerClosing` en `src/player/preview-session.ts`). Con la lista de canales no
  pasaba (un solo cambio).
- **Canal de la miniatura en pantalla grande, índice recordado y película quieta (2.0.7)**: los avisos mostraron que el
  servidor IPTV tarda ~6,6 s en contestar cada pedido de una película (`espera_media`): cada vuelta de pedidos cuesta eso.
  El final adelantado por sufijo de la 2.0.6 no se usó en ese servidor (`final_adelantado=false`) y se quitó. Ahora el
  lector MP4 recuerda en el equipo dónde está el índice de cada archivo (tamaño, posición y largo; `mp4_spots`, 300
  archivos): al volver a abrirlo (Continuar viendo) lo pide a la vez que el principio, una vuelta menos. La pantalla
  grande se queda con el reproductor de la miniatura también si todavía conecta (antes abría el canal otra vez y XUI,
  que sigue contando la conexión de la miniatura unos segundos, contestaba una página vacía: «el equipo no pudo abrir el
  video de este canal» con un canal que se veía en la miniatura); si la miniatura ya sonaba y Vega la pausó, sigue sin
  abrirlo de nuevo. Con una página vacía el lector de canales reintenta hasta 15 s (antes 6 s). Una película o episodio
  que ya sonaba y queda quieto 30 s sin pausa (p. ej. tras cambiar el idioma) se abre otra vez donde iba y se avisa al
  panel. El campo del sistema en los avisos ya no trae lo conocido (el panel lo cortaba antes de la versión).
- **Versión de Vega OS a la vista y el índice de las películas sin una espera (2.0.6)**: los avisos mostraban que el
  reproductor de Vega sigue rechazando http al instante (error 4) y que el lector de la app baja el índice a ~0,6 MB/s
  (en canales baja a ~2,7 MB/s: lo lento es la respuesta del servidor de películas a cada pedido). Player pide el final
  del archivo (8 MB, por sufijo `bytes=-N`: el índice de casi todos los MP4) a la vez que el principio, mientras el
  reproductor se inicia (`prefetchTail` en `src/player/prefetch.ts`); el lector lo toma de ahí sin otro pedido y, si
  el índice está al principio, lo corta. La versión de Vega OS (`keplerOSVersion`, `src/lib/osversion.ts`) sale en
  Cuenta y en los avisos al panel; con Vega OS anterior a 2.0, la primera vez que el reproductor de Vega rechaza http
  se muestra cómo actualizar el Fire TV. Los avisos de apertura lenta traen cuántos pedidos hizo el lector y cuánto
  tardó el servidor en contestar cada uno.
- **SDK 2.0 / Vega OS 2.0 y películas que el equipo no decodifica (2.0.5)**: se compila con el SDK de Vega más nuevo (2.0)
  y el manifest declara `target = "2.0"` (`min = "1.2"`, sigue instalándose en equipos sin actualizar; los módulos
  `IVega_*` ya no van en el manifest: los arma la compilación). Amazon: el reproductor de Vega abre direcciones http en
  modo directo solo en Vega OS 2.0; con 1.2 da error 4 al instante y todo va por el lector de la app (más lento, como
  mostraban los avisos: índice de 5-9 MB a ~0,8 MB/s). En 2.0 las películas y canales van por el reproductor de Vega,
  como en LG. Amazon también advierte que Vega no avisa ningún error cuando no puede decodificar un video («carga para
  siempre»): los lectores MP4 y MKV, con 3 s bajados y la imagen sin avanzar nunca en 8 s, pasan al siguiente camino
  (`src/player/startwatch.ts`); antes se esperaban 45 s. Los avisos al panel traen la versión del sistema.
- **Películas «.mp4» que son MKV y avisos de microcortes (2.0.4)**: hay servidores que entregan remuxes MKV (10 GB, audio
  AC-3) con extensión mp4. El lector MP4 buscaba un índice que no existe (hasta 12 lecturas al azar del archivo) y
  terminaba en el modo directo, que con http da error 4 en Vega OS anterior a 2.0: la película no abría, ni en Continuar
  viendo. Ahora la cabecera se revisa con el primer pedido: si es MKV (EBML) va al lector de MKV con el mismo archivo
  (`NOT_MP4_MKV` en `src/player/mp4mse.ts`, `mkvBody` en `src/player/playback.ts`); si no es ni MP4 ni MKV, al modo
  directo sin buscar. Si el índice al final no se pudo pedir de una vez, se pide como antes. Al cambiar de canal en
  pantalla grande, la lista y el primer segmento del canal nuevo se piden mientras se cierra el reproductor anterior.
  Los microcortes del lector de la app (3 saltos de huecos) se avisan al panel («Canal en vivo se detiene seguido»),
  también desde la miniatura; antes no dejaban registro.
- **Índice de las películas MP4 en una sola vuelta y http rechazado por el sistema (2.0.3)**: con el índice al final del
  archivo (lo más común en los servidores IPTV), después del video solo queda el índice y se pide entero de una vez en 3
  partes a la vez (`readMoov` / `getParts` en `src/player/mp4mse.ts`). Antes se pedía 1 MB para leer su tamaño y después
  el resto de a 1 MB: un índice de 9,3 MB eran 10 pedidos y tardaba 16 s (aviso «Película o serie tardó en empezar»).
  El mismo aviso mostró que el reproductor nativo da error 4 al instante con direcciones http: Vega OS anterior a 2.0 no
  admite http en modo directo (Amazon: arreglado en 2.0). Visto una vez, el resto de la sesión no se prueba el nativo
  con http (`nativeHttpOk` en `src/player/nativemode.ts`): sin el intento fallido ni el «Reconectando…» de cada canal.
  Con el sistema del Fire TV actualizado a Vega OS 2.0 los canales y las películas vuelven al reproductor nativo.
- **Canales con el reproductor de Vega aunque falle a veces (2.0.2)**: los reportes de microcortes y de imagen congelada
  venían del lector de la app (`modo=mp4`); el reproductor nativo de Vega no se estaba usando. Antes, 2 fallos seguidos
  sin haber abierto nunca (canal caído, equipo ocupado) lo apagaban para siempre en esa versión; ahora, con 3 seguidos
  se usa el lector solo hasta cerrar la app y la próxima vez se prueba otra vez (`src/player/nativemode.ts`; si abrió una
  vez, sigue siempre). Amazon: en modo directo Vega puede avisar solo `timeupdate` y no `playing`; un canal que ya avanza
  cuenta como sonando (Player y miniatura). Antes se daba por perdido a los 15-25 s y pasaba al lector.
- **Cambio de canal en pantalla grande igual que la miniatura (2.0.1)**: cada canal (▲▼, la lista de canales o una
  reconexión) abre con un reproductor nuevo, como la miniatura y como indica Amazon para pasar de un video a otro (cerrar
  el reproductor, crear otro, iniciarlo, ponerle la superficie y recién darle el video): el nativo de Vega vuelve a
  abrir los canales al cambiar en pantalla grande (`session` en `src/screens/Player.tsx`). Con el lector de la app en el
  mismo reproductor (2.0.0) tardaba y se congelaba la imagen. Amazon: el equipo tiene un solo decodificador y el
  reproductor anterior debe cerrarse antes de iniciar el siguiente; el de pantalla grande se cerraba en segundo plano
  sin que nadie lo esperara (la película siguiente o la miniatura podían dar error al empezar). Ahora la miniatura, el
  canal siguiente y la película siguiente esperan ese cierre, como mucho 3 s (`playerClosing` en
  `src/player/preview-session.ts`). En modo directo Vega no siempre avisa `loadedmetadata`: la película con el nativo
  espera 6 s una señal (también `timeupdate`) antes de pasar al lector. El aviso de película lenta trae el código de
  error del nativo y los tiempos del lector MP4 (índice, inicio, tamaño, una conexión).
- **Versión 2.0.0: cambio de canal en pantalla grande como antes**: con ▲▼ (o la lista de canales) en pantalla grande el
  canal nuevo va por el lector de la app, como antes de la 1.0.66: el reproductor nativo de Vega da error al cambiarle la
  dirección a un reproductor ya usado y cada cambio terminaba en «Reconectando…» (`reused` en `src/player/playback.ts`).
  La miniatura y la primera apertura de un canal siguen con el nativo. El lector reemplaza el video del canal anterior
  apenas se cambia, antes de pedir la lista del nuevo (`LiveHls.start`): el anterior seguía sonando con su conexión
  abierta (el servidor contaba una conexión más y contestaba una página vacía en lugar de la lista) y el aviso de error
  quedaba encima de ese canal. El aviso de error del reproductor va sobre negro. El aviso de película lenta dice además a
  los cuántos segundos falló el reproductor nativo.
- **Miniatura sin microcortes al recorrer las listas y películas que abren antes (1.0.69)**: la lista de canales, la de
  carpetas y la lista de canales de pantalla grande ya no se desplazan solas: la app las mueve al cambiar el foco, sin
  animación y solo cuando la fila enfocada queda a menos de una fila del borde (`src/lib/listscroll.ts`, como Inicio y el
  ejemplo de Amazon). Antes cada paso movía la lista dos veces (el sistema y la lista) y el canal de la miniatura se
  entrecortaba al recorrerla rápido. Las filas del menú de pantalla grande están memorizadas y la fila enfocada ya no se
  agranda (menos dibujo a cada paso). **Películas**: si el reproductor nativo de Vega ni leyó la cabecera del archivo en
  4 s, pasa ya al lector de la app (antes se esperaban siempre 10 s); en un equipo donde el nativo abre, 2 títulos seguidos
  que no arrancan con él hacen que el resto de la sesión vaya directo al lector. Los pedidos por partes van a la dirección
  final del balanceador del servidor (sin repetir la redirección en cada pedido; si falla, la original). Una película o
  episodio que tarda más de 8 s en empezar avisa al panel («Película o serie tardó en empezar») con los tiempos y el
  camino que siguió.
- **Buscar (1.0.68)**: el recuadro abre el teclado de la app (como Usuario y Contraseña) y el texto queda centrado; el
  campo de texto del sistema se quedaba con las flechas y al bajar abría el teclado en vez de pasar a los resultados.
  Se busca al pulsar «Listo» (antes, a cada letra se armaba otra cuadrícula y se pedían carátulas que ya no se veían).
  Al volver de una ficha o de un canal el foco vuelve a la ficha elegida (también en «Ver todo»: `ItemGrid` de
  `src/screens/Grid.tsx`, como TV en vivo). Una ficha sin fondo del servidor ni guardado por la portada de Inicio (p. ej.
  abierta desde Buscar) busca el fondo en TMDB por el título (`searchArt`); antes quedaba la carátula borrosa.
- **Carpetas de TV en vivo sin frenar la miniatura (1.0.67)**: al bajar rápido por muchas carpetas (50) la miniatura del
  canal se pausaba y se entrecortaba: la lista armaba y desarmaba filas a cada paso. Ahora todas las carpetas se dibujan una
  vez al entrar (hasta 300 de una, son livianas), con su alto fijo (`getItemLayout`), y cada carpeta es una fila
  memorizada (`CatRow`): cada paso solo redibuja la que pierde y la que gana el foco (`src/screens/Live.tsx`).
- **Reproductor nativo de Vega primero y pantalla grande sin reabrir (1.0.66)**: **canales**: se abren primero con el
  reproductor nativo de Vega en modo directo con su `.ts` (Vega OS 2.0, como Roku y LG): sin trabajo de la app, así no se
  entrecorta al recorrer la lista rápido ni tarda en convertir. Si ese canal no abre en 10 s, da error o la imagen queda
  quieta 8 s, sigue con el lector propio (solo ese canal). **Pantalla grande = el mismo reproductor de la miniatura**: OK
  otra vez en el canal que suena le entrega su reproductor (`handPreview` / `offerPreview` / `takePreview` en
  `src/player/preview-session.ts`; `Playback.setHooks`): solo cambia la superficie, sin cerrar, pedir ni convertir nada
  (antes se cerraba y se abría otra vez: tardaba y CINEMAX / HBO se congelaban a los pocos segundos). Si la miniatura
  todavía no sonaba, se abre como siempre. La miniatura también vuelve a abrir el canal por el otro camino si da error.
  **Películas y series desde el principio**: el archivo va directo al reproductor nativo (como Android y LG, Amazon lo
  recomienda para MP4 / MKV); los idiomas se leen de la cabecera ya sonando. Elegir otro idioma (o un subtítulo de texto
  del MKV) pasa al lector de la app desde el mismo segundo, sin servidor; si el nativo no abre en 10 s o da error, el
  lector de la app al momento. Continuar viendo, un idioma ya elegido para el título o subtítulos automáticos siguen con
  el lector de la app. **Aprende por equipo** (`src/player/nativemode.ts`, `native_live_<versión>` /
  `native_vod_<versión>`): si el nativo abre una vez se sigue usando; si falla 2 veces sin abrir nunca, todo por el lector
  de la app. Los reportes dicen `modo=nativo` o `nativo: …`.
- **Lo que dice Amazon para Vega (1.0.65)**, por reportes de canales congelados, capítulos que no abrían y el «jale» al bajar:
  **filas sin doble desplazamiento**: como el ejemplo oficial de Amazon (AmazonAppDev/vega-scrolling-sample), la lista de
  Inicio, Series y Películas tiene `scrollEnabled={false}` y la app la lleva a la fila enfocada con `scrollTo` animado
  (nativo). Vega desplazaba la lista por su cuenta al bajar y después la app la movía otra vez (la documentación de
  ScrollView de Vega lo llama «dual scrolling»). **Películas y series**: se quita la espera de 5 s de la 1.0.64 (empiezan
  apenas hay imagen, como antes); el pedido adelantado del MKV es cabecera + 1 MB y el del MP4 solo la cabecera (el MP4
  ya pide el principio del video con su índice). El lector de MP4 abre **H.265** (`hev1` / `hvc1`, con su hvcC, como el
  de MKV): un capítulo H.265 + AC-3 iba al modo directo y daba error 4. **Modo directo**: el video se carga con la
  superficie lista (Amazon: sin ella, error 4) y el manifiesto permite `http` (`[network-traffic-policy.cleartext]`,
  Vega OS 2.0). **Canales congelados** (HBO: imagen quieta con el audio sonando y 37 s bajados; Amazon: suele ser el
  video entrelazado, 1080i): a la primera congelada el canal pasa al reproductor nativo de Vega en modo directo con su
  `.ts` (Vega OS 2.0 lo admite, como Roku y LG); si da error, no empieza en 20 s o la imagen queda quieta 8 s, vuelve al
  lector propio y ese canal no lo vuelve a probar en la sesión. El reporte dice `modo=nativo`.
- **Películas y series: arranque estable e idiomas antes (1.0.64; la espera de 5 s se quitó en la 1.0.65)**: **con 5 s bajados**: los lectores propios (MP4 y MKV)
  empezaban a sonar con 1,5 s y se detenían enseguida si el tramo siguiente tardaba. Ahora esperan 5 s bajados (o el
  archivo entero si dura menos; con un servidor lento, a los 6 s con al menos 1,5 s) y siguen bajando por delante (40 s)
  sin cortar lo que suena (`src/player/startgate.ts`). Al cambiar de idioma alcanzan 2 s, y si el video estaba en pausa
  sigue en pausa. **Un pedido menos al abrir**: mientras el reproductor de Vega se inicia se pide la cabecera (256 KB MKV /
  64 KB MP4: los idiomas) y, apenas llega, el principio del video (hasta 4 MB MKV / 2,25 MB MP4), de a un pedido;
  cualquier lectura que caiga dentro sale de ahí (`prefetchRange` / `takeRange` / `takeRangeFrom` en
  `src/player/prefetch.ts`; el MKV toma lo que haya desde un punto y pide solo lo que falta). Al cerrar el reproductor
  se corta. Con Continuar viendo solo la cabecera, y el índice del MKV (Cues, al final del archivo) se pide mientras se
  abre el reproductor. **Idiomas al menú apenas se lee la cabecera** (`onHeader`), sin esperar a que el reproductor
  esté listo.
- **Canales cifrados y con saltos de marcas sin cortes (1.0.63)**, por dos reportes «Canal en vivo se detiene seguido»:
  **descifrado nativo**: LAS ESTRELLAS (AES-128, segmentos de 13 s) tardaba `descifrado=8991ms` por segmento con el AES en
  JavaScript (@noble) y el canal se quedaba sin datos. Ahora se descifra con el módulo nativo de Vega (`WebCrypto` de
  react-native-w3cmedia, el que usa Shaka; `src/lib/aesnative.ts`): milisegundos. Si el nativo falta o lo que devuelve no es
  MPEG-TS y el de JavaScript sí, se usa el de JavaScript el resto de la sesión. El reporte dice `cifrado=aes128(nativo)` o
  `(js)`. **Audio sin huecos**: HBO MUNDI salta sus marcas en cada segmento (`cosidos=5`) y su audio salta distinto que el
  video; desde 2 s el convertidor dejaba un hueco en el audio y lo entregado quedaba partido (`buf=[0.2-3.6,4.8-12.1,…]`):
  el canal se detenía en cada hueco. Ahora (AAC) se rellena con silencio hasta 30 s y se descartan hasta 10 s siguiendo las
  marcas (audio y video igual de sincronizados); un salto mayor se cose (`TsMux.aShift`). Con MP2 / AC-3 (sin cuadro de
  silencio) sigue como antes. Probado con canales generados con ffmpeg (saltos de +3 s, +12 s y -4 s): sin huecos; un
  canal normal sale idéntico.
- **Pantalla grande al instante y filas fluidas (1.0.62)**: **de la miniatura a la pantalla grande** el canal ya no empieza
  de cero: la miniatura deja su lista (con el token del balanceador), sus últimos 6 segmentos ya descifrados (tope 24 MB)
  y sus llaves, y suelta la conexión en el momento (`LiveHls.handOff` / `adopt`, `Playback.handOffLive`, 15 s para
  tomarlos). La pantalla grande arranca con ellos sin pedir la lista (la que muchos XUI contestaban vacía justo al
  cerrarse la miniatura: 1-3 s de reintentos) ni volver a bajar nada; sigue bajando lo nuevo como siempre. El reporte del
  canal dice `miniatura=` (segmentos que llegaron de ella). **Bajar por Inicio, Series y Películas** ya no traba: la lista
  armaba la fila nueva justo al apretar ▼ (al subir no, porque ya estaban). Ahora todas las filas están (las lejanas solo
  con su título y su alto) y sus carátulas se montan antes de llegar, de a una en los momentos quietos: 5 abajo y 3
  arriba, máximo 12 (`src/lib/rowwindow.ts`). **Carátulas**: la copia del panel que no responde se deja a los 3 s (antes
  6) y la app recuerda, mientras está abierta, qué dirección cargó cada imagen y cuál dio error
  (`src/lib/imagememory.ts`): al volver a una fila la carátula sale de una vez de la caché del equipo.
- **Más rápido y fluido (1.0.61)**: en Vega el HLS de los canales solo entra por MSE (Roku y LG le dan el `.m3u8` a su
  reproductor; aquí la app baja, convierte y entrega cada segmento), así que se aligeró ese camino. **Canales:** el
  primer segmento se pide apenas llega la lista, mientras el reproductor de Vega se inicia (`src/player/prefetch.ts`,
  `liveStartSeg`; también la miniatura), y se baja solo con toda la conexión: antes se pedían a la vez los dos siguientes
  y los tres se repartían la red (la primera imagen tardaba hasta tres veces más); esos dos empiezan apenas llega el
  primero. Si el reproductor se cierra antes de usarlo, se corta (`dropPrefetch`). La conversión a MP4 busca los cortes
  del video con `indexOf` (nativo) en vez de byte por byte y la primera pasada del segmento se detiene al encontrar la
  tabla de programas: el primer segmento se convierte unas 3 veces más rápido (medido sin JIT: 67 → 21 ms por 6 s a
  6 Mb/s). **Navegación:** las filas montan una pantalla de carátulas a cada lado (antes dos) y la cuadrícula de «Ver
  todo» también; las direcciones de cada carátula se calculan una vez; el fondo encontrado para la portada se guarda en
  el equipo una vez por tanda (antes los 400 títulos a cada uno, y se trababa al recorrer las filas); Inicio, Series y
  Películas no se vuelven a dibujar detrás del reproductor cada vez que se guarda el avance (se ponen al día al volver).
  Pruebas: `npm run test:interface` (cortes del video iguales a los de antes, primer segmento solo, pedido adelantado
  usado una vez o cortado).
- **Imagen trabada: salto al cuadro clave siguiente (1.0.60)**: HBO OPC.2 se congelaba igual en MP4 propio y en
  MPEG-TS (`problema=imagen congelada con 33 s por delante`): empujar 0,5-2 s hacía que Vega decodificara otra vez
  desde el mismo cuadro clave y se trabara en el mismo cuadro. Ahora el lector salta al cuadro clave siguiente (MP4
  propio: `TsMux.keys`, todos los entregados; MPEG-TS: el comienzo de cada segmento) y deja atrás el tramo que lo
  trababa. Si aun así se congela 3 veces en 30 s, el canal se vuelve a abrir alternando MP4 propio y MPEG-TS hasta 6
  veces, sin ir a la pantalla de error (antes, a la tercera, probaba https y terminaba en error). La superficie de video
  solo se suelta si es la que está en uso.
- **Canales que se congelaban en pantalla grande con el audio sonando (1.0.59)**: HBO FAMILY OPC.2, WARNER TV… se veían
  bien en la miniatura y en pantalla grande la imagen quedaba quieta (`buf=[0.0-40.0] t=8.6 huecos=2`). La pantalla
  grande era la única con la capa de subtítulos de Vega y esos canales traen subtítulos ocultos (CC) dentro del video.
  Ahora, en vivo: sin capa de subtítulos, sin tocar las pistas de texto del equipo y el lector quita del video los SEI
  de CC (tipo 4). Si aun así la imagen se congela 3 veces en 30 s con video por delante, el canal se vuelve a abrir
  con un reproductor nuevo y, si vuelve a pasar, en MPEG-TS (solo ese canal; `problema=imagen congelada…`).
- **Foco al salir del canal (1.0.59)**: vuelve al canal que estaba sonando (aunque se haya cambiado con ▲▼ en pantalla
  grande), que pasa a la miniatura con el punto rojo; la lista va hasta él si quedó lejos.
- **TV en vivo con OK (1.0.58)**: pasar por los canales y las carpetas ya no cambia nada (antes cada paso abría la
  miniatura y pedía la guía: lag). OK en una carpeta muestra sus canales; OK en un canal lo pone en la miniatura con su
  guía y un punto rojo en su fila (sigue viéndose al cambiar de carpeta); OK otra vez en el canal del punto rojo lo abre
  en pantalla grande. Al cerrar el canal el foco vuelve a esa fila (antes caía en el menú de arriba). La miniatura
  conecta enseguida (antes esperaba 2,5 s quieto).
- **Canal que quedaba en pausa al pasar a pantalla grande (1.0.58)**: Vega a veces pausa el reproductor solo; el lector
  del canal solo vigilaba el video andando y quedaba en pausa para siempre. Ahora, si no fue el lector, sigue a los
  1,5 s (con video por delante; sin él espera margen). Si el video se queda quieto otra vez justo después de empujarlo,
  se adelanta 2 s en lugar de 0,5. El reporte dice `reanudados=`.
- **Canales con audio MP2 / MP3 / AC-3 (1.0.57)**: el lector de canales (`tsmux.ts`) solo convertía AAC; con otro
  audio (CINEMAX trae MP2, tipo 0x03) entregaba el MPEG-TS y Vega no mostraba imagen (`modo=ts`, `buf=[]`) ni en la
  miniatura ni en pantalla grande. Ahora convierte también MPEG audio (`mp4a.6B` / `mp4a.69`) y AC-3 (`ac-3`). Si el
  equipo no acepta el MP3 / MP2, el mismo canal va solo con el video; si lo acepta pero no hay imagen (en 15 s en la
  miniatura, al fallar en pantalla grande), se vuelve a abrir solo con el video (`liveRetryTs`). Un AC-3 que el equipo
  no acepta sigue en MPEG-TS como antes; E-AC-3 / LATM van solo con el video. Nunca se apaga el MP4 de toda la sesión
  por el audio de un canal. El reporte muestra los códecs entregados (`modo=mp4 "avc1…,mp4a.6B"`) y si va sin audio.
- **MKV con audio que no entra por MSE (1.0.57)**: E-AC-3, DTS, TrueHD… (sin elección del usuario) se abren primero con
  el lector nativo de Vega (la guía de Amazon da los archivos por URL y decodifica eAC-3 en MKV); si falla, vuelve el
  lector de la app con el video y el audio por el panel / aviso, como antes.
- **Canal que se ve en la miniatura y fallaba en pantalla grande (1.0.56)**: al abrir el canal en pantalla completa la
  lista se pide justo cuando se cierra la miniatura y muchos XUI contestan esa vez 200 con una página vacía
  (`text/html`) en lugar de la lista. `LiveHls.start` vuelve a pedirla hasta 3 veces (1 s, 2 s y 3 s) antes de dar el
  canal por perdido; un motivo claro de XUI (canal inexistente, vencida…) no se reintenta. El reporte dice qué llegó
  (tipo, tamaño y comienzo) y cuántos `reintentos` hubo.
- **Reproductor más limpio (1.0.55)**: sin los botones ◀◀ / pausa / ▶▶ en pantalla (◀ ▶ y OK del control lo hacen
  directo, sin redibujar nada); en series quedan solo capítulo anterior |◀ y siguiente ▶| (▲ los elige).
- **Motor Shaka, teclado y fluidez (1.0.46)**: películas y series en HLS / DASH con Shaka Player 4.16.13 con los parches
  de Amazon para Vega (`src/player/shaka.ts`, `vendor/`); MP4 por el lector MSE propio con cambio de audio local; MKV con
  las pistas del equipo y el panel solo como respaldo. Botón «Audio · idioma» en el reproductor. Teclado con teclas
  compactas (sin letras recortadas), ñ y borrado de un carácter completo. Menos redibujos en Inicio, canales y vista
  previa; la vista previa se cierra antes de abrir la pantalla completa. Los canales en vivo siguen con el lector propio
  sin huecos. Detalle en `INTEGRACION_REPRODUCTOR.md`; pruebas: `npm run test:player` y `npm run test:interface`.
- **Canales de corrido: MP4 propio (desde 1.0.26)**: aun pegando los segmentos, el lector MPEG-TS de Vega dejaba
  micro-huecos en algunas uniones (`buf=[42.0-59.0,59.0-89.6]`) y saltarlos era un corte. Ahora cada segmento H.264 +
  AAC se convierte en la app a MP4 fragmentado (`src/lib/tsdemux.ts`, `tsmux.ts`, `mp4box.ts`): cada cuadro de video
  dura hasta el siguiente (aunque esté en el segmento que viene) y el audio va cuadro tras cuadro; si al canal le falta
  audio se rellena con silencio y si le sobra se descarta, sin desincronizar; un salto de marcas (servidor reiniciado,
  segmento saltado, vuelta de las marcas de 33 bits) se cose. Lo entregado queda en un solo tramo, sin huecos que saltar.
  Con H.265, AC-3 u otro códec, o si el equipo no acepta el MP4, se entrega el MPEG-TS como antes; si el reproductor
  rechaza el MP4, el canal se vuelve a abrir solo en MPEG-TS el resto de la sesión (y se avisa al panel). Canales con
  varios idiomas: el menú de audio los lista y al elegir uno el canal se vuelve a abrir con ese audio. El reporte dice
  `modo=mp4|ts`, `silencio=`, `descartados=` y `cosidos=`.
- **Plataformas** (Netflix, Disney+, Prime Video, HBO Max, Marvel, Navidad, Halloween…) muestran solo lo que tiene el
  servidor IPTV: los títulos de sus categorías cuyo nombre coincide, cada uno una vez. El póster de TMDB que pone el
  panel cuando el servidor no tiene carátula es solo del mismo título (nombre y año ±1); las direcciones del panel
  llevan `?v=2` para no mostrar las imágenes equivocadas guardadas antes.
- **Carátulas del panel directo y una por título**: la app calcula el nombre exacto de la copia pública del panel
  (`canonKey` en `src/lib/images.ts`, igual que `img_key` / `img_idkey` de `api/img.php`) y la pide sin pasar por PHP;
  antes usaba otro nombre y dependía de enlaces del hosting (si no los permite, cada carátula pasaba por `img.php`:
  lento). Si el servidor manda el id de TMDB (`tmdb` / `tmdb_id`, `Item.tm`), una carátula por título para todos los
  servidores IPTV (`&t=`).
- **Tema de prueba (estilo IBO Player, 1.0.28)**: si el panel lo ofrece (Pantalla Falsa › «Tema de prueba», solo con
  **Omitir**: `features.review`, `panelFeatures` en `src/api/panel.ts`), el inicio de sesión queda sencillo (usuario,
  contraseña, Ingresar y Autodemo; sin DNS ni código del equipo). **Autodemo** o una cuenta del tema
  (`panelReview`, `login.php review_login`) abren `src/screens/Review.tsx`: Películas a la izquierda, Series al lado y
  Ajustes (solo «Cerrar sesión»), con los videos de la carpeta player del panel en un reproductor sencillo (sin sesión,
  progreso ni caché). No registra nada en el panel ni vence. Un usuario y contraseña que no son del tema entran como
  siempre (línea IPTV).
- **Continuar viendo por pasos** (como Roku): 1) directo en el segundo guardado; 2) si no suena (error o 15 s), 4 s
  después el motor del panel lo prepara desde ese segundo (`panelOpen` en `src/player/playback.ts`); 3) si tampoco,
  otra vez directo 10 s después; si nada funciona, el aviso «No se pudo continuar donde quedó». **Nunca empieza solo
  desde el principio** (para eso está «Desde el principio»). Mientras no suena no se guarda avance.
  **El salto, cuando ya suena (1.0.27):** el reproductor de Vega se queda cargando si se le pide el segundo guardado
  antes de que el video empiece (en `loadedmetadata`): el paso 1 abría directo, no sonaba y el panel quedaba en
  «Preparando desde donde quedó…» sin fin. Ahora se abre el video y apenas suena se salta una sola vez al segundo
  guardado (`seekAfter` / `seekTo`, `onPlaying` y `onTime` en `src/player/playback.ts`); lo que suena antes del salto
  no cuenta como «ya sonó» ni se guarda. Si en 15 s no llegó a ese segundo, se pausa y siguen los pasos
  (`resumeFailed`: el panel desde ese segundo). El panel tiene ahora 60 s para empezar a sonar; si no, se deja
  (`panelStop`) y sigue el último paso (otra vez directo y, si no, el aviso), nunca queda pegado.
  **1.0.29 (cargando sin fin):** al saltar, el reproductor avisa `timeupdate` al instante con el segundo pedido aunque
  se quede cargando; la 1.0.27 lo tomaba como «ya suena», apagaba el vigilante y quedaba cargando para siempre. Ahora
  solo cuenta cuando el video **avanza** pasado ese segundo (`onTime` → `arrived`); si en 15 s no avanza, siguen los
  pasos. Lo que suena antes del salto va sin sonido. Un archivo que se abre directo por el panel (porque así se vio
  antes) tiene 60 s para empezar (`startDog` en `Player.tsx`); si no, se deja, se olvida esa ruta y siguen los pasos.
  **1.0.30 (Continuar viendo no cargaba nada):** el reporte decía `directo: 4` (el reproductor de Vega no salta dentro
  del archivo de ese servidor: «formato no compatible») y el paso del panel tampoco sonaba: el panel entrega MPEG-TS y
  el lector MPEG-TS de Vega no lo toma bien (lo mismo que con los canales hasta la 1.0.26). Ahora el HLS del panel
  (`src/player/hls.ts`) convierte cada segmento a MP4 fragmentado con el mismo convertidor de los canales
  (`src/lib/tsmux.ts`) y el SourceBuffer es MP4; sin H.264 + AAC (HEVC copiado) sigue el MPEG-TS como antes, y si el
  reproductor rechazara el MP4 el resto de la sesión va en MPEG-TS. Un salto dentro de lo convertido rehace la conversión
  con el segmento puesto en su segundo. Además, en un servidor donde Continuar viendo solo salió por el panel, la
  próxima vez va directo por el panel (`resume_panel`, 7 días): sin el intento directo que falla, la consulta ni la
  espera. Un video desde el principio sigue directo. *(Quitado en 1.0.35: gastaba la VPS en todo Continuar viendo.)*
  **1.0.31:** el lector del panel (`hls.ts`) no tenía el vigilante del lector de canales: el reproductor de Vega no
  empieza si lo bajado no arranca justo en el segundo actual (el video del panel empieza en ~1,4 s) y se queda quieto en
  los huecos entre segmentos, así que el **cambio de idioma** y Continuar viendo por el panel quedaban cargando sin fin.
  Ahora cada 300 ms salta al tramo con datos (`unstick`, como `livehls.ts`). **Menú de audio:** «Audio predeterminado»
  arriba (el audio que el archivo trae marcado, directo del servidor IPTV al empezar) y debajo los idiomas del archivo;
  elegir uno lo prepara el panel sin cortar. Volver a «Audio predeterminado» con la película avanzada sigue por el
  panel con la pista **marcada** del archivo (antes la primera, y volvía al directo, que obliga a saltar dentro del
  archivo: error 4 en Vega y no se podía elegir); al principio vuelve al directo.
- **Cuando un video no abre** (`src/screens/Player.tsx` + `src/player/streamcheck.ts`): vigilante de 20 s (15 s en
  Continuar viendo); una vez se le pregunta al servidor qué pasa: código HTTP, cuenta (`user_info`) y si la película
  sigue (`get_vod_info`). 404 / ya no está → «Video no disponible»; otra extensión → se abre con la de verdad; cuenta
  no activa → «Línea no activa»; 403 → se esperan 10 s (el servidor suelta la conexión anterior) y se vuelve a
  probar una vez. Un 403 con la cuenta activa y la película existente es un rechazo del proveedor: la app no lo puede
  arreglar. Los reintentos esperan 2 s; el reporte al panel lleva cada intento y lo que contestó el servidor.
  **1.0.36:** el reporte también dice qué trae el archivo (`archivo=mp4 video=… audio=… moov=inicio|final`, leído
  después del error) y del servidor el tipo, tamaño, `Accept-Ranges`, si redirige a otro servidor y las conexiones de la
  cuenta: para saber por qué el reproductor de Vega no abre un video directo (error 4) sin el panel.
- **MP4 leído por la app, sin la VPS (1.0.37, `src/player/mp4mse.ts`)**: el modo directo de Vega (src = dirección) da
  error 4 con los MP4 que traen el índice (`moov`) al final, lo normal en los servidores IPTV (reporte: `archivo=mp4
  video=avc1 audio=mp4a moov=final`, servidor 206). Ahora todo `.mp4/.m4v/.mov` se lee con pedidos Range al mismo
  servidor IPTV: el índice (al final o al principio), luego de a ~4 s las muestras del video y del audio predeterminado
  (pista activa del archivo), entregadas como MP4 fragmentado por MSE (`mp4box.ts`, igual que los canales), 40 s por
  adelantado. Respeta la lista de edición (video y audio igual de sincronizados que en el archivo). Continuar viendo
  y ◀▶ empiezan desde el cuadro clave anterior, sin el salto que fallaba. Solo H.264 + AAC: con otro códec (AC-3, HEVC…)
  o si el reproductor rechaza lo entregado, ese video sigue con el modo directo de siempre y después el panel. La VPS
  solo se usa al elegir otro idioma (o para lo que el equipo no abre).
  **1.0.38:** la consulta `isTypeSupported` ya no descarta (manda `addSourceBuffer`), la duración total ya no es
  obligatoria, el primer tramo empieza al momento aunque arranque unas décimas después, 45 s para empezar (no 20) y,
  si no sigue, el reporte dice por qué (`(lector MP4: …)` en el intento).
  **1.0.39:** también con audio **Dolby** (E-AC-3 `ec-3` / AC-3 `ac-3`): su descripción del archivo (con `dec3`/`dac3`)
  va tal cual al reproductor (`initSegment(v, a, aEntry)`). Con FFmpeg apagado el menú de audio queda igual
  («Audio predeterminado» marcado y debajo los idiomas); elegir un idioma avisa «No compatible…» cada vez, no cambia lo
  marcado y no se recuerda para Continuar viendo.
  **1.0.40:** todo título empieza siempre con el audio predeterminado directo del servidor IPTV, también con FFmpeg
  encendido y en Continuar viendo: ya no se vuelve a pedir al panel el idioma elegido la vez anterior. El panel solo
  convierte cuando se elige un idioma en el menú (p. ej. si el predeterminado no se escucha). Se olvidan los títulos
  recordados como «solo por el panel» (`panel_route_3`): los MP4 ahora los lee la app.
  **1.0.41:** el reproductor de Vega no acepta E-AC-3 por MSE (`addSourceBuffer type is not supported`): esos MP4 se
  reproducen **solo con el video** (sin sonido) y un aviso; los idiomas quedan en el menú (con FFmpeg el panel los
  convierte; sin él, «No compatible…»).
  **1.0.42 (micro cortes del audio):** los tramos del video empiezan siempre en un cuadro clave (como mucho 15 s):
  cortar a mitad de un grupo con cuadros B dejaba huecos de milésimas entre tramos. El vigilante de huecos ya no salta
  0,5 s antes de cada final de tramo (+0,1 s): solo si el video de verdad se quedó quieto en un hueco (400 ms), y
  justo al otro lado (+0,02 s).
  **1.0.43 («doble voz» / micro cortes):** los tiempos van con la escala del propio archivo (video: la de su `mdhd`,
  p. ej. 1/24000; audio: la suya, casi siempre su frecuencia), sin pasar a 90 kHz: antes cada cuadro quedaba ±1 con el
  redondeo y el reproductor de Vega estiraba o encimaba trocitos de audio en las uniones. Probado: cuadros de audio
  de 1024 exactos, sin huecos ni encimados; video con las mismas duraciones del archivo. El salto de un hueco espera
  1 s quieto (el tiempo del reproductor avanza a saltos).
  **1.0.44:** la lista de edición también con **tramos vacíos** al principio (`media_time = -1`: la pista empieza N s
  después, en la escala de `mvhd`): antes se ignoraban y ese audio sonaba N s adelantado al video.
- **Audio convertido por el panel en sincronía (1.0.45, `tsmux.ts` `padStart`, solo el lector del panel `hls.ts`):** el
  panel corta el video en el cuadro clave anterior al segundo pedido y el audio empieza justo en ese segundo (0,5-1 s
  después: el MPEG-TS lo dice bien, medido 0,96 s). El reproductor de Vega no respetaba ese hueco inicial y el audio
  quedaba atrasado; ahora el audio empieza con el video, con silencio AAC hasta su primer cuadro (probado: el sonido real
  sigue en su lugar exacto). Los canales en vivo no cambian.
- **El panel cuando el equipo no abre el video** (MKV/MP4 que el reproductor rechaza): el panel lo prepara (HLS);
  si su certificado falla, por http (`plain=1`); si tampoco, el video convertido a H.264 (`v=1`, solo en la VPS / VDS
  y con el interruptor del dueño o del distribuidor encendido).
- **Audio y subtítulos como en Roku**: los idiomas se piden al panel (`api/tracks.php`, lo que ya leyó cualquier equipo
  de ese distribuidor) apenas se abre la ficha de la película o la serie (el episodio de Continuar o el primero, y el
  episodio que queda enfocado) y el siguiente episodio mientras suena el actual (`warmTracks`). En el equipo solo se
  recuerdan en memoria mientras la app está abierta (como el `tmp:` de Roku); lo que dura lo guarda el panel por
  distribuidor (de 1 mes a nunca el dueño, hasta 3 meses un distribuidor). Al pulsar Reproducir, si ya llegaron el
  video empieza con el idioma elegido; si no, se espera ese pedido como mucho 2 s (como Roku). Antes de abrir el video
  solo se pregunta lo ya sabido: leer el archivo antes bloqueaba líneas de pocas conexiones. Con el video abierto
  se lee la cabecera del MKV/MP4 (256 KB) a los 3 s y se reintenta a los 3, 6, 10 s y luego cada 15 s hasta tener los
  idiomas (se deja de intentar si el archivo no es MKV/MP4). Cuando el archivo trae dos o más idiomas (desde 1.0.32
  siempre; antes solo si el reproductor no los informaba todos y si no el idioma se cambiaba dentro del reproductor,
  que salta dentro del archivo: error 4 en algunos servidores), el menú muestra arriba **Audio predeterminado** (el
  video directo del servidor IPTV, sin la VPS) y debajo **todos** los idiomas,
  también el que suena por defecto, preparados por el **motor del panel** (`api/media_vega.php`: video sin cambios +
  ese audio en AAC, HLS por Media Source Extensions desde el segundo actual): volver al idioma por defecto ya no deja
  el video sin sonido. El idioma elegido (aunque sea el que suena por defecto) se recuerda para ese título y
  «Continuar viendo» lo vuelve a pedir al panel; «Audio predeterminado» lo borra y el título vuelve a ir directo. Si el equipo no abre el video directo, «Audio predeterminado» es el primer audio del archivo
  por el panel. Los subtítulos de texto del archivo se eligen en el reproductor o, si el equipo no los muestra, el
  panel los convierte a WebVTT y se dibujan encima del video. *Desactivados* los quita. El panel necesita ffmpeg (Guía EPG).
- **Borrado de caché del panel**: `check_mac` trae la orden (`cache_clear`) y cuándo se envió (`cache_clear_at`). Sin
  número guardado (reinstalada) una orden de los últimos 3 días se aplica igual; la consulta de cada 10 min va con
  `poll: 1` (no cuenta como otra apertura) y, si se está viendo un video, la orden espera a que se cierre el reproductor.
- **Canales estables**: el lector en vivo empieza 5 segmentos antes del final (unos 25-30 s de margen; con 3 cualquier
  demora dejaba el canal sin datos), arranca con 2 segmentos entregados y baja el siguiente mientras entrega el actual.
  Si el canal se detiene 3 veces, va un aviso al panel con lo que tarda bajar y descifrar cada segmento.
- **Foco en el reproductor**: un botón invisible a pantalla completa tiene el foco mientras no hay menú ni aviso; al
  abrir un canal desde la lista el foco se quedaba en la lista oculta y OK / ▲▼ no llegaban al reproductor.
- **Películas más rápidas**: si el servidor entrega el video y el equipo no lo abre (formato), va directo al panel
  (sin el otro protocolo, el DNS ni otra vuelta; antes el panel lo preparaba hasta 3 veces). El equipo recuerda qué
  archivos solo pudo ver por el panel (copia o video convertido, 7 días) y la próxima vez los abre de una por ahí.
- **Cambiar de idioma con el video por el panel**: lo que suena sigue sonando mientras el panel prepara el otro idioma
  y se cambia cuando está listo; si no se puede, se queda el de ahora (antes se cortaba y no pasaba nada).
- **TV en vivo como Roku**: al quedarse 2,5 s sobre un canal empieza a sonar en el cuadro de la derecha
  (`src/components/LivePreview.tsx`, donde estaba el logo); OK lo abre a pantalla completa (antes se apaga la vista
  previa: nunca dos conexiones de la línea a la vez). En el reproductor de un canal solo funcionan OK (lista de canales
  de la carpeta a la izquierda, con el que suena marcado), ▲▼ (cambiar de canal) y MENÚ; pausa, ◀▶ y adelantar no
  hacen nada (pausar un canal en vivo lo dejaba trabado). El lector en vivo salta los huecos de décimas entre segmentos
  (el canal se quedaba quieto al final del primero, a los 5-6 s), empuja la imagen si no avanza en 8 s y vuelve al
  final de la lista si el servidor reinicia la numeración o no trae segmentos nuevos.
- **TV en vivo**: categorías, canales, guía EPG (proveedor y, si no hay, la del panel),
  favoritos, cambio de canal con ▲▼ dentro del reproductor.
- **Deportes** (igual que Roku; pantallas en `src/screens/Sports*.tsx`, datos en `src/data/sports.ts` y
  `src/data/sportsPanel.ts`): **Hoy / Mañana** y, si el panel los ofrece, **Tablas**, **Selecciones** y **Equipos**.
  La agenda se guarda por usuario, distribuidor e idioma (sale al instante y la del panel la reemplaza al llegar)
  y la hora de cada partido se lee una sola vez (el panel manda `s`). Orden: en vivo, por hora y al final los
  terminados; otro día u otra disciplina empiezan arriba. Canal de cada partido: el que lo transmite (`tv`) si el
  cliente lo tiene (por su nombre sin calidad ni país, «M+» = Movistar, exacto, por palabras o pegadas; `ESPN 2`
  nunca da `ESPN`), el de la guía del panel (`api/sports_epg.php`) o el de los equipos; el índice de canales se
  arma una vez por catálogo. Con «Solo los canales del servidor IPTV» (`chan: iptv`) solo se nombran los que el
  cliente tiene. El menú del partido pinta en **verde** los canales de su lista y trae «Buscar canales: «Equipo»»
  por cada equipo y «Buscar canal, equipo o evento…» (teclado; todas las palabras primero, si no, alguna de 4
  letras o más; categorías de deportes primero). **Foco (1.0.32):** al cerrar el canal el foco vuelve al mismo
  evento; si Atrás llevó al menú de arriba, al bajar otra vez se llega a ese evento (no a las fichas). Otro día u otra
  disciplina lo olvidan, y otra sección del menú (TV en vivo, Películas…) vuelve a empezar Deportes de cero.
- **Deportes › Tablas** (`tables.on`): región (Todas, Copas, Selecciones, Europa, **América** —Latinoamérica,
  Norteamérica y Suramérica juntas— y Resto del mundo), división (1.ª por defecto, las que habilitó el panel y al
  final **Liga femenina**, ligas con `w`), ligas a la izquierda y la tabla a la derecha con PJ G E P GF GC DG PTS,
  racha y la zona con su leyenda. Primero la copia guardada (7 días) y la nueva por detrás; se piden apenas llega
  la agenda; si el panel está armando (`p: 1`) se ve lo que hay y se vuelve a preguntar cada 20 s. OK sobre un
  equipo abre su ficha en el idioma de la app (`api/sports_team.php`) con **ENTENDIDO** (marcado) y **MÁS
  DETALLES**: texto completo con todos los títulos (arriba / abajo desplazan).
- **Deportes › Equipos** (`fixtures.on`): próximos partidos de un equipo (también en español con los alias del
  panel) o de un país escrito completo; recuerda los últimos 5. **Selecciones** (`fixtures.nat`): «Todas», cada
  competición y al final **Selección femenina**. Del JSON de 21 días del panel (`api/sports_fixtures.php`,
  guardado en el equipo). Solo se abre lo que está en vivo.
- **Carátulas desde el panel** (`src/lib/images.ts`, `ChainImage`): la copia pública ya achicada
  (`api/imgc/<sha1>.jpg`, sin PHP), después `api/img.php` (con el título: si el servidor IPTV no tiene carátula, el
  panel busca el póster en TMDB) y al final la original. Fondos de TMDB en Full HD hechos por el panel
  (`w=1920`). Si el dueño apaga la caché (Tmdb Settings; `img: false` de `progress.php ?v=2`), todo va directo
  al servidor IPTV y a TMDB, sin avisar nada.
- **Progreso y Mi lista sincronizados** con `api/progress.php`: lo que ves en la TV sigue en la web y el móvil, aunque cada app haya entrado por otra DNS del mismo servicio (el panel los une). Se vuelven a leer al regresar a la app.
- **Aviso del panel al abrir la app** (`api/alerta.php?format=json`, página **Alertas** del panel): bienvenida con el texto general y la imagen, o aviso de vencimiento con el texto de 3, 2, 1 o 0 días. Una vez por arranque y otra vez tras iniciar sesión; botón **Entendido** enfocado, *Atrás* también lo cierra.
- **Número de distribuidor** (primera vez, sin pantalla de inicio antes: el logo de inicio es el del distribuidor elegido, o el de la app con *Omitir*): 6 dígitos con teclado en pantalla. Con número, la
  app usa el logo, el nombre y los colores de ese distribuidor (`login.php` acción
  `tenant_config`, app `vega`) y todas las llamadas al panel llevan `tenant` + `app` (DNS,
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

## Idiomas

- La app está en **español, inglés, portugués (Brasil) y francés**. La primera vez (y con *Automático*)
  usa el idioma del Fire TV (`I18nManager.getSystemLocale()` de Vega, las 2 primeras letras); si no es
  uno de esos cuatro, español.
- **Cuenta › Idioma de la app**: Automático (idioma del equipo), Español, English, Português o Français.
  Se guarda en el equipo (`pref_app_lang`) y se aplica enseguida, sin cerrar sesión.
- Textos: `src/lib/i18n.ts` (`t('Texto en español')`, con `{x}` para los valores) y los diccionarios
  `src/i18n/en.ts`, `pt.ts` y `fr.ts`. `npm run typecheck` falla si a un diccionario le falta un texto.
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

- `login.php` lleva `"platform": "vega"` (Clientes MAC › Dispositivo) y `progress.php` lleva `platform` y `device` (mapa y estadísticas del Dashboard).
- **Pantalla falsa** (`src/components/FakeScreen.tsx`): si `check_mac` manda `fake_screen.show` y el equipo es nuevo, en lugar del inicio de sesión sale la calculadora (funciona de verdad), el carrusel o la imagen; «video» y «web» se muestran como la calculadora (Vega OS no tiene navegador). El código del panel + «=» abre el inicio de sesión; cada 30 s se revisa si registraron el equipo. Abajo, pequeño, el ID del equipo.
- **Errores al panel** (`src/api/report.ts` → `api/report.php`, cifrado): errores de JavaScript no atrapados y fallos de reproducción, con equipo, línea y servidor. El dueño los ve en «Errores de las apps».
- **Autodemo:** ya no se bloquea en el equipo; el panel decide (si el dueño borró el registro, se puede pedir otra demo).
- **Aviso del panel** (`src/api/alerts.ts`, `src/components/AlertDialog.tsx` → `api/alerta.php`): con varias imágenes en **Alertas** (`images`, en orden) cambian cada `interval` segundos (3) en el mismo lugar, todas cargadas de inicio; con una sola o con paneles anteriores (`image` / `image_path`), como antes. El encabezado no cambia (desde 1.0.22).

## Identificación de la app (User-Agent)

La app se identifica como `LatMpxFireTV/1.0 (Fire TV; Vega OS)` (`src/lib/http.ts`). Nunca debe llevar `Vega/`:
es la firma de un escáner de vulnerabilidades y el cortafuegos de Hostinger / LiteSpeed responde **403** a todo
pedido que la lleve (el panel parecía no tener servidores, sin carátulas ni Autodemo real).

## Subir a la Amazon Appstore

1. Descarga los `.vpkg` de **Releases › vega-latest** (`latmpxvega_armv7.vpkg` y `latmpxvega_aarch64.vpkg`; el `x86_64` es solo para el simulador).
2. En la [Amazon Developer Console](https://developer.amazon.com/apps-and-games/console/apps/list.html)
   crea una app nueva para **Fire TV (Vega OS)**.
3. En *Archivos de la app* sube los `.vpkg`. El identificador del paquete es
   `com.latmpx.player.tv` (en `manifest.toml`).
4. Completa ficha, capturas, icono (`assets/image/app_icon.png`, 512×512) y clasificación, y envía a revisión.
   La firma la pone Amazon al publicar.

Para cambiar el número de versión que ve la tienda, edita `version` en `manifest.toml`, `package.json` y `src/version.ts` (la que se ve en el inicio de sesión y en Cuenta).

## Probar sin Fire TV: simulador de Vega en Linux

Amazon trae un **Vega Virtual Device** (simulador de Fire TV) que corre en **Ubuntu 22.04 de 64 bits**
(Intel/AMD). Sirve también un Ubuntu "portable" en USB con persistencia, siempre que el PC tenga la
virtualización activada en la BIOS (Intel VT-x / AMD-V; con KVM va mucho más fluido).

1. Instala el SDK con el simulador (sin cuenta):
   ```sh
   sudo apt install -y curl lz4 jq
   curl -fsSL https://sdk-installer.vega.labcollab.net/get_vvm.sh | bash
   source ~/vega/env        # o abre una terminal nueva
   ```
2. Descarga `latmpxvega_x86_64.vpkg` de **Releases › vega-latest** (el x86_64 es el del simulador). Borra antes el
   que bajaste la vez anterior: el navegador guarda el nuevo como `latmpxvega_x86_64 (1).vpkg` y el comando de abajo
   seguiría instalando el viejo. La versión instalada se ve abajo en el inicio de sesión y en Cuenta.
3. Arranca el simulador y abre la app:
   ```sh
   vega virtual-device start --timeout 120
   vega run-app latmpxvega_x86_64.vpkg com.latmpx.player.tv.main -d VirtualDevice
   ```
   Con el teclado: flechas = cruceta, Enter = OK, Esc/Retroceso = Atrás.
   Si la imagen falla, prueba `vega virtual-device start --no-gl-accel`.
4. Para cerrarlo: `vega virtual-device stop`.

## Probar en un Fire TV con Vega OS

Con el SDK en el PC y el Fire TV en la misma red:

```sh
vega devmode login
vega devmode enable-device --code <código de 6 dígitos que muestra la TV>
vega device list
vega device install-app --packagePath latmpxvega_armv7.vpkg
vega device launch-app --appName com.latmpx.player.tv
```

## Compilar en tu PC

```sh
npm ci
npm run typecheck
npm run build:release     # necesita el SDK de Vega instalado
```

Con `config/panel.key` en tu PC (ver [config/README.md](config/README.md)) la compilación local
incluye Autodemo y registro del equipo. Los `.vpkg` quedan en `build/`.

## Límites conocidos

- **TV en vivo en Vega**: el modo directo del reproductor (src = dirección) **no abre MPEG-TS** (según Amazon solo MP4,
  MKV, MP3, FLV, OGG y FLAC; el HLS solo por MSE). Por eso los canales van primero por `.m3u8` con un lector propio por
  MSE (`src/player/livehls.ts`): sigue las redirecciones a mano (XUI manda la lista a un balanceador con token y los
  segmentos vienen relativos a esa dirección), elige la mejor calidad de una lista maestra, empieza cerca del final, y
  como los canales traen marcas de tiempo grandes (p. ej. 86000 s) salta al principio de lo entregado (si no, el video
  esperaba en el segundo 0 para siempre). Después `.ts` y la dirección corta (`LIVE_FORMATS`), el otro protocolo y el
  DNS elegido (en Vega solo `.m3u8`: el `.ts` y la dirección corta siempre fallan ahí). Los segmentos cifrados con
  AES-128 (`#EXT-X-KEY`, comunes en XUI) se descifran en la app con la llave de la lista; el MPEG-TS se busca dentro
  del segmento (0x47 cada 188 bytes) por si trae relleno al principio. La llave se lee siempre como bytes (XUI la
  manda desde PHP marcada como `text/html`), y también si viene escrita en hexadecimal. Cada intento espera hasta 25 s; al panel va el estado del lector (servidor, segmentos entregados, lo que
  tiene el reproductor y dónde está). Si ninguno abre se le pregunta al servidor y el aviso dice el motivo.
  Estabilidad: cada segmento va justo a continuación del anterior en la línea de tiempo (su primer PTS,
  `tsFirstPts`, + `timestampOffset`, en modo `segments`; el primero empieza en 0 y si uno no calza —el servidor
  reinició la numeración o se saltó un segmento— se pone al final de lo entregado): en modo `sequence` el equipo dejaba
  un hueco en cada unión y saltarlo era un corte de 1-1,5 s cada segmento. El descifrado AES-128 en JavaScript (sin el nativo)
  cede el turno cada ~10 ms de cálculo sin trabar la app (`lib/aescbc.ts`, 3.3.0). El token del balanceador de XUI vence a los pocos minutos: si los segmentos (o la lista) fallan
  o devuelven una página, la lista se pide otra vez desde la dirección del canal y se sigue (antes el canal se cortaba
  a los ~5 min con «El equipo no pudo abrir el video de este canal»). Un canal que ya se estaba viendo y se corta
  (error del reproductor, 45 s sin video nuevo) se vuelve a conectar solo, igual que estaba, hasta 5 veces seguidas
  («Reconectando…», un aviso al panel), sin pasar por los otros formatos. Los 2 segmentos siguientes se bajan
  mientras se entrega el actual; la lista se vuelve a pedir cada tercio
  de segmento cuando el canal está al día; un vigilante cada 300 ms salta los huecos entre tramos y empuja la imagen
  quieta a los 3 s; si se acaba lo bajado, pausa (se ve «cargando») hasta tener 3-6 s de margen (hasta 10 s si pasa
  seguido) en lugar de detenerse y seguir cada pocos segundos; un segmento que no llega se reintenta y a la tercera se
  salta; con la memoria llena borra lo ya visto y vuelve a intentar. En los canales el reproductor no se redibuja con
  el avance (no hay barra), así la app queda libre para bajar y descifrar. El HLS del
  motor del panel (audio cambiado) se reproduce con su propio lector por MSE (`src/player/hls.ts`).
- **Servidores XUI.one en «Debug Mode»** contestan **200 con una página HTML** en lugar del video cuando hay un problema
  (`INVALID_STREAM_ID`, `STREAM_OFFLINE`, `BLOCKED_USER_AGENT`, `EXPIRED`…). Al primer fallo la app hace una sola
  consulta (`streamCheck`, `xuiError` en `src/player/streamcheck.ts`), muestra el motivo con el código y no insiste:
  antes tomaba ese 200 como bueno y repetía 13 intentos seguidos, y la protección contra abusos del servidor podía
  bloquear el equipo un rato (luego tampoco abrían las películas). Canales: ts → m3u8 → directa, el otro protocolo
  y el DNS elegido; películas: una sola vuelta extra.
- Autodemo, registrar el equipo y la activación por código MAC usan `login.php` con la llave
  maestra, que no va en el código: se agrega al compilar (ver [config/README.md](config/README.md)).
  Sin llave esos botones no aparecen. `check_mac` y `auto_demo` piden la respuesta cifrada
  (`"enc": 1`): el usuario y la contraseña de la línea llegan con AES-GCM, nunca en claro (con un
  panel antiguo se sigue aceptando el JSON normal).
- La app no se ha probado en un Fire TV real todavía: se compiló y se revisó el código,
  pero el contenedor de desarrollo no llega al panel ni tiene un equipo Vega.
