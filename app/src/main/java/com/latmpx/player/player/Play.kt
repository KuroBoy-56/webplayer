package com.latmpx.player.player
import com.latmpx.player.tr
import com.latmpx.player.R

import android.content.Context
import android.content.Intent
import com.latmpx.player.data.Episode
import com.latmpx.player.data.Item
import com.latmpx.player.data.Kind

/** Entrada de la lista de reproducción (siguiente episodio o canal anterior/siguiente). */
data class QueueEntry(val id: Int, val title: String, val key: String, val poster: String, val ext: String)

object Play {
    const val X_KIND = "kind"
    const val X_INDEX = "index"
    const val X_IDS = "ids"
    const val X_TITLES = "titles"
    const val X_KEYS = "keys"
    const val X_POSTERS = "posters"
    const val X_EXTS = "exts"
    const val X_EXTRA = "extra"
    /** título con el que se guarda el progreso en el panel (nombre de la película o de la serie) */
    const val X_SAVE_TITLE = "save_title"
    const val X_SAVE_POSTER = "save_poster"
    const val X_CATEGORY = "category"
    /** descargas: archivo del equipo de cada entrada (misma posición que la lista) */
    const val X_FILES = "files"
    /** TV en vivo desde la miniatura: entra directo a imagen en imagen */
    const val X_PIP = "pip"
    /** «Desde el inicio» de la ficha: el primero empieza en 0 aunque tenga avance guardado */
    const val X_FROM_START = "from_start"
    /** canales: el id de guía (epg_channel_id) de cada uno, para la guía del panel en el reproductor */
    const val X_EPGS = "epgs"
    /** canal: el nombre de la carpeta (arriba de la lista de canales dentro del canal) */
    const val X_FOLDER = "folder"
    /** nombres de las carpetas de TV en vivo (AppState los deja al cargar el catálogo): id -> nombre */
    @Volatile var liveFolders: Map<String, String> = emptyMap()

    /** descargas sin internet: película sola o los episodios descargados de una serie (pasa al siguiente) */
    fun offline(ctx: Context, list: List<com.latmpx.player.data.Downloads.Entry>, index: Int) {
        if (list.isEmpty()) return
        val e = list[index.coerceIn(0, list.lastIndex)]
        val kind = e.kind
        ctx.startActivity(Intent(ctx, PlayerActivity::class.java).apply {
            putExtra(X_KIND, kind.name)
            putExtra(X_INDEX, index.coerceIn(0, list.lastIndex))
            putExtra(X_IDS, list.map { it.id }.toIntArray())
            putExtra(X_TITLES, list.map { if (it.kind == Kind.SERIES) "${it.seriesName} · T${it.season} E${it.episode} · ${it.title}" else it.title }.toTypedArray())
            putExtra(X_KEYS, list.map { it.key }.toTypedArray())
            putExtra(X_POSTERS, list.map { it.poster }.toTypedArray())
            putExtra(X_EXTS, list.map { it.ext }.toTypedArray())
            putExtra(X_FILES, list.map { com.latmpx.player.data.Downloads.file(it).absolutePath }.toTypedArray())
            putExtra(X_SAVE_TITLE, if (kind == Kind.SERIES) e.seriesName else e.title)
        })
    }

    /** tema de prueba: un video del panel (carpeta player) por su dirección, sin sesión ni progreso (como las descargas) */
    fun link(ctx: Context, name: String, url: String) {
        if (url.isBlank()) return
        ctx.startActivity(Intent(ctx, PlayerActivity::class.java).apply {
            putExtra(X_KIND, Kind.MOVIE.name)
            putExtra(X_INDEX, 0)
            putExtra(X_IDS, intArrayOf(0))
            putExtra(X_TITLES, arrayOf(name))
            putExtra(X_KEYS, arrayOf("review:$url"))
            putExtra(X_POSTERS, arrayOf(""))
            putExtra(X_EXTS, arrayOf(url.substringBefore('?').substringAfterLast('.', "mp4")))
            putExtra(X_FILES, arrayOf(url))
            putExtra(X_SAVE_TITLE, name)
        })
    }

