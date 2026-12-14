import Foundation

/** Cuenta › Eventos favoritos: id de TheSportsDB, nombre y deporte; today = partidos de hoy en la agenda (solo al elegir) */
struct FavLeague: Hashable {
    let id: String
    let name: String
    let sport: String
    var today = 0
    var sportLabel = ""
}

/**
 * Partidos EN VIVO con marcador para «En vivo ahora» de Inicio (api/sports_live.php del panel) y, con next=1, los próximos
 * de las 24 h siguientes (soon, sin marcador). Solo hay datos si el panel tiene una clave de pago de TheSportsDB para este
 * cliente: si no, enabled = false y la fila no existe. Igual que Android (data/SportsLive.kt). Aquí también están las
 * preferencias (deporte preferido, eventos favoritos) y su copia en la nube (api/alerts.php «prefs» / «set_prefs»).
 */
final class SportsLive: ObservableObject {
    static let shared = SportsLive()

    /** el panel dio partidos en vivo para este cliente (clave de pago): Cuenta muestra «Deporte preferido» */
    @Published var available = false
    /** nombres de las disciplinas del panel (api/sports.php, en el idioma de la app) */
    @Published var labels: [String: String] = [:]
    /** sube cuando el deporte preferido o los eventos favoritos cambian (también al llegar de la nube) */
    @Published var prefRev = 0
    /** envíos de preferencias a la nube sin terminar: mientras hay uno, lo que baja no pisa lo que se acaba de elegir */
    private var pushing = 0

    struct LiveData {
        let enabled: Bool
        let ttl: Int
        let events: [SportEvent]
        let sports: [String: SportInfo]
        let rules: MatchRules
        let iptvOnly: Bool
    }

    /** nil = el panel no respondió (la fila deja lo que tenía) */
    static func load() async -> LiveData? {
        guard let j = await Cloud.shared.call({ t in await Net.get(PanelUrl.api("sports_live.php") + "?soon=1&next=1&token=" + urlEnc(t)) })?.json() else { return nil }
        let t = j.i("ttl")
        // el «ttl» del panel, nunca menos de 60 s (menos pedidos al hosting)
        let ttl = min(3600, max(60, t))
        let on = j.b("enabled")
        await MainActor.run { SportsLive.shared.available = on; Store.liveAvail = on }
        if !on { return LiveData(enabled: false, ttl: ttl, events: [], sports: [:], rules: Sports.rulesOf(nil), iptvOnly: false) }
        let now = Date().timeIntervalSince1970
        let events = j.objs("events").compactMap { e -> SportEvent? in
            let id = e.s("id")
            let soon = e.b("soon")
            let s = e.d("s")
            // un próximo que «empezaba» hace más de 5 min y el livescore no trae: fuera
            if id.isEmpty || (e.s("h").isEmpty && e.s("a").isEmpty && e.s("ev").isEmpty) || (soon && s > 0 && s < now - 300) { return nil }
            let tv = e.objs("tv").compactMap { x -> TvChannel? in x.s("n").isEmpty ? nil : TvChannel(name: x.s("n"), country: x.s("c")) }
            return SportEvent(id: id, sport: e.s("sp"), league: e.s("lg"), leagueBadge: e.s("lb"), title: e.s("ev"), home: e.s("h"), away: e.s("a"),
                              homeBadge: e.s("hb"), awayBadge: e.s("ab"), homeScore: e.s("hs"), awayScore: e.s("as"), start: s > 0 ? s : now, venue: "",
                              status: e.s("st"), postponed: false, tv: tv, leagueId: e.s("li"), progress: e.s("pr"), soon: soon, poster: e.s("th"))
        }
        var sports: [String: SportInfo] = [:]
        for (k, v) in j.o("sports") ?? [:] {
            if let o = v as? JObj { sports[k] = SportInfo(label: o.s("label").ifEmpty(k), icon: o.s("icon"), minutes: o.i("minutes") > 0 ? o.i("minutes") : 120) }
        }
        return LiveData(enabled: true, ttl: ttl, events: events, sports: sports, rules: Sports.rulesOf(j.o("match")), iptvOnly: j.s("chan") == "iptv")
    }

    /** deportes para «Deporte preferido»: nombre de TheSportsDB -> nombre que se muestra */
    static let choices: [(String, String)] = [
        ("Soccer", "Fútbol"), ("Basketball", "Baloncesto"), ("American Football", "Fútbol americano"), ("Baseball", "Béisbol"),
        ("Ice Hockey", "Hockey"), ("Tennis", "Tenis"), ("Motorsport", "Motor"), ("Fighting", "Combate"), ("Boxing", "Boxeo"),
        ("Rugby", "Rugby"), ("Volleyball", "Voleibol"), ("Handball", "Balonmano"), ("Golf", "Golf"), ("Cricket", "Cricket"), ("Esports", "eSports"),
    ]

    func label(_ sp: String) -> String { labels[sp] ?? Self.choices.first { $0.0 == sp }.map { tr($0.1) } ?? sp }

