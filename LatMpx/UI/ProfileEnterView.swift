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

    /** avatar (r) y lugar del centro (end) a la medida de la pantalla; separado del body para que Swift lo compile rápido */
    private func frames(_ size: CGSize) -> (r: CGRect, end: CGRect) {
        let side: CGFloat = size.width < 600 ? 128 : 168
        let end = CGRect(x: size.width / 2 - side / 2, y: size.height / 2 - side * 0.8, width: side, height: side)
        // sin su lugar: aparece en el centro, creciendo un poco
        let small = side * 0.7
        let fallback = CGRect(x: end.midX - small / 2, y: end.midY - small / 2, width: small, height: small)
        let start: CGRect = ProfileSpot.tiles[profile.id] ?? fallback
        // su lugar en la barra; si todavía no se midió, abajo a la derecha
        let home: CGRect = ProfileSpot.home ?? CGRect(x: size.width * 0.8, y: size.height - 70, width: 26, height: 26)
        let mid = lerp(start, end, t)
        return (lerp(mid, home, u), end)
    }

    private var after: Double {
        let a: CGFloat = min(1, max(0, (t - 0.55) / 0.45))
        let b: CGFloat = 1 - min(1, u * 3)
        return Double(a * b)
    }

    private func layer(_ size: CGSize) -> some View {
        let f = frames(size)
        let r = f.r
        let bgAlpha: Double = Double(t) * Double(1 - u)
        return ZStack(alignment: .topLeading) {
            Theme.bg.opacity(bgAlpha).ignoresSafeArea()
            ProfileAvatarView(profile: profile, size: 100, badge: false)
                .scaleEffect(r.width / 100, anchor: .topLeading)
                .frame(width: r.width, height: r.width, alignment: .topLeading)
                .offset(x: r.minX, y: r.minY)
            VStack(spacing: 14) {
                Text(profile.name).font(.system(size: 20, weight: .bold)).foregroundColor(.white)
                ProgressView().tint(Theme.accent).scaleEffect(1.4).padding(.vertical, 8)
                Text("\(pct)%").font(.system(size: 15, weight: .bold)).foregroundColor(.white.opacity(0.7))
            }
            .frame(width: size.width).offset(y: f.end.maxY + 18).opacity(after)
        }
        // el contenido de la capa se mide desde la esquina de la pantalla, no desde la zona segura
        .frame(width: size.width, height: size.height, alignment: .topLeading)
    }

    var body: some View {
        GeometryReader { g in layer(g.size) }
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
                let part: Double = 0.9 * (1 - exp(-sec / 12))
                let target: Int = !state.catalogBusy ? 100 : min(99, Int((Double(d) + part) / 3 * 100))
                if target > pct { pct = target }
                try? await Task.sleep(nanoseconds: 250_000_000)
            }
        }
        .allowsHitTesting(true)
    }
}
