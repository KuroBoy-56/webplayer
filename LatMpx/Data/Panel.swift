import Foundation

/**
 * "Anillos de seguridad" del panel para activar el equipo:
 *  - login.php (POST action + data cifrada AES-256-GCM): check_mac, fetch_dns, submit_url, auto_demo, set_pin, tenant_config, features
 *  - auth.php (POST {"data": mope}): listas del equipo
 * El equipo se identifica con mac_address = Device.id.
 */
enum Panel {
    /** Línea IPTV que el panel tiene asignada a este equipo. */
    /** demo: el panel dice que la línea es una demo (se muestra "DEMO", sin progreso ni Mi lista) */
    struct Line: Equatable {
        let name, base, user, pass: String
        var demo = false
        /** demo: fin (segundos Unix) y duración (segundos) según el panel */
        var demoExpires = 0, demoDuration = 0
    }

    /** Resultado con mensaje de error en español para mostrar en pantalla. */
    struct Answer<T> {
        var value: T?
        var error: String?
        var code: Int = 0
    }

    static var noPanel: String { tr("No se pudo conectar con el panel. Revisa tu conexión a internet.") }

    private static func device() -> JObj { ["mac_address": Device.id] }

    /** diferencia entre la hora del panel y la del equipo (segundos), para el "ts" de cada pedido */
    private static var clockSkew = 0

    /** POST a login.php con el JSON cifrado. Con distribuidor lleva "tenant" + "app". */
    private static func login(_ action: String, _ payload: JObj, tag: Bool = true) async -> Answer<Resp> {
        var p = payload
        if tag { Tenant.tag(&p) }
        // en qué equipo está esta MAC (Clientes MAC › Dispositivo) y la pantalla falsa de esta app
        p["platform"] = Tenant.app
        // idioma de la app: el panel responde sus mensajes en ese idioma
        p["lang"] = L10n.current
        // check_mac y auto_demo traen la línea (usuario y contraseña): se piden cifradas
        let secret = action == "check_mac" || action == "auto_demo"
        if secret { p["enc"] = 1 }
        let encReply = secret || action == "set_pin" || action == "lists"
        // verificador antihack del panel: hora del pedido ("ts"); si el reloj del equipo está mal, el panel
        // responde 401 ts_expired con su hora y se reintenta una vez con el reloj corregido
        var r = Resp(code: 0, data: Data())
        for attempt in 0..<2 {
            p["ts"] = Int(Date().timeIntervalSince1970) + clockSkew
            let data: String
            do { data = try PanelCrypto.encrypt(Json.string(p)) } catch is PanelCrypto.MissingKey {
                return Answer(value: nil, error: PanelCrypto.missingKeyMessage)
            } catch { return Answer(value: nil, error: tr("No se pudo preparar la solicitud al panel")) }
            r = await Net.postForm(PanelUrl.api("login.php"), ["action": action, "data": data])
            if attempt == 0, r.code == 401, let j = r.json(), j.s("code").hasPrefix("ts_"), j.i("server_time") > 0 {
                clockSkew = j.i("server_time") - Int(Date().timeIntervalSince1970)
                continue
            }
            // el pedido llegó dos veces (se reenvió tras un tiempo agotado) y el panel lo toma por repetido
            if attempt == 0, r.code == 401, r.json()?.s("code") == "replay" { continue }
            break
        }
        if r.code == 0 { return Answer(value: nil, error: noPanel) }
        // respuesta cifrada (panel nuevo) -> JSON; los errores siempre llegan en JSON
        let body = r.text.trimmed
        if encReply && r.code == 200 && !body.isEmpty && !body.hasPrefix("{") {
            guard let dec = (try? PanelCrypto.decrypt(body)) ?? nil else {
                return Answer(value: nil, error: tr("La llave de la app no coincide con la del panel"))
            }
            return Answer(value: Resp(code: r.code, data: Data(dec.utf8)))
        }
        return Answer(value: r)
    }

