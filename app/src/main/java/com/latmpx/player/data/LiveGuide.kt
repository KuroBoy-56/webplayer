package com.latmpx.player.data

/**
 * Guía completa de un canal para la TV (la ventana la decide quien llama: de ayer a pasado mañana). Primero la del
 * servidor IPTV (get_simple_data_table; si no tiene nada por venir, también get_short_epg) y, sin nada en sintonía ni
 * por venir, la del panel (epg.php, por lotes con los canales vecinos). Queda 10 min en memoria: TV en vivo y la guía
 * dentro del canal (reproductor) comparten lo ya pedido.
 */
object LiveGuide {
    private val map = java.util.concurrent.ConcurrentHashMap<Int, Pair<Long, List<EpgEntry>>>()

    fun cached(id: Int): List<EpgEntry>? = map[id]?.takeIf { System.currentTimeMillis() - it.first < 600_000 }?.second

    suspend fun full(s: Session, ch: Item, neighbors: List<Item>, from: Long, to: Long): List<EpgEntry> {
        cached(ch.id)?.let { return it }
        val inWindow: (List<EpgEntry>) -> List<EpgEntry> = { l -> l.filter { it.end > from && it.start < to } }
        var g = inWindow(runCatching { Xtream.fullEpg(s, ch.id) }.getOrDefault(emptyList()))
        if (g.none { it.end > System.currentTimeMillis() }) {
            val short = runCatching { Xtream.shortEpg(s, ch.id, 60) }.getOrDefault(emptyList())
            g = inWindow((g + short).sortedBy { it.start }.distinctBy { it.start })
        }
        // sin nada en sintonía ni por venir (guía vacía o vieja del servidor): la del panel, como Roku y Vega
        if (g.none { it.end > System.currentTimeMillis() }) {
            val panel = inWindow(PanelEpg.full(ch, neighbors))
            if (panel.any { it.end > System.currentTimeMillis() }) g = panel
        }
        g = g.cleanGuide()
        if (g.isNotEmpty()) map[ch.id] = System.currentTimeMillis() to g
        return g
    }
}

/**
 * Guía ordenada y sin solapes: cada programa termina, como mucho, cuando empieza el siguiente (algunas guías traen un fin
 * equivocado o de horas de más, y un programa de las 23:00 seguía marcado «en vivo» a la 1 de la mañana); sin repetidos
 * ni programas sin duración.
 */
fun List<EpgEntry>.cleanGuide(): List<EpgEntry> {
    val l = filter { it.end > it.start }.sortedBy { it.start }.distinctBy { it.start }
    return l.mapIndexed { i, e -> l.getOrNull(i + 1)?.let { n -> if (e.end > n.start) e.copy(end = n.start) else e } ?: e }
        .filter { it.end > it.start }
}
