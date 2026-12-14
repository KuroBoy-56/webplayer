import SwiftUI
import UIKit

/** un partido de la fila con su canal: m.best siempre existe (solo salen los que el cliente puede ver) */
struct LiveCard: Identifiable {
    let e: SportEvent
    let m: SportMatch
    let info: SportInfo?
    var id: String { e.id }
}

/**
 * «En vivo ahora» de Inicio (como Android, LiveSportsRow.kt): solo con perfiles, perfil no infantil, Deportes del
 * distribuidor encendido y una clave de pago de TheSportsDB en el panel (api/sports_live.php). Se pide cada «ttl» del panel
 * (60 s como mínimo) mientras Inicio se ve y la app está a la vista. Solo salen los partidos con un canal que el cliente
 * tiene: el que lo transmite, el de la guía del panel (api/sports_epg.php) o el de los equipos, siempre uno real de su
 * servidor IPTV. Con «Deporte preferido» y «Eventos favoritos» (Cuenta), solo esos. Hasta 20: en vivo primero, después los próximos por hora.
 */
final class LiveSportsModel: ObservableObject {
    static let maxCards = 20

    @Published private(set) var cards: [LiveCard] = []
    @Published private(set) var chans: SpChans?
    /** lo que dijo el panel (nil = todavía no contestó) */
    @Published private(set) var enabled: Bool?
    private var data: SportsLive.LiveData?
    private var epg: [String: [String]] = [:]
    private var gen = 0

    /** sin sesión, sin perfil o perfil infantil: la fila no existe */
    @MainActor func stop() { data = nil; cards = []; chans = nil; enabled = nil; gen += 1 }

    /** pide los partidos cada «ttl» segundos; se cancela al salir de Inicio y espera mientras la app está en segundo plano */
    @MainActor func poll(_ state: AppState) async {
        var pulled = Date.distantPast
        while !Task.isCancelled {
            // deporte preferido y eventos favoritos de la nube (lo que se eligió en la TV o en Android): cada 5 min con Inicio abierto
            while UIApplication.shared.applicationState != .active && !Task.isCancelled { try? await Task.sleep(nanoseconds: 2_000_000_000) }
            if Task.isCancelled { return }
            if Date().timeIntervalSince(pulled) >= 300 { pulled = Date(); await MatchAlerts.shared.sync() }
            if let d = await SportsLive.load() {
                data = d
                enabled = d.enabled
                await rebuild(state)
            }
            try? await Task.sleep(nanoseconds: UInt64(data?.ttl ?? 60) * 1_000_000_000)
        }
    }

    /** vuelve a emparejar los partidos con los canales (llegó el catálogo o cambió el deporte / los eventos elegidos) */
    @MainActor func rebuild(_ state: AppState) async {
        guard let d = data, d.enabled, !state.live.isEmpty else { cards = []; return }
        gen += 1
        let g = gen
        let all = state.live, cats = state.liveCats
        let hidden = state.hiddenIds()
        let usable = all.filter { !hidden.contains($0.categoryId) }
        let rules = d.rules
        let ix = await Task.detached { Sports.index(usable, cats, rules) }.value
        if g != gen { return }
        var byId: [Int: Item] = [:]
        for it in all { byId[it.id] = it }
        let c = SpChans(all: all, ix: ix, cats: cats, byId: byId)
        chans = c
        cards = await build(d, c)
        // la guía del panel: qué canal deportivo tiene cada partido en su programación (cada 10 min)
        let evCats = Set(ix.chans.filter { $0.isEvent }.map { $0.item.categoryId })
        let map = await SportsPanel.epgMap(usable, cats, eventCats: evCats)
        if g != gen || map == epg { return }
        epg = map
        cards = await build(d, c)
    }

    private func build(_ d: SportsLive.LiveData, _ c: SpChans) async -> [LiveCard] {
        let pref = Store.preferredSport
        let lgs = Set(Store.liveLeagues.map { $0.id })
        let guide = epg
        return await Task.detached { () -> [LiveCard] in
            var out: [LiveCard] = []
            for e in d.events where (pref.isEmpty || e.sport == pref) && (lgs.isEmpty || lgs.contains(e.leagueId)) {
                var m = Sports.match(e, c.ix, d.rules)
                let g = (guide[e.id] ?? []).compactMap { Int($0).flatMap { c.byId[$0] } }
                if !g.isEmpty {
                    m.epg = g
                    m.best = m.tv.first(where: { $0.1 != nil && !$0.0.usual })?.1 ?? g.first
                    m.guess = false
                }
                // siempre un canal real del servidor IPTV del cliente; sin ninguno, el partido no sale
                if m.best == nil || m.guess { continue }
                out.append(LiveCard(e: e, m: m, info: d.sports[e.sport]))
            }
            let sorted = out.sorted { $0.e.soon != $1.e.soon ? !$0.e.soon : $0.e.start < $1.e.start }
            return Array(sorted.prefix(LiveSportsModel.maxCards))
        }.value
    }

