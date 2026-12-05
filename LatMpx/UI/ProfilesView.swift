import SwiftUI

/** pedido de PIN: para entrar al perfil o para editarlo */
private struct PinAsk: Identifiable { let p: Profiles.Profile; let edit: Bool; var id: String { p.id } }

/**
 * «¿Quién está viendo?» (docs/PERFILES.md del panel, sección 6), como la app de Netflix para celular: de fondo lo más
 * destacado de la semana en TMDB (10 s cada uno), su nombre y «Película · ★ 7.8» encima de «Elige tu perfil», y los
 * perfiles de a tres sobre el panel curvo, con «Agregar» y «Editar» al final. Con «Editar» (administrar) los perfiles llevan
 * el lápiz y abajo quedan «Salir» (cerrar sesión) y la versión. Los colores son los del distribuidor (sin paleta, el azul de siempre).
 */
struct ProfilesView: View {
    @EnvironmentObject var state: AppState
    @ObservedObject private var tenant = Tenant.shared
    let onChosen: (Profiles.Profile?) -> Void
    let onBack: () -> Void
    let onLogout: () -> Void

    @State private var manage: Bool
    @State private var data: Profiles.Info?
    @State private var busy = false
    @State private var err: String?
    @State private var pinAsk: PinAsk?
    @State private var forgot: Profiles.Profile?
    @State private var edit: EditTarget?
    @State private var askLogout = false
    @State private var featured: [Profiles.Featured] = []
    @State private var idx = 0
    @State private var note: String?

    init(manage: Bool, onChosen: @escaping (Profiles.Profile?) -> Void, onBack: @escaping () -> Void, onLogout: @escaping () -> Void) {
        _manage = State(initialValue: manage)
        self.onChosen = onChosen; self.onBack = onBack; self.onLogout = onLogout
    }

    // colores de la parte de abajo: los del distribuidor (derivados de su paleta) o el azul noche de siempre
    private var hasPal: Bool { tenant.brand?.colors != nil }
    private var navy: Color { hasPal ? mixColor(Theme.p.bg, Theme.p.accent, 0.12) : Color(hex: 0x1B2232) }
    private var arcTop: Color { hasPal ? mixColor(Theme.p.surface, Theme.p.accent, 0.20) : Color(hex: 0x2B3546) }
    private var arcBottom: Color { hasPal ? mixColor(Theme.p.surface, Theme.p.accent, 0.35) : Color(hex: 0x4A5873) }
    private var soft: Color { hasPal ? mixColor(Theme.p.bg, Theme.p.text, 0.78) : Color(hex: 0xB8BEC9) }

    private var list: [Profiles.Profile] { data?.profiles ?? [] }
    private var canAdd: Bool { data?.canCreate == true && list.count < 5 }
    private var canClose: Bool { state.profilesFromAccount && Profiles.now != nil }

