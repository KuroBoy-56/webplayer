package com.latmpx.player.player
import com.latmpx.player.R

import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.ui.CaptionStyleCompat
import androidx.core.os.LocaleListCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.latmpx.player.Device
import com.latmpx.player.data.Cloud
import com.latmpx.player.data.Kind
import com.latmpx.player.data.Progress
import com.latmpx.player.data.Session
import com.latmpx.player.data.Store
import com.latmpx.player.data.Xtream
import kotlinx.coroutines.launch
import androidx.lifecycle.lifecycleScope

/**
 * Reproductor nativo con ExoPlayer (Media3).
 * - Decodificador FFmpeg para audio que el equipo no soporta (AC3, E-AC3, DTS, TrueHD, MP2...): ya no hace falta convertir en el hosting.
 * - Pistas de audio y subtítulos desde el botón de ajustes; por defecto el idioma del equipo (o el último elegido a mano).
 * - Series: pasa solo al siguiente episodio. Canales: arriba/abajo o CH+/CH- cambian de canal.
 * - Si la conexión se corta (algo común en IPTV), retoma donde iba.
 */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
class PlayerActivity : ComponentActivity() {
    companion object {
        /** reproductores abiertos (también en ventana flotante): una orden de borrar la caché espera a que se cierren */
        @Volatile @JvmStatic var open = 0
    }

    override fun attachBaseContext(newBase: android.content.Context) = super.attachBaseContext(com.latmpx.player.ui.components.tvContext(com.latmpx.player.Lang.wrap(newBase)))

    private lateinit var player: ExoPlayer
    private lateinit var view: PlayerView
    private lateinit var ui2: PlayerUiModel
    private var tv = false
    private lateinit var pip: PlayerPip
    /** abierto con el botón de imagen en imagen de TV en vivo: entra a la ventanita al mostrarse */
    private var pipOnStart = false
    private lateinit var selector: DefaultTrackSelector
    private val ui = Handler(Looper.getMainLooper())

    private lateinit var session: Session
    /** ya se probó el otro protocolo (http / https) para este reproductor */
    private var schemeFlipped = false
    private lateinit var kind: Kind
    private lateinit var queue: List<QueueEntry>
    private var extra = ""
    private var saveTitle = ""
    private var savePoster = ""
    private var category = ""
    /** descargas: clave -> archivo del equipo (sin internet, sin sesión y sin progreso en el panel) */
    private var files: Map<String, String> = emptyMap()
    private val offline: Boolean get() = files.isNotEmpty()
    /** para canales: qué dirección alternativa (m3u8 / ts / sin extensión) se está usando en cada canal */
    private val liveAlt = HashMap<Int, Int>()
    private var retries = 0
    private var lastRetryAt = 0L
    /** servidor del inicio (antes de probar el otro protocolo): se vuelve a él si el otro rechaza la conexión */
    private var firstBase = ""
    private var schemeReverted = false
    /** película o capítulo que el reproductor no pudo leer: veces que se volvió a pedir y lo que mandó el servidor */
    private var pageRetries = 0
    private var lastProbe: StreamProbe.Result? = null
    private var userPickedTracks = false
    /** última tecla del control (que no sea Atrás): para saber si el usuario está usando los controles */
    private var lastUserKey = 0L
    /** «Desde el inicio» de la ficha: el primero empieza en 0 */
    private var fromStart = false
    /** canales: id de guía de cada uno (para la guía del panel) y la consulta de la guía en curso */
    private var epgIds: Array<String> = emptyArray()
    private var epgJob: kotlinx.coroutines.Job? = null
    /** TV en vivo: el reproductor vino de la miniatura (LiveHandoff) y al salir vuelve a ella sin cortar */
    private var handedIn = false
    private var handedBack = false

