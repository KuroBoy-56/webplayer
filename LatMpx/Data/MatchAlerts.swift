import Foundation
import UserNotifications
import BackgroundTasks

/** equipo favorito, en el formato de la nube (api/alerts.php): n = nombre de TheSportsDB, l = en pantalla, b = escudo, lg = liga, sp = deporte */
struct FavTeam: Hashable {
    let n: String, l: String, b: String, lg: String, sp: String
    var name: String { l.isEmpty ? n : l }
    var json: JObj { ["n": n, "l": l, "b": b, "lg": lg, "sp": sp] }
}

/**
 * Avisos de los partidos de los equipos favoritos (como Android): 30 minutos antes, 10 minutos antes y al empezar, con
 * notificaciones locales del iPhone (llegan con la app cerrada y no necesitan servidor de push). Los equipos y los
 * partidos marcados en otro equipo (celular, TV, computadora) se guardan en la nube del panel (api/alerts.php, por
 * línea): el panel solo lo habilita con los perfiles encendidos para iOS y nunca en una demo. Los partidos salen de los
 * próximos 21 días del panel (api/sports_fixtures.php), nunca de TheSportsDB. iOS guarda como mucho 64 avisos
 * pendientes: se programan los primeros 60. Se vuelve a programar al abrir la app, al volver a ella, al cambiar los
 * equipos y, con la app cerrada, cuando iOS deja actualizar en segundo plano (BGAppRefreshTask, más o menos cada hora).
 */
final class MatchAlerts: ObservableObject {
    static let shared = MatchAlerts()
    /** el mismo identificador va en BGTaskSchedulerPermittedIdentifiers (project.yml) */
    static let refreshId = "com.latmpx.player.matchrefresh"
    private static let prefix = "ma|"
    private static let maxPending = 60

    /** el panel guarda equipos para esta línea (perfiles encendidos para iOS y no es una demo) */
    @Published private(set) var enabled = false
    @Published private(set) var teams: [FavTeam] = []
    /** permiso de notificaciones del iPhone: nil = todavía no se preguntó */
    @Published private(set) var permission: Bool?
    /** partidos marcados en otro equipo (solo se toca en el hilo principal) */
    @Published private(set) var marked: [String: JObj] = [:]

    private var api: String { PanelUrl.api("alerts.php") }
    /** «&profile=» del perfil elegido (api/alerts.php guarda equipos y partidos por línea y perfil; sin perfil, el principal) */
    private var profQuery: String { Profiles.param.isEmpty ? "" : "&profile=" + urlEnc(Profiles.param) }

    /** lo que dice la nube; false = sin avisos para esta línea o sin respuesta */
    private func apply(_ j: JObj?) async -> Bool {
        guard let j = j, j.b("success") else { return false }
        let on = j.b("enabled")
        let list = on ? j.objs("teams").compactMap { x -> FavTeam? in
            x.s("n").isEmpty ? nil : FavTeam(n: x.s("n"), l: x.s("l"), b: x.s("b"), lg: x.s("lg"), sp: x.s("sp"))
        } : []
        var ev = [String: JObj]()
        for (k, v) in (on ? j.o("events") : nil) ?? [:] { if let o = v as? JObj { ev[k] = o } }
        let prefs = on ? j.o("prefs") : nil
        await MainActor.run {
            self.marked = ev; self.enabled = on; self.teams = list
            // deporte preferido y eventos favoritos de este perfil (la nube manda)
            if let p = prefs, Profiles.now != nil { SportsLive.shared.applyPrefs(p) }
        }
        return on
    }

    enum SaveResult { case ok, off, fail(String?) }

    /** ese partido o programa tiene aviso (solo en el hilo principal) */
    func isMarked(_ id: String) -> Bool { marked[id] != nil }

    /**
     * Aviso de un programa de la guía («tv:canal:inicio:fin»): marca o quita en la nube y reprograma las notificaciones.
     * off = el panel no tiene avisos para esta app (perfiles apagados para iOS)
     */
    func setProgram(_ id: String, title: String, start: Double, on: Bool) async -> SaveResult {
        await setMark(id, title, start, "", "", on)
    }

