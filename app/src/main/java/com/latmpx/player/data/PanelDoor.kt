package com.latmpx.player.data

import okhttp3.Interceptor
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import java.io.IOException

/** Pedidos al panel: prueba el dominio del panel y la puerta pública (Cloudflare) y se queda con la que contesta. */
object PanelDoor : Interceptor {
    @Volatile private var usePub = false // la puerta que contestó la última vez

    override fun intercept(chain: Interceptor.Chain): Response {
        val req = chain.request()
        // raíz del panel (api/, fonts/, img/…): el Worker manda cualquier ruta de la puerta pública a /master/panel/
        val base = PanelUrl.apiBase.removeSuffix("api/")
        val url = req.url.toString()
        if (base.isEmpty() || !url.startsWith(base)) return chain.proceed(req)
        val rest = url.substring(base.length)
        var kept: Response? = null
        var err: IOException? = null
        for (pub in listOf(usePub, !usePub)) {
            val u = (if (pub) PanelUrl.PUB_BASE.removeSuffix("api/") else base) + rest
            val res = try {
                chain.proceed(req.newBuilder().url(u).build())
            } catch (e: IOException) {
                err = e
                continue
            }
            if (fromPanel(res)) {
                usePub = pub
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
