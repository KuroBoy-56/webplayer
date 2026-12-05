import SwiftUI

/** La campanita de la barra de arriba (como Android): las notificaciones de las últimas 24 h, con un punto rojo si hay nuevas */
struct BellButton: View {
    @ObservedObject private var ma = MatchAlerts.shared
    var big = false
    @State private var open = false
    @State private var shown: [MatchAlerts.Bell] = []
    private let tick = Timer.publish(every: 30, on: .main, in: .common).autoconnect()

    var body: some View {
        let _ = ma.bellRev
        Button {
            ma.materialize()
            shown = ma.bellList()
            open = true
            ma.markRead()
        } label: {
            ZStack(alignment: .topTrailing) {
                Image(systemName: "bell").font(.system(size: big ? 24 : 21, weight: .semibold)).foregroundColor(.white)
                if ma.unread() > 0 { Circle().fill(Color(hex: 0xE50914)).frame(width: 10, height: 10).offset(x: 3, y: -3) }
            }
            .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .accessibilityLabel(tr("Notificaciones"))
        .onAppear { ma.materialize() }
        .onReceive(tick) { _ in ma.materialize() }
        .sheet(isPresented: $open) { BellSheet(list: shown) }
    }
}

private struct BellSheet: View {
    @Environment(\.dismiss) private var dismiss
    let list: [MatchAlerts.Bell]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if list.isEmpty { Text(tr("No hay notificaciones en las últimas 24 horas")).font(.system(size: 15)).foregroundColor(Theme.muted) }
                    ForEach(list, id: \.self) { b in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(b.title).font(.system(size: 15, weight: .bold)).foregroundColor(.white)
                            Text(b.text).font(.system(size: 14)).foregroundColor(Color(hex: 0xDDDDDD))
                            Text(ago(b.at)).font(.system(size: 12)).foregroundColor(Theme.muted)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .padding(20)
            }
            .background(Color(hex: 0x141414).ignoresSafeArea())
            .navigationTitle(tr("Notificaciones"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(tr("Cerrar")) { dismiss() } } }
        }
        .preferredColorScheme(.dark)
    }

    private func ago(_ at: Double) -> String {
        let min = Int((Date().timeIntervalSince1970 - at) / 60)
        if min < 1 { return tr("ahora") }
        if min < 60 { return tr("hace %d min", min) }
        return tr("hace %d h", min / 60)
    }
}
