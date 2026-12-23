import SwiftUI

/**
 * Películas o Series, igual que Android para celular: destacados, "Agregadas recientemente", Top 10 y una
 * fila por categoría (con "Ver todo"); arriba la barra con Series / Películas / Deportes / Mi lista.
 */
struct CatalogView: View {
    @EnvironmentObject var state: AppState
    let kind: Kind
    @ObservedObject private var week = WeekTop.shared
    /** la barra se oscurece al bajar (solo cambia al cruzar el límite: no redibuja en cada paso del scroll) */
    @State private var solid = false

    var body: some View {
        GeometryReader { g in
            // las más nuevas primero, ordenadas una vez por catálogo
            let all = state.visibleItems(state.recent(kind == .movie ? .movie : .series))
            if state.loading && all.isEmpty {
                LoadingView(text: tr("Preparando tu catálogo…"))
            } else {
                content(g.size, all)
            }
        }
        .background(Theme.bg.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
    }

    private func content(_ size: CGSize, _ all: [Item]) -> some View {
        let pad = sidePad(size), pw = posterWidth(size)
        let recent = Array(all.prefix(20))
        _ = week.rev
        let top10 = week.top10(all, series: kind == .series)
        let hero = Array(all.prefix(40).sorted { $0.rating > $1.rating }.prefix(6))
        let cats = state.visible(kind == .movie ? state.movieCats : state.seriesCats)
        let groups = state.grouped(kind)
        let rows: [CatRow] = cats.compactMap { c in
            guard let l = groups[c.id], !l.isEmpty else { return nil }
            return CatRow(cat: c, items: Array(l.prefix(20)))
        }
        let title = kind == .movie ? "Películas" : "Series"
        return ZStack(alignment: .top) {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ScrollOffsetReader(space: "cat\(title)")
                    if !hero.isEmpty { HeroCards(items: hero, width: size.width, height: size.height, topPad: UIDevice.current.userInterfaceIdiom == .pad ? 128 : 116).padding(.bottom, 8) }
                    else { Color.clear.frame(height: 116) }
                    ShelfRow(title: tr("Agregadas recientemente"), items: recent, pad: pad, onViewAll: { state.push(.browse(tr("Agregadas recientemente"), kind, [])) }) { _, it in
                        PosterCard(item: it, width: pw) { state.push(.detail(it)) }
                    }
                    ShelfRow(title: tr("Top 10 de la semana"), items: top10, pad: pad, onViewAll: { state.push(.topRated(tr("Mejor valorados"), kind)) }) { i, it in
                        Top10Card(rank: i + 1, item: it, width: pw * 1.15) { state.push(.detail(it)) }
                    }
                    ForEach(rows) { row in
                        ShelfRow(title: row.cat.name, items: row.items, pad: pad, onViewAll: { state.push(.browse(row.cat.name, kind, [row.cat.id])) }) { _, it in
                            PosterCard(item: it, width: pw) { state.push(.detail(it)) }
                        }
                    }
                    if all.isEmpty { EmptyMessage(text: tr(kind == .movie ? "No hay películas en tu lista." : "No hay series en tu lista.")).frame(height: 240) }
                    Spacer(minLength: 40)
                }
            }
            .coordinateSpace(name: "cat\(title)")
            .onPreferenceChange(ScrollOffsetKey.self) { v in if (v > 260) != solid { solid = v > 260 } }
            PhoneTopBar(current: kind == .movie ? .movies : .series, solid: solid, pad: pad)
        }
    }
}

struct CatRow: Identifiable {
    let cat: Category
    let items: [Item]
    var id: String { cat.id }
}