    /** Aviso de un partido (mantener presionada su tarjeta en Deportes): igual que un programa, con sus equipos */
    func setEvent(_ e: SportEvent, on: Bool) async -> SaveResult {
        await setMark(e.id, Self.title(e), e.start, e.home, e.away, on)
    }

    /** activar el aviso solo vale si faltan más de 5 minutos para que empiece (quitarlo, siempre; el panel dice 409 too_late) */
    static func tooLate(_ e: SportEvent) -> Bool { e.start <= Date().timeIntervalSince1970 + 300 }

    /** solo un partido que todavía no empezó ofrece el aviso (uno en vivo ya no tiene nada que recordar), salvo quitar uno marcado */
    func canAsk(_ e: SportEvent) -> Bool { isMarked(e.id) || e.start > Date().timeIntervalSince1970 }

    private func setMark(_ id: String, _ title: String, _ start: Double, _ home: String, _ away: String, _ on: Bool) async -> SaveResult {
        guard Store.session() != nil else { return .fail(nil) }
        let body: JObj = ["action": "event", "id": id, "on": on, "platform": Tenant.app, "profile": Profiles.param,
                          "event": ["t": title, "s": Int64(start * 1000), "h": home, "a": away] as JObj]
        let r = await Cloud.shared.call { t in
            var b = body
            b["token"] = t
            return await Net.postJson(self.api, b)
        }
        guard let j = r?.json() else { return .fail(nil) }
        if !j.b("success") { return .fail(j.s("error").isEmpty ? nil : j.s("error")) }
        if !(await apply(j)) { return .off }
        await reschedule()
        return .ok
    }

    private let syncs = Inflight<Bool>()

    /** baja de la nube los equipos y los partidos marcados (Inicio y la vuelta a la app a la vez: un solo pedido) */
    @discardableResult
    func sync() async -> Bool {
        guard Store.session() != nil else { return false }
        let q = profQuery
        return await syncs.run(q) {
            let r = await Cloud.shared.call { t in await Net.get(self.api + "?platform=" + urlEnc(Tenant.app) + "&token=" + urlEnc(t) + q, timeout: 15) }
            return await self.apply(r?.json())
        }
    }

    /** reemplaza los equipos en la nube (el celular, la TV y la computadora de la misma línea los ven) y reprograma */
    func setTeams(_ list: [FavTeam]) async -> Bool {
        let body: JObj = ["action": "set_teams", "teams": list.map { $0.json }, "platform": Tenant.app, "profile": Profiles.param]
        let r = await Cloud.shared.call { t in
            var b = body
            b["token"] = t
            return await Net.postJson(self.api, b)
        }
        let ok = await apply(r?.json())
        if ok { await reschedule() }
        return ok
    }

    /** pide el permiso de notificaciones (el cuadro de iOS sale una sola vez; después, solo desde Ajustes) */
    func requestPermission() async -> Bool {
        let ok = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
        await MainActor.run { self.permission = ok }
        if ok { await reschedule() }
        return ok
    }

    func refreshPermission() async {
        let st = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        let p: Bool? = st == .notDetermined ? nil : (st == .authorized || st == .provisional || st == .ephemeral)
        await MainActor.run { self.permission = p }
    }

    /** al abrir la app o volver a ella: nube y avisos al día */
    func refresh() async {
        await refreshPermission()
        if await sync() { await reschedule() }
    }

    /** sesión cerrada: sin avisos ni equipos */
    func clear() {
        let c = UNUserNotificationCenter.current()
        c.getPendingNotificationRequests { reqs in
            c.removePendingNotificationRequests(withIdentifiers: reqs.map { $0.identifier }.filter { $0.hasPrefix(MatchAlerts.prefix) })
        }
        DispatchQueue.main.async { self.marked = [:]; self.enabled = false; self.teams = [] }
    }

    static func title(_ e: SportEvent) -> String {
        let h = e.homeLabel.isEmpty ? e.home : e.homeLabel, a = e.awayLabel.isEmpty ? e.away : e.awayLabel
        if !h.isEmpty && !a.isEmpty { return "\(h) vs \(a)" }
        return e.title.isEmpty ? e.league : e.title
    }