    /** «67'», «Descanso», «Q3 5:21»… lo que dice TheSportsDB del momento del partido */
    static func clock(_ e: SportEvent) -> String {
        let st = e.status.trimmed, pr = e.progress.trimmed
        if st.caseInsensitiveCompare("HT") == .orderedSame || pr.caseInsensitiveCompare("HT") == .orderedSame { return tr("Descanso") }
        if pr.isDigits { return pr + "'" }
        return pr.isEmpty ? st : pr
    }
}

/** la fila: tarjetas que se deslizan; al tocar, el menú de canales de Deportes; al final «Ir a Deportes» */
struct LiveSportsRow: View {
    @EnvironmentObject var state: AppState
    @ObservedObject var live: LiveSportsModel
    let pad: CGFloat
    @State private var menu: SpMenu?
    @State private var typing = false
    @State private var typed = ""

    var body: some View {
        if !live.cards.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    LiveDot()
                    Text(tr("En vivo ahora")).font(.system(size: UIDevice.current.userInterfaceIdiom == .pad ? 22 : 18, weight: .bold)).foregroundColor(.white)
                }.padding(.horizontal, pad)
                ScrollView(.horizontal, showsIndicators: false) {
                    LazyHStack(spacing: 12) {
                        ForEach(live.cards) { c in LiveSportCard(card: c) { open(c) } }
                        GoSportsCard { state.push(.sports) }
                    }.padding(.horizontal, pad)
                }
            }
            .padding(.vertical, 8)
            .sheet(item: $menu) { m in SportMenuSheet(menu: m) }
            .alert(tr("Buscar canal, equipo o evento…"), isPresented: $typing) {
                TextField(tr("Canal, equipo o evento"), text: $typed)
                Button(tr("Buscar")) { let q = typed.trimmed; if !q.isEmpty { findChans(q) } }
                Button(tr("Cancelar"), role: .cancel) {}
            }
        }
    }

    /** abre el canal con su carpeta como lista (para cambiar de canal); desde el menú, después de que se cierre */
    private func play(_ ch: Item) {
        let fromMenu = menu != nil
        menu = nil
        let all = live.chans?.all ?? state.live
        let list = all.filter { $0.categoryId == ch.categoryId }
        let l = list.isEmpty ? [ch] : list
        let i = l.firstIndex { $0.id == ch.id } ?? 0
        if fromMenu {
            // el menú termina de cerrarse antes de abrir el reproductor (si no, iOS puede no mostrarlo)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { state.playLive(l, i) }
        } else { state.playLive(l, i) }
    }

    private func afterMenu(_ f: @escaping () -> Void) {
        if menu == nil { f(); return }
        menu = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: f)
    }

    private func findChans(_ q: String) {
        guard let c = live.chans else { return }
        let list = SportsView.searchChannels(q, c)
        if list.isEmpty { state.toast = tr("No hay canales con «%@» en tu lista", q); return }
        let m = SpMenu(title: tr("Canales con «%@»", q), sub: "", opts: list.map { ch in SpOpt(title: ch.name, green: true) { play(ch) } })
        afterMenu { menu = m }
    }

    /** el menú del partido: el automático y los demás canales que el cliente tiene (todos en verde) y buscar por equipo */
    private func open(_ card: LiveCard) {
        let e = card.e, m = card.m
        guard let best = m.best else { return }
        var opts: [SpOpt] = [SpOpt(title: "▶  " + tr("Ver el evento (canal automático)"), sub: best.name, green: true) { play(best) }]
        var seen: Set<Int> = [best.id]
        for (t, ch) in m.tv {
            guard let ch = ch, !seen.contains(ch.id) else { continue }
            seen.insert(ch.id)
            opts.append(SpOpt(title: ch.name, sub: tr("en tu lista: %@", t.name), green: true) { play(ch) })
        }
        let extra: [(Item, String)] = m.epg.map { ($0, tr("en la guía")) } + (m.teams.map { [($0, tr("por equipos"))] } ?? [])
        for (ch, why) in extra where !seen.contains(ch.id) && opts.count <= 10 {
            seen.insert(ch.id)
            opts.append(SpOpt(title: "\(ch.name) · \(why)", green: true) { play(ch) })
        }
        let names = [e.home, e.away].filter { !$0.trimmed.isEmpty }
        let search = names.isEmpty ? [e.title].filter { !$0.trimmed.isEmpty } : names
        for n in search { opts.append(SpOpt(title: tr("Buscar canales: «%@»", n)) { findChans(n) }) }
        opts.append(SpOpt(title: tr("Buscar canal, equipo o evento…")) {
            typed = search.first ?? ""
            afterMenu { typing = true }
        })
        let title: String
        if !e.home.isEmpty && !e.away.isEmpty {
            title = e.soon ? "\(e.home) vs \(e.away)" : "\(e.home) \(e.homeScore.ifEmpty("0")) - \(e.awayScore.ifEmpty("0")) \(e.away)"
        } else { title = e.title.ifEmpty(e.league) }
        let when = e.soon ? tr("Empieza") + " " + Sports.time(e.start) : LiveSportsModel.clock(e)
        menu = SpMenu(title: title, sub: when + (e.league.isEmpty ? "" : "  ·  " + e.league), opts: opts)
    }
}

