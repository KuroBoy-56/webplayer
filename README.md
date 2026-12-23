# MPX Player para iPhone y iPad (rama `ios`)

**Marca:** la app se llama **MPX Player** (`CFBundleDisplayName` en `project.yml`; el identificador sigue siendo `com.latmpx.player`). Logo, icono (`AppIcon`, 1024 px sin transparencia) e imágenes de las plataformas (Netflix, Disney+, HBO Max, Prime Video, Marvel, Apple TV+, Paramount+, DC, Navidad, Halloween) están en `LatMpx/Resources/Assets.xcassets`.

La misma app de Android para celular, hecha para iOS (SwiftUI + VLCKit). Funciona en iPhone y iPad (iOS 16 o superior).

## Novedades de la 1.3.4 (multilistas y Explorar más liviano)

- **1.3.4 — Multilistas:** Cuenta › «Agregar / cambiar de lista de reproducción» (solo si el panel la habilita: `features.lists`; nunca en demo) abre `UI/ListsView.swift`: un recuadro por lista de este equipo (acción `lists` de `api/login.php`, `Data/Lists.swift`), cargar, editar, eliminar y agregar hasta el máximo. La línea se prueba en su servidor antes de guardarla; al cargar otra lista (`RootView.openList`) se baja todo el catálogo tras el porcentaje y después van los perfiles o Inicio. `submit_url` manda siempre `multi: 1`.
- **1.3.4 — Explorar:** la lista, los géneros y el orden se arman en segundo plano (`BrowseFilter` en `UI/CatalogView.swift`), la pantalla ya no se traba con catálogos grandes.

## Novedades de la 1.3.3 (perfil infantil y avisos)

- **1.3.3 — Perfil infantil:** el carrusel y las filas de Inicio, Series y Películas se arman otra vez al cambiar de perfil (antes quedaba el índice del adulto: `AppState.assign` borra `indexCache`), y Reproducir (`playMovie` / `playEpisode`) no arranca lo que no pasa el filtro infantil.
- **1.3.3 — Logo del distribuidor en los avisos de partido:** la notificación lleva el logo del distribuidor como imagen junto al texto (`UNNotificationAttachment`, guardado en Caches; el ícono chico siempre es el de la app, iOS lo exige) (`Data/MatchAlerts.swift`).

## Novedades de la 1.3.2 (carátulas del servidor IPTV)

- **1.3.2 — Carátulas primero del servidor IPTV:** la carátula de películas y series se pide primero a la dirección del servidor IPTV; la copia del panel (`api/imgc`) y `api/img.php` (que la busca en TMDB por el título) quedan de respaldo si esa falla o no hay, así casi ninguna pasa por el hosting del panel (`Data/PanelImg.swift`). Las de TMDB y los logos de canales siguen directo.

## Novedades de la 1.3.1 (menos pedidos al panel)

- **1.3.1 — Menos pedidos al panel, para que el hosting no bloquee la IP del cliente** (lo que se ve no cambia):
  - **Géneros de Explorar (`api/genres.php`) y filtro infantil (`api/kids_rate.php`):** un solo lote de 400 por vuelta (antes hasta 3 cada 15 s); si el panel contestó todo, la siguiente a los 15 s; con «wait», error o sin respuesta, `max(60, retry)` s; una vuelta sin nada nuevo duplica la espera hasta 10 min. Nunca los dos a la vez y nada con la app en segundo plano (`PanelPace.swift`).
  - **«En vivo ahora» (`api/sports_live.php`):** cada `ttl` del panel, nunca menos de 60 s (antes 30), y nada con la app en segundo plano (tampoco la bajada de preferencias de la nube).
  - **Continuar viendo:** mientras se ve, el avance va al panel como mucho cada 60 s por título (antes 30 en VLC y 10 en el reproductor de iOS); cerrar, terminar, pausar en VLC y cambiar de capítulo lo siguen mandando al momento.
  - **Pedidos iguales a la vez:** Continuar viendo / Mi lista (`progress.php`) y la nube de avisos (`alerts.php`) al abrir la app, volver a ella o abrir Inicio usan el pedido que ya está en curso (`Inflight` en `Net.swift`).

## Novedades de la 1.3.0 (el panel solo por su dominio)

- **1.3.0 — Sin puerta pública:** la app ya no usa la puerta pública de Cloudflare (`mpxplayer.work`, que es solo para que los revendedores entren al panel): todo lo del panel (API, imágenes de su caché y video de su motor) va únicamente por el dominio propio del panel guardado cifrado en `PanelUrl.swift`. Una puerta recordada por la 1.2.8–1.2.9 se ignora. El texto del selector de DNS ya no dice que el panel pasa por Cloudflare (`Net.exec`, `PanelImg`, `StreamEngine`). Lo de las 1.2.6 y 1.2.8 sobre la puerta de Cloudflare ya no vale.

## Novedades de la 1.2.9 (lo que faltaba de Android celular 1.9.1)

- **1.2.9 — Inicio de sesión de a un servidor (`docs/LOGIN-SERVIDORES.md` del panel, como Android):** primero la DNS con la que ese usuario entró la última vez en el equipo (`Store.lastDns`), después en el orden del panel, una sola vez por servidor (mismo host y puerto), http primero y https solo si en http no contestó XUI; pasados 20 s lo que falta se prueba a la vez y, si no contestó ninguno, se avisa al panel (Errores de las apps) con cada DNS (`Xtream.login`).
- **Idioma de audio en la nube:** Continuar viendo abre con el idioma con que se venía viendo el título en cualquier equipo (`play.a` de `progress.php`; en series vale para sus otros capítulos) y el idioma elegido a mano en el reproductor de la app (VLC) se manda al panel con el avance, así la TV, Roku y Android siguen en ese idioma (`PlayerModel.titleAudio`, `TrackNames.code`). El reproductor de iOS elige sus pistas con el menú del sistema.
- **Fondo de estadio en Deportes** (solo con perfiles, no en el infantil): el estadio sin personas, vertical en el iPhone y horizontal con el iPad girado, bajo el color de la app (`SportsStadium`, `sports_bg_v` / `sports_bg_h` en `Assets.xcassets`, las mismas imágenes que Android). «Ir a Deportes» de «En vivo ahora» lleva el estadio en miniatura, translúcido.
- **Avisos de la TV a tiempo:** con la app abierta la nube de avisos (`api/alerts.php`) se baja cada 15 minutos en cualquier pantalla (antes solo al volver a la app o con Inicio a la vista) y la actualización en segundo plano se pide cada 15 minutos (iOS decide cuándo).