    override fun onCreate(savedInstanceState: Bundle?) {
        open++
        super.onCreate(savedInstanceState)
        val localFiles = intent.getStringArrayExtra(Play.X_FILES)
        session = Store.session() ?: if (localFiles != null) Session("", "", "", "", "") else run { finish(); return }
        // el protocolo con el que este servidor ya entregó video (http / https) va primero
        if (localFiles == null && Store.streamFlip && session.base.isNotEmpty()) session = session.copy(base = Xtream.otherScheme(session.base))
        firstBase = session.base
        kind = runCatching { Kind.valueOf(intent.getStringExtra(Play.X_KIND) ?: "") }.getOrDefault(Kind.MOVIE)
        val ids = intent.getIntArrayExtra(Play.X_IDS) ?: IntArray(0)
        val titles = intent.getStringArrayExtra(Play.X_TITLES) ?: emptyArray()
        val keys = intent.getStringArrayExtra(Play.X_KEYS) ?: emptyArray()
        val posters = intent.getStringArrayExtra(Play.X_POSTERS) ?: emptyArray()
        val exts = intent.getStringArrayExtra(Play.X_EXTS) ?: emptyArray()
        extra = intent.getStringExtra(Play.X_EXTRA).orEmpty()
        pipOnStart = intent.getBooleanExtra(Play.X_PIP, false)
        fromStart = intent.getBooleanExtra(Play.X_FROM_START, false)
        epgIds = intent.getStringArrayExtra(Play.X_EPGS) ?: emptyArray()
        saveTitle = intent.getStringExtra(Play.X_SAVE_TITLE).orEmpty()
        savePoster = intent.getStringExtra(Play.X_SAVE_POSTER).orEmpty()
        category = intent.getStringExtra(Play.X_CATEGORY).orEmpty()
        queue = ids.indices.map { i -> QueueEntry(ids[i], titles.getOrElse(i) { "" }, keys.getOrElse(i) { "" }, posters.getOrElse(i) { "" }, exts.getOrElse(i) { "" }) }
        if (queue.isEmpty()) { finish(); return }
        if (localFiles != null) files = queue.indices.associate { i -> queue[i].key to localFiles.getOrElse(i) { "" } }
        val start = intent.getIntExtra(Play.X_INDEX, 0).coerceIn(0, queue.lastIndex)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }

        tv = Device.isTv(this)
        // el canal que ya suena en la miniatura de TV en vivo: el mismo reproductor, sin volver a pedirlo
        val held = if (kind == Kind.LIVE && localFiles == null) LiveHandoff.take(queue[start].id) else null
        held?.let { liveAlt[it.channelId] = it.alt }
        handedIn = held != null
        buildPlayer(queue[start], held?.player)
        pip = PlayerPip(this, player, tv).also { it.register() }
        ui2 = PlayerUiModel(player, kind == Kind.LIVE, tv).apply {
            episodes = if (kind == Kind.SERIES) queue.map { q -> q.title.removePrefix(saveTitle).trim().trimStart('·').trim().ifEmpty { q.title } } else emptyList()
            channels = if (kind == Kind.LIVE) queue.map { it.title } else emptyList()
            if (kind == Kind.LIVE) {
                liveItems = queue.mapIndexed { j, e -> com.latmpx.player.data.Item(e.id, e.title, e.poster, Kind.LIVE, epgId = epgIds.getOrElse(j) { "" }) }
                folder = intent.getStringExtra(Play.X_FOLDER).orEmpty()
            }
            resize = Store.resizeMode
            // reproductor de la miniatura: ya está sonando (sus avisos de «reproduciendo» ya pasaron)
            if (handedIn) { playing = player.isPlaying; buffering = player.playbackState == Player.STATE_BUFFERING }
        }
        buildUi()
        view.player = player
        applyTitle(start)

