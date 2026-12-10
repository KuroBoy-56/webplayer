package com.latmpx.player.data

import okhttp3.Interceptor
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * Pedidos al panel: prueba el dominio del panel y la puerta pública (Cloudflare) y se queda con la que contesta.
 * La puerta que contestó queda guardada en el equipo (el próximo arranque va directo); cada 6 h se vuelve a probar el
 * dominio primero. Con un DNS elegido (no Automático) va primero la puerta pública: ningún DNS arregla un hosting
 * bloqueado por IP. El primer intento espera la conexión solo 8 s antes de probar la otra puerta.
 */
object PanelDoor : Interceptor {
    private const val RECHECK_MS = 6 * 3600_000L
    private const val FIRST_CONNECT_S = 8
    private val lock = Any()
    @Volatile private var probed = false // el primer pedido del arranque ya eligió la puerta

    override fun intercept(chain: Interceptor.Chain): Response {
        val req = chain.request()
        // raíz del panel (api/, fonts/, img/…): el Worker manda cualquier ruta de la puerta pública a /master/panel/
        val base = PanelUrl.apiBase.removeSuffix("api/")
        val url = req.url.toString()
        if (base.isEmpty() || !url.startsWith(base)) return chain.proceed(req)
        val rest = url.substring(base.length)
        if (probed) return tryDoors(chain, base, rest)
        // pedidos simultáneos al arrancar: esperan al primero y usan la puerta que encontró
        synchronized(lock) {
            try {
                return tryDoors(chain, base, rest)
            } finally {
                probed = true
            }
        }
    }

    /** true = la puerta pública primero */
    fun pubFirst(dnsChosen: Boolean, pub: Boolean, checkedAt: Long, now: Long): Boolean =
        dnsChosen || (pub && now - checkedAt < RECHECK_MS)

    private fun tryDoors(chain: Interceptor.Chain, base: String, rest: String): Response {
        val req = chain.request()
        val first = pubFirst(SecureDns.current.key != "auto", Store.doorPub, Store.doorAt, System.currentTimeMillis())
        var kept: Response? = null
        var err: IOException? = null
        for ((i, pub) in listOf(first, !first).withIndex()) {
            val u = (if (pub) PanelUrl.PUB_BASE.removeSuffix("api/") else base) + rest
            val c = if (i == 0) chain.withConnectTimeout(FIRST_CONNECT_S, TimeUnit.SECONDS) else chain
            val res = try {
                c.proceed(req.newBuilder().url(u).build())
            } catch (e: IOException) {
                err = e
                continue
            }
            if (fromPanel(res)) {
                if (!pub) Store.doorPub = false
                else if (i == 1) { Store.doorPub = true; Store.doorAt = System.currentTimeMillis() } // el dominio no contestó
                kept?.close()
                return res
            }
            // OkHttp no deja otro proceed con la respuesta anterior abierta: se copia el cuerpo y se cierra
            if (kept == null) {
                val type = res.body?.contentType()
                val text = res.body?.string().orEmpty()
                kept = res.newBuilder().body(text.toResponseBody(type)).build()
            }
            res.close()
        }
        return kept ?: throw (err ?: IOException("panel"))
    }

    /** el pedido va al panel (dominio o puerta pública) */
    fun isPanel(url: String): Boolean {
        val base = PanelUrl.apiBase.removeSuffix("api/")
        return (base.isNotEmpty() && url.startsWith(base)) || url.startsWith(PanelUrl.PUB_BASE.removeSuffix("api/"))
    }

    // una página HTML (hosting, firewall, «HTTPS Required») no es del panel; el panel responde JSON
    private fun fromPanel(res: Response): Boolean {
        val t = runCatching { res.peekBody(4096).string().trimStart() }.getOrDefault("")
        return when {
            t.startsWith("<") -> false
            res.isSuccessful -> true
            else -> t.startsWith("{") || t.startsWith("[")
        }
    }
}