## Novedades de la 1.2.8

- **1.2.8 — DNS de verdad y puerta de Cloudflare rápida:** la puerta del panel que contestó se guarda en el equipo (el próximo arranque va directo; con la de Cloudflare se vuelve a probar el dominio cada 6 h), el primer intento espera ~8 s y los demás pedidos ya van por la otra puerta; las imágenes y el video del motor del panel siguen esa puerta; con un DNS elegido el panel va primero por Cloudflare; los servidores DoH van por IP (1.1.1.1, 8.8.8.8, 9.9.9.9, 94.140.14.14, 208.67.222.222; NextDNS por nombre) con el nombre de respaldo; con «Automático» un servidor http que no contesta se prueba con Cloudflare y luego Google; el texto del selector dice lo que el DNS cambia en iOS (`Net.Door`, `SecureDns`).

## Novedades de la 1.2.7

- **1.2.7 — Explorar: géneros por TMDB:** «Netflix + Terror» o «Netflix + Anime» ya no salen vacíos: además de la carpeta, el campo `genre` y el mismo título en otra carpeta, un título entra en el género si TMDB se lo da (`api/genres.php` del panel, mismo pedido y clave de título que `kids_rate.php`; en segundo plano, lotes de 400, guardado por distribuidor 30 días; `Genres.swift`). Los chips de género también cuentan esos géneros.

## Novedades de la 1.2.6

- **1.2.6 — Ya no sale «No se pudo conectar con el panel» cuando sí hay internet:** si el dominio del panel no responde (DNS del proveedor, IP bloqueada en el hosting, certificado), la app prueba la puerta pública del panel (`mpxplayer.work`, Cloudflare) y se queda con la que funcione; una página de firewall o de error del hosting ya no se toma por respuesta del panel; un pedido que el panel toma por repetido se manda otra vez; el mensaje del distribuidor lleva la causa entre paréntesis (`Net.exec`, `Panel.login`).

## Novedades de la 1.2.5

- Si el servidor de la línea que da el panel contesta sin la cuenta («El servidor no aceptó la conexión (código 200)»), la app ya no se queda ahí: prueba también los otros DNS del panel y, si uno entra, el panel lo guarda para la próxima vez. Antes el distribuidor tenía que borrar la línea.

## Novedades de la 1.2.4 (igual a la app de Android celular)

- Perfiles como Netflix (solo si el dueño los activa en el panel y la línea tiene 2 o más conexiones): «¿Quién está viendo?», PIN de 4 dígitos que revisa el panel, «¿Olvidaste el PIN?» con la contraseña de la línea, agregar / editar / borrar, avatar del perfil en la barra de abajo y «Cambiar perfil» / «Administrar perfiles» en Cuenta. Al elegir un perfil su avatar va al centro con el circulito y el porcentaje mientras carga el catálogo.
- Perfil infantil: catálogo filtrado con las reglas del panel (kids_titles) y TMDB, sin Deportes, búsqueda ni descargas.
- Continuar viendo y Mi lista en la nube por perfil (`profile` en progress.php; un perfil borrado vuelve a la pantalla de perfiles).
- Chip «Categorías» arriba en Inicio (con perfiles): Explorar con Todo / Películas / Series, orden, filtro por título, géneros y plataformas; el género dentro de una plataforma se busca por título como en el web player.
- «En vivo ahora» después del Top 10 con hasta 20 partidos (en vivo y próximos de 24 h) y «Ir a Deportes»; «Deporte preferido», «Eventos favoritos» y «Habilitar tarjetas de plataformas» en Cuenta, guardados en la nube por línea y perfil.
- Deportes: pestaña Finalizados, favoritos primero, mantener presionada una tarjeta para activar o quitar el aviso, y campanita con los avisos de las últimas 24 h.

## Novedades de la 1.2.3 (guía completa del canal y avisos de programas)

- **TV en vivo:** un toque en la guía abre la guía completa de ese canal (de hoy a pasado mañana, por día; `LiveGuideSheet`), en pantalla completa con una **X** arriba para cerrarla. Tocar un programa que todavía no empieza (a más de 5 minutos) agenda el aviso en la nube (`MatchAlerts.setProgram`, `api/alerts.php`, el mismo id «tv:canal:inicio:fin» que la TV, Roku y Android): avisan este iPhone, la TV y la computadora de la línea y el perfil; otra vez lo quita. Las notificaciones de los programas dicen «El programa empieza en 30 minutos», «Faltan 10 minutos para el programa» y «¡Ya empezó!».
- Cada pedido a `api/alerts.php` lleva la app (`platform`): con un token viejo sin ella el panel contestaba «enabled: false».

## Novedades de la 1.2.2 (canal del país de la emisión)

- **Deportes:** el panel manda el país de cada canal que transmite («ESPN 2» + «Honduras»); entre los canales del cliente con el mismo nombre se elige el de ese país, por su nombre o su carpeta (`Sports.findTv`). Antes ganaba el de nombre más corto, de otro país, y un partido de fútbol abría un canal que daba otra cosa (MotoGP). Las horas siguen siendo las del teléfono (el panel manda la hora en UTC).

## Novedades de la 1.2.1 (ojito de la contraseña)

- El **ojito** de la contraseña del inicio de sesión tiene ahora 44 × 44 puntos para tocarlo (el mínimo de Apple; antes 36 y a veces no respondía): muestra la contraseña y al tocarlo otra vez la vuelve a ocultar (`LoginView.swift`).

## Novedades de la 1.2.0 (Acerca de)

