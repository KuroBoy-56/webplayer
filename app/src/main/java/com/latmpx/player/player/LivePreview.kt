package com.latmpx.player.player

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.latmpx.player.data.Item
import com.latmpx.player.data.Session
import com.latmpx.player.data.Xtream

/**
 * Reproductor de canal en vivo dentro de la pantalla (miniatura del celular y vista previa de la TV):
 * el mismo armado que la pantalla completa (PlayerFactory). Prueba los mismos formatos (m3u8 / ts). Al agrandar el
 * canal, el reproductor pasa a la pantalla completa (handOff) y al volver regresa aquí (adopt): no se corta ni reconecta.
 * Se libera al salir de TV en vivo o al pasar la app a segundo plano.
 */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
class LivePreview(private val ctx: Context) {
    var player by mutableStateOf<ExoPlayer?>(null)
        private set
    /** canal cuya imagen ya se está viendo */
    var showingId by mutableIntStateOf(-1)
        private set
    /** el canal no se pudo reproducir con ningún formato */
    var failedId by mutableIntStateOf(-1)
        private set
    /** canal cargado (aunque todavía no se vea imagen) */
    var channelId = -1
        private set
    private var urls: List<String> = emptyList()
    private var alt = 0
    private var name = ""

    private val listener = object : Player.Listener {
        override fun onRenderedFirstFrame() { showingId = channelId }
        override fun onPlayerError(error: PlaybackException) {
            showingId = -1
            val p = player ?: return
            if (alt + 1 < urls.size) { alt++; load(p) } else failedId = channelId
        }
    }

    fun play(s: Session, ch: Item) {
        if (channelId == ch.id && player != null) return
        channelId = ch.id
        name = ch.name
        showingId = -1
        failedId = -1
        urls = Xtream.liveUrls(s, ch.id)
        alt = 0
        val p = player ?: build().also { player = it }
        load(p)
    }

    private fun load(p: ExoPlayer) {
        val u = urls.getOrNull(alt) ?: return
        val mime = when {
            u.endsWith(".m3u8", true) -> MimeTypes.APPLICATION_M3U8
            u.endsWith(".ts", true) -> MimeTypes.VIDEO_MP2T
            else -> null
        }
        p.setMediaItem(MediaItem.Builder().setUri(u).setMimeType(mime).setMediaMetadata(MediaMetadata.Builder().setTitle(name).build()).build())
        p.prepare()
        p.playWhenReady = true
    }

    // contexto de la app: el mismo reproductor sigue en la pantalla completa (otra Activity)
    private fun build(): ExoPlayer = PlayerFactory.build(ctx.applicationContext, live = true).also { it.addListener(listener) }

    /** OK sobre el canal que ya se ve: el reproductor pasa a la pantalla completa tal como está sonando. */
    fun handOff() {
        val p = player ?: return
        if (failedId == channelId) { release(); return }
        p.removeListener(listener)
        LiveHandoff.give(LiveHandoff.Held(p, channelId, alt))
        player = null
        channelId = -1
        showingId = -1
        failedId = -1
    }

    /** De vuelta de la pantalla completa: el canal que sonaba ahí sigue aquí. Devuelve su id (null = no había). */
    fun adopt(s: Session): Int? {
        val h = LiveHandoff.take() ?: return null
        release()
        h.player.addListener(listener)
        h.player.playWhenReady = true
        player = h.player
        channelId = h.channelId
        urls = Xtream.liveUrls(s, h.channelId)
        alt = h.alt
        showingId = if (h.player.playbackState == Player.STATE_READY) h.channelId else -1
        return h.channelId
    }

    fun release() {
        player?.release()
        player = null
        channelId = -1
        showingId = -1
        failedId = -1
    }
}
