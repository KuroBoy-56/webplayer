import SwiftUI

/**
 * Cuenta › Deporte preferido, Eventos favoritos y Habilitar tarjetas de plataformas (como Android, SportPrefsSection):
 * solo con perfiles (sin el infantil) y cuando el panel tiene partidos en vivo para esta línea. Por línea y perfil, y en
 * la nube (api/alerts.php «prefs»): lo que se elige en la TV o en Android se ve aquí y al revés. «En vivo ahora» de Inicio
 * y el orden de Deportes siguen estas preferencias.
 */
struct SportPrefsSection: View {
    @EnvironmentObject var tenant: Tenant
    @ObservedObject private var sl = SportsLive.shared
    @ObservedObject private var profiles = Profiles.shared
    @State private var sheet: PrefKind?
    @State private var plat = false

    var body: some View {
        Group {
            if sl.available && profiles.current != nil && !Profiles.kids {
                VStack(spacing: 12) {
                    let sp = Store.preferredSport
                    row("sportscourt", tr("Deporte preferido"), sp.isEmpty ? tr("Todos los deportes") : sl.label(sp)) { sheet = .sport }
                    Divider().background(Color(hex: 0x333333))
                    row("trophy", tr("Eventos favoritos"), leaguesText) { sheet = .leagues }
                    Divider().background(Color(hex: 0x333333))
                    // las plataformas vuelven debajo de «En vivo ahora» (solo si el distribuidor tiene plataformas)
                    if tenant.platformsEnabled {
                        row("rectangle.stack", tr("Habilitar tarjetas de plataformas"), plat ? tr("Activado: las plataformas van después de «En vivo ahora»") : tr("Desactivado")) {
                            plat.toggle()
                            Store.platformCards = plat
                            sl.prefRev += 1
                        }
                        Divider().background(Color(hex: 0x333333))
                    }
                }
                .onAppear { plat = Store.platformCards }
                .sheet(item: $sheet) { k in SportPrefSheet(kind: k) }
            }
        }
        // las disciplinas del panel con su nombre en el idioma de la app
        .task {
            guard tenant.sportsEnabled, Profiles.now != nil, let d = await Sports.load() else { return }
            sl.labels = d.sports.mapValues { $0.label }
        }
    }

    private var leaguesText: String {
        let n = Store.liveLeagues.count
        return n == 0 ? tr("Todos los eventos") : n == 1 ? Store.liveLeagues[0].name : tr("%d eventos", n)
    }

    private func row(_ icon: String, _ title: String, _ sub: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 16) {
                Image(systemName: icon).font(.system(size: 20)).foregroundColor(Theme.muted).frame(width: 26)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.system(size: 16)).foregroundColor(.white)
                    Text(sub).font(.system(size: 13)).foregroundColor(Theme.muted).lineLimit(2)
                }
                Spacer()
                Image(systemName: "chevron.right").foregroundColor(Theme.muted)
            }.contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}

enum PrefKind: String, Identifiable {
    case sport, leagues
    var id: String { rawValue }
}

private struct SportPrefSheet: View {
    let kind: PrefKind
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var sl = SportsLive.shared
    /** nil = cargando */
    @State private var leagues: [FavLeague]?
    @State private var chosen: [FavLeague] = Store.liveLeagues
    @State private var sport = Store.preferredSport

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 10) { content }
                    .padding(20)
                    .frame(maxWidth: 640)
                    .frame(maxWidth: .infinity)
            }
            .background(Color(hex: 0x141414).ignoresSafeArea())
            .navigationTitle(kind == .sport ? tr("Deporte preferido") : tr("Eventos favoritos"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(tr("Cerrar")) { dismiss() } } }
        }
        .preferredColorScheme(.dark)
        .task {
            guard kind == .leagues, !sport.isEmpty else { return }
            leagues = await SportsLive.leagueChoices()
        }
    }

    @ViewBuilder private var content: some View {
        if kind == .sport {
            pick(tr("Todos los deportes"), nil, sport.isEmpty) { setSport("") }
            ForEach(sl.sportChoices(), id: \.0) { c in pick(c.1, nil, sport == c.0) { setSport(c.0) } }
        } else if sport.isEmpty {
            // sin deporte preferido no hay eventos que elegir
            Text(tr("Primero elige tu deporte favorito para elegir tus eventos.")).font(.system(size: 15)).foregroundColor(Theme.muted).padding(.vertical, 20)
        } else {
            Text(tr("En Inicio, «En vivo ahora» muestra solo los partidos de los eventos que elijas.")).font(.system(size: 14)).foregroundColor(Theme.muted)
            if let list = leagues {
                pick(tr("Todos los eventos"), nil, chosen.isEmpty) { save([]) }
                if list.isEmpty { Text(tr("El panel todavía no tiene eventos para elegir.")).font(.system(size: 15)).foregroundColor(Theme.muted).padding(.vertical, 20) }
                ForEach(list, id: \.id) { l in
                    let on = chosen.contains { $0.id == l.id }
                    pick(l.name, subtitle(l), on) { save(on ? chosen.filter { $0.id != l.id } : chosen + [l]) }
                }
            } else {
                HStack { ProgressView(); Text(tr("Cargando…")).foregroundColor(Theme.muted) }.frame(maxWidth: .infinity).padding(.top, 30)
            }
        }
    }

    private func subtitle(_ l: FavLeague) -> String? {
        let parts = [l.sportLabel, l.today > 0 ? tr("%d hoy", l.today) : ""].filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    private func pick(_ title: String, _ sub: String?, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 14) {
                Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.system(size: 20)).foregroundColor(on ? Theme.accent : Theme.muted).frame(width: 28)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).foregroundColor(.white)
                    if let s = sub { Text(s).font(.system(size: 13)).foregroundColor(Theme.muted) }
                }
                Spacer()
            }.padding(14).background(Color(hex: 0x1F1F1F)).clipShape(RoundedRectangle(cornerRadius: 10)).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    private func setSport(_ k: String) {
        sport = k
        Store.preferredSport = k
        // los eventos favoritos de otra disciplina ya no tienen sentido
        if !k.isEmpty { Store.liveLeagues = Store.liveLeagues.filter { $0.sport.caseInsensitiveCompare(k) == .orderedSame } }
        chosen = Store.liveLeagues
        sl.prefRev += 1
        sl.pushPrefs()
        dismiss()
    }

    private func save(_ list: [FavLeague]) {
        chosen = list
        Store.liveLeagues = list
        sl.prefRev += 1
        sl.pushPrefs()
    }
}