    /** todas las disciplinas del panel (las de la agenda y todas las encendidas) y las de siempre, por nombre */
    func sportChoices() -> [(String, String)] {
        var keys: [String] = []
        for k in Array(labels.keys) + Self.choices.map({ $0.0 }) where !keys.contains(k) { keys.append(k) }
        return keys.map { ($0, label($0)) }.sorted { $0.1.lowercased() < $1.1.lowercased() }
    }

    /**
     * Cuenta › Eventos favoritos: las ligas de la agenda (con cuántos partidos tienen hoy), las de los próximos 21 días y
     * las copas del panel; solo las del deporte preferido, las que juegan hoy primero. Las elegidas siempre están para
     * poder quitarlas. Sin deporte preferido no hay nada que elegir (Cuenta pide elegirlo primero).
     */
    static func leagueChoices() async -> [FavLeague] {
        async let a = Sports.load()
        async let f = SportsPanel.fixtures(0)
        let ag = await a
        let fx = await f.fx
        var cal = Calendar.current
        cal.timeZone = Sports.zone
        func day(_ t: Double) -> Int {
            let c = cal.dateComponents([.year, .month, .day], from: Date(timeIntervalSince1970: t))
            return (c.year ?? 0) * 10000 + (c.month ?? 0) * 100 + (c.day ?? 0)
        }
        let today = day(Date().timeIntervalSince1970)
        var order: [String] = []
        var map: [String: FavLeague] = [:]
        for e in ag?.events ?? [] where !e.leagueId.isEmpty && !e.league.isEmpty {
            var x = map[e.leagueId] ?? FavLeague(id: e.leagueId, name: e.league, sport: e.sport)
            if map[e.leagueId] == nil { order.append(e.leagueId) }
            if day(e.start) == today { x.today += 1 }
            map[e.leagueId] = x
        }
        for (id, v) in fx?.leagues ?? [:] where map[id] == nil && !v.name.isEmpty {
            map[id] = FavLeague(id: id, name: v.name, sport: v.sport)
            order.append(id)
        }
        // copas internacionales y de selecciones (Champions, CONCACAF, Mundial FIFA…) aunque esta semana no jueguen
        for c in ag?.cups ?? [] where map[c.id] == nil && !c.name.isEmpty { map[c.id] = c; order.append(c.id) }
        for l in Store.liveLeagues where map[l.id] == nil { map[l.id] = l; order.append(l.id) }
        let sp = Store.preferredSport
        if sp.isEmpty { return [] }
        let list = order.compactMap { map[$0] }.filter { $0.sport.caseInsensitiveCompare(sp) == .orderedSame }
            .map { l -> FavLeague in var x = l; x.sportLabel = ag?.sports[l.sport]?.label ?? l.sport; return x }
        return list.sorted { a, b in
            if (a.today == 0) != (b.today == 0) { return a.today > 0 }
            if a.sport.lowercased() != b.sport.lowercased() { return a.sport.lowercased() < b.sport.lowercased() }
            return a.name.lowercased() < b.name.lowercased()
        }
    }

    /* ---------- nube: «prefs» de api/alerts.php (lo que se elige en la TV o en Android se ve aquí y al revés) ---------- */

    /** lo que bajó de la nube (solo para el perfil abierto): la nube manda; si nunca se guardó (at = 0) se sube lo de este equipo */
    func applyPrefs(_ p: JObj) {
        if pushing > 0 { return }
        if p.d("at") <= 0 {
            if !Store.preferredSport.isEmpty || !Store.liveLeagues.isEmpty { pushPrefs() }
            return
        }
        let sp = p.s("sp")
        let lg = p.objs("lg").compactMap { o -> FavLeague? in o.s("id").isEmpty ? nil : FavLeague(id: o.s("id"), name: o.s("n"), sport: o.s("sp")) }
        if sp == Store.preferredSport && lg.map({ $0.id }) == Store.liveLeagues.map({ $0.id }) { return }
        Store.preferredSport = sp
        Store.liveLeagues = lg
        prefRev += 1
    }

    /** sube el deporte preferido y los eventos favoritos de este perfil (después de elegirlos en Cuenta); solo con perfiles */
    func pushPrefs() {
        guard Profiles.now != nil else { return }
        let sp = Store.preferredSport
        let lg: [JObj] = Store.liveLeagues.map { ["id": $0.id, "n": $0.name, "sp": $0.sport] }
        let prefs: JObj = ["sp": sp, "spn": sp.isEmpty ? "" : label(sp), "lg": lg]
        let body: JObj = ["action": "set_prefs", "prefs": prefs, "platform": Tenant.app, "profile": Profiles.param]
        pushing += 1
        Task {
            _ = await Cloud.shared.call { t in
                var b = body
                b["token"] = t
                return await Net.postJson(PanelUrl.api("alerts.php"), b)
            }
            await MainActor.run { SportsLive.shared.pushing -= 1 }
        }
    }
}
