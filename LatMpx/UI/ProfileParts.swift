import SwiftUI
import UIKit

/** dónde está el avatar de cada perfil en «¿Quién está viendo?» y en la barra de abajo (para que el avatar vuele de uno a otro) */
enum ProfileSpot {
    static var tiles: [String: CGRect] = [:]
    static var home: CGRect?
}

extension View {
    /** guarda la posición en pantalla de esta vista */
    func spot(_ set: @escaping (CGRect) -> Void) -> some View {
        background(GeometryReader { g in
            Color.clear.onAppear { set(g.frame(in: .global)) }.onChange(of: g.size) { _ in set(g.frame(in: .global)) }
        })
    }
}

func mixColor(_ a: Color, _ b: Color, _ t: Double) -> Color {
    var ar: CGFloat = 0, ag: CGFloat = 0, ab: CGFloat = 0, aa: CGFloat = 0
    var br: CGFloat = 0, bg: CGFloat = 0, bb: CGFloat = 0, ba: CGFloat = 0
    UIColor(a).getRed(&ar, green: &ag, blue: &ab, alpha: &aa)
    UIColor(b).getRed(&br, green: &bg, blue: &bb, alpha: &ba)
    let k = CGFloat(t)
    return Color(red: Double(ar + (br - ar) * k), green: Double(ag + (bg - ag) * k), blue: Double(ab + (bb - ab) * k))
}

/** avatar del perfil (imagen del panel) con la etiqueta «Niños» si es infantil (badge false: sin etiqueta, como en la barra) */
struct ProfileAvatarView: View {
    let profile: Profiles.Profile
    let size: CGFloat
    var badge = true

    var body: some View {
        ZStack(alignment: .bottom) {
            RemoteImage(url: profile.avatar, mode: .fill, maxPixel: size * 3)
                .frame(width: size, height: size).background(Color(hex: 0x333333))
                .clipShape(RoundedRectangle(cornerRadius: max(6, size * 0.08)))
            if profile.kids && badge {
                Text(tr("Niños")).font(.system(size: min(16, max(9, size * 0.16)), weight: .bold)).foregroundColor(Theme.p.onAccent)
                    .padding(.horizontal, 5).background(Theme.accent).clipShape(RoundedRectangle(cornerRadius: 4)).padding(.bottom, 4)
            }
        }
        .frame(width: size, height: size)
    }
}

/** PIN de 4 números con teclado en pantalla. check devuelve nil si el PIN sirvió o el mensaje del panel (incorrecto, demasiados intentos…) */
struct PinSheet: View {
    let title: String
    var showForgot = false
    var onForgot: () -> Void = {}
    let onDismiss: () -> Void
    let check: (String) async -> String?
    @State private var pin = ""
    @State private var msg: String?
    @State private var busy = false

    var body: some View {
        ZStack {
            Color.black.opacity(0.85).ignoresSafeArea().onTapGesture(perform: onDismiss)
            VStack(spacing: 12) {
                Text(title).font(.system(size: 20, weight: .bold)).foregroundColor(.white).multilineTextAlignment(.center)
                Text(msg ?? " ").font(.system(size: 14)).foregroundColor(Color(hex: 0xFF6B6B)).multilineTextAlignment(.center)
                HStack(spacing: 14) {
                    ForEach(0..<4, id: \.self) { i in Circle().fill(i < pin.count ? Color.white : Color(hex: 0x4D4D4D)).frame(width: 16, height: 16) }
                }.padding(.vertical, 6)
                ForEach([["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "<"]], id: \.self) { row in
                    HStack(spacing: 10) {
                        ForEach(row, id: \.self) { k in
                            if k.isEmpty { Color.clear.frame(width: 72, height: 50) }
                            else {
                                Button { tap(k) } label: {
                                    Text(k == "<" ? "⌫" : k).font(.system(size: 20, weight: .bold)).foregroundColor(.white)
                                        .frame(width: 72, height: 50).background(Color(hex: 0x2A2A2A)).clipShape(RoundedRectangle(cornerRadius: 10))
                                }.buttonStyle(.plain)
                            }
                        }
                    }
                }
                if showForgot { Button(tr("¿Olvidaste el PIN?"), action: onForgot).font(.system(size: 15)).foregroundColor(Theme.muted) }
                if busy { ProgressView().tint(Theme.accent) }
                Button(tr("Cancelar"), action: onDismiss).font(.system(size: 15)).foregroundColor(Theme.muted)
            }
            .padding(26).frame(maxWidth: 360)
            .background(Color(hex: 0x1F1F1F)).clipShape(RoundedRectangle(cornerRadius: 14))
            .padding(24)
        }
    }

    private func tap(_ k: String) {
        if busy { return }
        if k == "<" { pin = String(pin.dropLast()); msg = nil; return }
        if pin.count >= 4 { return }
        pin += k; msg = nil
        if pin.count == 4 { submit() }
    }

    private func submit() {
        busy = true
        let p = pin
        Task {
            let m = await check(p)
            await MainActor.run { busy = false; msg = m; pin = "" }
        }
    }
}

/** «¿Olvidaste el PIN?»: la contraseña de la línea lo quita (pin_reset) */
struct ForgotPinSheet: View {
    let profile: Profiles.Profile
    let onDone: (Profiles.Info) -> Void
    let onDismiss: () -> Void
    @State private var pass = ""
    @State private var shown = false
    @State private var msg: String?
    @State private var busy = false

    var body: some View {
        ZStack {
            Color.black.opacity(0.85).ignoresSafeArea().onTapGesture(perform: onDismiss)
            VStack(alignment: .leading, spacing: 12) {
                Text(tr("¿Olvidaste el PIN?")).font(.system(size: 20, weight: .bold)).foregroundColor(.white)
                Text(tr("Escribe la contraseña de tu línea para quitar el PIN.")).font(.system(size: 14)).foregroundColor(Theme.muted)
                HStack {
                    Group {
                        if shown { TextField(tr("Contraseña de la línea"), text: $pass) } else { SecureField(tr("Contraseña de la línea"), text: $pass) }
                    }
                    .textInputAutocapitalization(.never).autocorrectionDisabled(true).foregroundColor(.white)
                    Button { shown.toggle() } label: { Image(systemName: shown ? "eye.slash" : "eye").foregroundColor(Theme.muted) }
                        .accessibilityLabel(tr(shown ? "Ocultar contraseña" : "Mostrar contraseña"))
                }
                .padding(12).background(Color(hex: 0x2A2A2A)).clipShape(RoundedRectangle(cornerRadius: 8))
                if let m = msg { Text(m).font(.system(size: 13)).foregroundColor(Color(hex: 0xFF6B6B)) }
                HStack {
                    Button(tr("Cancelar"), action: onDismiss).foregroundColor(Theme.muted)
                    Spacer()
                    if busy { ProgressView().tint(Theme.accent) }
                    Button(tr("Quitar el PIN")) { reset() }.font(.system(size: 16, weight: .bold)).foregroundColor(.white)
                }
            }
            .padding(22).frame(maxWidth: 380)
            .background(Color(hex: 0x1F1F1F)).clipShape(RoundedRectangle(cornerRadius: 14))
            .padding(24)
        }
    }

    private func reset() {
        if pass.trimmed.isEmpty || busy { return }
        busy = true
        Task {
            let r = await Profiles.shared.act("pin_reset", ["id": profile.id, "pass": pass])
            await MainActor.run {
                busy = false
                switch r {
                case .ok(let st): onDone(st)
                case .fail(let m, _): msg = m
                }
            }
        }
    }
}
