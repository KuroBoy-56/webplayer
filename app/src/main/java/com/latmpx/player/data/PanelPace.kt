package com.latmpx.player.data

import kotlinx.coroutines.sync.Mutex

/**
 * Géneros (api/genres.php) y filtro infantil (api/kids_rate.php) en segundo plano sin cargar al panel (con muchos
 * pedidos seguidos el hosting bloquea la IP del cliente): un lote por vuelta y nunca los dos a la vez.
 */
object PanelPace {
    /** turno: un pedido de géneros y uno de kids_rate nunca van a la vez (esperan su turno) */
    val turn = Mutex()

    /**
     * Una vuelta: more = queda algo por preguntar; all = el panel contestó todo el lote (ningún «wait»); fresh = llegó
     * al menos una respuesta nueva; retry = los segundos que pidió el panel («retry»).
     */
    class Round(val more: Boolean, val all: Boolean = false, val fresh: Boolean = false, val retry: Int = 0)

    /**
     * Segundos hasta la próxima vuelta ([prev] = la espera anterior): 15 si contestó todo; con «wait», error o sin
     * respuesta max(60, retry); una vuelta sin nada nuevo duplica la espera, hasta 10 min.
     */
    fun next(prev: Long, r: Round): Long {
        val base = maxOf(60L, r.retry.toLong())
        return when {
            r.all -> 15L
            r.fresh -> base
            else -> maxOf(base, minOf(600L, prev * 2))
        }
    }
}
