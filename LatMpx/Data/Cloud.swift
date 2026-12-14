import Foundation
import Combine

/**
 * Continuar viendo y favoritos guardados en el panel (api/progress.php), por usuario IPTV.
 * Se pide un token una vez con usuario + contraseña; después solo se usa el token.
 * Mismo formato que la web y Android: películas por nombre (type "movie"), series una entrada por serie (type "episode").
 */
final class Cloud: ObservableObject {
    static let shared = Cloud()
    /** cambia cada vez que llegan o se modifican datos (la interfaz lo observa) */
    @Published private(set) var rev = 0
    /**
     * Línea DEMO (botón Autodemo o el panel dice "demo"): se muestra "DEMO" en lugar del usuario, nunca la
     * contraseña, y no se guarda ni se muestra "Continuar viendo" ni "Mi lista". Cada inicio de sesión lo decide.
     */
    @Published private(set) var demo = false
    /** aviso para la interfaz: alguien intentó algo que la demo no permite */
    static let demoBlocked = Notification.Name("LatMpxDemoBlocked")

    private let lock = NSLock()
    private var progress: [String: Progress] = [:]   // por título (clave del panel)
    private var favOrder: [String] = []             // claves "movie:12", la más nueva primero
    private var favs: [String: Item] = [:]
    private var lastSent: [String: Double] = [:]

    private func bump() { DispatchQueue.main.async { self.rev += 1 } }

    /** fin de la demo según el panel (segundos Unix, "demo_expires"; 0 = no se sabe) */
    @Published private(set) var demoExpires = 0
    /** duración de la demo según el panel (segundos, "demo_duration"; 0 = no se sabe) */
    @Published private(set) var demoDuration = 0

    /** expires / duration: lo que dijo el panel; nil = se conservan los que ya había */
    func setDemo(_ on: Bool, expires: Int? = nil, duration: Int? = nil) {
        let apply = {
            self.demo = on
            if !on { self.demoExpires = 0; self.demoDuration = 0 }
            if on, let e = expires { self.demoExpires = e }
            if on, let d = duration { self.demoDuration = d }
        }
        if Thread.isMainThread { apply() } else { DispatchQueue.main.async(execute: apply) }
    }

    /** "1 hora", "2 horas", "30 minutos", "1 día"… según la duración del panel ("" si no la mandó) */
    var demoLength: String {
        let s = demoDuration
        if s <= 0 { return "" }
        if s % 86400 == 0 { return s == 86400 ? tr("1 día") : tr("%d días", s / 86400) }
        if s % 3600 == 0 { return s == 3600 ? tr("1 hora") : tr("%d horas", s / 3600) }
        return s / 60 == 1 ? tr("1 minuto") : tr("%d minutos", s / 60)
    }

    /** fin de la demo con la hora exacta del equipo: "13/10/2026 18:45" ("" si el panel no lo mandó) */
    var demoEndText: String {
        if demoExpires <= 0 { return "" }
        let f = DateFormatter()
        // fecha y hora en el idioma de la app
        f.locale = L10n.locale
        f.setLocalizedDateFormatFromTemplate("ddMMyyyy HH:mm")
        return f.string(from: Date(timeIntervalSince1970: TimeInterval(demoExpires)))
    }

    /** el usuario a mostrar: "DEMO" en una línea demo */
    func shownUser(_ s: Session?) -> String { demo ? "DEMO" : (s?.user ?? "") }

    /** demo: avisa que no está disponible y devuelve true (quien llama no sigue) */
    func blockedForDemo() -> Bool {
        if !demo { return false }
        DispatchQueue.main.async { NotificationCenter.default.post(name: Cloud.demoBlocked, object: nil) }
        return true
    }

    private func rememberDemo(_ j: JObj?) {
        if j?.b("demo") == true && !demo { setDemo(true); clearLists() }
    }

    private func clearLists() {
        lock.lock(); progress = [:]; favs = [:]; favOrder = []; lock.unlock()
        bump()
    }
    private var api: String { PanelUrl.api("progress.php") }

    /* ---------- token ---------- */
    private func token(_ s: Session) async -> String? {
        // el token es de esta cuenta (usuario@servidor); si cambió, se descarta y se pide uno nuevo
        let scope = "\(s.user)@\(s.base)"
        if Store.cloudTokenScope != scope { Store.cloudToken = nil; Store.cloudTokenScope = scope; clear() }
        if let t = Store.cloudToken, !t.isEmpty { return t }
        var body: JObj = ["action": "auth", "user": s.user, "pass": s.pass, "dns": s.base, "platform": Tenant.app, "device": Device.id]
        Tenant.tag(&body)
        let j = await Net.postJson(api, body).json()
        _ = Tenant.onPanelError(j)
        rememberTmdbKey(j)
        rememberDemo(j)
        let t = j?.s("token") ?? ""
        if t.isEmpty { return nil }
        Store.cloudToken = t
        return t
    }

