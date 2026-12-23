import SwiftUI
import UIKit

/** puerta del distribuidor antes del inicio de sesión */
private enum Gate { case choose, retry, open }

struct RootView: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var tenant: Tenant
    @Environment(\.scenePhase) private var phase
    /** idioma de la app: al cambiarlo en Cuenta las pestañas se vuelven a dibujar (sin cerrar sesión) */
    @ObservedObject private var lang = L10n.shared
    /** orden de borrado de caché del panel (check_mac › cache_clear) */
    @ObservedObject private var cacheClear = CacheClear.shared
    /** perfil elegido (Continuar viendo y Mi lista son suyos) y veredictos del perfil infantil */
    @ObservedObject private var profiles = Profiles.shared
    @ObservedObject private var kids = Kids.shared
    @State private var booted = false
    @State private var gate: Gate = .open
    @State private var distMsg: String?
    @State private var retryMsg = ""
    @State private var checking = false
    @State private var alert: Alerts.Alert?
    @State private var lastPanelCheck = Date()
    /** última bajada de la nube de avisos con la app abierta (cada 15 min, como Android: lo marcado en la TV avisa a tiempo) */
    @State private var lastAlertsSync = Date()
    /** se cerró sesión a mano: el inicio de sesión no pregunta al panel ni entra solo hasta volver a abrir la app */
    @State private var manualLogout = false

    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            if !booted {
                Splash()
            } else if gate == .choose {
                DistributorView(message: distMsg) {
                    // con un número nuevo no se reutiliza la sesión de antes
                    if Tenant.active { Store.logout() }
                    distMsg = nil
                    gate = .open
                }
            } else if gate == .retry {
                TenantRetryView(message: retryMsg, busy: checking, onRetry: guardTenant, onChange: { wipe(nil) })
            } else if state.session == nil, state.listLoading != nil {
                // entre una lista y otra (multilistas): nunca se ve el inicio de sesión
                Color.clear
            } else if state.session == nil, let rv = state.review {
                ReviewView(review: rv) { manualLogout = true; NativePlayer.shared.close(); state.play = nil; state.review = nil }
            } else if state.session == nil {
                LoginView(autoCheck: !manualLogout, onLogged: { s in
                    manualLogout = false
                    lastPanelCheck = Date()
                    Store.saveSession(s)
                    Xtream.clearCache()
                    state.session = s
                }, onChangeDistributor: { wipe(nil) })
            } else if let manage = state.profilesOpen {
                // «¿Quién está viendo?»: sin perfil elegido no se entra a la app
                ProfilesView(manage: manage, onChosen: chose, onBack: { state.profilesOpen = nil }, onLogout: { manualLogout = true; logout() })
            } else if !state.profileReady {
                Splash()
            } else if state.listsOpen {
                ListsView(onOpen: openList, onBack: { state.listsOpen = false }, onLogout: { manualLogout = true; logout() })
            } else {
                MainView(onLogout: { manualLogout = true; logout() }, onChangeDistributor: { wipe(nil) })
                    .id(lang.choice)
            }
            if let a = alert, state.session != nil, state.listLoading == nil {
                PanelAlertView(alert: a) { alert = nil }
            }
            if let p = state.entering { ProfileEnterView(profile: p, leaving: state.enterLeaving) }
            if let n = state.listLoading { ListEnterView(name: n) }
            if cacheClear.notice { CacheClearNotice() }
        }
        .onAppear(perform: boot)
        .onChange(of: tenant.revoked) { m in
            guard m != nil else { return }
            tenant.revoked = nil
            // no se borra el número con un solo rechazo (progreso, guía, deportes): lo confirma el guardián con tenant_config
            if Tenant.active { guardTenant() }
        }
        .onChange(of: phase) { p in if p == .active { resumed() } }
        .onChange(of: cacheClear.notice) { on in if on { clearCacheAndRestart() } }
        // perfil infantil: lo que se ve se arma otra vez al cambiar de perfil y al llegar veredictos de TMDB
        .onChange(of: profiles.current) { _ in state.applyKids() }
        .onChange(of: kids.rev) { _ in state.applyKids() }
        // el panel contestó 410: el perfil elegido ya no existe (eliminado en otro equipo): otra vez a la pantalla de perfiles
        .onChange(of: profiles.gone) { _ in profileGone() }
        // Continuar viendo, Mi lista y los avisos de partidos son del perfil elegido (y se leen otra vez al cambiar de perfil)
        .task(id: "\(state.session != nil)|\(state.profileReady)|\(profiles.current?.id ?? "")") {
            guard state.session != nil, state.profileReady else { return }
            Task { await Cloud.shared.load() }
            if !Profiles.kids { Task { await MatchAlerts.shared.refresh() } }
        }
        // lo dudoso del perfil infantil se le pregunta al panel en segundo plano (api/kids_rate.php), sin esperar para mostrar;
        // al ritmo de PanelPace (15 s si contestó todo, 60 s o más con «wait» o sin respuesta) y 30 s sin nada que preguntar
        .task(id: "\(state.session != nil)|\(profiles.current?.id ?? "")") {
            var rounds = 0
            var pace = PanelPace()
            var wait: Double = 2
            while state.session != nil && Profiles.kids && rounds < 60 && !Task.isCancelled {
                try? await Task.sleep(nanoseconds: UInt64(wait * 1e9))
                if Task.isCancelled { return }
                let r = await Kids.askPending()
                wait = r.map { pace.next($0) } ?? 30
                rounds += 1
            }
        }
        .task(id: state.session) {
            ErrorReport.prepareCrash()
            guard let s = state.session else { return }
            Task { await startProfiles(s) }
            // multilistas: si el inicio de sesión entró antes de que el panel contestara, se vuelve a preguntar (una vez)
            if !Lists.shared.asked && !Cloud.shared.demo { Task { _ = await Panel.demoConfigured() } }
            Task { let a = await Alerts.forLaunch(s); await MainActor.run { alert = a } }
            await state.loadCatalog(s)
            // con la app abierta el panel se vuelve a consultar cada 10 min (poll: no cuenta como otra apertura):
            // así llegan a tiempo la orden de borrar la caché y una línea dada de baja
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 60_000_000_000)
                if UIApplication.shared.applicationState == .active {
                    recheck(after: 10 * 60, iptv: false)
                    if state.profileReady && !Profiles.kids && Date().timeIntervalSince(lastAlertsSync) >= 15 * 60 {
                        lastAlertsSync = Date()
                        Task { await MatchAlerts.shared.refresh() }
                    }
                }
            }
        }
        .onAppear { PlayerPresenter.bind(state, tenant) }
    }

    /**
     * Perfiles (docs/PERFILES.md del panel): al entrar se leen. Apagados, una sola conexión, DEMO o el panel sin respuesta
     * en 12 s: directo al principal, como siempre (la app nunca se queda esperando). Si no, «¿Quién está viendo?».
     */
    private func startProfiles(_ s: Session) async {
        await MainActor.run { state.profileReady = false; state.profilesOpen = nil; Profiles.shared.choose(nil); Kids.resetPending() }
        if Cloud.shared.demo { await MainActor.run { state.profileReady = true }; return }
        let max = Int(s.maxCons) ?? 0
        let r: Profiles.Outcome? = await withTaskGroup(of: Profiles.Outcome?.self) { g in
            g.addTask { await Profiles.shared.load(max: max) }
            g.addTask { try? await Task.sleep(nanoseconds: 12_000_000_000); return nil }
            let first = await g.next() ?? nil
            g.cancelAll()
            return first
        }
        await MainActor.run {
            guard state.session == s else { return }
            if case .ok(let st)? = r, st.enabled, st.max > 1, !st.profiles.isEmpty {
                state.profilesData = st
                state.profilesFromAccount = false
                state.profilesOpen = false
            } else { state.profileReady = true }
        }
    }

    /** se eligió un perfil (nil = perfiles apagados: nada que mostrar): el avatar va al centro con el circulito mientras se arma todo */
    private func chose(_ p: Profiles.Profile?) {
        if let p = p { state.entering = p }
        Task { @MainActor in
            let t0 = Date()
            Profiles.shared.choose(p)
            Cloud.shared.clear()
            // perfil infantil: el catálogo se recorta antes de dejar la pantalla de perfiles (nunca se ve el completo)
            Kids.resetPending()
            state.applyKids()
            // Inicio se arma detrás recién cuando el avatar llegó al centro y el fondo ya tapa todo
            if p != nil { try? await Task.sleep(nanoseconds: 520_000_000) }
            state.enterLeaving = false
            state.stacks = [:]; state.tab = .home
            state.profilesOpen = nil
            state.profileReady = true
            guard p != nil else { return }
            // Inicio se arma debajo: el circulito (con el porcentaje) sigue hasta que está todo el catálogo (películas, series
            // y canales), mínimo 5 s y como mucho 90 s; así al entrar no queda nada cargando
            while state.entering != nil && Date().timeIntervalSince(t0) < 90 && (state.catalogBusy || Date().timeIntervalSince(t0) < 5) {
                try? await Task.sleep(nanoseconds: 200_000_000)
            }
            // todo listo: el avatar va a su lugar en la barra de Inicio y el contenido aparece debajo
            state.enterLeaving = true
            try? await Task.sleep(nanoseconds: 600_000_000)
            state.entering = nil
            state.enterLeaving = false
        }
    }

    /** 410: el perfil elegido ya no existe; se vuelve a leer la lista (sin respuesta, la última: nunca se pasa solo al principal,
     *  podía ser un perfil infantil) */
    private func profileGone() {
        guard let s = state.session else { return }
        Task { @MainActor in
            let r = await Profiles.shared.load(max: Int(s.maxCons) ?? 0)
            var st = state.profilesData
            if case .ok(let n) = r { st = n }
            Profiles.shared.choose(nil)
            Cloud.shared.clear()
            if let st = st, st.enabled, st.max > 1, !st.profiles.isEmpty {
                state.stacks = [:]; state.tab = .home
                state.profilesData = st
                state.profilesFromAccount = false
                state.profilesOpen = false
            }
        }
    }

    private func boot() {
        guard !booted else { return }
        #if DEBUG
        // prueba automática del simulador (LatMpxUITests): abre el reproductor con direcciones fijas
        if let u = UserDefaults.standard.string(forKey: "ui_test_player"), !u.isEmpty {
            let live = UserDefaults.standard.bool(forKey: "ui_test_live")
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                state.play = PlayRequest(kind: live ? .live : .movie, queue: [QueueEntry(id: 0, title: "Prueba", key: "test:0", poster: "", ext: "")],
                                         index: 0, directUrls: u.components(separatedBy: "|"))
            }
        }
        #endif
        if Store.distChoice.isEmpty { gate = .choose }
        else if Store.distChoice == "code" && tenant.brand == nil { wipe(nil) }
        else { gate = .open }
        booted = true
        if gate == .open && Tenant.active { guardTenant() }
    }

    private func clearAll() {
        NativePlayer.shared.close()
        Profiles.shared.choose(nil); Kids.resetPending()
        Store.logout(); Alerts.reset(); alert = nil; Xtream.clearCache(); Cloud.shared.clear(); MatchAlerts.shared.clear()
        Task { await PanelEpg.shared.clear() }
        state.reset(); state.session = nil
    }

    private func logout() { clearAll(); CatalogCache.clear() }

    /**
     * Cuenta › «Agregar / cambiar de lista»: primero se comprueba en su servidor (si no entra, la app sigue con la que tenía)
     * y después, con el porcentaje encima, se cierra la anterior y se baja todo antes de los perfiles o de Inicio.
     */
    @MainActor private func openList(_ l: Lists.Entry) async -> String? {
        let s: Session
        switch await Xtream.login([(l.name, l.base)], user: l.user, pass: l.pass) {
        case .fail(let m, _): return m
        case .ok(let v): s = v
        }
        state.catalogDone = 0; state.catalogBusy = true
        state.listLoading = l.name
        // la que entra sola la próxima vez que se abra la app; si el panel no contesta, se carga igual
        _ = await Lists.ask(use: l.id)
        clearAll()
        // la pantalla de antes ya se quitó (la sesión nueva puede ser igual: «Volver a cargar»)
        try? await Task.sleep(nanoseconds: 150_000_000)
        state.catalogDone = 0; state.catalogBusy = true
        lastPanelCheck = Date()
        Store.saveSession(s)
        state.session = s
        let t0 = Date()
        while Date().timeIntervalSince(t0) < 90 && (state.catalogBusy || !(state.profileReady || state.profilesOpen != nil)) {
            try? await Task.sleep(nanoseconds: 200_000_000)
        }
        state.listLoading = nil
        return nil
    }

    /**
     * Orden del panel: aviso ~3 s, se borra la caché y la raíz se vuelve a crear como al abrir la app.
     * La sesión del panel (token), el distribuidor y los ajustes se quedan: la app vuelve a entrar sola.
     */
    private func clearCacheAndRestart() {
        Task { @MainActor in
            // viendo un video, la orden espera a que se cierre el reproductor (antes lo cortaba a la mitad)
            while state.play != nil { try? await Task.sleep(nanoseconds: 2_000_000_000) }
            NativePlayer.shared.close()
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            Alerts.reset(); alert = nil; Cloud.shared.clear(); Profiles.shared.choose(nil)
            await PanelEpg.shared.clear()
            StreamEngine.reset()
            state.reset(); state.session = nil
            CacheClear.wipe()
            CacheClear.shared.restarted()
        }
    }

    /** "Cambiar distribuidor" o número cortado: se borra el número, su marca, la sesión y el token */
    private func wipe(_ msg: String?) {
        manualLogout = false
        Store.logout()
        tenant.clear()
        Lists.shared.reset()
        clearAll()
        CatalogCache.clear()
        distMsg = msg
        gate = .choose
    }

    /** guardián: vuelve a pedir tenant_config (al abrir y al volver a la app pasado recheck_after) */
    private func guardTenant() {
        guard let b = tenant.brand else { return }
        if b.expired() { wipe(Tenant.expiredMessage(b)); return }
        if checking { return }
        checking = true
        Task { @MainActor in
            var r = await Tenant.fetch(b.code)
            // el panel rechaza el número: se confirma con una segunda consulta antes de borrar el número y la sesión (una
            // sola respuesta equivocada del panel sacaba al cliente de la app)
            if case .denied(_) = r {
                try? await Task.sleep(nanoseconds: 3_000_000_000)
                r = await Tenant.fetch(b.code)
            }
            checking = false
            if Tenant.code != b.code { return }
            switch r {
            case .ok(let nb):
                if nb.expired() { wipe(Tenant.expiredMessage(nb)) } else { tenant.refresh(nb); if gate == .retry { gate = .open } }
            case .denied(let m): wipe(m)
            case .offline(let m), .problem(let m):
                if !tenant.offlineOk() { retryMsg = m; gate = .retry }
            }
        }
    }

    /**
     * Al volver a la app (como mucho cada 15 min): si el panel ya no tiene la línea de este equipo, o el
     * servidor IPTV ya no acepta el usuario (contraseña cambiada, vencida), se vuelve al inicio de sesión.
     * Sin conexión no se cierra nada.
     */
    private func resumed() {
        guard booted else { return }
        state.refresh += 1
        if state.session != nil && state.profileReady { Task { await Cloud.shared.load() }; if !Profiles.kids { Task { await MatchAlerts.shared.refresh() } } }
        if Tenant.active && (tenant.due() || tenant.brand?.expired() == true) { guardTenant() }
        recheck(after: 15 * 60)
    }

    /** consulta del panel con la app abierta (poll), si pasó el tiempo desde la última; iptv: también se prueba el
     *  usuario en el servidor IPTV (al volver a la app; la consulta de cada 10 min no le pide nada al servidor) */
    private func recheck(after gap: TimeInterval, iptv: Bool = true) {
        guard let s = state.session, Date().timeIntervalSince(lastPanelCheck) >= gap else { return }
        lastPanelCheck = Date()
        Task { @MainActor in
            let c = await Panel.checkMac(poll: true)
            guard state.session == s else { return }
            // el panel dejó de dar una línea que antes dio a este equipo, o lo bloqueó: vuelve al inicio de sesión (que
            // muestra el aviso). Si nunca la dio (usuario y contraseña escritos), «sin línea» no saca al cliente
            if (c.error == nil && c.value == nil && Panel.lineGone) || Panel.blocked != nil { clearAll(); return }
            guard iptv, let line = c.value else { return }
            // solo un rechazo claro del servidor IPTV (cuenta vencida, desactivada, datos malos) cierra la sesión
            if case .fail(_, let rejected) = await Xtream.login([(line.name, line.base)], user: line.user, pass: line.pass), rejected {
                if state.session == s { clearAll() }
            }
        }
    }
}

private struct CacheClearNotice: View {
    var body: some View {
        ZStack {
            Color.black.opacity(0.7).ignoresSafeArea()
            VStack(spacing: 14) {
                ProgressView().tint(Theme.accent)
                Text(tr("Tu proveedor actualizó la aplicación. Se borrará la caché y se reiniciará."))
                    .font(.system(size: 16, weight: .semibold)).foregroundColor(.white).multilineTextAlignment(.center)
            }
            .padding(24).frame(maxWidth: 420)
            .background(Color(hex: 0x1F1F1F)).clipShape(RoundedRectangle(cornerRadius: 12))
            .padding(24)
        }
    }
}

private struct Splash: View {
    var body: some View {
        VStack(spacing: 24) {
            LogoHeader(height: 90)
            ProgressView().tint(Theme.accent)
        }
    }
}
