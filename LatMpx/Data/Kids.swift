import Foundation
import Combine
import CryptoKit

/**
 * Perfil infantil (docs/PERFILES.md del panel, sección 5): solo contenido para niños y de Disney. Las reglas son las del
 * panel («kidsRules» de api/profiles.php, las mismas en todas las apps; se guardan en el equipo) o la copia de fábrica
 * (KidsRules.local). El catálogo completo nunca se recorta: filter() arma lo que se ve (AppState.show) y lo dudoso se le
 * pregunta al panel en segundo plano (askPending, api/kids_rate.php: clasificación de edad de TMDB). Mismo algoritmo que
 * Kids.kt de Android.
 */
final class Kids: ObservableObject {
    static let shared = Kids()
    /** cambia cuando llegan veredictos nuevos de TMDB: la interfaz vuelve a armar lo que se ve */
    @Published private(set) var rev = 0

    /* ---------- reglas ---------- */
    private final class Rule {
        let list: [NSRegularExpression]
        init(_ l: [NSRegularExpression]) { list = l }
        func m(_ t: String) -> Bool {
            if t.isEmpty { return false }
            let r = NSRange(t.startIndex..., in: t)
            return list.contains { $0.firstMatch(in: t, range: r) != nil }
        }
    }

    private final class Compiled {
        let v: Int
        let lists: [String: Rule]
        private let lock = NSLock()
        /** nombre -> ¿está en kids_titles? */
        private var titles: [String: Bool] = [:]
        init(v: Int, lists: [String: Rule]) { self.v = v; self.lists = lists }
        func m(_ name: String, _ t: String) -> Bool { lists[name]?.m(t) == true }
        func has(_ name: String) -> Bool { !(lists[name]?.list.isEmpty ?? true) }
        func isKidsTitle(_ n: String) -> Bool {
            if let c = lock.locked({ titles[n] }) { return c }
            let r = m("kids_titles", n)
            lock.locked { titles[n] = r }
            return r
        }
    }

    private static let names = ["kids", "family", "live", "disney", "block_cats", "kids_strong", "genre_kids", "genre_weak", "genre_anim",
                                "genre_hard", "genre_block", "block_marks", "block_titles", "kids_titles"]
    private static let required = ["kids", "live", "disney", "block_cats", "kids_strong", "genre_kids", "genre_block", "block_marks", "block_titles"]
    private static let lock = NSLock()
    private static var compiled: Compiled?
    private static let rulesKey = "kids_rules_json"

    private static func valid(_ r: JObj?) -> Bool {
        guard let r = r, r["v"] != nil else { return false }
        return required.allSatisfy { r[$0] is [Any] }
    }

    /** las reglas que mandó el panel (api/profiles.php) */
    static func saveRules(_ r: JObj) {
        guard valid(r) else { return }
        UserDefaults.standard.set(Json.string(r), forKey: rulesKey)
        lock.locked { compiled = nil }
    }

    private static func rules() -> JObj {
        let local = Json.obj(KidsRules.local) ?? [:]
        let saved = UserDefaults.standard.string(forKey: rulesKey).flatMap { Json.obj($0) }
        if valid(saved), let s = saved, s.i("v") >= local.i("v") { return s }
        return local
    }

    private static func comp() -> Compiled {
        if let c = lock.locked({ compiled }) { return c }
        let c = compile(rules())
        lock.locked { compiled = c }
        return c
    }

    /** una lista como una sola expresión (rápido con miles de títulos); «/…/» es una expresión regular, lo demás «contiene» */
    private static func compile(_ r: JObj) -> Compiled {
        var out: [String: Rule] = [:]
        for name in names {
            var parts: [String] = []
            for case let e as String in (r[name] as? [Any]) ?? [] {
                if e.count > 2 && e.hasPrefix("/") && e.hasSuffix("/") { parts.append("(?:" + String(e.dropFirst().dropLast()) + ")") }
                else if !e.isEmpty { parts.append(NSRegularExpression.escapedPattern(for: norm(e))) }
            }
            if parts.isEmpty { out[name] = Rule([]); continue }
            if let one = try? NSRegularExpression(pattern: parts.joined(separator: "|")) { out[name] = Rule([one]) }
            // una entrada rara del panel: una por una, sin la que no compila
            else { out[name] = Rule(parts.compactMap { try? NSRegularExpression(pattern: $0) }) }
        }
        return Compiled(v: r.i("v"), lists: out)
    }

    /** minúsculas y sin acentos (á→a, ñ→n…), como la web */
    static func norm(_ s: String) -> String { s.folded }