/** la tarjeta: liga y estado arriba, escudos con el marcador (o el nombre y el póster del evento) y el canal que se abre */
private struct LiveSportCard: View {
    let card: LiveCard
    let action: () -> Void

    var body: some View {
        let e = card.e
        let solo = e.home.isEmpty && e.away.isEmpty
        Button(action: action) {
            VStack(spacing: 0) {
                HStack(spacing: 8) {
                    Text(e.league).font(.system(size: 11, weight: .semibold)).foregroundColor(Color.white.opacity(0.9)).lineLimit(1)
                    Spacer(minLength: 0)
                    pill(e)
                }
                Spacer(minLength: 0)
                if solo {
                    // carrera, pelea, golf…: sin equipos ni marcador, el deporte y el nombre del evento
                    VStack(spacing: 4) {
                        Text(("\(card.info?.icon ?? "") \(card.info?.label ?? e.sport)").trimmed).font(.system(size: 12, weight: .semibold)).foregroundColor(Color.white.opacity(0.85)).lineLimit(1)
                        Text(e.title.ifEmpty(e.league)).font(.system(size: 20, weight: .heavy)).foregroundColor(.white).lineLimit(2).multilineTextAlignment(.center)
                    }.frame(maxWidth: .infinity)
                } else {
                    HStack(spacing: 6) {
                        side(e.home, e.homeBadge)
                        Text(e.soon ? "vs" : "\(e.homeScore.ifEmpty("0"))  -  \(e.awayScore.ifEmpty("0"))")
                            .font(.system(size: e.soon ? 24 : 28, weight: .black)).foregroundColor(.white).lineLimit(1).fixedSize()
                        side(e.away, e.awayBadge)
                    }
                }
                Spacer(minLength: 0)
                Text("▶ " + (card.m.best?.name ?? "")).font(.system(size: 12, weight: .semibold)).foregroundColor(Color(hex: 0x46D369)).lineLimit(1).frame(maxWidth: .infinity)
            }
            .padding(.horizontal, 12).padding(.vertical, 10)
            .frame(width: 300, height: 172)
            .background(
                ZStack {
                    LinearGradient(colors: [Color(hex: 0x1D3A27), Color(hex: 0x0E1A14)], startPoint: .topLeading, endPoint: .bottomTrailing)
                    if solo && !e.poster.isEmpty { RemoteImage(url: e.poster, mode: .fill, maxPixel: 600) }
                    LinearGradient(colors: [Color.black.opacity(0.55), Color.black.opacity(0.2), Color.black.opacity(0.7)], startPoint: .top, endPoint: .bottom)
                }
            )
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.white.opacity(0.15), lineWidth: 1))
            .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder private func pill(_ e: SportEvent) -> some View {
        if e.soon {
            Text(tr("Empieza") + " " + Sports.time(e.start)).font(.system(size: 11, weight: .bold)).foregroundColor(.white).lineLimit(1)
                .padding(.horizontal, 8).padding(.vertical, 3).background(Color.black.opacity(0.6))
                .overlay(Capsule().stroke(Color.white.opacity(0.55), lineWidth: 1)).clipShape(Capsule())
        } else {
            HStack(spacing: 5) {
                Circle().fill(Color.white).frame(width: 6, height: 6)
                Text(LiveSportsModel.clock(e).ifEmpty(tr("EN VIVO"))).font(.system(size: 11, weight: .bold)).foregroundColor(.white).lineLimit(1)
            }
            .padding(.horizontal, 8).padding(.vertical, 3).background(Color(hex: 0xE50914)).clipShape(Capsule())
        }
    }

    private func side(_ name: String, _ badge: String) -> some View {
        VStack(spacing: 4) {
            ZStack {
                if badge.isEmpty { Text(String(name.prefix(1)).uppercased()).font(.system(size: 22, weight: .black)).foregroundColor(.white) }
                else { RemoteImage(url: badge + "/small", mode: .fit, maxPixel: 120) }
            }.frame(width: 46, height: 46)
            Text(name).font(.system(size: 12, weight: .semibold)).foregroundColor(.white).lineLimit(2).multilineTextAlignment(.center)
        }.frame(maxWidth: .infinity)
    }
}

/** al final de la fila: toda la agenda en Deportes */
private struct GoSportsCard: View {
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Text("🏟️").font(.system(size: 34))
                Text(tr("Ir a Deportes")).font(.system(size: 18, weight: .heavy)).foregroundColor(.white).multilineTextAlignment(.center)
                Text(tr("Toda la agenda de hoy y mañana")).font(.system(size: 12)).foregroundColor(Color.white.opacity(0.85)).multilineTextAlignment(.center)
            }
            .padding(12)
            .frame(width: 200, height: 172)
            // el estadio de Deportes en miniatura, translúcido, con el texto encima (como Android)
            .background(ZStack { Color.black.opacity(0.3); Image("sports_bg_h").resizable().scaledToFill().opacity(0.5) })
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.white.opacity(0.15), lineWidth: 1))
            .contentShape(RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
    }
}
