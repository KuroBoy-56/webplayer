import SwiftUI

struct HomeView: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var cloud: Cloud
    @EnvironmentObject var tenant: Tenant
    @ObservedObject private var week = WeekTop.shared
    /** «En vivo ahora»: solo con perfiles, perfil no infantil y Deportes del distribuidor (como Android) */
    @StateObject private var live = LiveSportsModel()
    @ObservedObject private var profiles = Profiles.shared
    @ObservedObject private var sportsPrefs = SportsLive.shared
    /** la barra se oscurece al bajar (solo cambia al cruzar el límite: no redibuja en cada paso del scroll) */
    @State private var solid = false

    var body: some View {
        GeometryReader { g in
            if state.loading && state.movies.isEmpty {
                LoadingView(text: tr("Preparando tu catálogo…"))
            } else {
                content(g.size)
            }
        }
        .background(Theme.bg.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .task { await week.load() }
        // la fila se pide cada «ttl» del panel (60 s como mínimo) solo con Inicio a la vista (la tarea se cancela al salir) y se arma otra vez al llegar el catálogo
        .task(id: "\(liveActive)|\(profiles.current?.id ?? "")") {
            if !liveActive { await live.stop(); return }
            await live.poll(state)
        }
        .onChange(of: state.live.count) { _ in if liveActive { Task { await live.rebuild(state) } } }
        .onChange(of: sportsPrefs.prefRev) { _ in if liveActive { Task { await live.rebuild(state) } } }
    }

    private var liveActive: Bool { profiles.current != nil && !Profiles.kids && tenant.sportsEnabled && state.session != nil }

    private func content(_ size: CGSize) -> some View {
        let pad = sidePad(size), pw = posterWidth(size)
        // ya ordenadas (las más nuevas primero) una vez por catálogo: nada de ordenar miles de títulos en cada redibujo
        let movies = state.visibleItems(state.recent(.movie)), series = state.visibleItems(state.recent(.series))
        let recentM = Array(movies.prefix(40))
        let recentS = Array(series.prefix(40))
        // Top 10 de la semana del panel (TMDB) cruzado con el catálogo; lo que falte, lo mejor calificado de la semana
        let top10 = week.top10Home(movies: movies, series: series)
        let mcats = state.visible(state.movieCats)
        let safe = mcats + state.visible(state.seriesCats)
        // el distribuidor puede no separar su contenido por plataformas (features.platforms = false)
        let platforms = tenant.platformsEnabled ? Platforms.list.filter { !Platforms.categoriesFor(safe, $0.kw).isEmpty } : []
        let genreRows: [(String, [Item])] = Platforms.genres.compactMap { (label, kw) in
            let f = Platforms.genreFilter(movies, Platforms.categoriesFor(mcats, kw), kw, label: label)
            let l = Array(movies.lazy.filter(f).prefix(30))
            return l.count >= 4 ? (label, l) : nil
        }
        let cont = cloud.progressList()
        let favs = cloud.favList().filter { $0.kind != .live }
        let m = Array(recentM.prefix(30).sorted { $0.rating > $1.rating }.prefix(4))
        let se = Array(recentS.prefix(30).sorted { $0.rating > $1.rating }.prefix(3))
        var hero = [Item]()
        for i in 0..<max(m.count, se.count) { if i < m.count { hero.append(m[i]) }; if i < se.count { hero.append(se[i]) } }
        _ = cloud.rev
        _ = state.refresh
        _ = week.rev

        return ZStack(alignment: .top) {
          ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                ScrollOffsetReader(space: "home")
                if !hero.isEmpty { HeroCards(items: hero, width: size.width, height: size.height, topPad: UIDevice.current.userInterfaceIdiom == .pad ? 128 : 116).padding(.bottom, 8) }
                else { Color.clear.frame(height: 116) }
                ShelfRow(title: tr("Continuar viendo para %@", cloud.shownUser(state.session)), items: cont, pad: pad, onViewAll: { state.push(.saved(true)) }) { _, p in
                    if let it = state.item(from: p) { ContinueCard(item: it, progress: p, width: pw) }
                }
                ShelfRow(title: tr("Mi lista"), items: favs, pad: pad, onViewAll: { state.push(.saved(false)) }) { _, it in
                    PosterCard(item: it, width: pw) { state.push(.detail(it)) }
                }
                ShelfRow(title: tr("Top 10 de la semana"), items: top10, pad: pad, onViewAll: { state.push(.topRated(tr("Mejor valorados"), nil)) }) { i, it in
                    Top10Card(rank: i + 1, item: it, width: pw * 1.15) { state.push(.detail(it)) }
                }
                if liveActive && live.enabled == true { LiveSportsRow(live: live, pad: pad) }
                // con «En vivo ahora» las plataformas solo vuelven (debajo) si se activaron en Cuenta; antes de la primera
                // respuesta vale lo de la última vez para esta línea, así no aparecen y se van
                if !(liveActive && !Store.platformCards && (live.enabled ?? Store.liveAvail)) {
                    ShelfRow(title: tr("Plataformas"), items: platforms, pad: pad) { _, p in
                        PlatformCard(platform: p, width: size.width >= 700 ? 200 : 150) { state.push(.platform(p)) }
                    }
                }
                ShelfRow(title: tr("Películas recién agregadas"), items: recentM, pad: pad, onViewAll: { state.push(.browse(tr("Películas recién agregadas"), .movie, [])) }) { _, it in
                    PosterCard(item: it, width: pw) { state.push(.detail(it)) }
                }
                ShelfRow(title: tr("Series recién agregadas"), items: recentS, pad: pad, onViewAll: { state.push(.browse(tr("Series recién agregadas"), .series, [])) }) { _, it in
                    PosterCard(item: it, width: pw) { state.push(.detail(it)) }
                }
                ForEach(Array(genreRows.enumerated()), id: \.offset) { _, row in
                    ShelfRow(title: tr(row.0), items: row.1, pad: pad, onViewAll: { state.push(.browse(tr(row.0), .movie, [BrowseView.genrePrefix + row.0])) }) { _, it in
                        PosterCard(item: it, width: pw) { state.push(.detail(it)) }
                    }
                }
                Spacer(minLength: 40)
            }
          }
          .coordinateSpace(name: "home")
          .onPreferenceChange(ScrollOffsetKey.self) { v in if (v > 260) != solid { solid = v > 260 } }
          .refreshable { await Cloud.shared.load() }
          PhoneTopBar(current: nil, solid: solid, pad: pad)
        }
    }

}

