import SwiftUI

/** datos de una lista que se está escribiendo: de = nil para agregar otra */
private struct Typing: Identifiable { let de: Lists.Entry?; var id: Int { de?.id ?? 0 } }

/**
 * Cuenta › «Agregar / cambiar de lista de reproducción» (multilistas del panel, Data/Lists.swift): un recuadro por lista de
 * este equipo, con el nombre de su servidor en el panel. Al elegir una: cargarla, cambiarle el usuario y la contraseña o
 * eliminarla. onOpen carga una lista (RootView) y devuelve el motivo si no entró: la app sigue con la que tenía.
 */
struct ListsView: View {
    @EnvironmentObject var state: AppState
    let onOpen: (Lists.Entry) async -> String?
    let onBack: () -> Void
    let onLogout: () -> Void

    @State private var data: Lists.Reply?
    @State private var busy: String?
    @State private var err: String?
    @State private var menu: Lists.Entry?
    @State private var del: Lists.Entry?
    @State private var typing: Typing?
    @State private var backdrop = ""

    private var lists: [Lists.Entry] { data?.lists ?? [] }

    var body: some View {
        GeometryReader { g in
            ZStack {
                Theme.bg.ignoresSafeArea()
                if !backdrop.isEmpty {
                    RemoteImage(url: backdrop, mode: .fill, maxPixel: 1400).frame(width: g.size.width, height: g.size.height).clipped().ignoresSafeArea()
                }
                Color.black.opacity(0.65).ignoresSafeArea()
                ScrollView {
                    VStack(spacing: 12) {
                        HStack {
                            Button { if busy == nil { onBack() } } label: {
                                Image(systemName: "chevron.left").font(.system(size: 20, weight: .bold)).foregroundColor(.white).frame(width: 44, height: 44)
                                    .background(Color.black.opacity(0.4)).clipShape(Circle())
                            }.accessibilityLabel(tr("Atrás"))
                            Spacer()
                            LogoHeader(height: 30)
                        }
                        Text(tr("Mis listas de reproducción")).font(.system(size: 26, weight: .black)).foregroundColor(.white).multilineTextAlignment(.center)
                        if let d = data, d.max > 0 { Text(tr("%d de %d listas en este equipo", d.lists.count, d.max)).font(.system(size: 15)).foregroundColor(Theme.muted) }
                        if let e = err { ErrorBanner(text: e) }
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 270), spacing: 16)], spacing: 16) {
                            ForEach(lists) { l in tile { menu = l } content: { entry(l) } }
                            if let d = data, d.max > d.lists.count {
                                tile { typing = Typing(de: nil) } content: {
                                    Label(tr("Agregar lista"), systemImage: "plus").font(.system(size: 18, weight: .bold)).foregroundColor(.white)
                                }
                            }
                        }.padding(.top, 8)
                        if data == nil && busy == nil { AppButton(text: tr("Reintentar")) { act(tr("Comprobando la lista…")) { await load() } }.frame(maxWidth: 260) }
                        Spacer(minLength: 30)
                    }
                    .frame(maxWidth: 900).padding(.horizontal, sidePad(g.size)).padding(.top, 8).frame(maxWidth: .infinity)
                }
                if let b = busy {
                    Color.black.opacity(0.6).ignoresSafeArea()
                    VStack(spacing: 14) {
                        ProgressView().tint(Theme.accent).scaleEffect(1.4)
                        Text(b).font(.system(size: 16, weight: .semibold)).foregroundColor(.white).multilineTextAlignment(.center)
                    }.padding(24)
                }
            }
        }
        .task {
            act(tr("Comprobando la lista…")) { await load() }
            backdrop = await Profiles.shared.featuredList().first?.image ?? ""
        }
        .confirmationDialog(menu?.name ?? "", isPresented: shown($menu), titleVisibility: .visible, presenting: menu) { l in
            Button(tr(Lists.isCurrent(l, state.session) ? "Volver a cargar" : "Cargar esta lista")) { act(tr("Comprobando la lista…")) { await onOpen(l) } }
            Button(tr("Editar usuario y contraseña")) { after { typing = Typing(de: l) } }
            Button(tr("Eliminar"), role: .destructive) { after { del = l } }
            Button(tr("Cancelar"), role: .cancel) {}
        } message: { l in Text(l.user) }
        .alert(tr("¿Eliminar la lista %@?", del?.name ?? ""), isPresented: shown($del), presenting: del) { l in
            Button(tr("Eliminar"), role: .destructive) { remove(l) }
            Button(tr("Cancelar"), role: .cancel) {}
        } message: { l in
            Text(tr(Lists.isCurrent(l, state.session) ? "Es la lista que estás viendo: la app cargará otra o volverá al inicio de sesión." : "Se quita solo de este equipo."))
        }
        .sheet(item: $typing) { t in
            ListForm(entry: t.de) { u, p in typing = nil; save(u, p, t.de) }
        }
    }

    private func shown(_ v: Binding<Lists.Entry?>) -> Binding<Bool> {
        Binding(get: { v.wrappedValue != nil }, set: { if !$0 { v.wrappedValue = nil } })
    }

    /** la ventana siguiente se abre cuando la anterior ya se cerró (iOS no muestra dos a la vez) */
    private func after(_ go: @escaping () -> Void) { DispatchQueue.main.asyncAfter(deadline: .now() + 0.4, execute: go) }

    private func tile<C: View>(_ action: @escaping () -> Void, @ViewBuilder content: () -> C) -> some View {
        Button { if busy == nil { action() } } label: {
            content().frame(maxWidth: .infinity, minHeight: 84).padding(18)
                .background(Color(hex: 0x1F1F1F).opacity(0.92)).clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.white.opacity(0.2)))
                .contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    private func entry(_ l: Lists.Entry) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(l.name).font(.system(size: 19, weight: .heavy)).foregroundColor(.white).lineLimit(1)
                Spacer(minLength: 8)
                if Lists.isCurrent(l, state.session) { Text(tr("En uso")).font(.system(size: 13, weight: .bold)).foregroundColor(Color(hex: 0x46D369)) }
            }
            Text(l.user).font(.system(size: 16)).foregroundColor(Theme.muted).lineLimit(1)
            Text(tr("Vencimiento") + ": " + (Xtream.date(String(l.expires)) ?? "—")).font(.system(size: 13)).foregroundColor(Theme.muted).lineLimit(1)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    /* ---------- acciones ---------- */
    /** una sola cosa a la vez; lo que devuelve es el error (nil = salió bien) */
    private func act(_ label: String, _ block: @escaping @MainActor () async -> String?) {
        if busy != nil { return }
        err = nil; busy = label
        Task { @MainActor in err = await block(); busy = nil }
    }

    @MainActor private func load() async -> String? {
        let r = await Lists.ask()
        if let v = r.value { data = v }
        return r.error
    }

    /** usuario y contraseña escritos: se comprueban desde el equipo (los de una lista, en su servidor; los nuevos, en los del
     *  panel) y el panel los guarda */
    private func save(_ user: String, _ pass: String, _ edit: Lists.Entry?) {
        act(tr("Buscando tu cuenta en los servidores…")) {
            let mine = lists
            let known = mine.filter { $0.user == user && $0.pass == pass }
            var servers: [(String, String)] = []
            if let e = edit { servers = [(e.name, e.base)] } else {
                let d = await Panel.fetchDns()
                guard let all = d.value else { return d.error }
                for (i, s) in all.enumerated() where !known.contains(where: { Lists.sameServer($0.base, s) }) {
                    servers.append((tr("Servidor %d", i + 1), Xtream.normalize(s)))
                }
            }
            if servers.isEmpty { return tr(known.isEmpty ? "El panel no tiene servidores disponibles" : "Ya tienes esa lista en este equipo.") }
            let ses: Session
            switch await Xtream.login(servers, user: user, pass: pass) {
            case .fail(let m, _): return known.isEmpty ? m : tr("Ya tienes esa lista en este equipo.")
            case .ok(let s): ses = s
            }
            let reg = await Panel.submitUrl(user: user, pass: pass, dns: ses.base, list: true, edit: edit?.id ?? 0, validatedExp: ses.expTs)
            if reg.value == nil { return reg.error }
            let a = await Lists.ask()
            guard let now = a.value else { return a.error }
            data = now
            let same = now.lists.filter { $0.user == user && $0.pass == pass }
            // la lista en uso cambió de usuario: se abre la nueva
            if let added = same.first(where: { Lists.sameServer($0.base, ses.base) }) ?? same.first,
               !now.lists.contains(where: { Lists.isCurrent($0, state.session) }) { return await onOpen(added) }
            state.toast = tr(edit != nil || now.lists.count == mine.count ? "Lista actualizada" : "Lista agregada")
            return nil
        }
    }

    private func remove(_ l: Lists.Entry) {
        act(tr("Eliminando…")) {
            let used = Lists.isCurrent(l, state.session)
            let a = await Lists.ask(del: l.id)
            guard let now = a.value else { return a.error }
            data = now
            if !used { state.toast = tr("Lista eliminada"); return nil }
            // era la que se estaba viendo: se carga otra; si ninguna entra (o no queda), el inicio de sesión
            for x in now.lists {
                let bad = await onOpen(x)
                if bad == nil { return nil }
            }
            onLogout()
            return nil
        }
    }
}

