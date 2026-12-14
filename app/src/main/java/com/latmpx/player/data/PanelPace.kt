package com.latmpx.player.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.sync.Mutex

/**
 * Ritmo de api/genres.php y api/kids_rate.php en segundo plano (menos pedidos al panel: el hosting bloqueaba la IP del
 * cliente). Un lote por vuelta. El panel contestó todo: la siguiente a los 15 s. Hubo «wait», error o no hubo respuesta:
 * max(60, «retry») s, y cada vuelta sin nada nuevo duplica la espera (hasta 10 min; vuelve a 60 s cuando llega algo).
 */
class PanelPace {
    private var wait = 0 // segundos de la última espera sin respuesta completa (0 = ninguna)
    @Volatile private var at = 0L

    /** ms que faltan para la próxima vuelta (0 = ya) */
    fun left(now: Long = System.currentTimeMillis()): Long = (at - now).coerceAtLeast(0L)

    /** all = ningún «wait» en el lote; fresh = llegó alguna respuesta nueva; retry = «retry» del panel (s). Devuelve ms. */
    @Synchronized fun next(all: Boolean, fresh: Boolean, retry: Int, now: Long = System.currentTimeMillis()): Long {
        val base = maxOf(60, retry)
        wait = when {
            all -> 0
            fresh -> base
            else -> maxOf(base, minOf(600, wait * 2))
        }
        val ms = if (all) 15_000L else wait * 1000L
        at = now + ms
        return ms
    }

    companion object {
        /** nunca un pedido de géneros y uno de kids_rate a la vez */
        val turn = Mutex()
    }
}

/** Pedidos idénticos al panel a la vez (mismo archivo y parámetros): si ya hay uno en curso se usa su respuesta. */
class Joined<T> {
    private val io = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var key = ""
    private var job: Deferred<T>? = null

    suspend fun run(k: String, block: suspend () -> T): T = synchronized(this) {
        job?.takeIf { it.isActive && key == k } ?: io.async { block() }.also { job = it; key = k }
    }.await()
}

/** la línea de la sesión (usuario@servidor): parte de la clave de [Joined] */
fun lineKey(): String = Store.session()?.let { "${it.user}@${it.base}" }.orEmpty()