    /** token vigente de la línea (motor de video del panel, api/media_ios.php) */
    func lineToken() async -> String? {
        guard let s = Store.session() else { return nil }
        return await token(s)
    }

    /** Llama a un endpoint del panel con el token; si venció, pide otro una vez. */
    func call(_ block: (String) async -> Resp) async -> Resp? {
        guard let s = Store.session(), var tok = await token(s) else { return nil }
        var r = await block(tok)
        if r.code == 401 {
            Store.cloudToken = nil
            guard let t2 = await token(s) else { return nil }
            tok = t2
            r = await block(tok)
        }
        let j = r.json()
        if r.code == 403 || r.code == 404 { _ = Tenant.onPanelError(j) }
        if let t = j?.s("token"), !t.isEmpty { Store.cloudToken = t }
        rememberTmdbKey(j)
        rememberDemo(j)
        return r
    }

    private func rememberTmdbKey(_ j: JObj?) {
        guard let j = j, j["tmdbKey"] != nil else { return }
        // vacía: el distribuidor no tiene clave (el panel nunca le da la del dueño): se olvida la guardada
        let s = j.s("tmdbKey")
        let k = s == "missing_tmdb_key" ? "" : s
        if k != Store.tmdbKey { Store.tmdbKey = k }
    }

    /* ---------- carga ---------- */
    private let loads = Inflight<Void>()

    /** abrir la app, volver a ella y elegir perfil pueden pedirlo a la vez: un solo pedido por perfil */
    func load() async { await loads.run(Profiles.param) { await self.fetch() } }

    private func fetch() async {
        // demo: no hay "Continuar viendo" ni "Mi lista"
        if demo { clearLists(); return }
        // perfiles: Continuar viendo y Mi lista del perfil elegido (sin perfil, los del principal)
        let prof = Profiles.param
        guard let r = await call({ t in await Net.get(self.api + "?v=2&token=" + urlEnc(t) + (prof.isEmpty ? "" : "&profile=" + urlEnc(prof))) }) else { return }
        // 410: ese perfil ya no existe (eliminado en otro equipo): a «¿Quién está viendo?»
        if r.code == 410 { Profiles.shared.onGone(prof); return }
        // mientras tanto se eligió otro perfil: esto ya no es suyo
        guard prof == Profiles.param, let j = r.json() else { return }
        // caché de imágenes del panel encendida o apagada por el dueño (vale desde las próximas carátulas)
        if j["img"] != nil { PanelImg.on = j.b("img", true) }
        if j.b("demo") { return } // rememberDemo ya vació las listas
        var pm: [String: Progress] = [:]
        if let po = j.o("progress") {
            for (title, v) in po { if let o = v as? JObj, let p = parseProgress(title, o) { pm[title] = p } }
        }
        let fl = j.objs("favorites").compactMap { o -> (Item, String)? in parseFav(o).map { ($0, o.s("addedAt")) } }.sorted { $0.1 > $1.1 }
        apply(pm, fl.map { $0.0 })
    }

    private func apply(_ pm: [String: Progress], _ fl: [Item]) {
        lock.lock()
        progress = pm
        favs = [:]; favOrder = []
        for it in fl where favs[it.key] == nil { favs[it.key] = it; favOrder.append(it.key) }
        lock.unlock()
        bump()
    }

    func clear() {
        setDemo(false)
        lock.lock(); progress = [:]; favs = [:]; favOrder = []; lastSent = [:]; lock.unlock()
        bump()
    }

    private static let iso: ISO8601DateFormatter = { ISO8601DateFormatter() }()

    private func parseProgress(_ title: String, _ o: JObj) -> Progress? {
        let id = o.s("id").filter { $0.isNumber }
        let sid = o.s("seriesId").filter { $0.isNumber }
        let key: String
        switch o.s("type") {
        case "movie":
            guard !id.isEmpty else { return nil }
            key = "movie:\(id)"
        case "episode", "series":
            if !sid.isEmpty && !id.isEmpty { key = "series:\(sid):\(id)" }
            else if !sid.isEmpty { key = "series:\(sid)" }
            else if !id.isEmpty { key = "series:\(id)" }
            else { return nil }
        default: return nil
        }
        return Progress(key: key, title: title, label: title, poster: o.s("poster"),
                        position: Int64(o.d("position") * 1000), duration: Int64(o.d("duration") * 1000),
                        updated: Cloud.iso.date(from: o.s("updatedAt"))?.timeIntervalSince1970 ?? 0,
                        url: o.s("url"), categoryId: o.s("categoryId"), audio: o.o("play")?.s("a") ?? "")
    }

    private func parseFav(_ o: JObj) -> Item? {
        guard let id = Int(o.s("id")) else { return nil }
        let k: Kind
        switch o.s("type") { case "movie": k = .movie; case "series": k = .series; case "live": k = .live; default: return nil }
        return Item(id: id, name: o.s("title"), poster: o.s("poster"), kind: k, categoryId: o.s("categoryId"))
    }

