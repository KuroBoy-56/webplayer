import SwiftUI
import Combine

enum Tab: Hashable { case home, series, movies, live, search, account }

/** Pantallas que se apilan sobre las pestañas. */
enum Route: Hashable {
    case detail(Item)
    case browse(String, Kind, Set<String>)
    /** «Ver todo» del Top 10 (como el web player): todo el tipo (nil = películas y series) por «Mejor valorados» */
    case topRated(String, Kind?)
    case platform(Platform)
    /** "Continuar viendo" (true) o "Mi lista" (false) */
    case saved(Bool)
    case sports
    case search
    /** Cuenta › Mis descargas */
    case downloads
    /** actor del elenco: nombre, id de TMDB (0 = se busca por nombre) y foto */
    case actor(String, Int, String)
}

/** Entrada de la lista de reproducción (siguiente episodio o canal anterior/siguiente). */
struct QueueEntry: Hashable {
    let id: Int; let title: String; let key: String; let poster: String; let ext: String
    /** duración que da el servidor (ms): el progreso la usa cuando el reproductor no la sabe (HLS del motor del panel) */
    var durMs: Int64 = 0
}

/** duración del servidor IPTV ("01:52:13", "112 min", "6720") en ms; 0 si no se entiende */
func serverDurationMs(_ raw: String) -> Int64 {
    let t = raw.trimmingCharacters(in: .whitespaces).lowercased()
    let parts = t.split(separator: ":").compactMap { Int64($0) }
    if parts.count >= 2, parts.count == t.split(separator: ":").count { return parts.reduce(0) { $0 * 60 + $1 } * 1000 }
    let digits = t.prefix { $0.isNumber }
    guard let n = Int64(digits), n > 0 else { return 0 }
    return t.contains("min") ? n * 60_000 : n * 1000  // "112 min" o segundos (duration_secs)
}

struct PlayRequest: Identifiable {
    let id = UUID()
    let kind: Kind
    let queue: [QueueEntry]
    let index: Int
    /** título con el que se guarda el progreso en el panel (nombre de la película o de la serie) */
    var saveTitle = ""
    var savePoster = ""
    var category = ""
    /** abierto al girar el teléfono en TV en vivo: volver a vertical lo cierra */
    var closeOnPortrait = false
    /** solo la prueba del simulador: direcciones fijas en lugar de las de la línea */
    var directUrls: [String] = []
    /** seguir desde aquí (ms), por ejemplo al volver del reproductor de iOS */
    var startAt: Int64 = 0
    /** el reproductor de iOS no pudo: va al de la app (VLC) */
    var forceApp = false
    /** descarga del equipo: directUrls es el archivo y no se guarda progreso en el panel */
    var offline = false
}

final class AppState: ObservableObject {
    @Published var session: Session?
    @Published var tab: Tab = .home
    @Published var stacks: [Tab: [Route]] = [:]
    @Published var movieCats: [Category] = []
    @Published var seriesCats: [Category] = []
    @Published var liveCats: [Category] = []
    @Published var movies: [Item] = []
    @Published var series: [Item] = []
    @Published var live: [Item] = []
    @Published var loading = false
    @Published var play: PlayRequest?
    /** tema de prueba del panel (Auto-Demo o una cuenta del tema): sin sesión, sin registro y sin caché */
    @Published var review: Panel.Review?
    @Published var toast: String?
    /** cambia cada vez que se vuelve del reproductor o cambian las carpetas bloqueadas */
    @Published var refresh = 0
    /** Cuenta › «Actualizar catálogo» en curso (no se repite y el botón lo dice) */
    @Published var catalogReloading = false
    /** el catálogo se está bajando o renovando (loadCatalog) y cuántos tipos (películas, series, canales) ya terminaron: el
     *  porcentaje de la carga del perfil (ProfileEnterView) */
    @Published var catalogBusy = false
    @Published var catalogDone = 0

    /* ---------- perfiles (docs/PERFILES.md del panel) ---------- */
    /** pantalla de perfiles abierta: false = elegir, true = administrar (nil = cerrada) */
    @Published var profilesOpen: Bool?
    /** abierta desde Cuenta (Atrás vuelve a la app) o al entrar */
    @Published var profilesFromAccount = false
    /** lo último que mandó el panel (api/profiles.php) */
    @Published var profilesData: Profiles.Info?
    /** el perfil ya se eligió (o no hay perfiles): ya se pueden leer Continuar viendo y Mi lista y entrar a la app */
    @Published var profileReady = false
    /** el perfil recién elegido: su avatar en el centro con el circulito hasta que Inicio está listo (ProfileEnterView) */
    @Published var entering: Profiles.Profile?
    /** todo listo: el avatar de la carga va a su lugar en la barra antes de quitarse */
    @Published var enterLeaving = false

