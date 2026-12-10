import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/** Respuesta HTTP simple: código (0 si no hubo conexión) y cuerpo. */
struct Resp {
    let code: Int
    let data: Data
    var ok: Bool { (200..<300).contains(code) }
    var text: String { String(decoding: data, as: UTF8.self) }
    func json() -> JObj? {
        let t = text.trimmed
        guard t.hasPrefix("{") else { return nil }
        return Json.obj(t)
    }
    func array() -> [Any]? {
        guard text.trimmed.hasPrefix("[") else { return nil }
        return Json.parse(data) as? [Any]
    }
}

enum Net {
    static let ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"

    static let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 40
        c.timeoutIntervalForResource = 180
        c.httpAdditionalHeaders = ["User-Agent": ua]
        c.httpMaximumConnectionsPerHost = 6
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        c.urlCache = nil
        return URLSession(configuration: c)
    }()

    static func exec(_ request: URLRequest) async -> Resp {
        let req = request
        if !PanelUrl.apiBase.isEmpty, let s = req.url?.absoluteString, s.hasPrefix(PanelUrl.apiBase) {
            return await execPanel(req, String(s.dropFirst(PanelUrl.apiBase.count)))
        }
        let r = await send(req)
        // sin respuesta: se prueba la IP que da el DNS elegido (con «Automático», Cloudflare y luego Google) con el
        // nombre en Host; con respuesta se usa tal cual, para no romper servidores que van por nombre
        guard r.code == 0, let u = req.url, let (nu, host) = await SecureDns.rewrite(u, fallback: true) else { return r }
        var alt = req
        alt.url = nu
        alt.setValue(host, forHTTPHeaderField: "Host")
        let r2 = await send(alt)
        return r2.code != 0 ? r2 : r
    }

    /**
     * Puerta del panel: el dominio propio o la de Cloudflare (mpxplayer.work). La que contestó se guarda en el equipo,
     * así el próximo arranque va directo; con la de Cloudflare guardada se vuelve a probar el dominio cada 6 h. Con un
     * DNS elegido (no «Automático») el panel va primero por Cloudflare: el DNS no arregla un hosting bloqueado.
     */
    enum Door {
        static let recheck: Double = 6 * 3600
        private static let d = UserDefaults.standard

        /** true = la puerta de Cloudflare primero */
        static func pick(storedPub: Bool, at: Double, now: Double, provider: Bool) -> Bool {
            provider || (storedPub && now - at < recheck)
        }

        static var pub: Bool {
            pick(storedPub: d.bool(forKey: "panel_door_pub"), at: d.double(forKey: "panel_door_at"),
                 now: Date().timeIntervalSince1970, provider: Store.dns != "auto")
        }

        /** se guarda solo al cambiar (la hora cuenta desde el cambio, para volver a probar el dominio a las 6 h) */
        static func set(_ pub: Bool) {
            if d.bool(forKey: "panel_door_pub") == pub && (!pub || Date().timeIntervalSince1970 - d.double(forKey: "panel_door_at") < recheck) { return }
            d.set(pub, forKey: "panel_door_pub")
            d.set(Date().timeIntervalSince1970, forKey: "panel_door_at")
        }
    }

    /** base de la puerta de ahora, para lo del panel que no pasa por exec (imágenes, video del motor) */
    static var panelBase: String { PanelUrl.apiBase.isEmpty || !Door.pub ? PanelUrl.apiBase : PanelUrl.pubBase }

    /** Panel: la puerta elegida con ~8 s y, si no es el panel quien contesta, la otra enseguida. */
    private static func execPanel(_ request: URLRequest, _ rest: String) async -> Resp {
        let first = Door.pub
        var firstAnswer: Resp?
        for pub in [first, !first] {
            var req = request
            req.url = URL(string: (pub ? PanelUrl.pubBase : PanelUrl.apiBase) + rest)
            // el panel traduce sus mensajes al idioma de la app (los códigos de error no cambian)
            req.setValue(L10n.current, forHTTPHeaderField: "Accept-Language")
            req.timeoutInterval = min(req.timeoutInterval, pub == first ? 8 : 20)
            let r = await send(req)
            // también si falló: los pedidos que empiecen ahora van directo a la otra puerta, sin esperar
            Door.set(fromPanel(r) ? pub : !pub)
            if fromPanel(r) { return r }
            if firstAnswer == nil && r.code > 0 { firstAnswer = r }
        }
        return firstAnswer ?? Resp(code: 0, data: Data())
    }

    /** respuesta del propio panel, no una página del hosting o de un firewall */
    private static func fromPanel(_ r: Resp) -> Bool {
        if r.code <= 0 { return false }
        if r.text.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix("<") { return false }
        if r.ok { return true }
        return r.json() != nil || r.array() != nil
    }

    private static func send(_ req: URLRequest) async -> Resp {
        do {
            let (data, r) = try await session.data(for: req)
            return Resp(code: (r as? HTTPURLResponse)?.statusCode ?? 0, data: data)
        } catch {
            return Resp(code: 0, data: Data())
        }
    }

    static func get(_ url: String, timeout: TimeInterval = 40) async -> Resp {
        guard let u = URL(string: url) else { return Resp(code: 0, data: Data()) }
        var r = URLRequest(url: u)
        r.timeoutInterval = timeout
        return await exec(r)
    }

    static func postForm(_ url: String, _ fields: [String: String]) async -> Resp {
        guard let u = URL(string: url) else { return Resp(code: 0, data: Data()) }
        var r = URLRequest(url: u)
        r.httpMethod = "POST"
        r.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        r.httpBody = Data(fields.map { "\(urlEnc($0.key))=\(urlEnc($0.value))" }.joined(separator: "&").utf8)
        return await exec(r)
    }

    static func postJson(_ url: String, _ body: JObj) async -> Resp {
        guard let u = URL(string: url) else { return Resp(code: 0, data: Data()) }
        var r = URLRequest(url: u)
        r.httpMethod = "POST"
        r.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        r.httpBody = Data(Json.string(body).utf8)
        return await exec(r)
    }

    static func obj(_ url: String) async -> JObj? {
        let r = await get(url)
        return r.ok ? r.json() : nil
    }

    static func arr(_ url: String) async -> [Any]? {
        let r = await get(url, timeout: 90)
        return r.ok ? r.array() : nil
    }
}
