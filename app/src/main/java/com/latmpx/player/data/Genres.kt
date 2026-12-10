package com.latmpx.player.data

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * Géneros de TMDB para Explorar (api/genres.php del panel: el mismo pedido, la misma clave de título y el mismo token
 * que api/kids_rate.php). Un título es del género también si TMDB se lo da, aunque su carpeta sea solo «Netflix».
 * Respuesta por título: claves de Explorar separadas por comas, "" (sin uno de esos géneros), "?" (no está en TMDB) o
 * "wait" (todavía no: se vuelve a pedir al final de la cola). Se guarda en el equipo por distribuidor.
 */
object Genres {
    private var dir: File? = null

    /** sube cuando llegan géneros nuevos: Explorar vuelve a armar la lista y los chips */
    var rev by mutableIntStateOf(0)
        private set

    fun init(ctx: Context) { dir = ctx.applicationContext.filesDir }

    private val known = ConcurrentHashMap<String, Pair<String, Long>>()
    @Volatile private var loadedFor: String? = null
    private val pending = LinkedHashMap<String, Item>()
    private val asked = HashMap<String, Long>()

    private fun file(): File? = dir?.let { File(it, "genre_rate_" + Tenant.code.ifEmpty { "o" } + ".json") }

    @Synchronized private fun load() {
        val key = Tenant.code
        if (loadedFor == key) return
        loadedFor = key
        known.clear()
        synchronized(pending) { pending.clear() }
        runCatching {
            val f = file()?.takeIf { it.exists() } ?: return@runCatching
            val o = JSONObject(f.readText(Charsets.UTF_8))
            o.keys().forEach { q -> o.optJSONArray(q)?.let { a -> known[q] = a.optString(0) to a.optLong(1) } }
        }
    }

    /** ¿TMDB le da al título la clave de Explorar [key] (accion, terror, scifi…)? */
    fun has(x: Item, key: String): Boolean {
        load()
        val v = known[Kids.q(x)]?.first ?: return false
        return v.isNotEmpty() && v.split(',').any { it == key }
    }

    /** las claves de Explorar que TMDB dio a alguno de [items] (chips de géneros) */
    fun keysOf(items: List<Item>): Set<String> {
        load()
        val out = HashSet<String>()
        for (x in items) known[Kids.q(x)]?.first?.takeIf { it.isNotEmpty() && it != "?" }?.split(',')?.let { out.addAll(it) }
        return out
    }

    /** sin respuesta o vencido (géneros / "" 30 días, "?" 7 días) */
    private fun stale(q: String, now: Long): Boolean {
        val e = known[q] ?: return true
        return now - e.second >= if (e.first == "?") 7 * 86400L else 30 * 86400L
    }

    /** la cola de lo que falta preguntar, en este orden (lo primero, la plataforma o carpeta abierta) */
    fun want(items: List<Item>) {
        load()
        val now = System.currentTimeMillis() / 1000
        val next = LinkedHashMap<String, Item>()
        for (x in items) { val q = Kids.q(x); if (q !in next && stale(q, now)) next[q] = x }
        synchronized(pending) { pending.clear(); pending.putAll(next) }
    }

    /**
     * Pregunta hasta 3 lotes de 400 (el que llama vuelve a llamar a los 15 s). Devuelve true si queda algo en la cola.
     * Nunca el mismo título dos veces en 1 minuto.
     */
    suspend fun askPending(): Boolean = withContext(Dispatchers.IO) {
        load()
        var changed = false
        for (round in 0 until 3) {
            val now = System.currentTimeMillis() / 1000
            val batch = synchronized(pending) {
                synchronized(asked) { pending.entries.filter { now - (asked[it.key] ?: 0L) >= 60 }.take(400).map { it.key to it.value } }
            }
            if (batch.isEmpty()) break
            synchronized(asked) { batch.forEach { asked[it.first] = now } }
            val items = JSONArray().also { a -> batch.forEach { (q, x) -> a.put(Kids.ask(q, x)) } }
            val r = Cloud.call { t -> Net.postJson(PanelUrl.api("genres.php"), JSONObject().put("token", t).put("items", items)) }
            val map = r?.json()?.takeIf { it.optBoolean("success", false) }?.optJSONObject("r") ?: break
            synchronized(pending) {
                for ((q, x) in batch) {
                    pending.remove(q)
                    val v = if (map.has(q)) map.optString(q) else "wait"
                    // "wait" (o sin respuesta): otra vez al final de la cola, sin guardarlo como sabido
                    if (v == "wait") { pending[q] = x; continue }
                    if (known[q]?.first != v) changed = true
                    known[q] = v to now
                }
            }
        }
        if (changed) {
            save()
            withContext(Dispatchers.Main) { rev++ }
        }
        synchronized(pending) { pending.isNotEmpty() }
    }

    /** como mucho ~30 000 títulos (se borran los más viejos) y nada vencido hace más de 30 días */
    private fun save() {
        val now = System.currentTimeMillis() / 1000
        val o = JSONObject()
        known.entries.filter { now - it.value.second < 30 * 86400L }.sortedByDescending { it.value.second }.take(30_000)
            .forEach { (q, e) -> o.put(q, JSONArray().put(e.first).put(e.second)) }
        runCatching { file()?.writeText(o.toString(), Charsets.UTF_8) }
    }
}
