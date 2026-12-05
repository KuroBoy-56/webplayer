import SwiftUI

/** editor abierto: p = nil para agregar; pin = el de un perfil bloqueado (ya comprobado) */
struct EditTarget { let p: Profiles.Profile?; let pin: String }

/**
 * Agregar o editar un perfil: avatar (la lista «avatars» del panel), nombre, «Perfil infantil» (solo al crear), PIN
 * (bloquear, cambiar, quitar) y «Eliminar perfil» (nunca el principal). onClose(estado nuevo o nil, aviso o nil).
 */
struct ProfileEditor: View {
    let target: EditTarget
    let avatars: [String]
    let onClose: (Profiles.Info?, String?) -> Void

    @State private var name = ""
    @State private var avatar = ""
    @State private var kids = false
    @State private var locked = false
    @State private var pin = ""
    @State private var err: String?
    @State private var busy = false
    @State private var picking = false
    @State private var newPin = false
    @State private var firstPin: String?
    @State private var askDelete = false
    /** estado del panel después de cambiar el PIN (al cerrar sin guardar, la lista igual se pone al día) */
    @State private var last: Profiles.Info?
    @State private var ready = false

    private var p: Profiles.Profile? { target.p }
    private var creating: Bool { target.p == nil }

    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            if picking { picker } else { form }
            if newPin {
                PinSheet(title: tr(firstPin == nil ? "Escribe un PIN de 4 números" : "Confirma el PIN"), onDismiss: { newPin = false; firstPin = nil }) { v in
                    guard let one = firstPin else { await MainActor.run { firstPin = v }; return nil }
                    if one != v { await MainActor.run { firstPin = nil }; return tr("Los PIN no coinciden") }
                    var f: JObj = ["id": p?.id ?? "", "new_pin": v]
                    if locked && !pin.isEmpty { f["pin"] = pin }
                    switch await Profiles.shared.act("pin_set", f) {
                    case .ok(let st): await MainActor.run { locked = true; pin = v; last = st; newPin = false; firstPin = nil }; return nil
                    case .fail(let m, _): await MainActor.run { firstPin = nil }; return m
                    }
                }
            }
        }
        .onAppear {
            guard !ready else { return }
            ready = true
            name = p?.name ?? ""
            avatar = p?.avatar ?? avatars.randomElement() ?? ""
            locked = p?.locked == true
            pin = target.pin
        }
        .confirmationDialog(tr("¿Eliminar el perfil «%1$@»?", p?.name ?? ""), isPresented: $askDelete, titleVisibility: .visible) {
            Button(tr("Eliminar perfil"), role: .destructive) {
                guard let prof = p else { return }
                var f: JObj = ["id": prof.id]
                if locked && !pin.isEmpty { f["pin"] = pin }
                send("delete", f) { st in onClose(st, tr("Perfil «%1$@» eliminado", prof.name)) }
            }
            Button(tr("Cancelar"), role: .cancel) {}
        } message: { Text(tr("Se borran su Continuar viendo y su Mi lista. Durante 7 días se puede recuperar creando otro perfil con el mismo nombre exacto.")) }
    }

    private var form: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(tr(creating ? "Agregar perfil" : "Editar perfil")).font(.system(size: 28, weight: .black)).foregroundColor(.white)
                HStack(alignment: .top, spacing: 18) {
                    Button { picking = true } label: {
                        VStack(spacing: 6) {
                            RemoteImage(url: avatar, mode: .fill, maxPixel: 360).frame(width: 110, height: 110).background(Color(hex: 0x333333))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                            Text(tr("Cambiar avatar")).font(.system(size: 12)).foregroundColor(Theme.muted)
                        }
                    }.buttonStyle(.plain)
                    VStack(alignment: .leading, spacing: 12) {
                        TextField(tr("Nombre"), text: $name).foregroundColor(.white).autocorrectionDisabled(true)
                            .padding(12).background(Color(hex: 0x2A2A2A)).clipShape(RoundedRectangle(cornerRadius: 8))
                            .onChange(of: name) { _ in err = nil }
                        if creating {
                            // perfil infantil: solo al crear (después no se cambia)
                            Toggle(isOn: $kids) { Text(tr("Perfil infantil")).font(.system(size: 16, weight: .bold)).foregroundColor(.white) }
                                .tint(Theme.accent).padding(.horizontal, 14).padding(.vertical, 8)
                                .background(Color(hex: 0x2A2A2A)).clipShape(RoundedRectangle(cornerRadius: 8))
                            Text(tr("Solo contenido para niños y de Disney, sin Deportes. Se elige al crear el perfil y después no se cambia.")).font(.system(size: 13)).foregroundColor(Theme.muted)
                        } else if p?.kids == true {
                            Text(tr("Este perfil es infantil: solo contenido para niños. Se elige solo al crear el perfil.")).font(.system(size: 13)).foregroundColor(Theme.muted)
                        }
                    }
                }
                if !creating {
                    HStack(spacing: 10) {
                        if locked {
                            AppButton(text: tr("Cambiar PIN"), primary: false, height: 42) { firstPin = nil; newPin = true }
                            AppButton(text: tr("Quitar PIN"), primary: false, height: 42) {
                                send("pin_clear", ["id": p?.id ?? "", "pin": pin]) { st in locked = false; pin = ""; last = st }
                            }
                        } else {
                            AppButton(text: tr("Bloquear con PIN"), primary: false, height: 42) { firstPin = nil; newPin = true }
                        }
                    }
                }
                if let e = err { Text(e).font(.system(size: 14)).foregroundColor(Color(hex: 0xFF6B6B)) }
                HStack(spacing: 12) {
                    AppButton(text: tr("Guardar"), height: 46) { if !busy { save() } }
                    AppButton(text: tr("Cancelar"), primary: false, height: 46) { onClose(last, nil) }
                }
                if !creating && p?.main != true {
                    // siempre en rojo, con o sin la paleta del distribuidor
                    Button { askDelete = true } label: {
                        Text(tr("Eliminar perfil")).font(.system(size: 16, weight: .bold)).foregroundColor(Color(hex: 0xFF4D4D))
                            .frame(maxWidth: .infinity, minHeight: 46).background(Color(hex: 0xFF4D4D, alpha: 0.13)).clipShape(RoundedRectangle(cornerRadius: 6))
                    }.buttonStyle(.plain)
                }
                if busy { ProgressView().tint(Theme.accent).frame(maxWidth: .infinity) }
            }
            .padding(20).frame(maxWidth: 600).frame(maxWidth: .infinity)
        }
    }

    /** elegir avatar: la lista que da el panel */
    private var picker: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(tr("Elige un avatar")).font(.system(size: 24, weight: .black)).foregroundColor(.white)
            ScrollView {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 88), spacing: 12)], spacing: 12) {
                    ForEach(avatars, id: \.self) { u in
                        Button { avatar = u; picking = false } label: {
                            RemoteImage(url: u, mode: .fill, maxPixel: 300).frame(width: 88, height: 88).background(Color(hex: 0x333333))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                                .overlay(RoundedRectangle(cornerRadius: 8).stroke(u == avatar ? Color.white : .clear, lineWidth: 3))
                        }.buttonStyle(.plain)
                    }
                }
            }
            AppButton(text: tr("Cancelar"), primary: false, height: 44) { picking = false }
        }
        .padding(20)
    }

    private func send(_ action: String, _ fields: JObj, done: @escaping (Profiles.Info) -> Void) {
        busy = true; err = nil
        Task {
            let r = await Profiles.shared.act(action, fields)
            await MainActor.run {
                busy = false
                switch r {
                case .ok(let st): done(st)
                case .fail(let m, _): err = m
                }
            }
        }
    }

    private func save() {
        let n = name.trimmed
        if n.isEmpty || n.count > 20 || n.contains("<") || n.contains(">") { err = tr("El nombre debe tener de 1 a 20 caracteres, sin < ni >."); return }
        if creating {
            send("create", ["name": n, "avatar": avatar, "kids": kids]) { st in onClose(st, tr("Perfil «%1$@» creado", n)) }
        } else {
            var f: JObj = ["id": p?.id ?? "", "name": n, "avatar": avatar]
            if locked && !pin.isEmpty { f["pin"] = pin }
            send("update", f) { st in onClose(st, tr("Cambios guardados")) }
        }
    }
}