        val startPos = if (fromStart) 0L else resumePosition(queue[start])
        if (handedIn) {
            // los demás canales alrededor del que ya suena (insertarlos no lo detiene)
            player.addMediaItems(0, queue.subList(0, start).map { mediaItem(it) })
            player.addMediaItems(queue.subList(start + 1, queue.size).map { mediaItem(it) })
        } else {
            player.setMediaItems(queue.map { mediaItem(it) }, start, startPos)
            player.prepare()
        }
        player.playWhenReady = true
        if (kind != Kind.LIVE) startPos.takeIf { it > 0 }?.let { showToast(getString(R.string.resuming_from, fmt(it))) }
        ui.post(saver)
    }

    /* ---------------- interfaz ---------------- */

    private fun buildUi() {
        view = PlayerView(this).apply {
            useController = false // controles propios estilo Netflix (PlayerUi.kt)
            setKeepContentOnPlayerReset(true)
            resizeMode = Store.resizeMode
            setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER)
            setBackgroundColor(Color.BLACK)
            // subtítulos grandes, blancos con borde, como Netflix
            subtitleView?.apply {
                setStyle(CaptionStyleCompat(Color.WHITE, Color.TRANSPARENT, Color.TRANSPARENT, CaptionStyleCompat.EDGE_TYPE_OUTLINE, Color.BLACK, Typeface.DEFAULT_BOLD))
                setFractionalTextSize(if (tv) 0.055f else 0.065f)
                setBottomPaddingFraction(0.08f)
            }
            isFocusable = false
        }
        val actions = PlayerActions(
            back = { finish() },
            next = { if (player.hasNextMediaItem()) { saveProgress(force = true); player.seekToNextMediaItem(); player.play() } },
            pickEpisode = { i -> saveProgress(force = true); player.seekTo(i, C.TIME_UNSET); player.prepare(); player.play() },
            zap = { d -> zap(d) },
            resize = { r -> view.resizeMode = r; ui2.resize = r; Store.resizeMode = r },
            pip = if (pip.supported) ({ ui2.panel = null; pip.enter() }) else null,
        )
        setContent {
            Box(Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black)) {
                AndroidView(factory = { view }, modifier = Modifier.fillMaxSize())
                // los controles en el mismo lienzo de la TV que el resto de la app (480p a 4K)
                com.latmpx.player.ui.components.TvCanvas(tv) { PlayerOverlay(ui2, actions) }
            }
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    ui2.panel != null -> { ui2.panel = null; ui2.poke() }
                    ui2.locked -> { ui2.poke() }
                    // canal en la TV: Atrás primero cierra la guía del canal (vuelve a la lista), después esconde la lista y la
                    // información; sin nada a la vista, sale del canal
                    tv && ui2.live && ui2.visible && ui2.liveList && ui2.guideFor >= 0 -> { ui2.guideFor = -1; ui2.poke() }
                    tv && ui2.live && ui2.visible -> { ui2.visible = false; ui2.liveList = false; ui2.guideFor = -1 }
                    // TV: el primer Atrás solo oculta los controles si el video se está viendo y el usuario los
                    // estaba usando. Con el canal cargando, reconectando o con error, sale directo: antes los
                    // controles volvían a aparecer con cada reintento y Atrás nunca salía del canal (deportes).
                    tv && ui2.visible && player.isPlaying && System.currentTimeMillis() - lastUserKey < 8_000 -> ui2.visible = false
                    // película o capítulo: se pregunta antes de salir (PlayerNext.kt); en vivo sale directo
                    !ui2.live -> ui2.askExit = true
                    else -> finish()
                }
            }
        })
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun showToast(t: String) { if (::ui2.isInitialized) ui2.toast = t }

    /** título grande (película, serie o canal) y debajo temporada/episodio */
    private fun applyTitle(i: Int) {
        val q = queue.getOrNull(i) ?: return
        if (kind == Kind.SERIES && saveTitle.isNotEmpty() && q.title.startsWith(saveTitle)) {
            ui2.title = saveTitle
            ui2.subtitle = q.title.removePrefix(saveTitle).trim().trimStart('·').trim()
        } else { ui2.title = q.title; ui2.subtitle = "" }
        ui2.index = i
        ui2.hasNext = kind == Kind.SERIES && i < queue.lastIndex
        loadEpg(i)
    }

    /**
     * Canal: el programa que está en sintonía debajo del nombre, como Roku y Vega. Primero la guía del servidor IPTV
     * (get_short_epg) y, si no trae nada, la del panel (epg.php, por el id de guía y el nombre del canal).
     */
    private fun loadEpg(i: Int) {
        if (kind != Kind.LIVE) return
        val q = queue.getOrNull(i) ?: return
        ui2.epg = emptyList()
        epgJob?.cancel()
        epgJob = lifecycleScope.launch {
            var list = runCatching { Xtream.shortEpg(session, q.id, 4) }.getOrDefault(emptyList())
            if (list.isEmpty()) {
                val items = queue.mapIndexed { j, e -> com.latmpx.player.data.Item(e.id, e.title, e.poster, Kind.LIVE, epgId = epgIds.getOrElse(j) { "" }) }
                list = runCatching { com.latmpx.player.data.PanelEpg.guide(items[i], items.subList(i, minOf(items.size, i + 400))) }.getOrDefault(emptyList())
            }
            val now = System.currentTimeMillis()
            if (::player.isInitialized && player.currentMediaItemIndex == i) ui2.epg = list
            val cur = list.firstOrNull { it.start <= now && it.end > now } ?: return@launch
            val hm = java.text.SimpleDateFormat("HH:mm", java.util.Locale.getDefault())
            if (::player.isInitialized && player.currentMediaItemIndex == i) ui2.subtitle = getString(R.string.epg_now_line, hm.format(cur.start), hm.format(cur.end), cur.title)
        }
    }

    /* ---------------- reproductor ---------------- */

    private fun buildPlayer(first: QueueEntry, held: ExoPlayer?) {
        // canales en vivo con el contexto de la app: el reproductor puede volver a la miniatura de TV en vivo
        player = held ?: PlayerFactory.build(if (kind == Kind.LIVE) applicationContext else this, kind == Kind.LIVE)
        selector = player.trackSelector as DefaultTrackSelector
        selector.setParameters(selector.buildUponParameters().apply {
            setPreferredAudioLanguages(*audioLanguages(first).toTypedArray())
            val sub = Store.subLang
            if (sub.isNullOrEmpty()) setIgnoredTextSelectionFlags(C.SELECTION_FLAG_DEFAULT) // subtítulos apagados salvo los forzados
            else setPreferredTextLanguage(sub)
            setExceedRendererCapabilitiesIfNecessary(true)
            // 4K en cualquier equipo: no se limita la calidad al tamaño de la pantalla ni a lo que el equipo "dice" soportar
            clearViewportSizeConstraints()
            clearVideoSizeConstraints()
            setExceedVideoConstraintsIfNecessary(true)
            setExceedAudioConstraintsIfNecessary(true)
            setAllowVideoNonSeamlessAdaptiveness(true)
            if (tv) setTunnelingEnabled(false)
            setAllowVideoMixedMimeTypeAdaptiveness(true)
            setAllowAudioMixedMimeTypeAdaptiveness(true)
        })

        player.addListener(listener)
    }

    private val listener = object : Player.Listener {
        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            applyTitle(player.currentMediaItemIndex)
            retries = 0
            pageRetries = 0
            lastProbe = null
            if (kind == Kind.LIVE) {
                queue.getOrNull(player.currentMediaItemIndex)?.let { Store.setLastChannel(it.id) }
                showToast(mediaItem?.mediaMetadata?.title?.toString() ?: "")
            } else if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK) {
                queue.getOrNull(player.currentMediaItemIndex)?.let { q ->
                    player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().setPreferredAudioLanguages(*audioLanguages(q).toTypedArray()).build()
                    val pos = resumePosition(q)
                    if (pos > 0) player.seekTo(pos)
                }
            }
        }

        override fun onPlayerError(error: PlaybackException) = handleError(error)

        override fun onTracksChanged(tracks: Tracks) {
            if (::ui2.isInitialized) ui2.tracksRev++
            // si el usuario eligió una pista a mano, se recuerda su idioma para lo siguiente
            if (player.trackSelectionParameters.overrides.isEmpty()) return
            for (g in tracks.groups) {
                if (!g.isSelected) continue
                for (i in 0 until g.length) {
                    if (!g.isTrackSelected(i)) continue
                    val lang = g.getTrackFormat(i).language ?: continue
                    when (g.type) {
                        C.TRACK_TYPE_AUDIO -> {
                            Store.audioLang = lang
                            // (solo si eligió una pista de audio, no subtítulos)
                            if (player.trackSelectionParameters.overrides.keys.any { it.type == C.TRACK_TYPE_AUDIO }) queue.getOrNull(player.currentMediaItemIndex)?.let { pickedAudio[it.key] = lang }
                        }
                        C.TRACK_TYPE_TEXT -> Store.subLang = lang
                    }
                }
            }
            if (tracks.groups.none { it.type == C.TRACK_TYPE_TEXT && it.isSelected }) Store.subLang = null
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (::ui2.isInitialized) { ui2.playing = isPlaying; if (!isPlaying) ui2.poke() }
            // arrancó: se recuerda por qué protocolo entrega el video este servidor (para los siguientes)
            if (isPlaying && !offline) Store.session()?.let { s -> if (s.base.isNotEmpty()) Store.streamFlip = s.base != session.base }
            if (!isPlaying) saveProgress(force = true)
            if (::pip.isInitialized) pip.update()
        }

        override fun onVideoSizeChanged(videoSize: androidx.media3.common.VideoSize) {
            if (::pip.isInitialized) pip.update()
        }

        override fun onPlaybackStateChanged(state: Int) {
            if (::ui2.isInitialized) ui2.buffering = state == Player.STATE_BUFFERING || (state == Player.STATE_IDLE && player.playWhenReady)
        }
    }

    /**
     * idiomas preferidos: el idioma con que se viene viendo este título en cualquier equipo (panel; en series vale para
     * sus otros capítulos), el que el usuario eligió antes y luego los del equipo (español primero si está en español)
     */
    private fun audioLanguages(q: QueueEntry): List<String> {
        val out = ArrayList<String>()
        titleAudio(q).takeIf { it.isNotEmpty() }?.let { out += it }
        Store.audioLang?.let { if (it !in out) out += it }
        val locales = LocaleListCompat.getAdjustedDefault()
        for (i in 0 until locales.size()) locales[i]?.language?.let { if (it !in out) out += it }
        return out
    }

    /** idioma elegido a mano en este equipo para cada título (va al panel con el avance: Roku y Vega siguen en ese idioma) */
    private val pickedAudio = HashMap<String, String>()

    private fun titleAudio(q: QueueEntry): String {
        if (kind == Kind.LIVE) return ""
        pickedAudio[q.key]?.let { return it }
        val p = Cloud.progress(q.key) ?: q.key.split(":").takeIf { it.size == 3 && it[0] == "series" }?.get(1)?.toIntOrNull()?.let { Cloud.seriesProgress(it) }
        return p?.audio.orEmpty()
    }

    private fun mediaItem(q: QueueEntry): MediaItem {
        val local = files[q.key]
        // descarga del equipo o, en el tema de prueba, la dirección del video del panel
        val url = if (local != null) (if (local.startsWith("http", true)) local else Uri.fromFile(java.io.File(local)).toString()) else when (kind) {
            Kind.MOVIE -> Xtream.movieUrl(session, q.id, q.ext)
            Kind.SERIES -> Xtream.episodeUrl(session, q.id, q.ext)
            Kind.LIVE -> Xtream.liveUrls(session, q.id)[liveAlt[q.id] ?: 0]
        }
        return MediaItem.Builder()
            .setUri(url)
            .setMediaId(q.key)
            .setMimeType(mimeFor(url))
            .setMediaMetadata(MediaMetadata.Builder().setTitle(q.title).setArtworkUri(q.poster.takeIf { it.isNotBlank() }?.let(Uri::parse)).build())
            .build()
    }

    private fun mimeFor(url: String): String? = when {
        url.endsWith(".m3u8", true) -> MimeTypes.APPLICATION_M3U8
        url.endsWith(".ts", true) -> MimeTypes.VIDEO_MP2T
        else -> null // MKV, MP4, AVI... los detecta ExoPlayer por el contenido
    }

    /* ---------------- errores ---------------- */

    private fun handleError(e: PlaybackException) {
        val idx = player.currentMediaItemIndex
        val q = queue.getOrNull(idx) ?: return
        // canal en vivo atrasado: se vuelve al directo
        if (e.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) { player.seekToDefaultPosition(); player.prepare(); return }

        val isNetwork = e.errorCode in 2000..2999
        // película o capítulo que el reproductor no puede leer («None of the available extractors could read the stream»):
        // casi siempre el servidor mandó una página (vacía mientras todavía cuenta la conexión anterior, o un aviso de XUI)
        // en lugar del video. Se mira qué mandó: un aviso definitivo de XUI se muestra; una página vacía o pasajera se vuelve
        // a pedir hasta 3 veces (2, 4 y 6 s) en el mismo punto; un video de verdad (formato que el equipo no abre) va al aviso.
        val unreadable = kind != Kind.LIVE && files[q.key] == null &&
            (e.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED || e.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED)
        if (unreadable && pageRetries < 3) {
            val url = player.currentMediaItem?.localConfiguration?.uri?.toString().orEmpty()
            val pos = player.currentPosition
            lifecycleScope.launch {
                val p = if (url.startsWith("http", true)) StreamProbe.check(url) else null
                lastProbe = p
                if (isFinishing || player.currentMediaItemIndex != idx) return@launch
                if (p != null && (p.video || !StreamProbe.transient(p.xui))) { showErrorDialog(q, e); return@launch }
                pageRetries++
                showToast(getString(R.string.reconnecting))
                kotlinx.coroutines.delay(2000L * pageRetries)
                if (isFinishing || player.currentMediaItemIndex != idx) return@launch
                player.seekTo(idx, pos)
                player.prepare()
                player.play()
            }
            return
        }
        // el reproductor se quedó «reproduciendo» sin avanzar (Media3: «Player stuck playing… for 60000 ms», ERROR_CODE_TIMEOUT):
        // se reconecta como un corte de red (en vivo, al directo), no se cierra el canal de una vez
        val stuck = e.errorCode == PlaybackException.ERROR_CODE_TIMEOUT
        if (kind == Kind.LIVE && (isNetwork || e.errorCode in 3000..3999 || e.errorCode in 4000..4999)) {
            // se prueba la siguiente forma de pedir el canal (m3u8 → ts → sin extensión)
            val alt = (liveAlt[q.id] ?: 0) + 1
            if (alt < Xtream.liveUrls(session, q.id).size) {
                liveAlt[q.id] = alt
                player.replaceMediaItem(idx, mediaItem(q))
                player.prepare()
                return
            }
        }
        // el servidor no entrega el video por este protocolo (la sesión quedó en https y el video solo va por
        // http, o al revés): una vez se prueba el otro, en el mismo punto, antes de reintentar o dar el error
        if ((isNetwork || unreadable) && !schemeFlipped && files[q.key] == null && session.base.isNotEmpty()) {
            schemeFlipped = true
            session = session.copy(base = Xtream.otherScheme(session.base))
            val pos = player.currentPosition
            for (i in 0 until player.mediaItemCount) queue.getOrNull(i)?.let { player.replaceMediaItem(i, mediaItem(it)) }
            if (kind == Kind.LIVE) player.seekToDefaultPosition(idx) else player.seekTo(idx, pos)
            player.prepare()
            player.play()
            return
        }
        // corte de conexión o del servidor IPTV: se retoma donde iba (hasta 6 veces seguidas)
        val now = System.currentTimeMillis()
        if (now - lastRetryAt > 120_000) retries = 0
        if ((isNetwork || stuck || e.errorCode == PlaybackException.ERROR_CODE_UNSPECIFIED) && retries < 6) {
            retries++
            lastRetryAt = now
            val pos = player.currentPosition
            // el otro protocolo rechaza la conexión (https en el puerto 443 cerrado, certificado no aceptado): los reintentos
            // van por el del inicio, no 6 veces por uno que nunca va a contestar
            if (schemeFlipped && !schemeReverted && refused(e) && firstBase.isNotEmpty() && session.base != firstBase) {
                schemeReverted = true
                session = session.copy(base = firstBase)
                for (i in 0 until player.mediaItemCount) queue.getOrNull(i)?.let { player.replaceMediaItem(i, mediaItem(it)) }
            }
            showToast(getString(R.string.reconnecting))
            ui.postDelayed({
                if (kind == Kind.LIVE) player.seekToDefaultPosition() else player.seekTo(idx, pos)
                player.prepare()
                player.play()
            }, 1500L * retries)
            return
        }
        showErrorDialog(q, e)
    }

    /** conexión rechazada o TLS no aceptado: ese protocolo no lo atiende el servidor */
    private fun refused(e: Throwable): Boolean {
        var c: Throwable? = e
        var depth = 0
        while (c != null && depth++ < 12) {
            if (c is javax.net.ssl.SSLException || (c is java.net.ConnectException && (c.message?.contains("ECONNREFUSED") == true || c.message?.contains("refused", true) == true))) return true
            c = c.cause
        }
        return false
    }

    private fun showErrorDialog(q: QueueEntry, e: PlaybackException) {
        // al panel (Errores de las apps): qué contenido, qué error y el detalle técnico
        com.latmpx.player.data.ErrorReport.report(
            "playback",
            "No se pudo reproducir (${e.errorCodeName}): ${q.title}".take(300),
            "tipo=${kind.name} id=${q.id} ext=${q.ext}" + (if (kind == Kind.LIVE) " intentos=m3u8,ts,sin extensión (último: ${e.errorCodeName})" else "") +
                (lastProbe?.let { " · " + it.describe() } ?: "") + (if (pageRetries > 0) " reintentos=$pageRetries" else "") +
                (if (schemeFlipped) " protocolo=${session.base.substringBefore(':')}" else "") + "\n" +
                (e.cause?.toString().orEmpty()) + "\n" + e.stackTraceToString(),
            "Reproductor",
        )
        if (isFinishing) return
        // el servidor dijo por qué (XUI: vencida, conexiones, canal inexistente…): ese motivo, no el aviso genérico
        lastProbe?.xui?.let { code ->
            AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(R.string.play_failed)
                .setMessage(Xtream.xuiMessage(code))
                .setNegativeButton(R.string.close) { _, _ -> finish() }
                .setOnCancelListener { finish() }
                .show()
            return
        }
        // llegó un archivo de video que el equipo no lee (formato o códec): es aviso de formato, no del servidor
        val decoding = e.errorCode in 4000..4999 || lastProbe?.video == true
        // canal: ya se probó .m3u8, .ts y sin extensión y en ninguna llegó video (el servidor manda una página o un aviso:
        // canal de evento fuera de su hora, caído): se dice eso, no «el archivo está dañado»
        val offAir = kind == Kind.LIVE && e.errorCode in 3000..3999
        // «Abrir en VLC» solo con el reproductor externo elegido en Ajustes; con el interno (ExoPlayer, el de siempre)
        // solo el aviso y «Cerrar»: se vuelve a la pantalla de antes (Deportes, TV en vivo…) con el foco donde estaba
        val ext = com.latmpx.player.data.Store.externalPlayer
        val dlg = AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle(R.string.play_failed)
            .setMessage(
                getString(
                    if (offAir) R.string.live_not_streaming
                    else if (decoding) (if (ext) R.string.play_failed_decoder else R.string.play_failed_decoder_plain)
                    else (if (ext) R.string.play_failed_server else R.string.play_failed_server_plain),
                ),
            )
        // ya se probó solo (el otro protocolo y 6 reconexiones): sin «Reintentar»
        if (ext) dlg.setNeutralButton(R.string.open_in_vlc) { _, _ -> openVlc(player.currentMediaItem?.localConfiguration?.uri?.toString().orEmpty(), q.title) }
        dlg.setNegativeButton(R.string.close) { _, _ -> finish() }
            .setOnCancelListener { finish() } // Atrás sobre el aviso sale del reproductor
            .show()
    }

    /** Último recurso: VLC. Si no está instalado se abre la tienda (Play Store / tienda del TV). */
    private fun openVlc(url: String, name: String) {
        if (url.isEmpty()) return
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(url), "video/*").setPackage("org.videolan.vlc").putExtra("title", name)
        try {
            startActivity(i)
        } catch (e: ActivityNotFoundException) {
            try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=org.videolan.vlc"))) }
            catch (e: ActivityNotFoundException) { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=org.videolan.vlc"))) }
        }
    }

    /* ---------------- progreso ---------------- */

    private fun resumePosition(q: QueueEntry): Long {
        if (kind == Kind.LIVE) return C.TIME_UNSET
        if (offline) {
            val d = com.latmpx.player.data.Downloads.get(q.key) ?: return 0
            return if (d.position > 30_000 && (d.duration <= 0 || d.position < d.duration * 0.95)) d.position else 0
        }
        val p = Cloud.progress(q.key) ?: return 0
        // como Roku y Vega: con más de 5 s vistos se continúa (y hasta el 95 %)
        return if (p.position > 5_000 && (p.duration <= 0 || p.position < p.duration * 0.95)) p.position else 0
    }

    /** Guarda en el panel con el formato de la web: película por nombre; serie una entrada por serie. */
    private fun saveProgress(force: Boolean = false) {
        if (kind == Kind.LIVE || !::player.isInitialized) return
        val q = queue.getOrNull(player.currentMediaItemIndex) ?: return
        val pos = player.currentPosition
        val dur = player.duration.takeIf { it != C.TIME_UNSET && it > 0 } ?: 0
        if (pos < 5_000) return
        if (offline) { com.latmpx.player.data.Downloads.savePosition(q.key, pos, dur); return }
        val url = player.currentMediaItem?.localConfiguration?.uri?.toString().orEmpty()
        Cloud.saveProgress(
            Progress(
                key = q.key, title = saveTitle.ifEmpty { q.title }, label = q.title,
                poster = savePoster.ifEmpty { q.poster }, position = pos, duration = dur,
                updated = System.currentTimeMillis(), url = url, categoryId = category, audio = titleAudio(q),
            ),
            force,
            audioPicked = pickedAudio.containsKey(q.key),
        )
    }

    private val saver = object : Runnable {
        override fun run() {
            if (::player.isInitialized && player.isPlaying) saveProgress()
            ui.postDelayed(this, 10_000)
        }
    }

    /* ---------------- control remoto ---------------- */

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (!::ui2.isInitialized) return super.dispatchKeyEvent(event)
        val k = event.keyCode
        if (event.action == KeyEvent.ACTION_DOWN && k != KeyEvent.KEYCODE_BACK) lastUserKey = System.currentTimeMillis()
        // canal en la TV (como Roku y Vega): sin pausa. OK muestra solo la información del canal (canal, hora y guía);
        // izquierda, la lista de canales de la carpeta; arriba / abajo cambian de canal; Atrás oculta lo que esté abierto
        // y, sin nada abierto, sale del canal (handleOnBackPressed)
        if (tv && kind == Kind.LIVE && event.action == KeyEvent.ACTION_DOWN) {
            when (k) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK, KeyEvent.KEYCODE_MEDIA_PLAY, KeyEvent.KEYCODE_MEDIA_PAUSE -> return true
            }
            // con la lista de canales abierta, las flechas y OK recorren y eligen en la lista
            if (ui2.panel == null && !(ui2.visible && ui2.liveList)) {
                when (k) {
                    KeyEvent.KEYCODE_DPAD_UP -> { zap(-1); if (ui2.visible) ui2.poke(); return true }
                    KeyEvent.KEYCODE_DPAD_DOWN -> { zap(1); if (ui2.visible) ui2.poke(); return true }
                    KeyEvent.KEYCODE_DPAD_LEFT -> { ui2.liveList = true; ui2.poke(); ui2.focusTick++; return true }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> { if (ui2.visible) ui2.poke(); return true }
                    KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                        // OK: solo la información del canal (sin la lista); se esconde con Atrás o sola a los 8 s
                        if (!ui2.visible) ui2.liveList = false
                        ui2.poke()
                        return true
                    }
                }
            }
        }
        if (event.action == KeyEvent.ACTION_DOWN) {
            // teclas multimedia del control: siempre
            when (k) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> { ui2.toggle(); return true }
                KeyEvent.KEYCODE_MEDIA_PLAY -> { player.play(); ui2.poke(); return true }
                KeyEvent.KEYCODE_MEDIA_PAUSE -> { player.pause(); ui2.poke(); return true }
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> if (kind != Kind.LIVE) { player.seekForward(); ui2.seekHint = "10 s »"; return true }
                KeyEvent.KEYCODE_MEDIA_REWIND -> if (kind != Kind.LIVE) { player.seekBack(); ui2.seekHint = "« 10 s"; return true }
                KeyEvent.KEYCODE_MEDIA_NEXT -> if (kind == Kind.SERIES && player.hasNextMediaItem()) { player.seekToNextMediaItem(); return true }
                KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_PAGE_UP -> if (kind == Kind.LIVE) { zap(-1); return true }
                KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_PAGE_DOWN -> if (kind == Kind.LIVE) { zap(1); return true }
            }
            // controles escondidos: el control remoto no navega, actúa directo (como Netflix en TV)
            if (!ui2.visible && ui2.panel == null) {
                when (k) {
                    KeyEvent.KEYCODE_DPAD_LEFT -> if (kind != Kind.LIVE) { player.seekBack(); ui2.seekHint = "« 10 s"; return true }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> if (kind != Kind.LIVE) { player.seekForward(); ui2.seekHint = "10 s »"; return true }
                    KeyEvent.KEYCODE_DPAD_UP -> if (kind == Kind.LIVE) { zap(-1); return true }
                    KeyEvent.KEYCODE_DPAD_DOWN -> if (kind == Kind.LIVE) { zap(1); return true }
                }
                if (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER ||
                    k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN || k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT) {
                    ui2.poke(); ui2.focusTick++; return true
                }
            } else if (k != KeyEvent.KEYCODE_BACK) ui2.poke()
        }
        return super.dispatchKeyEvent(event)
    }

    private fun zap(dir: Int) {
        val n = player.mediaItemCount
        if (n < 2) return
        val next = ((player.currentMediaItemIndex + dir) % n + n) % n
        player.seekTo(next, C.TIME_UNSET)
        player.prepare()
        player.play()
        // TV: el canal nuevo un momento arriba (número y nombre), sin abrir el panel
        if (tv) queue.getOrNull(next)?.let { showToast("${next + 1}  ${it.title}") }
    }

    /* ---------------- ciclo de vida ---------------- */

    override fun onResume() {
        super.onResume()
        com.latmpx.player.data.ErrorReport.inPlayer = true
        if (pipOnStart && ::pip.isInitialized) {
            pipOnStart = false
            pip.enter()
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // teléfono: al salir con el botón de inicio sigue en ventana flotante
        if (::pip.isInitialized) pip.onUserLeaveHint()
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: android.content.res.Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        if (::ui2.isInitialized) { ui2.visible = !isInPictureInPictureMode; ui2.panel = null }
        // se cerró la ventanita con la X (la actividad queda detenida): se sale del reproductor
        if (!isInPictureInPictureMode && lifecycle.currentState == androidx.lifecycle.Lifecycle.State.CREATED) finish()
    }

    override fun onPause() {
        super.onPause()
        if (isFinishing) handBack()
    }

    /**
     * Se sale de la pantalla completa de un canal que vino de la miniatura: el mismo reproductor vuelve a TV en vivo
     * con el canal que suena (aunque se haya cambiado aquí), sin cortar ni reconectar. Va en onPause porque TV en vivo
     * vuelve a primer plano antes de que esta pantalla se detenga.
     */
    private fun handBack() {
        if (!handedIn || handedBack || !::player.isInitialized) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode) return
        if (player.playerError != null || player.playbackState == Player.STATE_IDLE) return
        val i = player.currentMediaItemIndex
        val q = queue.getOrNull(i) ?: return
        handedBack = true
        ui.removeCallbacksAndMessages(null)
        epgJob?.cancel()
        view.player = null
        player.removeListener(listener)
        if (i + 1 < player.mediaItemCount) player.removeMediaItems(i + 1, player.mediaItemCount)
        if (i > 0) player.removeMediaItems(0, i)
        player.playWhenReady = true
        LiveHandoff.give(LiveHandoff.Held(player, q.id, liveAlt[q.id] ?: 0))
    }

    override fun onStop() {
        super.onStop()
        if (handedBack) return // el reproductor ya es de la miniatura
        saveProgress(force = true)
        if (::player.isInitialized && !(Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode)) player.pause()
    }

    override fun onDestroy() {
        com.latmpx.player.data.ErrorReport.inPlayer = false
        open = (open - 1).coerceAtLeast(0)
        if (::pip.isInitialized) pip.unregister()
        ui.removeCallbacksAndMessages(null)
        if (::player.isInitialized && !handedBack) { saveProgress(force = true); player.release() }
        super.onDestroy()
    }

    private fun fmt(ms: Long): String {
        val s = ms / 1000
        return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s % 3600 / 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
    }
}
