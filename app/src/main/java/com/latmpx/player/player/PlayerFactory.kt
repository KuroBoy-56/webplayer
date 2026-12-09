package com.latmpx.player.player

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory
import com.latmpx.player.data.Net

/**
 * ExoPlayer de la app (pantalla completa y miniatura de TV en vivo): el mismo armado en los dos, así el canal que
 * suena en la miniatura pasa a pantalla completa y vuelve sin cerrarse ni reconectar (LiveHandoff).
 */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
object PlayerFactory {
    fun build(ctx: Context, live: Boolean): ExoPlayer {
        // FFmpeg entra cuando el equipo no tiene decodificador para ese audio (Dolby, DTS...)
        val renderers = DefaultRenderersFactory(ctx)
            .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)
            .setEnableDecoderFallback(true) // si el decodificador por hardware no puede (4K/HEVC/10 bits), prueba el siguiente

        val http = OkHttpDataSource.Factory(Net.client).setUserAgent(Net.UA)
        // películas y capítulos MP4: el índice (moov) que otro equipo dejó en la VPS / VDS (SharedIndex)
        val data = DefaultDataSource.Factory(ctx, SharedIndexDataSource.Factory(http))
        val extractors = DefaultExtractorsFactory()
            .setConstantBitrateSeekingEnabled(true)          // AVI, MP3 y TS sin índice se pueden adelantar
            .setConstantBitrateSeekingAlwaysEnabled(true)
            .setTsExtractorFlags(DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES or DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS)

        val load = DefaultLoadControl.Builder()
            // búfer amplio para 4K (alto bitrate) sin tardar en arrancar
            .setBufferDurationsMs(if (live) 15_000 else 30_000, if (live) 40_000 else 120_000, 1_500, 3_000)
            .setBackBuffer(if (live) 0 else 20_000, true)
            .build()

        return ExoPlayer.Builder(ctx, renderers)
            .setMediaSourceFactory(DefaultMediaSourceFactory(data, extractors))
            .setTrackSelector(DefaultTrackSelector(ctx))
            .setLoadControl(load)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
            .setHandleAudioBecomingNoisy(true)
            .setSeekBackIncrementMs(10_000)
            .setSeekForwardIncrementMs(10_000)
            .build()
    }
}

/**
 * El canal en vivo que pasa de la miniatura a la pantalla completa y de vuelta: el mismo ExoPlayer, sin cerrarlo
 * ni volver a pedir el canal (como Roku y Vega). Un solo reproductor a la vez: si nadie lo toma en 15 s se libera.
 */
object LiveHandoff {
    class Held(val player: ExoPlayer, val channelId: Int, val alt: Int)

    private var held: Held? = null
    private val main = Handler(Looper.getMainLooper())
    private val expire = Runnable { drop() }

    fun give(h: Held) {
        drop()
        held = h
        main.postDelayed(expire, 15_000)
    }

    /** el reproductor del canal [channelId] si todavía sirve; cualquier otro se libera */
    fun take(channelId: Int? = null): Held? {
        val h = held ?: return null
        held = null
        main.removeCallbacks(expire)
        val ok = (channelId == null || h.channelId == channelId) &&
            h.player.playerError == null && h.player.playbackState != Player.STATE_IDLE
        if (!ok) h.player.release()
        return h.takeIf { ok }
    }

    fun drop() {
        main.removeCallbacks(expire)
        held?.player?.release()
        held = null
    }
}
