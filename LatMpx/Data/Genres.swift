import Foundation
import Combine

/**
 * Géneros de TMDB para Explorar (api/genres.php del panel: el mismo pedido, token y clave de título que api/kids_rate.php).
 * Un título de la carpeta «Netflix» entra en «Terror» si TMDB dice que es de terror. Cola en segundo plano: un lote de 400
 * por vuelta al ritmo de PanelPace (nunca a la vez que kids_rate.php, nada con la app en segundo plano); lo que vuelve
 * «wait» se pide otra vez al final de la cola. Se guarda por distribuidor.
 */
final class Genres: ObservableObject {
    static let shared = Genres()
    /** sube cuando llegan géneros nuevos: Explorar vuelve a armar la lista y los chips */
    @Published private(set) var rev = 0

    /** clave de Explorar que manda el panel para cada género de Platforms.genres (4K no tiene) */
    static let keys: [String: String] = [
        "Acción": "accion", "Suspenso": "suspenso", "Aventura": "aventura", "Anime": "anime", "Drama": "drama",
        "Comedia": "comedia", "Terror": "terror", "Ciencia ficción": "scifi", "Fantasía": "fantasia", "Romance": "romance",
        "Crimen": "crimen", "Animación": "animacion", "Documental": "documental",
    ]

    private static let lock = NSLock()
    /** clave del título -> (géneros separados por comas | "" | "?", cuándo) */
    private static var known: [String: (v: String, at: Int)] = [:]
    private static var loadedFor: String?
    private static var queue: [String: JObj] = [:]
    private static var order: [String] = []
    private static var asked: [String: Int] = [:]
    private static var running = false
    /** sube con cada respuesta nueva (para la caché de chips) */
    private static var gen = 0
    private static var present: (id: String, keys: Set<String>) = ("", [])
    private static let qlock = NSLock()
    private static var qCache: [String: String] = [:]

    private static func file() -> URL? {
        guard let d = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
        return d.appendingPathComponent("genre_rate_" + (Tenant.code.isEmpty ? "o" : Tenant.code) + ".json")
    }

    private static func load() {
        let code = Tenant.code
        lock.lock(); defer { lock.unlock() }
        if loadedFor == code { return }
        loadedFor = code
        known = [:]; queue = [:]; order = []; asked = [:]; gen += 1
        guard let f = file(), let d = try? Data(contentsOf: f), let o = Json.parse(d) as? JObj else { return }
        for (k, v) in o {
            if let a = v as? [Any], a.count >= 2, let s = a[0] as? String, let at = (a[1] as? NSNumber)?.intValue { known[k] = (s, at) }
        }
    }

    /** la misma clave de título que kids_rate, guardada por título (el md5 no se calcula en cada redibujo) */
    private static func key(_ x: Item) -> String {
        if let k = qlock.locked({ qCache[x.key] }) { return k }
        let k = Kids.q(x)
        qlock.locked { if qCache.count > 100_000 { qCache.removeAll() }; qCache[x.key] = k }
        return k
    }

    /** ¿TMDB le da al título esa clave de género? */
    static func has(_ x: Item, _ g: String) -> Bool {
        load()
        let q = key(x)
        guard let v = lock.locked({ known[q]?.v }), v != "?", !v.isEmpty else { return false }
        return v.split(separator: ",").contains { $0 == g }
    }

    /** claves de género que TMDB dio a algún título de la lista (chips de Explorar); se guarda hasta la próxima respuesta */
    static func keysIn(_ items: [Item]) -> Set<String> {
        load()
        let g = lock.locked { gen }
        let id = "\(g)|\(items.count)|\(items.first?.key ?? "")|\(items.last?.key ?? "")"
        if let p = lock.locked({ present.id == id ? present.keys : nil }) { return p }
        let qs = items.map { key($0) }
        var out = Set<String>()
        lock.locked {
            for q in qs { if let v = known[q]?.v, v != "?", !v.isEmpty { v.split(separator: ",").forEach { out.insert(String($0)) } } }
            present = (id, out)
        }
        return out
    }