    /** código de demo de un revendedor: 6 letras y números con al menos una letra (solo números = distribuidor) */
    static func isResellerCode(_ s: String) -> Bool {
        let t = s.trimmed
        return t.count == 6 && t.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber) } && t.contains { $0.isLetter }
    }

    private static func errorOf(_ r: Resp, _ fallback: String) -> String {
        let j = r.json()
        if let m = Tenant.onPanelError(j) { return m }
        var msg = j?.s("error") ?? ""
        if msg.isEmpty { msg = j?.s("message") ?? "" }
        switch msg {
        case "Server not configured": return tr("El panel no está configurado")
        case "Decryption failed": return tr("La llave de la app no coincide con la del panel")
        case "": return fallback
        default: return msg
        }
    }

    /**
     * Lista negra del panel (blacklist.php): el distribuidor (o el dueño con Omitir) bloqueó este equipo. login.php
     * responde 403 {"code": "device_blocked"} a check_mac, submit_url, auto_demo y set_pin: la app muestra el aviso,
     * cierra la sesión y no usa ninguna línea guardada (como Vega, Roku y Android). nil = no está bloqueado (según la
     * última respuesta del panel).
     */
    private(set) static var blocked: String?

    private static func noteBlocked(_ r: Resp) {
        if r.code == 403, let j = r.json(), j.s("code") == "device_blocked" {
            blocked = j.s("error").ifEmpty(tr("Este equipo está bloqueado. Contacta a tu proveedor."))
        } else if r.code == 200 {
            blocked = nil
        }
    }

    /** pantalla falsa que mandó el último check_mac (nil = ninguna) */
    private(set) static var fakeScreen: FakeScreen?

    /**
     * El panel dejó de dar una línea que antes dio a este equipo (el dueño la quitó o la demo venció): ahí se cierra la
     * sesión abierta. Si nunca la dio (se entró escribiendo usuario y contraseña y el panel los aceptó), «sin línea» no
     * saca al cliente: pasaba a los 10 minutos con los clientes que su distribuidor había quitado de la lista.
     */
    private(set) static var lineGone = false

    /** ¿El equipo ya tiene una línea activa en el panel? value nil + error nil = no la tiene. */
    /** poll: la app ya abierta vuelve a preguntar (cada 10 min o al volver a ella): el panel no lo cuenta como otra apertura */
    static func checkMac(poll: Bool = false) async -> Answer<Line> {
        var p = device()
        // última orden de borrado de caché que esta app ya aplicó (0 = ninguna)
        p["cc"] = Store.cacheClearSeen ?? 0
        if poll { p["poll"] = 1 }
        let a = await login("check_mac", p)
        guard let r = a.value else { return Answer(value: nil, error: a.error) }
        noteBlocked(r)
        if let b = blocked { fakeScreen = nil; return Answer(value: nil, error: b, code: r.code) }
        if Tenant.active && (400..<500).contains(r.code) { return Answer(value: nil, error: errorOf(r, tr("El panel rechazó la solicitud"))) }
        guard let j = r.json() else { return Answer(value: nil, error: errorOf(r, tr("Respuesta no válida del panel"))) }
        fakeScreen = FakeScreen.parse(j)
        // orden de borrado de caché del panel (con línea o sin ella); un panel viejo no la manda
        if j["cache_clear"] != nil {
            CacheClear.received(j.i("cache_clear"), at: j.i("cache_clear_at"), now: Int(Date().timeIntervalSince1970) + clockSkew)
        }
        if !j.b("exists") {
            lineGone = Store.lineSeen
            if lineGone { Store.lineSeen = false }
            return Answer(value: nil, error: nil)
        }
        // PIN parental del panel: es el que usa la app
        let pin = j.s("pin")
        if pin.count == 4 && pin.isDigits { Store.parentalPin = pin }
        var line = lineFromUrl(tr("Servidor"), j.s("url"), j.s("username"), j.s("password"))
        line?.demo = j.b("demo")
        line?.demoExpires = j.i("demo_expires")
        line?.demoDuration = j.i("demo_duration")
        lineGone = false
        if line != nil && !Store.lineSeen { Store.lineSeen = true }
        return Answer(value: line)
    }

    /** Lista de DNS del panel (respuesta cifrada). */
    static func fetchDns() async -> Answer<[String]> {
        let a = await login("fetch_dns", [:])
        guard let r = a.value else { return Answer(value: nil, error: a.error) }
        if !r.ok { return Answer(value: nil, error: errorOf(r, tr("El panel no devolvió los servidores"))) }
        let dec: String?
        do { dec = try PanelCrypto.decrypt(r.text) } catch { return Answer(value: nil, error: PanelCrypto.missingKeyMessage) }
        guard let plain = dec else { return Answer(value: nil, error: tr("La llave de la app no coincide con la del panel")) }
        guard let arr = Json.parse(Data(plain.utf8)) as? [Any] else { return Answer(value: nil, error: tr("Lista de servidores no válida")) }
        return Answer(value: arr.compactMap { ($0 as? String)?.trimmed }.filter { !$0.isEmpty })
    }

    /** Activa el equipo con usuario, contraseña y el DNS elegido. replace: el cliente escribió usuario y contraseña; el
     *  panel deja el equipo solo con esta línea (quita la anterior). multi: con multilistas encendidas el equipo conserva las
     *  listas de otros servidores (apagadas no cambia nada). list: desde la pantalla de listas; edit: la lista que se cambia;
     *  moved: la misma línea en otro servidor; validatedExp: la app ya entró con ella en su servidor (y cuándo vence). */
    static func submitUrl(user: String, pass: String, dns: String, replace: Bool = false, list: Bool = false, edit: Int = 0, moved: Bool = false,
                          validatedExp: Int? = nil) async -> Answer<Bool> {
        var p = device()
        p["username"] = user; p["password"] = pass; p["url"] = dns; p["multi"] = 1
        if list { p["list"] = 1 }
        if edit > 0 { p["edit"] = edit }
        if moved { p["moved"] = 1 }
        if let e = validatedExp { p["validated"] = 1; p["exp_date"] = e }
        if replace { p["replace"] = 1 }
        let a = await login("submit_url", p)
        guard let r = a.value else { return Answer(value: nil, error: a.error) }
        noteBlocked(r)
        if r.ok && r.json()?.s("status") == "ok" { return Answer(value: true) }
        return Answer(value: nil, error: errorOf(r, tr("No se pudo activar el equipo")))
    }

    /** acción «lists»: las listas de este equipo (Data/Lists.swift). use: la que se carga ahora; del: eliminarla */
    static func lists(use: Int, del: Int) async -> Answer<JObj> {
        var p = device()
        if use > 0 { p["use"] = use }
        if del > 0 { p["del"] = del }
        let a = await login("lists", p)
        guard let r = a.value else { return Answer(value: nil, error: a.error) }
        noteBlocked(r)
        if r.ok, let j = r.json(), j.s("status") == "ok" { return Answer(value: j) }
        return Answer(value: nil, error: errorOf(r, noPanel), code: r.code)
    }

    /** Demo automática. Con el código de un revendedor la demo queda a su nombre en el panel. */
    /** Línea de la demo automática: usuario, contraseña y el servidor de la demo (url, puede venir vacío en paneles viejos). */
    struct Demo { let user: String; let pass: String; let url: String; var expires = 0; var duration = 0 }

    static func autoDemo(reseller: String) async -> Answer<Demo> {
        var p = device()
        if isResellerCode(reseller) { p["reseller"] = reseller.trimmed.uppercased() }
        let a = await login("auto_demo", p)
        guard let r = a.value else { return Answer(value: nil, error: a.error) }
        noteBlocked(r)
        let j = r.json()
        if r.ok, let j = j, j.s("status") == "ok", !j.s("username").isEmpty {
            // la demo recién creada es una línea que el panel le dio a este equipo
            Store.lineSeen = true
            return Answer(value: Demo(user: j.s("username"), pass: j.s("password"), url: j.s("url"), expires: j.i("demo_expires"), duration: j.i("demo_duration")), code: r.code)
        }
        let fallback: String
        switch r.code {
        case 403: fallback = tr("Demo ya utilizado en este dispositivo o dispositivo ya registrado.")
        case 404: fallback = tr("Código de revendedor no válido o sin demo disponible.")
        case 429: fallback = tr("Demasiadas demos desde esta conexión. Inténtalo mañana.")
        case 503: fallback = tr("La demo no está disponible en este momento. Inténtalo más tarde.")
        default: fallback = tr("No se pudo crear la demo")
        }
        return Answer(value: nil, error: errorOf(r, fallback), code: r.code)
    }

    /** Cambia el PIN parental en el panel (pide el actual). Si el panel no lo acepta, el PIN no cambia. */
    static func setPin(old: String, new: String) async -> Answer<Bool> {
        var p = device()
        p["old_pin"] = old; p["pin"] = new
        let a = await login("set_pin", p)
        guard let r = a.value else { return Answer(value: nil, error: a.error) }
        noteBlocked(r)
        if r.ok && r.json()?.b("ok") == true {
            Store.parentalPin = new
            return Answer(value: true)
        }
        return Answer(value: nil, error: errorOf(r, tr("El panel no guardó el PIN (%d)", r.code)), code: r.code)
    }

    /**
     * features: ¿hay una demo activa en «Configurar Demo» de este distribuidor (o del dueño con Omitir)?
     * Responde JSON sin cifrar. nil = sin respuesta o panel viejo ("Invalid action").
     */
    static func demoConfigured() async -> Bool? {
        guard let r = await login("features", [:]).value, r.ok, let j = r.json(), j.s("status") == "ok", let f = j.o("features") else { return nil }
        // tema de prueba (Pantalla Falsa del panel): solo con Omitir
        reviewOffered = f.b("review") && !Tenant.active
        // multilistas: cuántas puede tener este equipo (sin «lists» = apagadas)
        let most = max(0, f.i("lists"))
        await MainActor.run { Lists.shared.max = most; Lists.shared.asked = true }
        return f.b("demo")
    }

    /** el panel ofrece el tema de prueba (lo dice features; con Omitir) */
    static var reviewOffered = false

    /** Tema de prueba: videos de Películas y Series (carpeta player del panel). */
    struct ReviewVideo: Hashable { let name: String; let url: String }
    struct Review: Equatable { let movies: [ReviewVideo]; let series: [ReviewVideo] }

    /**
     * review_login: Auto-Demo (demo) o una cuenta del tema de prueba. No registra nada en el panel ni vence.
     * code 401 = no es una cuenta del tema (sigue el inicio de sesión de siempre); 403 = el tema no está.
     */
    static func reviewLogin(user: String, pass: String, demo: Bool) async -> Answer<Review> {
        let p: JObj = demo ? ["demo": 1] : ["username": user, "password": pass]
        let a = await login("review_login", p)
        guard let r = a.value else { return Answer(value: nil, error: a.error) }
        guard r.ok, let j = r.json(), j.s("status") == "ok" else { return Answer(value: nil, error: errorOf(r, tr("No se pudo conectar con el panel")), code: r.code) }
        func list(_ k: String) -> [ReviewVideo] {
            (j.a(k) ?? []).compactMap { $0 as? JObj }.map { ReviewVideo(name: $0.s("name"), url: $0.s("url")) }.filter { !$0.url.isEmpty }
        }
        return Answer(value: Review(movies: list("movies"), series: list("series")))
    }

    struct TenantAnswer { var value: JObj?; var error: String?; var errorCode: String = "" }

    /** tenant_config con {code, app, device} cifrado; la respuesta viene cifrada. */
    static func tenantConfig(_ code: String) async -> TenantAnswer {
        if !PanelCrypto.hasKey { return TenantAnswer(value: nil, error: tr("Esta versión de la app no tiene la llave del panel"), errorCode: "no_key") }
        let a = await login("tenant_config", ["code": code, "app": Tenant.app, "device": Device.id], tag: false)
        guard let r = a.value else { return TenantAnswer(value: nil, error: (a.error == noPanel ? noPanel + " (sin respuesta)" : a.error), errorCode: "offline") }
        if r.code >= 500 { return TenantAnswer(value: nil, error: noPanel + " (HTTP \(r.code))", errorCode: "offline") }
        if !r.ok {
            let j = r.json()
            let c = j?.s("code") ?? ""
            let m = j?.s("error") ?? ""
            let msg: String
            switch m {
            case "Decryption failed": msg = tr("La llave de la app no coincide con la del panel")
            case "Server not configured": msg = tr("El panel no está configurado")
            case "": msg = tr("El panel rechazó el número (%d)", r.code)
            default: msg = m
            }
            return TenantAnswer(value: nil, error: msg, errorCode: c.isEmpty ? "http_\(r.code)" : c)
        }
        let dec: String?
        do { dec = try PanelCrypto.decrypt(r.text) } catch { return TenantAnswer(value: nil, error: tr("Esta versión de la app no tiene la llave del panel"), errorCode: "no_key") }
        guard let plain = dec else { return TenantAnswer(value: nil, error: tr("La llave de la app no coincide con la del panel"), errorCode: "bad_key") }
        guard let j = Json.obj(plain), j.s("status") == "ok" else { return TenantAnswer(value: nil, error: tr("Respuesta no válida del panel"), errorCode: "bad_response") }
        return TenantAnswer(value: j)
    }

    /** auth.php: listas asignadas al equipo (respuesta cifrada con mope). */
    static func playlists() async -> Answer<[Line]> {
        // auth.php solo conoce las listas del dueño: con distribuidor se usa check_mac
        if Tenant.active { return Answer(value: []) }
        let body: JObj = ["data": PanelCrypto.mopeEncrypt(Json.string(device()))]
        let r = await Net.postJson(PanelUrl.api("auth.php"), body)
        if r.code == 0 { return Answer(value: nil, error: noPanel) }
        guard let outer = r.json() else { return Answer(value: nil, error: tr("Respuesta no válida del panel")) }
        if !r.ok { return Answer(value: nil, error: errorOf(r, tr("El panel rechazó la solicitud"))) }
        var resp: JObj?
        let d = outer.s("data")
        if !d.isEmpty, let plain = PanelCrypto.mopeDecrypt(d) { resp = Json.obj(plain) }
        guard let res = resp ?? outer.o("plain") else { return Answer(value: nil, error: tr("Respuesta no válida del panel")) }
        let k = res.s("tmdbKey")
        if !k.isEmpty && k != "missing_tmdb_key" { Store.tmdbKey = k }
        let pc = res.s("parent_control")
        if pc.count == 4 && pc.isDigits { Store.parentalPin = pc }
        var seen = Set<String>()
        let lines = res.objs("urls").compactMap { o -> Line? in
            lineFromUrl(o.s("name").ifEmpty(tr("Servidor")), o.s("url"), "", "")
        }.filter { seen.insert("\($0.base)|\($0.user)").inserted }
        return Answer(value: lines)
    }

    /** ".../get.php?username=u&password=p&type=m3u_plus" -> base + usuario + contraseña */
    static func lineFromUrl(_ name: String, _ url: String, _ user: String, _ pass: String) -> Line? {
        let u = url.trimmed
        if u.isEmpty { return nil }
        let q = URLComponents(string: u)?.queryItems ?? []
        let usr = user.isEmpty ? (q.first { $0.name == "username" }?.value ?? "") : user
        let pwd = pass.isEmpty ? (q.first { $0.name == "password" }?.value ?? "") : pass
        var base: String
        if let r = u.range(of: "/get.php") { base = String(u[..<r.lowerBound]) }
        else { base = String(u.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first ?? "") }
        while base.hasSuffix("/") { base.removeLast() }
        if usr.isEmpty || pwd.isEmpty || base.isEmpty { return nil }
        return Line(name: name, base: base, user: usr, pass: pwd)
    }
}