/** rejilla de carátulas (miles de títulos: LazyVGrid solo dibuja lo visible) */
struct PosterGrid: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var cloud: Cloud
    let items: [Item]
    let size: CGSize
    var withProgress = false

    var body: some View {
        let pad = sidePad(size)
        let cols = max(3, Int((size.width - pad * 2 + 8) / (posterWidth(size) + 8)))
        let w = (size.width - pad * 2 - CGFloat(cols - 1) * 8) / CGFloat(cols)
        ScrollView {
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(w), spacing: 8), count: cols), spacing: 8) {
                ForEach(items, id: \.key) { it in
                    PosterCard(item: it, width: w, progress: withProgress ? (it.kind == .series ? cloud.seriesProgress(it.id) : cloud.progress(it.key))?.fraction ?? 0 : 0) {
                        state.push(.detail(it))
                    }
                }
            }.padding(.horizontal, pad).padding(.vertical, 12)
        }
    }
}

/**
 * Explorar (como Android, ExploreScreen): Todo / Películas / Series, ordenar (Agregados recientemente / A - Z / Z - A /
 * Mejor valorados), «Filtrar por título…», total, chips de género y de plataforma (solo si el distribuidor tiene
 * plataformas) y la cuadrícula. «Ver todo» de una fila la abre con su filtro. `categoryIds` admite marcas:
 * "*all" = películas y series, "g:<género>" = ese género; el resto son carpetas. kind nil = películas y series.
 */
struct BrowseView: View {
    static let genrePrefix = "g:"
    static let allMark = "*all"
    @EnvironmentObject var state: AppState
    @EnvironmentObject var tenant: Tenant
    @EnvironmentObject var cloud: Cloud
    /** géneros de TMDB (api/genres.php): al llegar se rearman la lista y los chips */
    @ObservedObject private var tmdbGenres = Genres.shared
    let title: String
    let platform: Platform?
    private let cats: Set<String>
    /** 0 = todo, 1 = películas, 2 = series */
    @State private var type: Int
    @State private var sort: Int
    @State private var genre: String
    @State private var query = ""
    /** lo que se muestra: se arma en segundo plano (BrowseFilter) para que la pantalla nunca se trabe; nil = todavía no */
    @State private var result: BrowseFilter.Result?

    init(title: String, kind: Kind?, categoryIds: Set<String>, platform: Platform?, sort: Int = 0, all: Bool = false) {
        self.title = title
        self.platform = platform
        self.cats = categoryIds.filter { $0 != BrowseView.allMark && !$0.hasPrefix(BrowseView.genrePrefix) }
        let g = categoryIds.first { $0.hasPrefix(BrowseView.genrePrefix) }.map { String($0.dropFirst(BrowseView.genrePrefix.count)) } ?? ""
        _genre = State(initialValue: g)
        _sort = State(initialValue: sort)
        let t = kind == nil || categoryIds.contains(BrowseView.allMark) ? 0 : (kind == .series ? 2 : 1)
        _type = State(initialValue: t)
    }