    fun movie(ctx: Context, item: Item, ext: String, fromStart: Boolean = false) =
        start(ctx, Kind.MOVIE, listOf(QueueEntry(item.id, item.name, item.key, item.poster, ext.ifEmpty { item.ext })), 0, "", item.name, item.poster, item.categoryId,
            fromStart = fromStart)

    /** episodio: la lista incluye los siguientes de la temporada para pasar al siguiente automáticamente */
    fun episode(ctx: Context, series: Item, eps: List<Episode>, index: Int) =
        start(ctx, Kind.SERIES, eps.map { e ->
            QueueEntry(e.id, tr(R.string.ep_short, series.name, e.season, e.num) + (if (e.title.isNotBlank() && !e.title.contains(series.name)) " · ${e.title}" else ""),
                "series:${series.id}:${e.id}", e.image.ifEmpty { series.poster }, e.ext)
        }, index, series.key, series.name, series.poster, series.categoryId)

    /** canal: la lista completa de la categoría permite cambiar de canal con arriba/abajo o CH+/CH- */
    fun live(ctx: Context, channels: List<Item>, index: Int, pip: Boolean = false, folder: String = "") =
        start(ctx, Kind.LIVE, channels.map { QueueEntry(it.id, it.name, it.key, it.poster, "") }, index, "", "", "", "", pip, epgs = channels.map { it.epgId }, folder = folder)

    private fun start(ctx: Context, kind: Kind, q: List<QueueEntry>, index: Int, extra: String, saveTitle: String, savePoster: String, category: String,
                      pip: Boolean = false, fromStart: Boolean = false, epgs: List<String>? = null, folder: String = "") {
        // un intent no aguanta listas enormes: se envía una ventana alrededor del elegido
        val from = (index - 300).coerceAtLeast(0)
        val win = q.subList(from, (index + 300).coerceAtMost(q.size))
        if (com.latmpx.player.data.Store.externalPlayer) {
            LiveHandoff.drop() // el canal se abre en otra app: la miniatura no queda sonando
            val qv = win[index - from]
            val s0 = com.latmpx.player.data.Store.session()!!
            // el protocolo con el que este servidor ya entregó video (http / https)
            val s = if (com.latmpx.player.data.Store.streamFlip) s0.copy(base = com.latmpx.player.data.Xtream.otherScheme(s0.base)) else s0
            val url = when (kind) {
                com.latmpx.player.data.Kind.MOVIE -> com.latmpx.player.data.Xtream.movieUrl(s, qv.id, qv.ext)
                com.latmpx.player.data.Kind.SERIES -> com.latmpx.player.data.Xtream.episodeUrl(s, qv.id, qv.ext)
                com.latmpx.player.data.Kind.LIVE -> com.latmpx.player.data.Xtream.liveUrls(s, qv.id).first()
            }
            val intent = Intent(Intent.ACTION_VIEW)
            intent.setDataAndType(android.net.Uri.parse(url), "video/*")
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                ctx.startActivity(intent)
            } catch (e: Exception) {
                android.widget.Toast.makeText(ctx, tr(R.string.no_external_player), android.widget.Toast.LENGTH_SHORT).show()
            }
            return
        }
        ctx.startActivity(Intent(ctx, PlayerActivity::class.java).apply {
            putExtra(X_KIND, kind.name)
            putExtra(X_INDEX, index - from)
            putExtra(X_IDS, win.map { it.id }.toIntArray())
            putExtra(X_TITLES, win.map { it.title }.toTypedArray())
            putExtra(X_KEYS, win.map { it.key }.toTypedArray())
            putExtra(X_POSTERS, win.map { it.poster }.toTypedArray())
            putExtra(X_EXTS, win.map { it.ext }.toTypedArray())
            putExtra(X_EXTRA, extra)
            putExtra(X_SAVE_TITLE, saveTitle)
            putExtra(X_SAVE_POSTER, savePoster)
            putExtra(X_CATEGORY, category)
            putExtra(X_PIP, pip)
            putExtra(X_FROM_START, fromStart)
            if (epgs != null) putExtra(X_EPGS, epgs.subList(from, from + win.size).toTypedArray())
            putExtra(X_FOLDER, folder)
        })
    }
}
