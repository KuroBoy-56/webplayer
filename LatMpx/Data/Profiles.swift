import Foundation
import Combine

/**
 * Perfiles como Netflix (docs/PERFILES.md del panel): api/profiles.php y el perfil elegido. Cada llamada a
 * api/progress.php y api/alerts.php lleva «profile» con el elegido (Cloud, MatchAlerts); sin perfil elegido todo va al
 * principal, como siempre. El PIN nunca se guarda en el equipo: se comprueba en el panel (pin_check) cada vez.
 */
final class Profiles: ObservableObject {
    static let shared = Profiles()

    struct Profile: Hashable, Identifiable {
        let id: String
        let name: String
        let avatar: String
        let locked: Bool
        let main: Bool
        let kids: Bool
    }

    struct Info {
        let enabled: Bool
        let max: Int
        let profiles: [Profile]
        let canCreate: Bool
        let avatars: [String]
    }

    enum Outcome {
        case ok(Info)
        case fail(String, String)
    }

    /** fondo de «¿Quién está viendo?»: lo más destacado de la semana en TMDB (solo nombre y calificación) */
    struct Featured: Hashable {
        let image: String
        let name: String
        let rating: String
        let kind: String
    }

    /** perfil elegido (nil = sin perfiles: todo va al principal) */
    @Published private(set) var current: Profile?
    /** sube cuando el panel contesta 410 (el perfil elegido ya no existe): la interfaz vuelve a la pantalla de perfiles */
    @Published private(set) var gone = 0

    private let lock = NSLock()
    private var cur: Profile?   // copia que se puede leer desde cualquier hilo

    static var now: Profile? { shared.lock.locked { shared.cur } }

    /** «profile» para progress.php y alerts.php ("" = el principal, no se manda) */
    static var param: String {
        guard let p = now, !p.id.isEmpty, p.id != "main" else { return "" }
        return p.id
    }

    /** ¿el perfil elegido es infantil? (el principal nunca lo es) */
    static var kids: Bool {
        guard let p = now else { return false }
        return p.kids && !p.main && p.id != "main"
    }

    func choose(_ p: Profile?) {
        lock.locked { cur = p }
        if let p = p { Store.lastProfile = p.id }
        if Thread.isMainThread { current = p } else { DispatchQueue.main.async { self.current = p } }
    }

    /** 410 de progress.php / alerts.php para el perfil «sent» (solo si sigue siendo el de ahora: no un envío viejo) */
    func onGone(_ sent: String) {
        guard !sent.isEmpty, sent == Profiles.param else { return }
        DispatchQueue.main.async { self.gone += 1 }
    }

    private var url: String { PanelUrl.api("profiles.php") }

    /** la lista (max = las conexiones de la línea que ya se saben por player_api.php) */
    func load(max: Int) async -> Outcome {
        let u = url
        let r = await Cloud.shared.call { t in
            await Net.get(u + "?token=" + urlEnc(t) + "&lang=" + urlEnc(L10n.current) + (max > 0 ? "&max=\(max)" : ""))
        }
        return parse(r)
    }

    /** create, update, delete, pin_set, pin_clear, pin_check, pin_reset (sección 3 de docs/PERFILES.md) */
    func act(_ action: String, _ fields: JObj = [:]) async -> Outcome {
        let u = url
        let r = await Cloud.shared.call { t in
            var b = fields
            b["action"] = action; b["lang"] = L10n.current; b["token"] = t
            return await Net.postJson(u, b)
        }
        return parse(r)
    }

    private func parse(_ r: Resp?) -> Outcome {
        guard let j = r?.json() else { return .fail(tr("No se pudo conectar con el panel"), "") }
        if !j.b("success") { return .fail(j.s("error").ifEmpty(tr("No se pudo completar. Inténtalo de nuevo.")), j.s("code")) }
        let list = j.objs("profiles").compactMap { o -> Profile? in
            let id = o.s("id")
            return id.isEmpty ? nil : Profile(id: id, name: o.s("name"), avatar: o.s("avatar"), locked: o.b("locked"), main: o.b("main"), kids: o.b("kids"))
        }
        let avatars = (j.a("avatars") ?? []).compactMap { $0 as? String }.filter { !$0.isEmpty }
        // reglas del perfil infantil (solo llegan si algún perfil es infantil): las mismas en todas las apps
        if let kr = j.o("kidsRules") { Kids.saveRules(kr) }
        return .ok(Info(enabled: j.b("enabled"), max: j.i("max"), profiles: list, canCreate: j.b("canCreate"), avatars: avatars))
    }

    /* ---------- fondo: lo más destacado de la semana ---------- */
    private var featCache: (key: String, at: Date, list: [Featured])?

    /**
     * Lo más destacado de la semana en TMDB (trending de películas y series por api/tmdb.php del panel): 15 a 20 títulos
     * con fondo (página 1 y, si no llegan a 15, la 2). 6 h en memoria por idioma y distribuidor.
     */
    func featuredList() async -> [Featured] {
        let key = Tmdb.lang + "|" + Tenant.code
        if let c = lock.locked({ featCache }), c.key == key, Date().timeIntervalSince(c.at) < 6 * 3600 { return c.list }
        var out: [Featured] = []
        var seen = Set<String>()
        var ok = false
        for page in 1...2 where out.count < 15 {
            let r = await Net.get(PanelUrl.api("tmdb.php") + "?path=trending/all/week&language=" + urlEnc(Tmdb.lang) + "&page=\(page)" + Tenant.query(), timeout: 15)
            guard r.ok, let j = r.json() else { break }
            ok = true
            for o in j.objs("results") where out.count < 20 {
                let bd = o.s("backdrop_path"), kind = o.s("media_type")
                if bd.isEmpty || (kind != "movie" && kind != "tv") { continue }
                let name = o.s("title").ifEmpty(o.s("name"))
                if name.isEmpty || !seen.insert(kind + ":" + o.s("id")).inserted { continue }
                let v = o.d("vote_average")
                out.append(Featured(image: "https://image.tmdb.org/t/p/w1280" + bd, name: name, rating: v > 0 ? String(format: "%.1f", v) : "", kind: kind))
            }
        }
        if ok { lock.locked { featCache = (key, Date(), out) } }
        return out
    }
}