/** usuario y contraseña de una lista (nueva o la que se edita) */
private struct ListForm: View {
    let entry: Lists.Entry?
    let onSave: (String, String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var user = ""
    @State private var pass = ""
    @State private var shown = false
    @State private var err: String?

    var body: some View {
        NavigationStack {
            VStack(spacing: 14) {
                if let e = err { ErrorBanner(text: e) }
                TextField("", text: $user, prompt: Text(tr("Usuario")).foregroundColor(Theme.muted)).modifier(FormField())
                HStack(spacing: 4) {
                    Group {
                        if shown { TextField("", text: $pass, prompt: Text(tr("Contraseña")).foregroundColor(Theme.muted)) }
                        else { SecureField("", text: $pass, prompt: Text(tr("Contraseña")).foregroundColor(Theme.muted)) }
                    }
                    Button { shown.toggle() } label: {
                        Image(systemName: shown ? "eye.slash" : "eye").foregroundColor(Theme.muted).frame(width: 44, height: 44).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityLabel(tr(shown ? "Ocultar contraseña" : "Mostrar contraseña"))
                }.modifier(FormField())
                AppButton(text: tr("Guardar")) {
                    let u = user.trimmed, p = pass.trimmed
                    if u.isEmpty || p.isEmpty { err = tr("Escribe tu usuario y contraseña") } else { onSave(u, p) }
                }
                Spacer()
            }
            .padding(20).frame(maxWidth: 480).frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(hex: 0x141414).ignoresSafeArea())
            .navigationTitle(entry?.name ?? tr("Agregar lista")).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(tr("Cancelar")) { dismiss() } } }
        }
        .preferredColorScheme(.dark)
        .onAppear { user = entry?.user ?? ""; pass = entry?.pass ?? "" }
    }
}

private struct FormField: ViewModifier {
    func body(content: Content) -> some View {
        content.textInputAutocapitalization(.never).autocorrectionDisabled().foregroundColor(.white)
            .padding(.horizontal, 14).frame(height: 52).background(Color(hex: 0x333333)).clipShape(RoundedRectangle(cornerRadius: 4))
    }
}

/** se está cargando otra lista: tapa todo con el porcentaje hasta que está su catálogo */
struct ListEnterView: View {
    @EnvironmentObject var state: AppState
    let name: String
    @State private var pct = 0

    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            VStack(spacing: 16) {
                Text(name).font(.system(size: 24, weight: .bold)).foregroundColor(.white)
                ProgressView().tint(Theme.accent).scaleEffect(1.4).padding(.vertical, 8)
                Text("\(pct)%").font(.system(size: 15, weight: .bold)).foregroundColor(.white.opacity(0.7))
            }
        }
        .task { await state.followLoad { pct = $0 } }
    }
}