/** Continuar viendo: carátula con barra roja de avance */
struct ContinueCard: View {
    @EnvironmentObject var state: AppState
    let item: Item
    let progress: Progress
    let width: CGFloat

    var body: some View {
        VStack(spacing: 0) {
            Button { state.push(.detail(item)) } label: {
                ZStack {
                    ItemPoster(item: progress.poster.isEmpty ? item : { var c = item; c.poster = progress.poster; return c }())
                    Image(systemName: "play.fill").font(.system(size: 20)).foregroundColor(.white)
                        .frame(width: 46, height: 46).background(Color.black.opacity(0.6)).clipShape(Circle()).overlay(Circle().stroke(Color.white, lineWidth: 1.5))
                }.frame(width: width, height: width * 1.5).clipped()
            }.buttonStyle(.plain)
            ProgressBar(value: progress.fraction).frame(height: 3)
            Text(progress.label).font(.system(size: 11)).foregroundColor(Theme.muted).lineLimit(1).padding(6).frame(width: width, alignment: .leading)
        }
        .background(Color(hex: 0x1F1F1F)).clipShape(RoundedRectangle(cornerRadius: 6))
    }
}

struct Top10Card: View {
    let rank: Int
    let item: Item
    let width: CGFloat
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(alignment: .bottom, spacing: -14) {
                Text("\(rank)").font(.system(size: width * 0.7, weight: .black)).foregroundColor(.black)
                    .shadow(color: .white, radius: 0, x: 1, y: 1).shadow(color: .white, radius: 0, x: -1, y: -1)
                ItemPoster(item: item).frame(width: width * 0.75, height: width * 1.1).clipShape(RoundedRectangle(cornerRadius: 6))
            }.frame(height: width * 1.1)
        }.buttonStyle(.plain)
    }
}

struct PlatformCard: View {
    let platform: Platform
    let width: CGFloat
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            ZStack {
                Color(hex: platform.color)
                if !platform.image.isEmpty { Image(platform.image).resizable().scaledToFill() }
                else { Text(tr(platform.label)).font(.system(size: 20, weight: .black)).foregroundColor(.white) }
            }
            .frame(width: width, height: width * 0.56).clipShape(RoundedRectangle(cornerRadius: 8))
        }.buttonStyle(.plain)
    }
}