    var body: some View {
        GeometryReader { g in
            let pad = sidePad(g.size)
            let mCats = state.visible(state.movieCats), sCats = state.visible(state.seriesCats)
            let shown = result?.items ?? []
            let genres = Platforms.genres.filter { result?.genres.contains($0.0) == true }
            let plats = tenant.platformsEnabled && cats.isEmpty && platform == nil
                ? Platforms.list.filter { !Platforms.categoriesFor(mCats + sCats, $0.kw).isEmpty } : []
            let cols = max(3, Int((g.size.width - pad * 2 + 8) / (posterWidth(g.size) + 8)))
            let w = (g.size.width - pad * 2 - CGFloat(cols - 1) * 8) / CGFloat(cols)
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if cats.isEmpty {
                        HStack(spacing: 0) {
                            ForEach([(0, tr("Todo")), (1, tr("Películas")), (2, tr("Series"))], id: \.0) { t in
                                Text(t.1).font(.system(size: 15, weight: type == t.0 ? .bold : .regular))
                                    .foregroundColor(type == t.0 ? .black : .white)
                                    .padding(.horizontal, 18).padding(.vertical, 8)
                                    .background(Capsule().fill(type == t.0 ? Color.white : Color.clear))
                                    .onTapGesture { if type != t.0 { type = t.0; genre = "" } }
                            }
                        }.padding(2).overlay(Capsule().stroke(Color.white.opacity(0.5), lineWidth: 1))
                    }
                    HStack(spacing: 10) {
                        Menu {
                            Picker(tr("Ordenar"), selection: $sort) {
                                Text(tr("Agregados recientemente")).tag(0)
                                Text("A - Z").tag(1)
                                Text("Z - A").tag(3)
                                Text(tr("Mejor valorados")).tag(2)
                            }
                        } label: {
                            HStack {
                                Text(sortLabel).lineLimit(1).foregroundColor(.white)
                                Spacer(minLength: 2)
                                Image(systemName: "chevron.down").foregroundColor(.white)
                            }.font(.system(size: 14)).padding(10).background(Color.black).overlay(RoundedRectangle(cornerRadius: 4).stroke(Color.white.opacity(0.5), lineWidth: 1))
                        }.frame(maxWidth: .infinity)
                        HStack {
                            TextField(tr("Filtrar por título…"), text: $query)
                                .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.search)
                                .foregroundColor(.white)
                            if !query.isEmpty { Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundColor(.white) } }
                        }.padding(10).background(Color.black).overlay(RoundedRectangle(cornerRadius: 4).stroke(Color.white.opacity(0.5), lineWidth: 1))
                        .frame(maxWidth: .infinity)
                    }
                    Text(result == nil ? " " : tr("%d títulos", shown.count)).font(.system(size: 14)).foregroundColor(Theme.muted)
                    if cats.isEmpty && !genres.isEmpty {
                        chips {
                            chip(tr("Todos los géneros"), genre.isEmpty) { genre = "" }
                            ForEach(genres, id: \.0) { gn in chip(tr(gn.0), genre == gn.0) { genre = genre == gn.0 ? "" : gn.0 } }
                        }
                    }
                    if !plats.isEmpty {
                        chips { ForEach(plats) { p in chip(tr(p.label), false) { state.push(.platform(p)) } } }
                    }
                    Divider().background(Color(hex: 0x2A2A2A))
                    if result == nil { ProgressView().tint(Theme.accent).scaleEffect(1.3).frame(maxWidth: .infinity, minHeight: 200) }
                    else if shown.isEmpty { EmptyMessage(text: tr("No hay títulos.")).frame(height: 200) }
                    LazyVGrid(columns: Array(repeating: GridItem(.fixed(w), spacing: 8), count: cols), spacing: 8) {
                        ForEach(shown, id: \.key) { it in
                            PosterCard(item: it, width: w, progress: (it.kind == .series ? cloud.seriesProgress(it.id) : cloud.progress(it.key))?.fraction ?? 0) {
                                state.push(.detail(it))
                            }
                        }
                    }
                }.padding(.horizontal, pad).padding(.vertical, 12)
            }
        }
        .background(Theme.bg.ignoresSafeArea())
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .task(id: job) {
            // al escribir se espera a que termine la palabra
            if !query.isEmpty { try? await Task.sleep(nanoseconds: 250_000_000) }
            if Task.isCancelled { return }
            let j = job, movies = state.movies, series = state.series
            let cats: [Category] = (type == 2 ? [] : state.visible(state.movieCats)) + (type == 1 ? [] : state.visible(state.seriesCats))
            let r = await Task.detached(priority: .userInitiated) { BrowseFilter.run(j, movies, series, cats) }.value
            if !Task.isCancelled { result = r }
        }
        // géneros de TMDB de todo el tipo visible: primero la plataforma / carpeta abierta, después el resto (sin bloquear)
        .task(id: "\(type)|\(state.movies.count)|\(state.series.count)") {
            let j = job, movies = state.movies, series = state.series
            let cats: [Category] = (type == 2 ? [] : state.visible(state.movieCats)) + (type == 1 ? [] : state.visible(state.seriesCats))
            await Task.detached(priority: .utility) {
                let all = BrowseFilter.typeItems(j, movies, series)
                if j.platform != nil || !j.cats.isEmpty { Genres.request(BrowseFilter.folder(j, all, cats)) }
                Genres.request(all)
            }.value
        }
    }

    private var job: BrowseFilter.Job {
        BrowseFilter.Job(type: type, sort: sort, genre: genre, query: query.trimmed.folded, platform: platform, cats: cats, hidden: state.hiddenIds(),
                         movies: state.movies.count, series: state.series.count, rev: tmdbGenres.rev)
    }

    private var sortLabel: String {
        switch sort { case 1: return "A - Z"; case 3: return "Z - A"; case 2: return tr("Mejor valorados"); default: return tr("Agregados recientemente") }
    }

    private func chips<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 10) { content() } }
    }

    private func chip(_ text: String, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(text).font(.system(size: 15, weight: on ? .bold : .regular)).foregroundColor(on ? .black : .white).lineLimit(1)
                .padding(.horizontal, 16).padding(.vertical, 8)
                .background(Capsule().fill(on ? Color.white : Color.clear))
                .overlay(Capsule().stroke(on ? Color.white : Color.white.opacity(0.5), lineWidth: 1))
        }.buttonStyle(.plain)
    }
}

