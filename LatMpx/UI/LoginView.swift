import SwiftUI

/**
 * Inicio de sesión. Sin datos guardados: al abrir se pregunta al panel por este equipo (auth.php /
 * check_mac) y, si tiene línea, se comprueba en el servidor IPTV antes de entrar.
 * Logo arriba, la caja en el medio y la firma del distribuidor abajo.
 */
struct LoginView: View {
    /** false: se acaba de cerrar sesión a mano; no se pregunta al panel ni se entra solo (eso solo al abrir la app). La
     *  línea del equipo se pide con «Verificar activación». */
    var autoCheck = true
    let onLogged: (Session) -> Void
    /** «Cambiar distribuidor»: vuelve a la pantalla «Número de distribuidor» */
    let onChangeDistributor: () -> Void
    @EnvironmentObject var tenant: Tenant
    @EnvironmentObject var state: AppState
    @ObservedObject private var online = Online.shared
    /** Mis descargas sin internet */
    @State private var showDownloads = false
    @State private var busy = true
    @State private var status = tr("Comprobando el equipo en el panel…")
    @State private var err: String?
    @State private var lines: [Panel.Line] = []
    @State private var dns: [String] = []
    @State private var user = ""
    @State private var pass = ""
    @State private var posters: [String] = []
    @State private var fake: FakeScreen?
    @State private var started = false
    /** la línea que se va a abrir viene del botón Autodemo (aunque el panel no lo diga) */
    @State private var fromAutodemo = false
    /** ojito: ver la contraseña en texto o volver a ocultarla */
    @State private var showPass = false

    /** primera consulta al panel (línea del equipo y pantalla falsa) todavía en curso */
    @State private var checking = true
    /** features del panel: ¿hay demo configurada? nil = sin respuesta o panel viejo (se usa tenant_config) */
    @State private var demoConfigured: Bool?
    /** tema de prueba del panel (Pantalla Falsa, solo con Omitir): caja sencilla con usuario, contraseña, Iniciar sesión y Autodemo */
    @State private var review = false

    var body: some View {
        // ZStack (una sola vista): la primera consulta no se cancela al cambiar lo que se muestra
        ZStack {
            if let f = fake {
                FakeScreenView(screen: f) { Store.fakeUnlocked = true; fake = nil }
                    .task(id: f) { await pollWhileFake() }
            } else if checking {
                // la pantalla falsa (si el panel la tiene activada) es lo primero que se ve: nunca el inicio
                // de sesión antes de que el panel responda
                Color.black.ignoresSafeArea()
                ProgressView().tint(Theme.accent).scaleEffect(1.3)
            } else {
                content
                    .fullScreenCover(isPresented: $showDownloads) {
                        NavigationStack { DownloadsView(onClose: { showDownloads = false }) }
                            .environmentObject(state)
                            .preferredColorScheme(.dark)
                    }
            }
        }
        .task {
            guard !started else { return }
            started = true
            Task { posters = await Tmdb.nowPlaying() }
            Task { demoConfigured = await Panel.demoConfigured(); review = Panel.reviewOffered }
            if autoCheck {
                _ = await resolve()
                if lines.isEmpty && !Store.fakeUnlocked { fake = Panel.fakeScreen }
            } else { busy = false }
            checking = false
            if lines.isEmpty && PanelCrypto.hasKey, let d = await Panel.fetchDns().value { dns = d }
            if posters.isEmpty { posters = await Tmdb.nowPlaying() }
        }
    }