    /** Cuenta › «Agregar / cambiar de lista de reproducción» (ListsView) */
    @Published var listsOpen = false
    /** nombre de la lista que se está cargando: tapa todo con el porcentaje hasta que está su catálogo (nil = ninguna) */
    @Published var listLoading: String?

    func openProfiles(manage: Bool) {
        profilesFromAccount = true
        profilesOpen = manage
    }

    /* ---------- catálogo completo y lo que se ve (perfil infantil: Kids.swift) ---------- */
    private var allCats: [Kind: [Category]] = [:]
    private var allItems: [Kind: [Item]] = [:]
    /** cada armado de un tipo lleva un número: uno viejo que termina después de uno nuevo no pisa lo nuevo */
    private var showGen: [Kind: Int] = [:]
    /** claves de lo que se ve (con un perfil infantil, una ficha de otra cosa no se abre) */
    private var shownKeys: Set<String> = []

    /** perfil infantil: ¿se puede abrir? (sin perfil infantil, todo) */
    func allowed(_ item: Item) -> Bool { !Profiles.kids || shownKeys.contains(item.key) }

    /** perfil infantil sin canales de niños en la lista: TV en vivo no aparece */
    var hideLive: Bool { Profiles.kids && live.isEmpty && !catalogBusy }

    /** el perfil cambió o llegaron veredictos de TMDB: se vuelve a armar todo lo que se ve */
    func applyKids() { for k in [Kind.movie, .series, .live] { show(k) } }

    private func show(_ kind: Kind) {
        showGen[kind, default: 0] += 1
        let gen = showGen[kind] ?? 0
        let cats = allCats[kind] ?? [], items = allItems[kind] ?? []
        guard Profiles.kids else { assign(kind, cats, items, kids: false); return }
        // perfil infantil sin catálogo todavía: nada (nunca las categorías sin filtrar)
        if items.isEmpty { assign(kind, [], items, kids: true); return }
        Task { @MainActor in
            let r = await Task.detached(priority: .userInitiated) { Kids.filter(kind, cats, items) }.value
            if gen == self.showGen[kind] { self.assign(kind, r.0, r.1, kids: true) }
        }
    }

    private func assign(_ kind: Kind, _ cats: [Category], _ items: [Item], kids: Bool) {
        // la lista cambia (perfil infantil o no): los índices de recientes / categorías se arman otra vez
        indexCache[kind] = nil
        switch kind {
        case .movie: if !cats.isEmpty || kids { movieCats = cats }; movies = items
        case .series: if !cats.isEmpty || kids { seriesCats = cats }; series = items
        case .live: if !cats.isEmpty || kids { liveCats = cats }; live = items
        }
        shownKeys = kids ? Set((movies + series + live).map { $0.key }) : []
    }

    func path(_ t: Tab) -> Binding<[Route]> {
        Binding(get: { self.stacks[t] ?? [] }, set: { self.stacks[t] = $0 })
    }

    func push(_ r: Route) {
        // lo que no pasa el filtro infantil no se abre aunque llegue por otro camino (Continuar viendo de otro equipo…);
        // el perfil infantil tampoco tiene Deportes, búsqueda ni descargas
        if Profiles.kids {
            switch r {
            case .detail(let it): if !allowed(it) { return }
            case .sports, .search, .downloads: return
            default: break
            }
        }
        stacks[tab, default: []].append(r)
    }
    func pop() { if !(stacks[tab]?.isEmpty ?? true) { stacks[tab]?.removeLast() } }

    func open(_ t: Tab) {
        if tab == t { stacks[t] = [] }
        tab = t
    }

    func reset() {
        stacks = [:]; tab = .home; play = nil
        movies = []; series = []; live = []; movieCats = []; seriesCats = []; liveCats = []
        allCats = [:]; allItems = [:]; shownKeys = []; showGen = [:]
        indexCache = [:]
        profilesOpen = nil; profilesData = nil; profileReady = false; entering = nil; enterLeaving = false; profilesFromAccount = false
        listsOpen = false
    }

    /* ---------- índices del catálogo (se calculan una vez por catálogo, no en cada redibujo) ---------- */
    private struct Index { let recent: [Item]; let byId: [Int: Item]; let groups: [String: [Item]] }
    /** se borra al cambiar el catálogo (put / reset) */
    private var indexCache: [Kind: Index] = [:]