/** la lista y los géneros de Explorar, fuera del hilo de la pantalla (con miles de títulos la trababa) */
enum BrowseFilter {
    /** lo que pidió la pantalla; al cambiar algo se arma otra vez (los números avisan de otro catálogo o de géneros nuevos) */
    struct Job: Equatable {
        /** 0 = todo, 1 = películas, 2 = series */
        let type: Int
        let sort: Int
        let genre: String
        let query: String
        let platform: Platform?
        let cats: Set<String>
        let hidden: Set<String>
        let movies: Int, series: Int, rev: Int
    }
    struct Result { let items: [Item]; let genres: Set<String> }

    static func typeItems(_ j: Job, _ movies: [Item], _ series: [Item]) -> [Item] {
        let all = j.type == 1 ? movies : j.type == 2 ? series : movies + series
        return j.hidden.isEmpty ? all : all.filter { !j.hidden.contains($0.categoryId) }
    }

    /** solo la plataforma o la carpeta abierta */
    static func folder(_ j: Job, _ items: [Item], _ typeCats: [Category]) -> [Item] {
        if let p = j.platform {
            let ids = Platforms.categoriesFor(typeCats, p.kw)
            return items.filter { ids.contains($0.categoryId) }
        }
        return j.cats.isEmpty ? items : items.filter { j.cats.contains($0.categoryId) }
    }

    static func run(_ j: Job, _ movies: [Item], _ series: [Item], _ typeCats: [Category]) -> Result {
        let all = typeItems(j, movies, series)
        let gs = Set(all.lazy.compactMap { $0.genre }.filter { !$0.isEmpty })
        let tg = Genres.keysIn(all)
        let genres = Platforms.genres.filter { Platforms.genreAvailable(typeCats, gs, $0.1, label: $0.0, tmdb: tg) }.map { $0.0 }
        var l = folder(j, all, typeCats)
        if !j.genre.isEmpty, let gd = Platforms.genres.first(where: { $0.0 == j.genre }) {
            l = l.filter(Platforms.genreFilter(all, Platforms.categoriesFor(typeCats, gd.1), gd.1, label: gd.0))
        }
        if !j.query.isEmpty { l = l.filter { $0.name.folded.contains(j.query) } }
        switch j.sort {
        case 1: l.sort { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
        case 3: l.sort { $0.name.localizedStandardCompare($1.name) == .orderedDescending }
        case 2: l.sort { $0.rating != $1.rating ? $0.rating > $1.rating : $0.added > $1.added }
        default: l.sort { $0.added > $1.added }
        }
        return Result(items: l, genres: Set(genres))
    }
}

/** rejilla completa de "Continuar viendo" o de "Mi lista" */
struct SavedView: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var cloud: Cloud
    let continueWatching: Bool