- **Cuenta › Acerca de** (al final, debajo de «Cerrar sesión»): los términos y condiciones de MPX Player en español, inglés, portugués y francés (solo un reproductor: no da listas ni contenido; cada distribuidor responde por lo que transmite y las denuncias van al servidor que lo transmite; `LatMpx/UI/AboutView.swift`). El iPhone y el iPad ya tienen letras para todas las escrituras (chino, coreano, árabe…): los nombres del reparto se ven bien sin fuentes extra.

## Novedades de la 1.1.9 (partidos terminados y títulos limpios para TMDB)

- **Deportes:** los partidos terminados que el servidor marca con otros nombres (después de penales «AP», «FT_PEN», «Ended», cancelado, abandonado…) ya no salen «EN VIVO» mientras dura el tiempo del deporte (`Sports.swift`). El panel además manda el estado de ahora con el livescore.
- **Pósters y fichas de TMDB** (`Tmdb.clean`): el título se limpia como el panel, Roku y Android (etiquetas de idioma, país, calidad y plataforma como «NETFLIX - …» o «|LAT| …», temporadas «S01» / «T2», estrellas y emojis, «The.Matrix.1999.1080p»; un número que es el título como «1917» se queda). La ficha busca con año, sin año, como el otro tipo (película / serie) y sin el subtítulo, y prefiere el resultado con el mismo título (y el año ±1).

## Novedades de la 1.1.8 (Z - A en «Ver todo»)

- **«Ver todo»** (`BrowseView`): el menú **Ordenar** suma **Z - A** (Agregados recientemente, A - Z, Z - A, Mejor valorados), como Explorar en las demás apps.

## Novedades de la 1.1.7 («Ver todo» con los órdenes del web player)

- **«Ver todo»** (`BrowseView` en `LatMpx/UI/CatalogView.swift`): arriba a la derecha el menú **Ordenar** con solo las tres opciones del web player (Agregados recientemente, A - Z, Mejor valorados), también en las plataformas.
- El **Top 10** de Inicio, Películas y Series ganó su «Ver todo» (`Route.topRated`): abre todo el catálogo (o solo películas / series) por **Mejor valorados**, como el web player lleva el Top 10 a Explorar con ese orden. La app no tiene pantalla Explorar: el «Ver todo» de cada fila hace ese papel.

## Novedades de la 1.1.6 (Deportes en la hora del iPhone)

- **Deportes** (`LatMpx/Data/Sports.swift`): la hora de cada partido, Hoy / Mañana, Equipos / Selecciones y los avisos van **siempre en la zona horaria del iPhone**. El panel manda solo `s` (segundos UTC); si un panel viejo todavía manda su zona (`tz` / `tzo`) se ignora, así un cliente de otro país ya no ve el partido de las 10:00 UTC a las «11:00» del panel ni «en vivo» antes de su hora.

## Novedades de la 1.1.5 (buscador de canales más preciso)

- **Deportes** (`LatMpx/Data/Sports.swift`, ideas de los emparejadores de canales de IPTV como Stream-Mapparr, las mismas reglas que Android, Roku, webOS, Tizen, VIDAA, Vega, Windows y el web player): «+» es «plus» («ESPN+» ya no da el canal «ESPN»; «Movistar+ LaLiga» encuentra «Movistar LaLiga»), números en palabra como cifra («ESPN Two»), más etiquetas que no cuentan (HDR, FD, 2160p, 1080i, Full HD, East/West, ENG, RAW) y, como último recurso, el parecido de Levenshtein entre las palabras ordenadas («TyC Sport» = «TyC Sports») solo con los mismos números («ESPN 2» nunca «ESPN 3») y más estricto con los nombres cortos.

## Novedades de la 1.1.4 (avisos de partidos como Android)

- **Cuenta › Equipos favoritos** (`LatMpx/UI/TeamsSheet.swift`): la lista (tocar uno lo quita) y «+ Agregar equipo» (deporte → liga o selecciones → equipo, de los próximos 21 días del panel, `api/sports_fixtures.php`). Se guardan en la nube del panel (`api/alerts.php` `set_teams`, la misma de Android, la TV y la computadora: los partidos marcados allá también avisan aquí). Aparece solo si el panel lo habilita para la línea: perfiles encendidos para la app «iPhone / iPad» y nunca en una demo.
- **Avisos del iPhone** (`LatMpx/Data/MatchAlerts.swift`): 30 minutos antes, 10 minutos antes y al empezar cada partido de esos equipos, con **notificaciones locales** (llegan con la app cerrada, sin servidor de push ni cuenta de desarrollador de pago). Con la app abierta también salen arriba. iOS guarda como mucho 64 avisos: se programan los 60 más cercanos.
- **Permiso:** iOS no tiene una clave de permiso de notificaciones en el Info.plist; la app lo pide con el cuadro del sistema al agregar el primer equipo o con «Permitir notificaciones». Si se negó, el botón lleva a Ajustes del iPhone.
- **Con la app cerrada:** `project.yml` agrega `UIBackgroundModes: fetch` y `BGTaskSchedulerPermittedIdentifiers` (`com.latmpx.player.matchrefresh`): cuando iOS lo permite (más o menos cada hora) baja la nube y vuelve a programar. También se reprograma al abrir la app y al volver a ella.

## Novedades de la 1.1.1 (como Android 1.6.4)

- **TV en vivo con el iPad girado:** reproductor, canal elegido y guía de programas (hasta 10) a la izquierda; categorías, buscador y canales a la derecha (`LiveView`, `sideGuide`). En vertical y en el iPhone, igual que antes.
- **Ficha de película o serie con el iPad girado:** va al centro con un ancho cómodo (680 pt) y a los lados el fondo del título oscurecido, como la app de Netflix; ya no es solo la portada a pantalla completa (`DetailView`).
- **Mi cuenta** centrada con ancho máximo en el iPad girado (`AccountView`).

## Novedades de la 1.1.0 (como Android 1.6.3)

- **Destacado en el iPad como Netflix:** en el iPad (vertical y girado) Inicio, Películas y Series muestran una sola tarjeta ancha y apaisada: el fondo horizontal del título (`PanelImg.backdropSources`) y, abajo a la izquierda, el título, año · categoría · nota, la sinopsis y «Reproducir» / «Mi lista» en cápsula con los colores del dueño o del distribuidor. Pasa sola cada 6,5 s o con el dedo y nunca ocupa más de la mitad de la pantalla (`wideCard` en `LatMpx/UI/HeroCards.swift`). En el iPhone no cambia nada.