    private func index(_ kind: Kind) -> Index {
        if let c = indexCache[kind] { return c }
        let all = kind == .movie ? movies : series
        let recent = all.sorted { $0.added > $1.added }
        var g: [String: [Item]] = [:]
        for it in recent { g[it.categoryId, default: []].append(it) }
        let c = Index(recent: recent, byId: Dictionary(all.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }), groups: g)
        indexCache[kind] = c
        return c
    }

    /** categoría -> títulos, los más nuevos primero */
    func grouped(_ kind: Kind) -> [String: [Item]] { index(kind).groups }

    /** películas o series, las más nuevas primero */
    func recent(_ kind: Kind) -> [Item] { index(kind).recent }

    /** carpetas que oculta el control parental: las bloqueadas y, si están ocultos, las de adultos (como Roku); ninguna
     * con el contenido protegido desbloqueado en esta sesión */
    func hiddenIds() -> Set<String> {
        if Store.unlockedNow { return [] }
        var h = Store.blockedCats
        if Store.hideAdult {
            for c in movieCats + seriesCats + liveCats where Store.isAdult(c.name) { h.insert(c.id) }
        }
        return h
    }

    /** carpetas que el control parental no oculta */
    func visible(_ cats: [Category]) -> [Category] {
        let b = hiddenIds()
        return b.isEmpty ? cats : cats.filter { !b.contains($0.id) }
    }

    func visibleItems(_ items: [Item]) -> [Item] {
        let b = hiddenIds()
        return b.isEmpty ? items : items.filter { !b.contains($0.categoryId) }
    }

    /** película o serie completa a partir de una entrada de "Continuar viendo" ("movie:12" o "series:5:301") */
    func item(from p: Progress) -> Item? {
        let parts = p.key.split(separator: ":")
        guard parts.count >= 2, let id = Int(parts[1]) else { return nil }
        switch parts[0] {
        case "movie": return index(.movie).byId[id] ?? Item(id: id, name: p.title, poster: p.poster, kind: .movie, categoryId: p.categoryId)
        case "series": return index(.series).byId[id] ?? Item(id: id, name: p.title, poster: p.poster, kind: .series, categoryId: p.categoryId)
        default: return nil
        }
    }

    /* ---------- reproducción ---------- */
    func playMovie(_ item: Item, ext: String, duration: String = "") {
        guard allowed(item) else { return }
        play = PlayRequest(kind: .movie, queue: [QueueEntry(id: item.id, title: item.name, key: item.key, poster: item.poster, ext: ext.ifEmpty(item.ext),
                                                            durMs: serverDurationMs(duration))],
                           index: 0, saveTitle: item.name, savePoster: item.poster, category: item.categoryId)
    }

    func playEpisode(_ series: Item, _ eps: [Episode], _ index: Int) {
        guard allowed(series) else { return }
        let q = eps.map { e in
            QueueEntry(id: e.id, title: "\(series.name) · " + tr("T%d E%d", e.season, e.num) + (!e.title.isEmpty && !e.title.contains(series.name) ? " · \(e.title)" : ""),
                       key: "series:\(series.id):\(e.id)", poster: e.image.ifEmpty(series.poster), ext: e.ext, durMs: serverDurationMs(e.duration))
        }
        play = PlayRequest(kind: .series, queue: q, index: max(0, min(index, q.count - 1)), saveTitle: series.name, savePoster: series.poster, category: series.categoryId)
    }

    /** descargas sin internet: una película o los episodios descargados de una serie (pasa al siguiente) */
    func playDownloads(_ list: [Downloads.Entry], _ index: Int) {
        guard !list.isEmpty else { return }
        let i = max(0, min(index, list.count - 1))
        let q = list.map { e in
            QueueEntry(id: e.streamId, title: e.isMovie ? e.title : "\(e.seriesName) · " + tr("T%d E%d", e.season, e.episode) + " · \(e.title)",
                       key: e.key, poster: Downloads.image(e.poster, e.posterUrl), ext: e.ext)
        }
        let first = list[i]
        play = PlayRequest(kind: first.isMovie ? .movie : .series, queue: q, index: i, saveTitle: first.isMovie ? first.title : first.seriesName,
                           directUrls: list.map { Downloads.shared.fileURL($0).absoluteString }, offline: true)
    }

    /** canal: la lista de su categoría permite cambiar de canal en el reproductor */
    func playLive(_ channels: [Item], _ index: Int, closeOnPortrait: Bool = false) {
        guard !channels.isEmpty else { return }
        let from = max(0, index - 300), to = min(channels.count, index + 300)
        let win = Array(channels[from..<to])
        play = PlayRequest(kind: .live, queue: win.map { QueueEntry(id: $0.id, title: $0.name, key: $0.key, poster: $0.poster, ext: "") }, index: index - from,
                           closeOnPortrait: closeOnPortrait)
    }

    /** canal dentro de su categoría (o de la lista completa) */
    func playChannel(_ ch: Item) {
        let list = live.filter { $0.categoryId == ch.categoryId }
        let l = list.isEmpty ? [ch] : list
        playLive(l, l.firstIndex { $0.id == ch.id } ?? 0)
    }

    /* ---------- catálogo ---------- */
    private func put(_ kind: Kind, _ cats: [Category], _ items: [Item]) {
        indexCache[kind] = nil
        if !cats.isEmpty { allCats[kind] = cats }
        allItems[kind] = items
        show(kind)
    }

    /**
     Cuenta › «Actualizar catálogo» (como Roku): películas, series y canales otra vez del servidor IPTV aunque la copia del
     equipo sea nueva, y Continuar viendo / Mi lista del panel. Lo de antes sigue en pantalla mientras baja; si el servidor
     no contesta un tipo, se conserva lo anterior de ese tipo.
     */
    @MainActor
    func reloadCatalog() async {
        guard let s = session, !catalogReloading else { return }
        catalogReloading = true
        defer { catalogReloading = false }
        toast = tr("Actualizando el catálogo…")
        Xtream.clearDetails()
        var ok = true
        await withTaskGroup(of: (Kind, ([Category], [Item])?).self) { g in
            for k in [Kind.movie, .series, .live] { g.addTask { (k, await Xtream.refresh(s, k)) } }
            for await (k, r) in g {
                guard session == s else { continue }
                if let r = r { put(k, r.0, r.1) } else { ok = false }
            }
        }
        guard session == s else { return }
        await Cloud.shared.load()
        refresh += 1
        toast = tr(ok ? "Catálogo actualizado" : "No se pudo actualizar todo el catálogo; se conserva lo anterior")
    }

    /**
     Porcentaje de la carga: cada tipo del catálogo (películas, series, canales) es un tercio; el que se baja avanza solo con
     el tiempo sin llegar a su parte, y nunca vuelve atrás.
     */
    @MainActor
    func followLoad(_ show: @escaping (Int) -> Void) async {
        var pct = 0
        var seen = -1
        var since = Date()
        while !Task.isCancelled {
            let d = min(3, max(0, catalogDone))
            if d != seen { seen = d; since = Date() }
            let part: Double = 0.9 * (1 - exp(-Date().timeIntervalSince(since) / 12))
            let target: Int = !catalogBusy ? 100 : min(99, Int((Double(d) + part) / 3 * 100))
            if target > pct { pct = target; show(pct) }
            try? await Task.sleep(nanoseconds: 250_000_000)
        }
    }

    /** primero la copia del equipo (al instante) y después, en segundo plano, el servidor si la copia es vieja */
    @MainActor
    func loadCatalog(_ s: Session) async {
        let kinds: [Kind] = [.movie, .series, .live]
        catalogBusy = true; catalogDone = 0
        // la carga de la lista anterior (cancelada) no da por terminada la de la nueva
        defer { if session == nil || session == s { catalogBusy = false } }
        for k in kinds { if let c = Xtream.cached(s, k) { put(k, c.0, c.1) } }
        loading = (allItems[.movie] ?? []).isEmpty
        await withTaskGroup(of: (Kind, ([Category], [Item])?).self) { g in
            for k in kinds {
                g.addTask {
                    if CatalogCache.isStale(s, k) || Xtream.cached(s, k) == nil { return (k, await Xtream.refresh(s, k)) }
                    return (k, nil)
                }
            }
            for await (k, r) in g {
                guard session == s else { continue }
                if let r = r { put(k, r.0, r.1) }
                if k == .movie { loading = false }
                catalogDone += 1
            }
        }
        // categorías que faltan (catálogo guardado sin categorías)
        for k in kinds where (allCats[k] ?? []).isEmpty {
            let c = await Xtream.categories(s, k)
            if session == s && !c.isEmpty { put(k, c, allItems[k] ?? []) }
        }
        loading = false
        // sin nada de un tipo: el servidor IPTV no respondió (o la línea no lo trae)
        guard session == s else { return }
        let empty = kinds.filter { (k: Kind) -> Bool in (allItems[k] ?? []).isEmpty }
        if !empty.isEmpty {
            let names = empty.map { $0 == .movie ? "películas" : $0 == .series ? "series" : "canales" }.joined(separator: ", ")
            ErrorReport.report("network", "No se pudo cargar: \(names)", detail: "servidor \(s.dnsName)", screen: "catalogo")
        }
    }
}