    /* ---------- continuar viendo ---------- */
    func progress(_ key: String) -> Progress? { lock.lock(); defer { lock.unlock() }; return progress.values.first { $0.key == key } }

    func seriesProgress(_ seriesId: Int) -> Progress? {
        lock.lock(); defer { lock.unlock() }
        return progress.values.filter { $0.key == "series:\(seriesId)" || $0.key.hasPrefix("series:\(seriesId):") }.max { $0.updated < $1.updated }
    }

    func progressList() -> [Progress] {
        lock.lock(); defer { lock.unlock() }
        return Array(progress.values.filter { $0.position > 0 }.sorted { $0.updated > $1.updated }.prefix(30))
    }

    /** Guarda la posición; al panel como máximo cada 60 s por título salvo con force (pausa, salir, terminar, otro
     *  capítulo). Al 95 % se borra.
     *  audioPicked: el idioma (p.audio) se eligió a mano en este equipo y va al panel como «play.a» */
    func saveProgress(_ p: Progress, force: Bool = false, audioPicked: Bool = false) {
        if demo { return } // la demo no guarda progreso
        let parts = p.key.split(separator: ":").map(String.init)
        let isSeries = parts.first == "series"
        let done = p.duration > 0 && Double(p.position) >= Double(p.duration) * 0.95
        let now = Date().timeIntervalSince1970
        lock.lock()
        let stale = progress.values.filter { $0.title != p.title && sameMedia($0.key, p.key) }.map { $0.title }
        stale.forEach { progress.removeValue(forKey: $0) }
        progress.removeValue(forKey: p.title)
        if !done { var c = p; c.updated = now; progress[p.title] = c }
        let go = done || force || now - (lastSent[p.title] ?? 0) >= 60
        if go { lastSent[p.title] = now }
        lock.unlock()
        stale.forEach { deleteRemote($0) }
        bump()
        if !go { return }
        if done { deleteRemote(p.title); return }
        var body: JObj = ["action": "save", "title": p.title, "position": Double(p.position) / 1000, "duration": Double(p.duration) / 1000,
                          "url": p.url, "poster": p.poster, "type": isSeries ? "episode" : "movie",
                          "id": isSeries ? (parts.count > 2 ? parts[2] : "") : (parts.count > 1 ? parts[1] : ""),
                          "seriesId": isSeries && parts.count > 1 ? parts[1] : "", "categoryId": p.categoryId,
                          "platform": Tenant.app, "device": Device.id]
        // solo lo elegido a mano: mandar el idioma que ya traía borraría en el panel el número de pista que dejó Roku
        if audioPicked && !p.audio.isEmpty { body["play"] = ["a": p.audio] }
        post(body)
    }

    private func sameMedia(_ a: String, _ b: String) -> Bool {
        let pa = a.split(separator: ":"), pb = b.split(separator: ":")
        return pa.count >= 2 && pb.count >= 2 && pa[0] == pb[0] && pa[1] == pb[1]
    }

    private func deleteRemote(_ title: String) { post(["action": "delete", "title": title]) }

    private func post(_ body: JObj) {
        if demo { return } // la demo no escribe nada en el panel
        let api = self.api
        // el perfil de cuando se hizo el cambio (no se manda a otro perfil si se cambia mientras tanto)
        let prof = Profiles.param
        Task.detached {
            let r = await self.call { t in var b = body; b["token"] = t; if !prof.isEmpty { b["profile"] = prof }; return await Net.postJson(api, b) }
            if r?.code == 410 { Profiles.shared.onGone(prof) }
        }
    }

    /* ---------- favoritos ---------- */
    func isFav(_ key: String) -> Bool { lock.lock(); defer { lock.unlock() }; return favs[key] != nil }

    func favList(_ kind: Kind? = nil) -> [Item] {
        lock.lock(); defer { lock.unlock() }
        return favOrder.compactMap { favs[$0] }.filter { kind == nil || $0.kind == kind }
    }

    /** Agrega o quita; devuelve true si quedó en favoritos. */
    @discardableResult
    func toggleFav(_ item: Item) -> Bool {
        if blockedForDemo() { return false } // la demo no guarda Mi lista
        lock.lock()
        let on: Bool
        if favs[item.key] != nil {
            favs.removeValue(forKey: item.key); favOrder.removeAll { $0 == item.key }; on = false
        } else {
            favs[item.key] = item; favOrder.insert(item.key, at: 0); on = true
        }
        lock.unlock()
        bump()
        if on {
            post(["action": "fav_add", "item": ["id": String(item.id), "type": item.kind.rawValue, "title": item.name, "poster": item.poster, "categoryId": item.categoryId]])
        } else {
            post(["action": "fav_remove", "id": String(item.id), "type": item.kind.rawValue])
        }
        return on
    }
}
