import UIKit

/** lo que contestó una vuelta de genres.php / kids_rate.php: ok = hubo respuesta; waits = títulos «wait»; fresh = respuestas
 *  nuevas (no «wait»); retry = «retry» del panel (segundos, 0 = no vino) */
struct PaceReply {
    var ok = false
    var waits = 0
    var fresh = 0
    var retry = 0
}

/**
 * Ritmo de los pedidos de fondo al panel (géneros de Explorar y filtro infantil), para que el hosting no bloquee la IP
 * del cliente: un lote por vuelta; todo contestado = la siguiente a los 15 s; con «wait», error o sin respuesta
 * max(60, retry) s; una vuelta sin nada nuevo duplica la espera (como mucho 10 min, vuelve a 60 s al llegar algo).
 */
struct PanelPace {
    private var gap: Double = 0

    /** segundos hasta la próxima vuelta */
    mutating func next(_ r: PaceReply) -> Double {
        if r.ok && r.waits == 0 { gap = 0; return 15 }
        let base = max(60, Double(r.retry))
        gap = r.fresh > 0 || gap == 0 ? base : min(600, max(base, gap * 2))
        return gap
    }

    private static let gate = Turn()

    /**
     * Manda `send` cuando la app está a la vista y no hay otro pedido de fondo en curso (géneros y kids_rate se turnan,
     * nunca los dos a la vez). Con la app en segundo plano espera a que vuelva.
     */
    static func turn<T>(_ send: () async -> T) async -> T {
        await gate.take()
        while !Task.isCancelled {
            let away = await MainActor.run { UIApplication.shared.applicationState != .active }
            if !away { break }
            try? await Task.sleep(nanoseconds: 2_000_000_000)
        }
        let r = await send()
        await gate.give()
        return r
    }

    private actor Turn {
        private var busy = false
        private var waiting: [CheckedContinuation<Void, Never>] = []
        func take() async {
            if !busy { busy = true; return }
            await withCheckedContinuation { waiting.append($0) }
        }
        func give() {
            if waiting.isEmpty { busy = false } else { waiting.removeFirst().resume() }
        }
    }

    #if DEBUG
    static func selfCheck() {
        var p = PanelPace()
        assert(p.next(PaceReply(ok: true, fresh: 400)) == 15, "todo contestado: 15 s")
        assert(p.next(PaceReply(ok: true, waits: 10, fresh: 5)) == 60, "con wait: 60 s")
        assert(p.next(PaceReply(ok: true, waits: 10, retry: 90)) == 120, "nada nuevo: el doble")
        assert(p.next(PaceReply()) == 240, "sin respuesta y nada nuevo: el doble")
        assert(p.next(PaceReply()) == 480 && p.next(PaceReply()) == 600 && p.next(PaceReply()) == 600, "como mucho 10 min")
        assert(p.next(PaceReply(ok: true, waits: 3, fresh: 1, retry: 90)) == 90, "algo nuevo: vuelve a max(60, retry)")
        assert(p.next(PaceReply(ok: true, fresh: 3)) == 15 && p.next(PaceReply()) == 60, "después de todo contestado empieza en 60")
    }
    #endif
}
