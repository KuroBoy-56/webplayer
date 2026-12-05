import SwiftUI

/**
 * Al elegir un perfil, como Netflix: el avatar va desde su lugar al centro de la pantalla y debajo gira el circulito con el
 * porcentaje mientras en segundo plano se arma el catálogo (y en el perfil infantil se filtra). Con todo listo (leaving) el
 * avatar va animado a su lugar en la barra de abajo mientras el fondo se desvanece; RootView quita esta capa.
 */
struct ProfileEnterView: View {
    @EnvironmentObject var state: AppState
    let profile: Profiles.Profile
    let leaving: Bool
    @State private var t: CGFloat = 0
    @State private var u: CGFloat = 0
    @State private var pct = 0

    private func lerp(_ a: CGRect, _ b: CGRect, _ k: CGFloat) -> CGRect {
        CGRect(x: a.minX + (b.minX - a.minX) * k, y: a.minY + (b.minY - a.minY) * k, width: a.width + (b.width - a.width) * k, height: a.height + (b.height - a.height) * k)
    }

    var body: some View {
        GeometryReader { g in
            let side: CGFloat = g.size.width < 600 ? 128 : 168
            let end = CGRect(x: g.size.width / 2 - side / 2, y: g.size.height / 2 - side * 0.8, width: side, height: side)
            // sin su lugar: aparece en el centro, creciendo un poco
            let start = ProfileSpot.tiles[profile.id] ?? CGRect(x: end.midX - side * 0.35, y: end.midY - side * 0.35, width: side * 0.7, height: side * 0.7)
            // su lugar en la barra; si todavía no se midió, abajo a la derecha
            let home = ProfileSpot.home ?? CGRect(x: g.size.width * 0.8, y: g.size.height - 70, width: 26, height: 26)
            let r = lerp(lerp(start, end, t), home, u)
            let after = min(1, max(0, (t - 0.55) / 0.45)) * (1 - min(1, u * 3))
            ZStack(alignment: .topLeading) {
                Theme.bg.opacity(Double(t) * Double(1 - u)).ignoresSafeArea()
                ProfileAvatarView(profile: profile, size: 100, badge: false)
                    .scaleEffect(r.width / 100, anchor: .topLeading)
                    .frame(width: r.width, height: r.width, alignment: .topLeading)
                    .offset(x: r.minX, y: r.minY)
                VStack(spacing: 14) {
                    Text(profile.name).font(.system(size: 20, weight: .bold)).foregroundColor(.white)
                    ProgressView().tint(Theme.accent).scaleEffect(1.4).padding(.vertical, 8)
                    Text("\(pct)%").font(.system(size: 15, weight: .bold)).foregroundColor(.white.opacity(0.7))
                }
                .frame(width: g.size.width).offset(y: end.maxY + 18).opacity(Double(after))
            }
            // el contenido de la capa se mide desde la esquina de la pantalla, no desde la zona segura
            .frame(width: g.size.width, height: g.size.height, alignment: .topLeading)
        }
        .ignoresSafeArea()
        .onAppear { withAnimation(.easeInOut(duration: 0.48)) { t = 1 } }
        .onChange(of: leaving) { on in if on { withAnimation(.easeInOut(duration: 0.56)) { u = 1 } } }
        .task {
            // porcentaje: cada tipo del catálogo (películas, series, canales) es un tercio; el que se baja avanza solo con el
            // tiempo sin llegar a su parte, y nunca vuelve atrás
            var seen = -1
            var since = Date()
            while !Task.isCancelled {
                let d = min(3, max(0, state.catalogDone))
                if d != seen { seen = d; since = Date() }
                let sec = Date().timeIntervalSince(since)
                let target = !state.catalogBusy ? 100 : min(99, Int(((Double(d) + 0.9 * (1 - exp(-sec / 12))) / 3) * 100))
                if target > pct { pct = target }
                try? await Task.sleep(nanoseconds: 250_000_000)
            }
        }
        .allowsHitTesting(true)
    }
}