    /** "block" | "kids" | "disney" | "family" | "" para el nombre de una categoría (en vivo solo "block", "kids" o "") */
    private static func catClass(_ c: Compiled, _ name: String, live: Bool) -> String {
        let n = norm(name)
        if n.isEmpty { return "" }
        if c.m("block_cats", n) && !c.m("kids_strong", n) { return "block" }
        if live { return c.m("live", n) ? "kids" : "" }
        if c.m("kids", n) { return "kids" }
        if c.m("disney", n) { return "disney" }
        if c.m("family", n) { return "family" }
        return ""
    }

    private struct Genre { let isWeak, isKids, isHard, isBlock, isAnim: Bool }

    /** "strong" (se ve salvo que TMDB diga «no»), "weak" (solo si TMDB dice «ok») o "" (nunca): wp_kids_item_level() de la web */
    private static func level(_ c: Compiled, _ cls: String, _ x: Item, _ memo: inout [String: Genre]) -> String {
        if cls == "block" { return "" }
        let kidsCat = cls == "kids"
        let weakCat = cls == "disney" || cls == "family"
        var g: Genre?
        if let gs = x.genre, !gs.isEmpty {
            if let m = memo[gs] { g = m }
            else {
                let t = norm(gs)
                let wk = c.m("genre_weak", t), an = c.m("genre_anim", t)
                let n = Genre(isWeak: wk, isKids: c.m("genre_kids", t) || (wk && an), isHard: c.m("genre_hard", t), isBlock: c.m("genre_block", t), isAnim: an)
                memo[gs] = n
                g = n
            }
        }
        let gWeak = g?.isWeak == true, gKids = g?.isKids == true, gHard = g?.isHard == true, gBlock = g?.isBlock == true, gAnim = g?.isAnim == true
        // título de niños (kids_titles, v3: Shrek, Toy Story, Paw Patrol…) fuera de una categoría de niños: solo sin género
        // o con género de niños, familia o animación, o en una categoría de Disney o familia (son cientos: así es rápido)
        var n = ""
        var tKids = false
        if !kidsCat && c.has("kids_titles") && (g == nil || gKids || gWeak || gAnim || weakCat) {
            n = norm(x.name)
            tKids = c.isKidsTitle(n)
        }
        // nada de niños ni en la categoría, ni en el género, ni en el título: fuera sin mirar más
        if !kidsCat && !weakCat && !gKids && !gWeak && !tKids { return "" }
        if gBlock && !gKids && !gWeak && !tKids { return "" }
        if n.isEmpty { n = norm(x.name) }
        if c.m("block_marks", n) || c.m("block_titles", n) { return "" }
        if (kidsCat || gKids || tKids) && !gHard && !gBlock { return "strong" }
        return "weak"
    }

    /* ---------- lo que se ve ---------- */

    /**
     * Lo permitido de un tipo: películas y series según su nivel y TMDB; en vivo solo las categorías de niños, sin canales
     * con marcas de adultos. Solo quedan las categorías con algo. Lo dudoso sin veredicto queda para askPending.
     */
    static func filter(_ kind: Kind, _ cats: [Category], _ items: [Item]) -> ([Category], [Item]) {
        let c = comp()
        let live = kind == .live
        var cls: [String: String] = [:]
        for k in cats { cls[k.id] = catClass(c, k.name, live: live) }
        var memo: [String: Genre] = [:]
        let now = Int(Date().timeIntervalSince1970)
        var out: [Item] = []
        for x in items {
            let k = cls[x.categoryId] ?? ""
            if live {
                if k == "kids" && !c.m("block_marks", norm(x.name)) { out.append(x) }
                continue
            }
            let lvl = level(c, k, x, &memo)
            if lvl.isEmpty { continue }
            let key = q(x)
            let r = verdict(key)
            if (lvl == "strong" && r != "no") || (lvl == "weak" && r == "ok") { out.append(x) }
            if shouldAsk(key, now) { addPending(key, ask(key, x)) }
        }
        let used = Set(out.map { $0.categoryId })
        return (cats.filter { used.contains($0.id) }, out)
    }

    /** clave del título para api/kids_rate.php: su id de TMDB o, sin él, el nombre y el año (como la web) */
    static func q(_ x: Item) -> String {
        let t = x.kind == .series ? "s" : "m"
        if let tm = x.tmdb, !tm.isEmpty, tm != "0" { return "\(t):\(tm)" }
        return t + "n:" + String(md5Hex(norm(x.name) + "|" + x.year).prefix(16))
    }