    /** sin respuesta, vencido (30 días géneros / "", 7 días «?»); nunca dos veces en 2 minutos */
    private static func stale(_ q: String, _ now: Int) -> Bool {
        if let a = asked[q], now - a < 120 { return false }
        guard let e = known[q] else { return true }
        return now - e.at >= (e.v == "?" ? 7 : 30) * 86400
    }

    /** pone en la cola (en este orden) los títulos sin géneros sabidos y arranca el envío en segundo plano */
    static func request(_ items: [Item]) {
        load()
        let qs = items.map { key($0) }
        let now = Int(Date().timeIntervalSince1970)
        lock.locked {
            for (q, x) in zip(qs, items) where queue[q] == nil && stale(q, now) {
                queue[q] = Kids.ask(q, x)
                order.append(q)
            }
        }
        start()
    }

    private static func start() {
        let go = lock.locked { () -> Bool in
            if running || order.isEmpty { return false }
            running = true
            return true
        }
        if go { Task.detached(priority: .utility) { await Genres.pump() } }
    }

    private static func pump() async {
        var pace = PanelPace()
        var wait: Double = 0
        // hasta vaciar la cola (un lote sin respuesta se suelta; solo vuelve lo que el panel contestó «wait»)
        while true {
            if wait > 0 { try? await Task.sleep(nanoseconds: UInt64(wait * 1e9)) }
            let now = Int(Date().timeIntervalSince1970)
            let batch: [JObj] = lock.locked { () -> [JObj] in
                let qs = Array(order.prefix(400))
                order.removeFirst(qs.count)
                return qs.compactMap { q -> JObj? in asked[q] = now; return queue.removeValue(forKey: q) }
            }
            if batch.isEmpty { break }
            let (r, changed) = await PanelPace.turn { await send(batch) }
            if changed {
                save()
                await MainActor.run { Genres.shared.rev += 1 }
            }
            if lock.locked({ order.isEmpty }) { break }
            wait = pace.next(r)
        }
        lock.locked { running = false }
        start() // llegó algo mientras se cerraba
    }

    /** lo que contestó el panel y si llegó algún género nuevo; sin respuesta el lote se suelta (se vuelve a pedir al abrir
     *  Explorar) */
    private static func send(_ batch: [JObj]) async -> (PaceReply, Bool) {
        let r = await Cloud.shared.call { t in await Net.postJson(PanelUrl.api("genres.php"), ["token": t, "items": batch]) }
        guard let j = r?.json(), j.b("success"), let map = j.o("r") else { return (PaceReply(), false) }
        let now = Int(Date().timeIntervalSince1970)
        var changed = false
        var reply = PaceReply(ok: true, retry: j.i("retry"))
        lock.locked {
            for o in batch {
                guard let q = o["q"] as? String, let v = map[q] as? String else { continue }
                if v == "wait" {
                    reply.waits += 1
                    if queue[q] == nil { order.append(q) }
                    queue[q] = o
                    continue
                }
                reply.fresh += 1
                if known[q]?.v != v { changed = true }
                known[q] = (v, now)
            }
            if changed { gen += 1 }
        }
        return (reply, changed)
    }

    /** guarda lo vigente, como mucho 30000 (las más nuevas) */
    private static func save() {
        let now = Int(Date().timeIntervalSince1970)
        let all = lock.locked { known.filter { now - $0.value.at < ($0.value.v == "?" ? 7 : 30) * 86400 } }
        var o: JObj = [:]
        for (k, e) in all.sorted(by: { $0.value.at > $1.value.at }).prefix(30000) { o[k] = [e.v, e.at] }
        if let f = file() { try? Data(Json.string(o).utf8).write(to: f) }
    }
}
