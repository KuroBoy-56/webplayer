import SwiftUI

/**
 * Guía completa de un canal (un toque en la guía de TV en vivo), igual que la app de Android en el celular: de hoy a
 * pasado mañana por día, con una X arriba para cerrarla. Tocar un programa que todavía no empieza (a más de 5 minutos)
 * agenda el aviso en la nube (api/alerts.php, el mismo id «tv:canal:inicio:fin» que la TV, Roku y Android): avisan este
 * iPhone, la TV y la computadora de la línea y el perfil; tocarlo otra vez lo quita.
 */
struct LiveGuideSheet: View {
    let session: Session
    let channel: Item
    let onClose: () -> Void
    @ObservedObject private var alerts = MatchAlerts.shared
    @State private var list: [EpgEntry]?
    @State private var msg: String?
    @State private var busy = false
    @State private var now = Date().timeIntervalSince1970

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(tr("Guía de programas")).font(.system(size: 12)).foregroundColor(Color(hex: 0x999999))
                    Text(channel.name).font(.system(size: 18, weight: .bold)).foregroundColor(.white).lineLimit(1)
                }
                Spacer()
                Button(action: onClose) {
                    Image(systemName: "xmark").font(.system(size: 18, weight: .bold)).foregroundColor(.white).frame(width: 44, height: 44)
                }.accessibilityLabel(tr("Cerrar"))
            }
            .padding(.leading, 16).padding(.trailing, 6).padding(.top, 8)
            Text(tr("Toca un programa que todavía no empieza y te avisamos (aquí, en la TV y en la computadora)."))
                .font(.system(size: 12)).foregroundColor(Color(hex: 0x888888)).padding(.horizontal, 16).padding(.bottom, 6)
            if let l = list {
                if l.isEmpty {
                    Text(tr("Guía no disponible")).font(.system(size: 14)).foregroundColor(Color(hex: 0x888888)).padding(16)
                    Spacer()
                } else {
                    ScrollViewReader { proxy in
                        ScrollView {
                            LazyVStack(alignment: .leading, spacing: 0) {
                                ForEach(Self.days(l), id: \.0) { group in
                                    Text(Self.dayLabel(group.0)).font(.system(size: 15, weight: .bold)).foregroundColor(.white)
                                        .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16).padding(.vertical, 8)
                                        .background(Color(hex: 0x1A1A1A))
                                    ForEach(group.1, id: \.self) { p in row(p).id(p.start) }
                                }
                            }
                        }
                        .onAppear { if let first = l.first(where: { $0.end > now }) { proxy.scrollTo(first.start, anchor: .top) } }
                    }
                }
            } else {
                Spacer()
                HStack { Spacer(); ProgressView().progressViewStyle(CircularProgressViewStyle(tint: Theme.accent)); Spacer() }
                Spacer()
            }
        }
        .background(Color(hex: 0x141414).ignoresSafeArea())
        .overlay(alignment: .bottom) {
            if let m = msg {
                Text(m).font(.system(size: 14, weight: .semibold)).foregroundColor(.white).multilineTextAlignment(.center)
                    .padding(.horizontal, 16).padding(.vertical, 10).background(Color(hex: 0x333333)).clipShape(RoundedRectangle(cornerRadius: 10))
                    .padding(.bottom, 30).padding(.horizontal, 20)
            }
        }
        .task { await load() }
    }

    private func row(_ p: EpgEntry) -> some View {
        let live = p.start <= now && p.end > now
        let marked = alerts.isMarked(Self.progId(channel, p))
        return Button { tap(p) } label: {
            VStack(spacing: 0) {
                HStack(spacing: 8) {
                    Text("\(hm(p.start)) - \(hm(p.end))").font(.system(size: 14)).foregroundColor(live ? Theme.accent : Color(hex: 0x999999))
                        .frame(width: 110, alignment: .leading)
                    Text(p.title).font(.system(size: 14, weight: live ? .bold : .regular)).foregroundColor(.white).lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if live {
                        Text(tr("EN VIVO")).font(.system(size: 11, weight: .bold)).foregroundColor(.white)
                            .padding(.horizontal, 6).padding(.vertical, 2).background(Theme.accent).clipShape(RoundedRectangle(cornerRadius: 4))
                    } else if marked {
                        Image(systemName: "bell.fill").foregroundColor(Theme.accent)
                    }
                }
                .padding(.horizontal, 16).padding(.vertical, 12)
                Rectangle().fill(Color(hex: 0x262626)).frame(height: 1)
            }
            .background(live ? Theme.accent.opacity(0.12) : Color.clear)
            .contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    private func tap(_ p: EpgEntry) {
        now = Date().timeIntervalSince1970
        if p.end <= now { say(tr("Este programa ya terminó")); return }
        if p.start <= now { onClose(); return }
        let id = Self.progId(channel, p)
        let on = !alerts.isMarked(id)
        if on && p.start <= now + 300 { say(tr("Empieza en menos de 5 minutos: ya no se puede agendar")); return }
        if busy { return }
        busy = true
        Task {
            let r = await alerts.setProgram(id, title: "\(p.title) · \(channel.name)", start: p.start, on: on)
            await MainActor.run {
                busy = false
                switch r {
                case .ok: say(on ? tr("Listo: te avisaremos cuando empiece") : tr("Aviso quitado"))
                case .off: say(tr("Los avisos de programas necesitan perfiles activos para esta app en el panel"))
                case .fail(let e): say(e ?? tr("No se pudo guardar el aviso. Inténtalo otra vez."))
                }
            }
        }
    }

    private func say(_ s: String) {
        msg = s
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { if msg == s { msg = nil } }
    }

    private func load() async {
        let t = Date().timeIntervalSince1970
        var g = await Xtream.fullEpg(session, channel.id)
        if !g.contains(where: { $0.end > t }) { g = await Xtream.shortEpg(session, channel.id, limit: 60) }
        if !g.contains(where: { $0.end > t }) { g = await PanelEpg.shared.guide(channel, neighbors: [channel]) }
        let l = Self.clean(g).filter { $0.end > t && $0.start < t + 3 * 86_400 }
        await MainActor.run { list = l }
    }

    /** ordenada, sin repetidos y sin solapes (cada programa termina, como mucho, cuando empieza el siguiente) */
    static func clean(_ g: [EpgEntry]) -> [EpgEntry] {
        var seen = Set<Double>()
        let l = g.filter { $0.end > $0.start }.sorted { $0.start < $1.start }.filter { seen.insert($0.start).inserted }
        return l.enumerated().compactMap { i, e in
            let end = i + 1 < l.count ? min(e.end, l[i + 1].start) : e.end
            return end > e.start ? EpgEntry(title: e.title, desc: e.desc, start: e.start, end: end) : nil
        }
    }

    static func progId(_ c: Item, _ p: EpgEntry) -> String { "tv:\(c.id):\(Int(p.start)):\(Int(p.end))" }

    private static func dayKey(_ t: Double) -> String {
        let f = DateFormatter(); f.dateFormat = "yyyyMMdd"; return f.string(from: Date(timeIntervalSince1970: t))
    }

    static func days(_ l: [EpgEntry]) -> [(String, [EpgEntry])] {
        var out: [(String, [EpgEntry])] = []
        for p in l {
            let k = dayKey(p.start)
            if out.last?.0 == k { out[out.count - 1].1.append(p) } else { out.append((k, [p])) }
        }
        return out
    }

    static func dayLabel(_ k: String) -> String {
        let now = Date().timeIntervalSince1970
        if k == dayKey(now) { return tr("Hoy") }
        if k == dayKey(now + 86_400) { return tr("Mañana") }
        let f = DateFormatter(); f.dateFormat = "yyyyMMdd"
        guard let d = f.date(from: k) else { return k }
        let o = DateFormatter(); o.setLocalizedDateFormatFromTemplate("EEEEdMMM")
        return o.string(from: d).capitalized
    }
}