    private static func md5Hex(_ s: String) -> String {
        Insecure.MD5.hash(data: Data(s.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    static func ask(_ q: String, _ x: Item) -> JObj {
        var o: JObj = ["q": q, "t": x.kind == .series ? "s" : "m"]
        if let tm = x.tmdb, !tm.isEmpty, tm != "0" { o["id"] = tm } else { o["n"] = x.name; o["y"] = x.year }
        return o
    }

    /* ---------- veredictos de TMDB (api/kids_rate.php), por distribuidor ---------- */
    private static let vlock = NSLock()
    private static var verdicts: [String: (v: String, at: Int)] = [:]
    private static var loadedFor: String?
    private static var pending: [String: JObj] = [:]
    private static var pendingOrder: [String] = []
    private static var asked: [String: Int] = [:]
    private static var rounds = 0

    private static func rateFile() -> URL? {
        guard let d = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
        return d.appendingPathComponent("kidsrate_" + (Tenant.code.isEmpty ? "o" : Tenant.code) + ".json")
    }

    private static func loadVerdicts() {
        let key = Tenant.code
        vlock.lock(); defer { vlock.unlock() }
        if loadedFor == key { return }
        loadedFor = key
        verdicts = [:]
        guard let f = rateFile(), let d = try? Data(contentsOf: f), let o = Json.parse(d) as? JObj else { return }
        for (k, v) in o {
            if let a = v as? [Any], a.count >= 2, let s = a[0] as? String, let at = (a[1] as? NSNumber)?.intValue { verdicts[k] = (s, at) }
        }
    }

    /** último veredicto para mostrar: "ok", "no", "?" o "" (sin respuesta todavía) */
    private static func verdict(_ q: String) -> String {
        loadVerdicts()
        let r = vlock.locked { verdicts[q]?.v } ?? ""
        return r == "wait" ? "" : r
    }

    /** sin veredicto, vencido (30 días ok / no, 7 días «?») o «wait»; nunca dos veces en 2 minutos */
    private static func shouldAsk(_ q: String, _ now: Int) -> Bool {
        vlock.lock(); defer { vlock.unlock() }
        if let a = asked[q], now - a < 120 { return false }
        guard let e = verdicts[q] else { return true }
        let ttl = e.v == "?" ? 7 * 86400 : e.v == "wait" ? 0 : 30 * 86400
        return now - e.at >= ttl
    }

    private static func addPending(_ q: String, _ o: JObj) {
        vlock.lock(); defer { vlock.unlock() }
        if pending[q] == nil { pendingOrder.append(q) }
        pending[q] = o
    }

    /** el perfil cambió (u otra línea): se empieza de nuevo con lo pendiente */
    static func resetPending() {
        vlock.locked { pending = [:]; pendingOrder = []; asked = [:]; rounds = 0 }
    }

    /**
     * Pregunta al panel lo dudoso, de a 400 (por PanelPace.turn: nunca a la vez que genres.php, nada en segundo plano).
     * nil = nada que preguntar ahora; si no, lo que contestó el panel (el que llama espera PanelPace.next). Con veredictos
     * nuevos sube rev.
     */
    static func askPending() async -> PaceReply? {
        loadVerdicts()
        let now = Int(Date().timeIntervalSince1970)
        let all: [(String, JObj)] = vlock.locked { pendingOrder.compactMap { k in pending[k].map { (k, $0) } } }
        if vlock.locked({ rounds }) >= 40 { return nil }
        let batch = all.filter { shouldAsk($0.0, now) }.prefix(400).map { $0.1 }
        if batch.isEmpty { return nil }
        vlock.locked { rounds += 1; for o in batch { if let k = o["q"] as? String { asked[k] = now } } }
        let r = await PanelPace.turn { await Cloud.shared.call { t in await Net.postJson(PanelUrl.api("kids_rate.php"), ["token": t, "items": batch]) } }
        guard let j = r?.json(), j.b("success"), let map = j.o("r") else { return PaceReply() }
        var changed = false
        var done: [String] = []
        var reply = PaceReply(ok: true, retry: j.i("retry"))
        vlock.locked {
            for (k, val) in map {
                guard let v = val as? String, v == "ok" || v == "no" || v == "?" || v == "wait" else { continue }
                if v == "wait" { reply.waits += 1 } else { reply.fresh += 1 }
                if v != "wait" && verdicts[k]?.v != v { changed = true }
                verdicts[k] = (v, now)
                if v != "wait" { done.append(k) }
            }
            for k in done { pending[k] = nil }
            pendingOrder.removeAll { pending[$0] == nil }
        }
        saveVerdicts()
        if changed { await MainActor.run { shared.rev += 1 } }
        return reply
    }

    private static func saveVerdicts() {
        let now = Int(Date().timeIntervalSince1970)
        var o: JObj = [:]
        vlock.locked { for (k, e) in verdicts where e.v != "wait" && now - e.at < 60 * 86400 { o[k] = [e.v, e.at] } }
        if let f = rateFile() { try? Data(Json.string(o).utf8).write(to: f) }
    }
}