    var body: some View {
        GeometryReader { g in
            ZStack {
                navy.ignoresSafeArea()
                backdrop(g.size)
                ScrollView(showsIndicators: false) {
                    VStack(spacing: 0) {
                        Spacer(minLength: 0)
                        header
                        panel(g.size)
                    }
                    .frame(minHeight: g.size.height)
                }
                if canClose {
                    VStack { HStack { Button(action: onBack) {
                        Image(systemName: "chevron.left").font(.system(size: 20, weight: .bold)).foregroundColor(.white).frame(width: 44, height: 44)
                            .background(Color.black.opacity(0.4)).clipShape(Circle())
                    }.accessibilityLabel(tr("Atrás")); Spacer() }.padding(.horizontal, 16).padding(.top, 8); Spacer() }
                }
                if busy { ProgressView().tint(Theme.accent).scaleEffect(1.4) }
                if let e = err { VStack { Spacer(); Text(e).font(.system(size: 14)).foregroundColor(Color(hex: 0xFF6B6B)).padding(.bottom, 34) } }
                if let n = note {
                    VStack { Spacer(); Text(n).font(.system(size: 15, weight: .semibold)).foregroundColor(.white).padding(.horizontal, 18).padding(.vertical, 10)
                        .background(Color.black.opacity(0.85)).clipShape(Capsule()).padding(.bottom, 40) }
                }
                if let t = edit {
                    ProfileEditor(target: t, avatars: data?.avatars ?? []) { st, msg in
                        edit = nil
                        if let st = st { setData(st) }
                        if let m = msg { toast(m) }
                    }
                }
                if let a = pinAsk {
                    PinSheet(title: tr("PIN de %1$@", a.p.name), showForgot: true, onForgot: { pinAsk = nil; forgot = a.p }, onDismiss: { pinAsk = nil }) { pin in
                        switch await Profiles.shared.act("pin_check", ["id": a.p.id, "pin": pin]) {
                        case .ok:
                            await MainActor.run { pinAsk = nil; if a.edit { edit = EditTarget(p: a.p, pin: pin) } else { onChosen(a.p) } }
                            return nil
                        case .fail(let m, _): return m
                        }
                    }
                }
                if let p = forgot {
                    ForgotPinSheet(profile: p, onDone: { st in forgot = nil; setData(st); toast(tr("Se quitó el PIN de %1$@", p.name)) }, onDismiss: { forgot = nil })
                }
            }
        }
        .task { featured = await Profiles.shared.featuredList() }
        .task(id: featured.count) {
            // cada destacado 10 s, con un fundido, y vuelve al primero
            while featured.count > 1 && !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 10_000_000_000)
                withAnimation(.easeInOut(duration: 0.8)) { idx = (idx + 1) % max(1, featured.count) }
            }
        }
        .task {
            // desde Cuenta (o sin datos): la lista otra vez del panel
            data = state.profilesData
            if state.profilesFromAccount || data == nil {
                busy = true
                switch await Profiles.shared.load(max: Int(state.session?.maxCons ?? "") ?? 0) {
                case .ok(let st): setData(st)
                case .fail(let m, _): err = m
                }
                busy = false
            }
        }
        .confirmationDialog(tr("¿Cerrar sesión?"), isPresented: $askLogout, titleVisibility: .visible) {
            Button(tr("Cerrar sesión"), role: .destructive, action: onLogout)
            Button(tr("Cancelar"), role: .cancel) {}
        } message: { Text(tr("Tu progreso y tu lista quedan guardados en el panel.")) }
    }

    private func toast(_ m: String) {
        note = m
        Task { try? await Task.sleep(nanoseconds: 2_500_000_000); await MainActor.run { if note == m { note = nil } } }
    }

    private func setData(_ st: Profiles.Info) {
        data = st
        state.profilesData = st
        // apagados por el dueño (o la línea con una conexión): todo al principal, como siempre
        if !st.enabled || st.max <= 1 { onChosen(nil); return }
        // «Cambiar perfil»: el de ahora pudo cambiar de nombre o avatar
        if let cur = Profiles.now, let n = st.profiles.first(where: { $0.id == cur.id }) { Profiles.shared.choose(n) }
    }

    private func open(_ p: Profiles.Profile) {
        if manage { if p.locked { pinAsk = PinAsk(p: p, edit: true) } else { edit = EditTarget(p: p, pin: "") } }
        else if p.locked { pinAsk = PinAsk(p: p, edit: false) }
        else { onChosen(p) }
    }

    /* ---------- partes ---------- */
    private func backdrop(_ size: CGSize) -> some View {
        ZStack {
            if let f = featured.indices.contains(idx) ? featured[idx] : nil {
                RemoteImage(url: f.image, mode: .fill, maxPixel: 1400).id(f.image).frame(width: size.width, height: size.height).clipped().transition(.opacity)
            }
            LinearGradient(colors: [.clear, navy.opacity(0.6), navy], startPoint: .center, endPoint: .bottom)
        }
        .frame(width: size.width, height: size.height).ignoresSafeArea()
    }

    private var header: some View {
        VStack(spacing: 14) {
            if featured.indices.contains(idx) {
                let f = featured[idx]
                Text(f.name).font(.system(size: 30, weight: .black)).foregroundColor(.white).multilineTextAlignment(.center).lineLimit(2)
                    .shadow(color: .black.opacity(0.6), radius: 6, y: 2)
                let kind = f.kind == "movie" ? tr("Película") : f.kind == "tv" ? tr("Serie") : ""
                let sub = [kind, f.rating.isEmpty ? "" : "★ \(f.rating)"].filter { !$0.isEmpty }.joined(separator: "  ·  ")
                if !sub.isEmpty { Text(sub).font(.system(size: 17, weight: .semibold)).foregroundColor(.white).shadow(color: .black.opacity(0.6), radius: 6, y: 2) }
            }
            Text(tr(manage ? "Administrar perfiles" : "Elige tu perfil")).font(.system(size: 17)).foregroundColor(soft).padding(.top, 16)
        }
        .padding(.horizontal, 30).padding(.top, 90).padding(.bottom, 14)
        .id(idx)
        .transition(.opacity)
    }

    private func panel(_ size: CGSize) -> some View {
        let cols = Array(repeating: GridItem(.flexible(), spacing: 8), count: size.width >= 700 ? 5 : 3)
        let avatar = min(120, max(64, size.width * 0.184))
        return VStack(spacing: 8) {
            LazyVGrid(columns: cols, spacing: 14) {
                ForEach(list) { p in
                    Button { open(p) } label: {
                        VStack(spacing: 8) {
                            ZStack(alignment: .topTrailing) {
                                ProfileAvatarView(profile: p, size: avatar)
                                if manage {
                                    Image(systemName: "pencil").font(.system(size: avatar * 0.3, weight: .bold)).foregroundColor(.white)
                                        .frame(width: avatar, height: avatar).background(Color.black.opacity(0.6)).clipShape(RoundedRectangle(cornerRadius: max(6, avatar * 0.08)))
                                }
                                if p.locked {
                                    Image(systemName: "lock.fill").font(.system(size: avatar * 0.13)).foregroundColor(.white)
                                        .frame(width: avatar * 0.24, height: avatar * 0.24).background(Color.black.opacity(0.8)).clipShape(Circle()).padding(5)
                                }
                            }
                            .spot { ProfileSpot.tiles[p.id] = $0 }
                            Text(p.name).font(.system(size: 16, weight: .semibold)).foregroundColor(.white).lineLimit(1)
                        }
                        .frame(maxWidth: .infinity)
                    }.buttonStyle(.plain)
                }
                if canAdd { action("plus", tr("Agregar"), avatar) { edit = EditTarget(p: nil, pin: "") } }
                action(manage ? "checkmark" : "pencil", tr(manage ? "Listo" : "Editar"), avatar) { manage.toggle() }
            }
            .padding(.horizontal, 14).padding(.top, 34)
            if manage {
                HStack {
                    Button(tr("Salir")) { askLogout = true }.font(.system(size: 15, weight: .semibold)).foregroundColor(.white)
                    Text(tr("Versión %1$@", Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")).font(.system(size: 12)).foregroundColor(soft)
                }.padding(.top, 8)
            }
        }
        .padding(.bottom, 34)
        .frame(maxWidth: .infinity)
        .background(
            LinearGradient(colors: [arcTop, arcBottom], startPoint: .top, endPoint: .bottom)
                .clipShape(RoundedRectangle(cornerRadius: 28)).padding(.top, avatar * 0.3)
                .ignoresSafeArea(edges: .bottom)
        )
    }

    private func action(_ icon: String, _ label: String, _ avatar: CGFloat, _ go: @escaping () -> Void) -> some View {
        Button(action: go) {
            VStack(spacing: 8) {
                Image(systemName: icon).font(.system(size: avatar * 0.4, weight: .semibold)).foregroundColor(.white)
                    .frame(width: avatar, height: avatar).background(Color.white.opacity(0.18)).clipShape(RoundedRectangle(cornerRadius: max(6, avatar * 0.13)))
                Text(label).font(.system(size: 16)).foregroundColor(Color(hex: 0xE3E7EE)).lineLimit(1)
            }
            .frame(maxWidth: .infinity)
        }.buttonStyle(.plain)
    }
}
