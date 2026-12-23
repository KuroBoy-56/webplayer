package com.latmpx.player.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import com.latmpx.player.R
import com.latmpx.player.tr

/**
 * Multilistas del panel (includes/multilists.php): varias listas (líneas IPTV) en el mismo equipo. El panel decide quién
 * las tiene y cuántas (login.php «features» → lists) y qué pasa al agregar una: los datos de un servidor que el equipo ya
 * tiene reescriben su lista; los de otro servidor crean una nueva, hasta el máximo.
 */
object Lists {
    /** cuántas listas puede tener este equipo; 0 = apagadas para esta app o sin permiso del distribuidor (no se ve el botón) */
    var max by mutableIntStateOf(0)

    /** «features» ya contestó en esta sesión de la app */
    @Volatile var asked = false

    /** otro distribuidor: otro permiso */
    fun reset() { max = 0; asked = false }

    data class Entry(val id: Long, val name: String, val base: String, val user: String, val pass: String, val expires: Long)
    data class Reply(val max: Int, val lists: List<Entry>)

    /** las listas de este equipo. use: la que se carga ahora (la que entra sola la próxima vez); del: eliminarla */
    suspend fun ask(use: Long = 0L, del: Long = 0L): Panel.Answer<Reply> {
        val a = Panel.lists(Store.deviceIdOrEmpty(), use, del)
        val j = a.value ?: return Panel.Answer(null, a.error, a.code)
        val lists = j.optJSONArray("lists").mapObj { o ->
            Entry(o.optLong("id", 0L), o.s("name").ifEmpty { tr(R.string.server) }, o.s("url").trimEnd('/'), o.s("username"), o.s("password"), o.optLong("expires", 0L))
        }.filter { it.id > 0 && it.base.isNotEmpty() && it.user.isNotEmpty() }
        return Panel.Answer(Reply(j.optInt("max", 0), lists))
    }

    /** el mismo servidor (puede venir por http o https, con o sin «/» al final) */
    fun sameServer(a: String, b: String): Boolean = key(a) == key(b)
    private fun key(b: String) = b.trim().substringAfter("://").trimEnd('/').lowercase().removeSuffix(":80").removeSuffix(":443")

    fun isCurrent(l: Entry, s: Session?): Boolean = s != null && l.user == s.user && l.pass == s.pass && sameServer(l.base, s.base)
}