    private var content: some View {
        GeometryReader { g in
            ZStack {
                PosterWall(posters: posters, columns: g.size.width > 700 ? 8 : 4)
                ScrollView {
                    VStack(spacing: 0) {
                        HStack { LogoHeader(height: 46); Spacer() }.padding(.horizontal, sidePad(g.size)).padding(.vertical, 20)
                        Spacer(minLength: 16)
                        box.frame(maxWidth: 400).padding(.horizontal, 16)
                        // siempre visible (con número o con Omitir): vuelve a «Número de distribuidor»
                        Button { if !busy { onChangeDistributor() } } label: {
                            Label(tr("Cambiar distribuidor"), systemImage: "arrow.left.arrow.right")
                                .font(.system(size: 15, weight: .semibold)).foregroundColor(.white)
                                .padding(.horizontal, 16).frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .padding(.top, 12)
                        Spacer(minLength: 28)
                        Text("© " + String(Calendar.current.component(.year, from: Date())) + " " + tenant.nameOr("MPX Player"))
                            .font(.system(size: 14)).foregroundColor(Color(hex: 0x999999))
                            .frame(maxWidth: .infinity).padding(20).background(Color.black.opacity(0.6))
                    }
                    .frame(minHeight: g.size.height)
                }
                .scrollDismissesKeyboard(.interactively)
            }
        }
        .background(Color.black.ignoresSafeArea())
        // lo que el panel o el servidor IPTV respondieron mal al entrar (el panel no recibe la contraseña)
        .onChange(of: err) { e in if let e = e, !e.trimmed.isEmpty { ErrorReport.report("panel", e, screen: "login") } }
    }

    @ViewBuilder private var box: some View {
        VStack(spacing: 14) {
            if !PanelCrypto.hasKey {
                ErrorBanner(text: tr("Esta versión de la app no tiene la llave del panel (PANEL_MASTER_KEY). La activación no funcionará hasta instalar una versión configurada."))
            }
            // varias líneas para el equipo: se entra con la primera que funciona (ya no se pregunta)
            Group {
                Text(tr("Iniciar sesión")).font(.system(size: 28, weight: .bold)).foregroundColor(.white).frame(maxWidth: .infinity, alignment: .leading)
                if let e = err { ErrorBanner(text: e) }
                // sin internet (o el panel no responde): lo descargado se puede ver igual
                if !review && (!online.connected || err == Xtream.noServer || err == Panel.noPanel) {
                    if !online.connected { Text(tr("Sin conexión a internet")).font(.system(size: 13)).foregroundColor(Theme.muted).frame(maxWidth: .infinity, alignment: .leading) }
                    AppButton(text: tr("Mis descargas"), icon: "arrow.down.circle", primary: !online.connected) { showDownloads = true }
                }
                field(tr("Usuario"), text: $user, secure: false)
                field(tr("Contraseña"), text: $pass, secure: true)
                if !review { VStack(spacing: 2) {
                    Text(tr("Código MAC (Activación remota)")).font(.system(size: 12)).foregroundColor(Theme.muted)
                    Text(Device.id).font(.system(size: 18, weight: .bold, design: .monospaced)).foregroundColor(.white).textSelection(.enabled)
                }
                .frame(maxWidth: .infinity).padding(12).background(Color.white.opacity(0.2)).clipShape(RoundedRectangle(cornerRadius: 4)) }
                AppButton(text: tr("Iniciar sesión")) { act { await submit() } }
                // Autodemo y DNS en la misma fila, como Android
                HStack(spacing: 8) {
                    if review {
                        // tema de prueba: Autodemo entra al tema (no crea ni registra ninguna demo)
                        AppButton(text: tr("Autodemo"), icon: "gift.fill", primary: false) { act { await reviewDemo() } }
                    } else {
                        // solo si el panel tiene una demo configurada (features); sin respuesta, lo de tenant_config
                        if PanelCrypto.hasKey && (demoConfigured ?? tenant.demoEnabled) {
                            AppButton(text: tr("Autodemo"), icon: "gift.fill", primary: false) { act { await demo() } }
                        }
                        DnsButton(fill: true)
                    }
                }
                // como Roku: pregunta al panel si este equipo ya tiene una línea (check_mac) y, si la tiene, entra
                if !review {
                    AppButton(text: tr("Verificar activación"), icon: "checkmark.shield", primary: false) {
                        act { if !(await resolve()) && err == nil { err = tr("Este equipo aún no está activado. Dale el código de abajo a tu distribuidor.") } }
                    }
                }
            }
            if busy {
                VStack(spacing: 8) {
                    ProgressView().tint(Theme.accent)
                    Text(status).font(.system(size: 13)).foregroundColor(Theme.muted).multilineTextAlignment(.center)
                }
            }
        }
        .padding(.horizontal, 24).padding(.vertical, 28)
        .background(Color.black.opacity(0.75)).clipShape(RoundedRectangle(cornerRadius: 6))
    }

    private func field(_ label: String, text: Binding<String>, secure: Bool) -> some View {
        HStack(spacing: 8) {
            Group {
                if secure && !showPass { SecureField("", text: text, prompt: Text(label).foregroundColor(Theme.muted)) }
                else { TextField("", text: text, prompt: Text(label).foregroundColor(Theme.muted)) }
            }
            .textInputAutocapitalization(.never).autocorrectionDisabled()
            .textContentType(.none)
            .foregroundColor(.white)
            if secure {
                Button { showPass.toggle() } label: {
                    // 44 × 44: el mínimo de Apple para tocarlo sin errar (antes 36 y a veces no respondía)
                    Image(systemName: showPass ? "eye.slash" : "eye").font(.system(size: 18)).foregroundColor(Theme.muted)
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(tr(showPass ? "Ocultar contraseña" : "Ver contraseña"))
            }
        }
        .padding(.leading, 14).padding(.trailing, secure ? 4 : 14).frame(height: 52)
        .background(Color(hex: 0x333333)).clipShape(RoundedRectangle(cornerRadius: 4))
        .overlay(RoundedRectangle(cornerRadius: 4).stroke(Color(hex: 0x555555)))
    }

    private func act(_ block: @escaping () async -> Void) {
        if busy { return }
        err = nil
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        Task { @MainActor in busy = true; await block(); busy = false }
    }

    /** true si entró; la demo (Autodemo o el panel dice "demo") se abre en modo DEMO */
    @MainActor @discardableResult private func connect(_ line: Panel.Line) async -> Bool {
        status = tr("Conectando con %@…", line.name)
        var r = await Xtream.login([(line.name, line.base)], user: line.user, pass: line.pass)
        // el servidor de la línea respondió sin la cuenta (no la rechazó): se prueba con él y los DNS del panel
        if case .fail(_, let rejected) = r, !rejected {
            var d = dns
            if d.isEmpty { d = await Panel.fetchDns().value ?? [] }
            var named = [(line.name, line.base)]
            for s in d where !s.trimmed.isEmpty && !named.contains(where: { Xtream.sameServer($0.1, s) }) {
                named.append((tr("Servidor %d", named.count), Xtream.normalize(s)))
            }
            if named.count > 1 { r = await Xtream.login(named, user: line.user, pass: line.pass) }
            // otro servidor aceptó: el panel lo guarda para este equipo (sin esperar ni bloquear)
            if case .ok(let s) = r, !line.demo, !fromAutodemo, !Xtream.sameServer(s.base, line.base) {
                let u = line.user, p = line.pass, b = s.base
                Task.detached { _ = await Panel.submitUrl(user: u, pass: p, dns: b, replace: true, moved: true) }
            }
        }
        switch r {
        case .ok(let s): Cloud.shared.setDemo(line.demo || fromAutodemo, expires: line.demoExpires, duration: line.demoDuration); onLogged(s); return true
        case .fail(let m, _): err = m; return false
        }
    }

    /** varias líneas o servidores para el equipo: la primera que funciona, sin preguntar */
    @MainActor private func connectFirst(_ found: [Panel.Line]) async {
        var last: String?
        for l in found {
            err = nil
            if await connect(l) { return }
            last = err
        }
        err = last
    }

    /** líneas del equipo en el panel; con una sola se entra (después de comprobarla en el servidor) */
    @MainActor private func resolve() async -> Bool {
        busy = true; status = tr("Comprobando el equipo en el panel…")
        // manda el panel: check_mac primero (la línea que el panel le da hoy a este equipo y la orden de borrado de
        // caché); auth.php solo si check_mac no da línea
        let c = await Panel.checkMac()
        // equipo en la lista negra del panel: solo el aviso, sin líneas guardadas ni pantalla falsa
        if let b = Panel.blocked {
            lines = []; err = b; busy = false
            return false
        }
        var found: [Panel.Line] = []
        var problem = c.error
        if let l = c.value { found = [l] } else {
            let a = await Panel.playlists()
            found = a.value ?? []
            if problem == nil { problem = a.error }
        }
        lines = found
        if !found.isEmpty { await connectFirst(found) }
        else if let p = problem, PanelCrypto.hasKey { err = p } // sin llave ya lo dice el aviso de arriba
        busy = false
        return !found.isEmpty
    }

    @MainActor private func submit() async {
        let u = user.trimmed, p = pass.trimmed
        if u.isEmpty || p.isEmpty { err = tr("Escribe tu usuario y contraseña"); return }
        if review {
            // una cuenta del tema de prueba entra al tema; cualquier otra sigue como siempre (línea IPTV)
            status = tr("Activando…")
            if let rv = await Panel.reviewLogin(user: u, pass: p, demo: false).value { state.review = rv; return }
        }
        if dns.isEmpty {
            let d = await Panel.fetchDns()
            if let v = d.value { dns = v } else { err = d.error }
        }
        guard let server = dns.first else { if err == nil { err = tr("El panel no tiene servidores disponibles") }; return }
        status = tr("Activando…")
        fromAutodemo = false
        let r = await Panel.submitUrl(user: u, pass: p, dns: server, replace: true)
        if r.value == nil { err = r.error; return }
        if !(await resolve()) && err == nil { await connect(Panel.Line(name: tr("Servidor %d", 1), base: Xtream.normalize(server), user: u, pass: p)) }
    }

    /** el panel decide (si el dueño borró el registro, el equipo puede pedir otra demo); un código de revendedor en Contraseña deja la demo a su nombre */
    /** tema de prueba: entra al tema sin crear ni registrar ninguna demo */
    @MainActor private func reviewDemo() async {
        status = tr("Creando demo…")
        let r = await Panel.reviewLogin(user: "", pass: "", demo: true)
        if let rv = r.value { state.review = rv } else { err = r.error }
    }

    @MainActor private func demo() async {
        status = tr("Creando demo…")
        let r = await Panel.autoDemo(reseller: pass)
        guard let demo = r.value else {
            err = r.error
            if r.code == 403 && Panel.blocked == nil { Store.demoUsed = true }
            return
        }
        Store.demoUsed = false
        fromAutodemo = true
        // se entra con la línea que acaba de dar el panel (antes se volvía a pedir con auth.php / check_mac
        // y, si ese servidor no respondía en https, la demo quedaba creada sin acceso)
        var d = dns
        if d.isEmpty { d = await Panel.fetchDns().value ?? [] }
        if await connectDemo(demo, servers: [demo.url] + d) { return }
        // último intento: las líneas que el panel tiene para el equipo
        let first = err
        err = nil
        let found = await resolve()
        if err != nil || !found { err = first ?? err }
    }

    /** demo recién creada: su servidor (el que dijo el panel) y luego los DNS del panel, hasta que uno responda */
    @MainActor private func connectDemo(_ demo: Panel.Demo, servers: [String]) async -> Bool {
        status = tr("Conectando con la demo…")
        var list: [String] = []
        for s in servers where !s.trimmed.isEmpty {
            let n = Xtream.normalize(s)
            if !list.contains(n) { list.append(n) }
        }
        if list.isEmpty { err = tr("Demo creada, pero el panel no devolvió el servidor."); return false }
        let named = list.enumerated().map { ($0.offset == 0 ? "Demo" : tr("Servidor %d", $0.offset + 1), $0.element) }
        switch await Xtream.login(named, user: demo.user, pass: demo.pass) {
        case .ok(let s): Cloud.shared.setDemo(true, expires: demo.expires, duration: demo.duration); onLogged(s); return true
        case .fail(let m, _): err = m; return false
        }
    }

    /** con la pantalla falsa se pregunta cada 30 s: si el distribuidor registra el equipo, la app se abre sola */
    @MainActor private func pollWhileFake() async {
        while fake != nil {
            try? await Task.sleep(nanoseconds: 30_000_000_000)
            if Task.isCancelled { return }
            let c = await Panel.checkMac()
            if let line = c.value { fake = nil; busy = true; await connect(line); busy = false; return }
            if c.error == nil && Panel.fakeScreen == nil { fake = nil }
            if let b = Panel.blocked { fake = nil; err = b; return }
        }
    }
}