    /** el logo del distribuidor guardado en el equipo para los avisos (nil = Omitir, sin logo o sin red) */
    private static func logoFile() async -> URL? {
        let url = await MainActor.run { Tenant.shared.brand?.logoUrl ?? "" }
        guard let src = URL(string: url), !url.isEmpty else { return nil }
        let ext = ["png", "jpg", "jpeg", "gif"].contains(src.pathExtension.lowercased()) ? src.pathExtension.lowercased() : "png"
        let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        // nombre estable por dirección (hashValue cambia en cada arranque)
        let file = dir.appendingPathComponent("notif_logo_" + String(url.utf8.reduce(UInt64(5381)) { ($0 &* 33) &+ UInt64($1) }) + "." + ext)
        if FileManager.default.fileExists(atPath: file.path) { return file }
        var req = URLRequest(url: src)
        req.timeoutInterval = 8
        guard let (data, resp) = try? await URLSession.shared.data(for: req), (resp as? HTTPURLResponse)?.statusCode == 200, !data.isEmpty,
              (try? data.write(to: file)) != nil else { return nil }
        return file
    }

    private static func attachment(_ logo: URL) -> UNNotificationAttachment? {
        let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "." + logo.pathExtension)
        guard (try? FileManager.default.copyItem(at: logo, to: tmp)) != nil else { return nil }
        return try? UNNotificationAttachment(identifier: "logo", url: tmp)
    }

    private static func stageText(_ stage: Int, program: Bool) -> String {
        if program { return stage == 30 ? tr("El programa empieza en 30 minutos") : stage == 10 ? tr("Faltan 10 minutos para el programa") : tr("¡Ya empezó! El programa está en vivo") }
        return stage == 30 ? tr("El partido empieza en 30 minutos") : stage == 10 ? tr("Está por comenzar: faltan 10 minutos") : tr("¡Ya comenzó! El partido está en vivo")
    }

    /** programa los avisos de los partidos de los equipos favoritos (21 días) y de los marcados, los más cercanos primero */
    func reschedule() async {
        let c = UNUserNotificationCenter.current()
        let old = await c.pendingNotificationRequests().map { $0.identifier }.filter { $0.hasPrefix(Self.prefix) }
        c.removePendingNotificationRequests(withIdentifiers: old)
        let (on, names, marks) = await MainActor.run { (self.enabled, Set(self.teams.map { $0.n }), self.marked) }
        var list: [(id: String, title: String, start: Double)] = []
        var seen = Set<String>()
        if on, !names.isEmpty, let fx = await SportsPanel.fixtures(0).fx {
            for e in fx.events where !e.postponed && (names.contains(e.home) || names.contains(e.away)) {
                if seen.insert(e.id).inserted { list.append((e.id, Self.title(e), e.start)) }
            }
        }
        for (id, o) in (on ? marks : [:]) {
            // la nube guarda el inicio en milisegundos
            let raw = Double(o.s("s")) ?? 0
            if raw > 0 && seen.insert(id).inserted { list.append((id, o.s("t"), raw > 1e11 ? raw / 1000 : raw)) }
        }
        // la campanita sale de esta lista, aunque el iPhone no deje mandar notificaciones
        remember(list)
        materialize()
        let st = await c.notificationSettings().authorizationStatus
        guard st == .authorized || st == .provisional || st == .ephemeral, on else { return }
        let logo = await Self.logoFile()
        let now = Date().timeIntervalSince1970
        var n = 0
        for x in list.sorted(by: { $0.start < $1.start }) {
            for stage in [30, 10, 0] {
                let at = x.start - Double(stage * 60)
                if at <= now + 5 || n >= Self.maxPending { continue }
                let content = UNMutableNotificationContent()
                content.title = x.title
                content.body = Self.stageText(stage, program: x.id.hasPrefix("tv:"))
                content.sound = .default
                content.threadIdentifier = "matches"
                // logo del distribuidor junto al texto (el ícono chico de iOS siempre es el de la app); cada aviso con su
                // copia, porque iOS se queda con el archivo
                if let logo, let a = Self.attachment(logo) { content.attachments = [a] }
                let trig = UNTimeIntervalNotificationTrigger(timeInterval: at - now, repeats: false)
                try? await c.add(UNNotificationRequest(identifier: Self.prefix + x.id + "|" + String(stage), content: content, trigger: trig))
                n += 1
            }
        }
        Self.scheduleRefresh()
    }

    // ---------- campanita (24 h): como Android, cada aviso (30 min, 10 min, inicio) queda aquí además de la notificación ----------

    struct Bell: Hashable { let at: Double; let title: String; let text: String }

    /** sube con cada aviso nuevo o al leerlos: la campanita se vuelve a dibujar */
    @Published private(set) var bellRev = 0
    private static let ud = UserDefaults.standard
    /** línea y perfil de ahora (cada perfil tiene su campanita) */
    private var bkey: String { (Store.session().map { "\($0.user)@\($0.base)" } ?? "-") + "|" + Profiles.param }

    /** guarda los partidos que avisan; «seen» = desde cuándo se conocen (un aviso anterior a eso no se inventa) */
    private func remember(_ list: [(id: String, title: String, start: Double)]) {
        let now = Date().timeIntervalSince1970
        let key = "ma_plan|" + bkey
        let old = Self.ud.array(forKey: key) as? [[String: Any]] ?? []
        var seen: [String: Double] = [:]
        for o in old { if let id = o["id"] as? String, let t = o["seen"] as? Double { seen[id] = t } }
        let plan: [[String: Any]] = list.map { ["id": $0.id, "t": $0.title, "s": $0.start, "seen": seen[$0.id] ?? now] }
        Self.ud.set(plan, forKey: key)
    }

    /** pasa a la campanita los avisos cuya hora ya llegó (últimas 24 h); se llama cada 30 s con la campanita a la vista */
    func materialize() {
        let now = Date().timeIntervalSince1970
        let k = bkey
        let plan = Self.ud.array(forKey: "ma_plan|" + k) as? [[String: Any]] ?? []
        var bell = (Self.ud.array(forKey: "ma_bell|" + k) as? [[String: Any]] ?? []).filter { ($0["at"] as? Double ?? 0) >= now - 86400 }
        var keys = Set(bell.compactMap { $0["k"] as? String })
        var added = false
        for p in plan {
            guard let id = p["id"] as? String, let s = p["s"] as? Double else { continue }
            let seen = p["seen"] as? Double ?? now
            for stage in [30, 10, 0] {
                let at = s - Double(stage * 60)
                let key = id + "|" + String(stage)
                if at > now || at < now - 86400 || at < seen - 5 || keys.contains(key) { continue }
                bell.append(["k": key, "at": at, "t": p["t"] as? String ?? "", "x": Self.stageText(stage, program: id.hasPrefix("tv:"))])
                keys.insert(key)
                added = true
            }
        }
        if added { Self.ud.set(bell, forKey: "ma_bell|" + k); DispatchQueue.main.async { self.bellRev += 1 } }
    }

    /** los avisos de las últimas 24 h, el más reciente primero */
    func bellList() -> [Bell] {
        let cut = Date().timeIntervalSince1970 - 86400
        let all = Self.ud.array(forKey: "ma_bell|" + bkey) as? [[String: Any]] ?? []
        return all.compactMap { o -> Bell? in
            guard let at = o["at"] as? Double, at >= cut else { return nil }
            return Bell(at: at, title: o["t"] as? String ?? "", text: o["x"] as? String ?? "")
        }.sorted { $0.at > $1.at }
    }

    func unread() -> Int {
        let seen = Self.ud.double(forKey: "ma_seen|" + bkey)
        return bellList().filter { $0.at > seen }.count
    }

    func markRead() {
        Self.ud.set(Date().timeIntervalSince1970, forKey: "ma_seen|" + bkey)
        bellRev += 1
    }

    // ---------- actualización con la app cerrada ----------

    /** se registra al arrancar la app (antes de que termine de abrir, como pide iOS) */
    static func registerBackground() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: refreshId, using: nil) { task in
            scheduleRefresh()
            let work = Task {
                if await MatchAlerts.shared.sync() { await MatchAlerts.shared.reschedule() }
                task.setTaskCompleted(success: true)
            }
            task.expirationHandler = { work.cancel() }
        }
    }

    static func scheduleRefresh() {
        let r = BGAppRefreshTaskRequest(identifier: refreshId)
        // como Android (cada 15 min): iOS decide cuándo, pero no antes de esto
        r.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(r)
    }
}