## Novedades de la 1.0.13 (como Android 1.5.9)

- **Barra de abajo flotante como Netflix:** cápsula oscura con **Inicio, TV en vivo, Buscar y Perfil** (la inicial del
  usuario en el color del panel; abre Mi cuenta) en lugar de la barra del sistema (`LatMpx/UI/FloatingTabBar.swift`,
  `MainView`). Las listas pasan por detrás y lo último queda arriba de la barra (`safeAreaInset`); con el teclado abierto
  la barra se queda abajo. Buscar es una pestaña.
- **Arriba:** el logo y el nombre de la sección («Inicio», «Series», «Películas») con Mis descargas a la derecha, y los
  filtros **Series / Películas / Deportes / Mi lista** en recuadros grises como Netflix (`PhoneTopBar`). Con Series o
  Películas abiertas sigue resaltado Inicio abajo.
- **Destacados:** «Reproducir» y «Mi lista» en cápsula, con los colores del dueño o del distribuidor (`pill` de
  `AppButton`). La tarjeta nunca pasa de ~2/3 del alto de la pantalla; con el iPad girado es cuadrada para que los
  botones quepan enteros.
- **iPad:** barra de abajo, cabecera, títulos de las filas y carátulas más grandes (170 pt con el iPad girado o el de 13").
- iOS no tiene perfiles: «Elige tu perfil» de Android no aplica todavía.

## Novedades de la 1.0.12

- **Actualizar catálogo (como Roku):** «Mi cuenta» › **Actualizar catálogo** vuelve a bajar películas, series y canales
  del servidor IPTV aunque la copia guardada en el equipo sea nueva, y también Continuar viendo y Mi lista del panel.
  Lo de antes sigue en pantalla mientras baja; si el servidor no contesta un tipo, se conserva lo anterior
  (`AppState.reloadCatalog()` en `LatMpx/App/AppState.swift`).

## Novedades de la 1.0.11

- **Logo del distribuidor en los canales sin logo:** un canal en vivo sin logo, o cuyo logo no carga, muestra el logo
  del distribuidor (con su número). El logo de la app solo aparece sin distribuidor, y ninguno si el distribuidor no
  tiene logo, como en las apps de TV y la web (`ChannelLogo` en `LatMpx/UI/LiveParts.swift`).

## Novedades de la 1.0.10

- **Cerrar sesión no vuelve a entrar solo:** después de cerrar sesión (Cuenta o el tema de prueba) el inicio de sesión no
  le pregunta al panel ni entra solo. La entrada automática solo pasa al abrir la app (cerrarla del todo y volver a
  abrirla).
- **Botón «Verificar activación»** en el inicio de sesión (como Roku): pregunta al panel (check_mac) si el equipo tiene
  una línea y, si la tiene, entra; si no, avisa que el equipo aún no está activado.
- **La MAC queda con el usuario nuevo:** al entrar escribiendo usuario y contraseña la app manda `replace: 1` en
  `submit_url` y el panel deja el equipo solo con esa línea (`App/RootView.swift`, `UI/LoginView.swift`, `Data/Panel.swift`).

## Novedades de la 1.0.9

- **TV en vivo como la web player en el teléfono:** arriba quedan fijos la miniatura y el canal; abajo, una sola lista
  que se desplaza con el dedo: la guía de programas (el de ahora y los 2 siguientes) y, debajo, la categoría, el buscador
  y los canales. Al bajar por los canales la guía se va hacia arriba con la lista (nada cambia de alto, sin saltos), la
  categoría queda fija arriba de la lista y bajo el nombre del canal aparece, en una línea y con un fundido, lo que se
  transmite ahora; al volver al principio la guía baja otra vez. Cambiar de categoría con la guía fuera de la vista
  empieza en el primer canal y la guía sigue arriba; elegir otro canal deja la lista donde estaba aunque su guía tenga
  otro alto (`UI/LiveView.swift`, `UI/LiveGuideScroll.swift`). Antes la guía quedaba fija y le quitaba espacio a los canales.

## Novedades de la 1.0.8

- **Deportes igual que Android TV (como Roku y Vega OS), en vertical:** pestañas **Hoy / Mañana** y, si el panel las
  ofrece, **Tablas / Selecciones / Equipos**; Hoy incluye los que siguen en vivo y el orden es en vivo → próximos →
  terminados, con las disciplinas en chips y una tarjeta por fila en el iPhone (cuadrícula en iPad). Cada tarjeta muestra
  el canal encontrado en la lista del cliente (en verde; «Sin canal» / «Por confirmar» / «Buscando…») y «En TV: …» (con
  «Solo los canales del servidor IPTV» del panel, `chan: "iptv"`, solo los que el cliente tiene). El canal de cada
  partido: el que lo transmite si el cliente lo tiene, el de la guía del panel (`api/sports_epg.php`) o el de los equipos
  / nombre del evento; solo cuentan las carpetas que el cliente ve (control parental). Al tocar la tarjeta sale el menú:
  **Ver el evento (canal automático)**, cada canal que lo transmite, los de la guía y por equipos (en verde los del
  cliente), **Buscar canales: «equipo»** y **Buscar canal, equipo o evento…**. Los canales de la agenda se buscan una
  vez, en segundo plano, al abrir Deportes. Se quitan el buscador de la agenda, la fila «En vivo ahora» y los grupos por
  liga (como Android 1.3.10). Búsqueda del canal como Android TV: `M+` = Movistar y, al final, por las palabras pegadas
  (`Sports.match`, `findLoose`, `SportMatch`). `SportsView.swift`, `SportsExtraView.swift`, `Sports.swift`.

## Novedades de la 1.0.7

- **Índice compartido (más rápido):** en películas y capítulos MP4 con el índice (moov) al final, AVPlayer pedía al
  servidor IPTV los 3-10 MB del final del archivo antes de empezar (15-35 s con servidores lentos o líneas de una
  conexión). Ahora, si otro equipo (Roku, Vega, Android, webOS, Tizen o la web) ya dejó ese índice en la VPS del dueño
  o en la VDS de su distribuidor (`api/vidx.php` del panel), `StreamLoader` le contesta ese pedido desde ahí y al
  servidor IPTV solo se le pide el video. Si no lo tiene, el moov que llega del servidor se le deja para los demás
  (`SharedIndex.swift`). Un índice de otro tamaño se descarta; sin VPS / VDS todo sigue igual.

## Novedades de la 1.0.6

- **Control parental como Roku**: en Cuenta › Control parental (con el PIN del panel) están también «Canales y categorías para adultos» (Ocultos de fábrica / Visibles) y «Contenido protegido en esta sesión» (Desbloqueado muestra todo hasta cerrar la app), además de «Carpetas bloqueadas». Una sola regla (`AppState.hiddenIds`: bloqueadas y adultos si están ocultos, ninguna con la sesión desbloqueada) para Inicio, Películas, Series, TV en vivo, Buscar y Deportes.

## Novedades de la 1.0.5

- **La app ya no saca al cliente a los minutos con número de distribuidor**: el panel no devolvía la línea de un cliente
  que su distribuidor había quitado de Clientes aunque volviera a iniciar sesión (arreglado en el panel, que hay que
  actualizar). En la app, la sesión solo se cierra cuando el panel deja de dar una línea que antes dio para este
  equipo (`Panel.lineGone`, `Store.lineSeen`) o lo bloquea, y el rechazo del número de distribuidor se confirma con una
  segunda consulta antes de borrar el número y la sesión (`guardTenant`; los rechazos de progreso, guía y deportes
  también pasan por ahí).
- **Identificador del equipo** (`Device.id`): sigue en el llavero (se conserva al reinstalar). Si el llavero no se puede
  leer al abrir, ya no se crea uno nuevo encima del que el panel tiene registrado.

## Novedades de la 1.0.4 (como Vega, Roku, Android y las TV)

- **Lista negra del panel:** si el distribuidor (o el dueño con Omitir) bloqueó este equipo, `login.php` responde
  `403 {"code": "device_blocked"}` a `check_mac`, `submit_url`, `auto_demo` y `set_pin`. La app muestra el aviso del panel
  («Este equipo está bloqueado…»), no usa ninguna línea guardada (`auth.php`) ni la pantalla falsa, no marca la demo como
  usada y, con la app abierta, la consulta de cada 10 min (o al volver) cierra la sesión. Al abrir ahora se pregunta
  primero `check_mac` y `auth.php` solo si no da línea (como Vega). `Data/Panel.swift` (`blocked`), `UI/LoginView.swift`,
  `App/RootView.swift`.
- **Top 10 de la semana** (`api/top10.php`): lo más popular de la semana en TMDB cruzado con el catálogo por título y
  año (±1); lo que falte, de lo mejor calificado, distinto cada semana. Inicio (películas y series alternadas), Películas
  y Series. Se guarda por distribuidor y se pide cada 12 h (`Data/WeekTop.swift`).
- **Deportes, canal por la guía del panel** (`api/sports_epg.php`): si ninguno de los canales que transmiten el partido
  está en la lista del cliente, se busca el canal que lo tiene en su programación a esa hora antes de buscar por
  equipos (`SportsPanel.epgMap`, una consulta cada 10 min).

## Qué hace

- **Registro por MAC.** Cada equipo tiene un código con formato MAC (`A1:B2:C3:D4:E5:F6:07:18`) que se crea la primera vez y se guarda en el llavero de iOS (se conserva aunque se borre la app). Es el que se registra en el panel (Clientes MAC; el dispositivo aparece como **iPhone / iPad**).
- **Inicio de sesión con el panel, sin datos guardados.** La app nunca guarda el usuario ni la contraseña. Cada vez que se abre pregunta al panel por este equipo (`auth.php` / `check_mac`) y comprueba la línea en el servidor IPTV antes de entrar. Al volver a la app (como mucho cada 15 min) repite la comprobación: si el equipo ya no está en el panel, la contraseña cambió o la línea venció, vuelve al inicio de sesión. Sin conexión no se cierra nada.
- **Activación manual:** usuario + contraseña + Iniciar sesión (`submit_url` con el primer servidor de `fetch_dns`).
- **Autodemo:** botón Autodemo (`auto_demo`). El **código de un revendedor** escrito en la casilla Contraseña deja la demo a su nombre. La app entra con la línea que devuelve `auto_demo` (usuario, contraseña y `url`, el servidor de la demo) y después prueba los DNS del panel; solo si ninguno responde vuelve a pedir las líneas del equipo (`auth.php` / `check_mac`). `503` = el panel no pudo confirmar la demo con el servidor IPTV (no se registra nada). El botón solo aparece si el panel tiene una demo activa en «Configurar Demo» (acción `features` de `login.php`, al abrir el inicio de sesión); si el panel no responde o es viejo, decide `tenant_config.features.demo` (con Omitir se muestra). Sin la llave del panel no aparece.
- **http / https:** el panel está en https y manda las direcciones de los servidores IPTV con `https://`. Muchos servidores solo responden en http (p. ej. puerto 8080): si un servidor no contesta, `Xtream.login` prueba el otro protocolo y la sesión se queda con el que respondió (antes salía "No se pudo conectar con el servidor").
- **Distribuidor:** la primera vez pide el número de distribuidor (Continuar / Omitir; debajo de la caja del inicio de sesión siempre está **Cambiar distribuidor** para volver a esa pantalla), aplica su nombre, logo y colores, y lo vuelve a comprobar con el panel en segundo plano. Lo elegido (filtros Series / Películas, días y deportes, temporadas, el punto del destacado, el favorito de TV en vivo) va en el acento del distribuidor. Con `features.platforms: false` no se muestra la fila de plataformas (Netflix, Disney+…) en Inicio; los géneros y recientes siguen.
- **Control parental:** siempre activo con el PIN del panel (`0000` de fábrica). Cambiarlo pide el PIN actual y se guarda en el panel (`set_pin`), donde el dueño lo ve y lo puede volver a `0000`. Las carpetas bloqueadas se ocultan en toda la app.
- **Pantalla falsa** del panel para equipos nuevos (calculadora, carrusel, imagen, video o web; el código + `=` en la calculadora, o mantener pulsado 3 s en los demás, abre el inicio de sesión). Si el distribuidor registra el equipo, la app se abre sola.
- **Sincronizado con el panel:** Continuar viendo y Mi lista (`progress.php`), guía de respaldo (`epg.php`), aviso de bienvenida / vencimiento (`alerta.php`) y errores de reproducción (`report.php`).
- **Deportes:** agenda de hoy y mañana (`sports.php`). Cada tarjeta muestra los canales que transmiten el partido; **Ver canales** abre un menú: el evento (prueba esos canales y luego los equipos), cada canal o buscar por equipos. "ESPN 2" busca en la lista del cliente el canal que se llama igual sin calidad ni país; si no lo tiene, busca el partido en la carpeta de eventos. Arriba, las pestañas **Agenda / Tablas / Selecciones / Equipos** (las tres últimas si el panel las ofrece: `tables.on`, `fixtures.on`, `fixtures.nat` de `sports.php`), como Roku, Vega y Android: **Tablas** (`sports_tables.php`, guardadas 7 días) con región, división y Liga femenina, liga y tabla (en el teléfono PJ, DG y PTS; en el iPad todas las columnas y la racha), y al tocar un equipo su ficha (`sports_team.php` en el idioma de la app) con **Más detalles** y **Entendido**; **Equipos** busca un equipo (también en español con los alias del panel) o un país en los partidos de 21 días (`sports_fixtures.php`, 12 h) y recuerda los últimos 5; **Selecciones** por competición y **Selección femenina** (`Data/SportsPanel.swift`, `UI/SportsExtraView.swift`). **1.0.3 (como Android, Vega y Roku):** el índice de canales (`Sports.index`) se arma una sola vez por catálogo, con un índice de palabras: cada partido compara solo los canales que comparten alguna palabra con sus equipos o su canal de TV, y cada equipo se normaliza una vez por partido (antes cada toque normalizaba todos los canales y los comparaba uno por uno: con catálogos grandes tardaba mucho). La hora y Hoy / Mañana van en la zona del panel; si el iPhone no reconoce su nombre (`tz`), se usa el desfase que manda el panel (`tzo`).
- **Reproductor de iOS por defecto (imagen en imagen y AirPlay), VLC solo como último recurso:** cada video se le da a `AVPlayerViewController` (`Player/NativePlayer.swift`) por varias vías, una tras otra y sin cerrar la pantalla: películas y episodios MP4 / M4V / MOV → la app le baja el archivo (`StreamLoader`), la dirección final tras las redirecciones (`StreamRedirect`), el otro protocolo (http ↔ https) y el **motor del panel** (`api/media_ios.php`: HLS en fMP4 con el video sin tocar, el audio en AAC y el HEVC con etiqueta `hvc1`, `Player/StreamEngine.swift`). MKV, AVI y lo demás que Apple no abre solo van directo al motor del panel. Canales: el `.m3u8` redirigido, el directo y el otro protocolo. Una vía pasa a la siguiente si falla, no arranca en 12 s (75 s el motor, que prepara los primeros segmentos) o a los 4 s no da imagen; si un video que ya se veía se corta, la misma vía se reintenta una vez desde donde iba. Con una DNS en https cuyo servidor de video es http (XUI.one salta de https a http), el video se pide por http desde la primera vía (`StreamRedirect.firstHop`, y la sesión lo recuerda en `Xtream.streamFlip`). Mientras el video siga llegando (archivos pesados, 4K, índice al final) una vía no se abandona (hasta 90 s). Si AVFoundation dice que no abre el formato o el códec (o no da imagen), las otras vías directas se saltan y sigue el motor del panel. Las vías que fallaron se reportan a **Errores de las apps** del panel con su motivo. Solo sin vías el video pasa al reproductor de la app (VLC) en el mismo punto. El motor del panel solo entra si `?do=status&token=` dice `ffmpeg: true` (Guía EPG del panel › iPhone / iPad, y para distribuidores la casilla **iOS**): se pregunta una vez por línea y sesión (`StreamEngine.available`); con `features.ffmpeg: false` en `tenant_config` ni se pregunta, y si el motor responde 503 / 501 queda apagado para la línea. Sin permiso no hay ningún paso por el motor: el video va directo (y VLC) o da el error normal. Si el motor falla en un video sin dar imagen, no se le vuelve a pedir en ese video. Imagen en imagen con su botón o al salir con Inicio, AirPlay, sigue donde se dejó y pasa al siguiente episodio. **Cuenta › Reproductor** cambia a usar siempre el de la app.
- **El progreso se guarda siempre**, sea cual sea el reproductor que terminó abriendo el video (iOS, motor del panel o VLC): cada 10 s, al pausar, al salir y al terminar. El motor del panel no sabe la duración total (convierte por partes): se usa la del servidor (`duration` de la ficha o del episodio, `serverDurationMs`), así Continuar viendo muestra su avance en todas las apps.
- **VLC blindado:** cada dirección usa un reproductor nuevo (nunca se congela al cerrar), se reintenta la misma dirección una vez (líneas de 1 conexión), luego el otro protocolo y el DNS elegido, y si VLC tampoco puede (códec o formato que no decodifica, servidor que corta) se pasa al **motor del panel** desde donde iba (`PlayerModel.tryEngine`, 75 s para los primeros segmentos). El tiempo y la barra muestran el punto real del video.
- **Actores (como Android):** en la ficha, tocar un actor del elenco abre su página: foto, biografía (TMDB, en inglés si no hay en español) y las películas y series **del servidor** en las que actúa (filmografía `combined_credits` de TMDB cruzada con el catálogo por título normalizado y año ±1; si TMDB no responde, los títulos cuyo elenco del servidor lo nombra). `Data/Actor.swift`, `UI/ActorView.swift`.
- **Descargas para ver sin internet:** en la ficha de una película, **Descargar** junto a Mi lista; en una serie, un icono pequeño abajo a la derecha de la miniatura de cada episodio (muestra el avance y queda verde al terminar). **Cuenta › Mis descargas** separa Películas (carátula y título) y Series (cada serie abre sus episodios descargados); se reproducen sin internet, siguen donde se dejaron y se pueden eliminar (se borra el archivo). Todo queda dentro de la app (`Application Support/Downloads`, fuera de la copia de iCloud y de la app Archivos) y nunca se muestra la dirección del servidor. Usa una sesión de `URLSession` en segundo plano: la descarga sigue con la app suspendida y, si se corta, se reanuda donde iba al tocarla (`Data/Downloads.swift`). HLS (`.m3u8`) no se descarga. Sin internet, el inicio de sesión muestra el botón **Mis descargas**.
- **Reproductor de la app (VLCKit):** MKV, MP4, HLS, TS, audio AC3/E-AC3/DTS, cambio de idioma y subtítulos, sigue donde se dejó, siguiente episodio automático, cambio de canal deslizando arriba/abajo. Controles con el aspecto del de iOS (`Player/PlayerControls.swift`): título y serie (o EN VIVO) arriba, botones redondos translúcidos con desenfoque en el centro (±10 s y play/pausa, que muestra la rueda mientras carga), barra fina en el color de acento con la bolita que crece al arrastrar y los tiempos en cifras fijas; aparecen y se ocultan con un fundido.
- **Mi cuenta** muestra además la cantidad de contenido del servidor (Canales en vivo, Películas, Series) del catálogo cargado («…» mientras llega).
- **Modo DEMO:** con una línea demo (botón Autodemo, o el panel responde `"demo": true` en `check_mac` o `progress.php`) la app muestra **DEMO** en lugar del usuario (inicio, perfil, Mi cuenta), nunca la contraseña, y no guarda ni muestra "Continuar viendo" ni "Mi lista" ("No disponible en la DEMO"). El panel tampoco guarda nada de una línea demo. En **Mi cuenta** la demo solo muestra su **Vencimiento**: el fin que dice el panel (`demo_expires` de `check_mac` / `auto_demo`) con la hora exacta, y la duración (`demo_duration`: 1 hora, 2 horas…) junto a «Cuenta DEMO»; nunca la fecha, conexiones, servidor ni alta de la línea demo del servidor IPTV.
- **Fondo del inicio de sesión:** carátulas de TMDB pedidas por `api/tmdb.php` del panel (clave del distribuidor o del dueño); sin clave (`tmdb_key_not_set`) o con error no hay carrusel (fondo negro; no se guardan carátulas de antes). Se inclinan -8° y suben sin fin (120 s por vuelta), como la web player y Android.
- **Aviso del panel** (bienvenida / vencimiento): tarjeta del alto de su contenido, como Android; solo se desplaza si no cabe en la pantalla. Con varias imágenes en **Alertas** del panel (`images` de `alerta.php`) cambian cada `interval` segundos (3) en el mismo lugar con un fundido; el encabezado no cambia.
- **Carátulas por la caché del panel** (como Roku, Vega y Android, `Data/PanelImg.swift`): la copia del panel `api/imgc/<sha1>.jpg`, después `api/img.php` (con el título y el id de TMDB del servidor busca el póster si el servidor IPTV no tiene) y la original; si todo falla, TMDB desde el equipo. Los fondos de TMDB de la ficha llegan en Full HD por `img.php?w=1920`. Con `"img": false` de `progress.php ?v=2` todo va directo.
- **Borrado de caché desde el panel:** `check_mac` lleva `"cc"` (última orden aplicada, guardada por distribuidor en `cache_clear_seen`) y la respuesta trae `"cache_clear"` y `"cache_clear_at"`. La primera vez solo se guarda, salvo una orden de los últimos 3 días (app instalada de nuevo), que se aplica; viendo un video, la orden espera a que se cierre el reproductor; con la app abierta el panel se vuelve a consultar cada 10 min con `"poll": 1` (no cuenta como otra apertura); con un número mayor se guarda, se avisa 3 s, se borra lo que se vuelve a descargar (caché HTTP e imágenes, catálogo, detalles, TMDB, carátulas, guía) y la raíz se vuelve a crear (iOS no deja relanzar la app): entra sola como al abrirla. No se tocan la sesión del panel, el distribuidor, los ajustes ni las descargas. Al abrir siempre se pregunta `check_mac` primero, así la orden llega también con Omitir (`Data/CacheClear.swift`).
- **Varias líneas para el equipo:** se entra solo con la primera que funciona (ya no aparece "Elige tu servicio").
- **Inicio de sesión centrado** con la firma del distribuidor abajo.
- **Misma interfaz que Android celular:** barra superior con Series / Películas / Deportes / Mi lista y perfil (Mi cuenta, Ajustes, Deportes, Mi lista); Películas y Series con destacados, recientes, Top 10 y una fila por categoría.
- **TV en vivo como Android:** miniatura del canal elegido arriba (con "EN VIVO" y lo que se emite) y favorito; debajo, en la misma lista, la guía de programas (se va hacia arriba al bajar por los canales), el selector de categorías (fijo arriba de la lista), el buscador y los canales con su programa actual. Mantener pulsado un canal lo agrega o quita de favoritos. La pantalla completa se abre con su botón o al girar el teléfono (volver a vertical regresa a la miniatura).
- **Elenco con fotos:** del TMDB del panel (la llave que el panel entrega con el token) en alta resolución; si el servidor IPTV manda el elenco sin fotos, cada nombre se busca en TMDB como respaldo. Los fondos de la ficha se piden en su tamaño original (Full HD / 4K).
- **Aviso del panel** (bienvenida / vencimiento): misma tarjeta que Android, del tamaño de su contenido (un aviso de solo texto queda bajo y horizontal).
- **Seguridad:** al empaquetar el .ipa, `tools/seal.py` sella el código de la app (SHA-256 de `__TEXT,__text` en `ic.bin`); al abrir, `LatMpx/App/Integrity.swift` lo comprueba y una copia modificada avisa al panel y se cierra (lo equivalente a la firma del APK en Android; volver a firmar con Sideloadly o AltStore no cambia el código).
- **Errores al panel** (`report.php`, cifrado): reproducción, panel, catálogo vacío, avisos de seguridad y cierres inesperados (excepciones y errores de Swift / memoria, que se mandan al volver a abrir), con el modelo del equipo ("iPhone 15 Pro (iPhone16,1)") y la app `ios`.
- **Orientación:** en iPhone la app va en vertical y el reproductor en horizontal (lo presenta UIKit con su propia orientación, sin forzar la escena: así los toques siempre responden). En iPad gira libre.
- **Idiomas:** español, inglés, portugués (Brasil) y francés. La primera vez (y siempre con **Automático (idioma del equipo)**) usa el idioma del iPhone / iPad; si no es uno de esos cuatro, español. **Cuenta › Idioma de la app** lo fija y se aplica al momento, sin cerrar sesión. Los textos están en `LatMpx/App/L10n.swift` (`tr("texto en español")`) y `L10nStrings.swift` (la clave es el texto en español; una clave repetida rompe la app al abrir). No se traducen los títulos del servidor IPTV, las marcas ni «DEMO»; la ficha de TMDB (sinopsis) y las carátulas de `now_playing` (por `tmdb.php`) se piden en el idioma de la app (es-MX, en-US, pt-BR, fr-FR; la caché de carátulas va por idioma); las búsquedas en TMDB siguen en es-MX porque comparan título y año con el catálogo en español. Cada pedido al panel lleva `Accept-Language` con el idioma de la app y `login.php` lleva `"lang"` dentro del JSON cifrado: el panel responde sus mensajes en ese idioma (los códigos de error no cambian); las palabras clave de plataformas y géneros siguen buscando en español (solo cambia la etiqueta). El aviso del panel se pide además con `&lang=`. Los errores que se mandan al panel desde el reproductor siguen en español.
- **DNS** (botón en el inicio de sesión y en Ajustes): Automático, Cloudflare, Google, Quad9, AdGuard, NextDNS u OpenDNS. iOS no deja cambiar el DNS del sistema, así que la app resuelve los servidores IPTV (http) con DNS sobre HTTPS y se conecta a esa IP; si no responde usa la dirección original. El panel y TMDB (https) siguen con el DNS del equipo.

## Instalar el .ipa en tu iPhone (modo desarrollador)

El `.ipa` de **Releases › ipa-latest** se compila sin firma (no hay cuenta de Apple Developer). Para instalarlo hay que firmarlo con tu Apple ID:

1. En la computadora instala **Sideloadly** (Windows o Mac, https://sideloadly.io) o **AltStore** (https://altstore.io).
2. Conecta el iPhone por cable, abre Sideloadly, arrastra `LatMpx.ipa`, escribe tu Apple ID y pulsa **Start**.
3. En el iPhone: **Ajustes › Privacidad y seguridad › Modo de desarrollador › Activar** (se reinicia) y después **Ajustes › General › VPN y gestión de dispositivos ›** tu Apple ID **› Confiar**.
4. Abre MPX Player.

Con un Apple ID gratuito la firma dura **7 días**: vuelve a instalarlo con Sideloadly (o deja que AltStore lo renueve). Con una cuenta de Apple Developer (99 USD/año) dura un año y se puede publicar en TestFlight.

## Compilar

GitHub Actions (`.github/workflows/ios.yml`, en cada push a `ios`) compila en macOS y publica `LatMpx.ipa` en **Releases › ipa-latest**.

En el mismo flujo, la prueba del simulador (`LatMpxUITests`, compilación Debug) abre un video y un canal de prueba, pausa, adelanta y sale, y comprueba que con un servidor que no responde se puede salir al instante. Sus capturas quedan en **Releases › simulador-capturas** (no es una versión para instalar). El reproductor detiene VLC en segundo plano y `PlayerPresenter` sigue a `state.play` directamente, así cerrar nunca deja la pantalla pegada.

La llave maestra del panel no va en el código: el secreto **`PANEL_MASTER_KEY`** (Settings › Secrets and variables › Actions del repositorio) se escribe en `LatMpx/Data/PanelKey.swift` (ignorado por git) solo durante la compilación. Sin el secreto la app compila pero no puede activar equipos (lo avisa en el inicio de sesión).

En una Mac:

```sh
brew install xcodegen cocoapods
PANEL_MASTER_KEY=<64 hex> sh tools/write-panel-key.sh
xcodegen generate && pod install
open LatMpx.xcworkspace
```

## Archivos

- `LatMpx/Data/` — panel (cifrado AES-256-GCM + HKDF y mope, igual que Android), Xtream, distribuidor, sincronización, deportes, TMDB.
- `LatMpx/UI/` — pantallas (inicio, películas, series, TV en vivo, deportes, cuenta, inicio de sesión, distribuidor, pantalla falsa).
- `LatMpx/Player/` — reproductor de iOS (`NativePlayer`), reproductor VLCKit (`PlayerPresenter` lo presenta en horizontal) y la miniatura de TV en vivo (`LivePreview`).
- `project.yml` (XcodeGen) y `Podfile` (MobileVLCKit).

## Tema de prueba (estilo IBO Player, 1.0.2)

Si el panel lo ofrece (Pantalla Falsa › «Tema de prueba», solo con **Omitir**: `features.review`, leído en
`Panel.demoConfigured()`), el inicio de sesión queda sencillo (usuario, contraseña, Iniciar sesión y Autodemo; sin
DNS, código MAC ni «Mis descargas»). **Autodemo** o una cuenta del tema (`Panel.reviewLogin`, `login.php
review_login`) abren `UI/ReviewView.swift` (`AppState.review`): Películas a la izquierda, Series al lado y Ajustes
(solo «Cerrar sesión»), **en horizontal también en el iPhone** (`AppDelegate.reviewOpen`), con los videos de la carpeta
player del panel en el reproductor de la app como una descarga (`PlayRequest` con `directUrls` y `offline`: sin sesión
ni progreso). No registra nada en el panel ni vence. Un usuario y contraseña que no son del tema entran como siempre.