    var body: some View {
        GeometryReader { g in
            let list: [Item] = {
                _ = cloud.rev
                if continueWatching {
                    var seen = Set<String>()
                    return cloud.progressList().compactMap { p in state.item(from: p).map { var c = $0; if !p.poster.isEmpty { c.poster = p.poster }; return c } }
                        .filter { seen.insert($0.key).inserted }
                }
                return cloud.favList().filter { $0.kind != .live }
            }()
            if list.isEmpty { EmptyMessage(text: tr(continueWatching ? "Todavía no empezaste nada." : "Agrega películas y series con \"Mi lista\".")) }
            else { PosterGrid(items: list, size: g.size, withProgress: continueWatching) }
        }
        .background(Theme.bg.ignoresSafeArea())
        .navigationTitle(tr(continueWatching ? "Continuar viendo" : "Mi lista"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

/** Buscar en películas, series y canales */
struct SearchView: View {
    @EnvironmentObject var state: AppState
    @State private var q = ""
    @State private var shown = ""

    var body: some View {
        GeometryReader { g in
            let ql = shown.trimmed.folded
            let movies = ql.count < 2 ? [] : Array(state.visibleItems(state.movies).filter { $0.name.folded.contains(ql) }.prefix(60))
            let series = ql.count < 2 ? [] : Array(state.visibleItems(state.series).filter { $0.name.folded.contains(ql) }.prefix(60))
            let live = ql.count < 2 ? [] : Array(state.visibleItems(state.live).filter { $0.name.folded.contains(ql) }.prefix(40))
            let pad = sidePad(g.size), pw = posterWidth(g.size)
            ScrollView {
                VStack(alignment: .leading, spacing: 4) {
                    if ql.count < 2 { Text(tr("Escribe al menos 2 letras")).foregroundColor(Theme.muted).padding(pad) }
                    else if movies.isEmpty && series.isEmpty && live.isEmpty { Text(tr("Sin resultados para \"%@\"", shown)).foregroundColor(Theme.muted).padding(pad) }
                    ShelfRow(title: tr("Películas"), items: movies, pad: pad) { _, it in PosterCard(item: it, width: pw) { state.push(.detail(it)) } }
                    ShelfRow(title: tr("Series"), items: series, pad: pad) { _, it in PosterCard(item: it, width: pw) { state.push(.detail(it)) } }
                    if !live.isEmpty {
                        Text(tr("Canales")).font(.system(size: 18, weight: .bold)).foregroundColor(.white).padding(.horizontal, pad).padding(.top, 8)
                        ForEach(live, id: \.key) { ch in
                            Button { state.playChannel(ch) } label: {
                                HStack(spacing: 12) {
                                    RemoteImage(url: ch.poster, mode: .fit, maxPixel: 160).frame(width: 56, height: 36).background(Color(hex: 0x222222)).clipShape(RoundedRectangle(cornerRadius: 4))
                                    Text(ch.name).foregroundColor(.white).lineLimit(1)
                                    Spacer()
                                    Image(systemName: "play.circle").foregroundColor(Theme.muted)
                                }.padding(.horizontal, pad).padding(.vertical, 6)
                            }.buttonStyle(.plain)
                        }
                    }
                }
            }
        }
        .background(Theme.bg.ignoresSafeArea())
        .navigationTitle(tr("Buscar"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Button { state.push(.browse(tr("Explorar"), .movie, [BrowseView.allMark])) } label: {
                    Label(tr("Explorar"), systemImage: "square.grid.2x2")
                }
            }
        }
        .searchable(text: $q, placement: .navigationBarDrawer(displayMode: .always), prompt: tr("Películas, series o canales"))
        .task(id: q) {
            try? await Task.sleep(nanoseconds: 250_000_000)
            if !Task.isCancelled { shown = q }
        }
    }
}
