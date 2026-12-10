import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/**
 * DNS elegido por el usuario (botón "DNS", igual que Android). iOS no deja a una app cambiar el DNS del
 * sistema sin un permiso especial de Apple, así que la app resuelve ella misma los nombres de los
 * servidores IPTV con DNS sobre HTTPS (RFC 8484, el servidor DoH por IP para que sirva aunque la red bloquee
 * su nombre) y se conecta a la IP con el nombre original en el encabezado Host. Solo para direcciones http que
 * no contestan con el DNS del equipo (las https —panel, TMDB— siguen con el DNS del equipo; el panel bloqueado
 * pasa por la puerta de Cloudflare, ver Net.Door). Con «Automático» se prueba Cloudflare y luego Google y se
 * recuerda el que contestó. VLC no manda Host: al video solo le sirve la IP en servidores que no van por nombre.
 */
enum SecureDns {
    struct Option: Hashable, Identifiable {
        let key, label, note: String
        /** servidores DoH en orden: por IP primero, por nombre de respaldo */
        let endpoints: [String]
        var id: String { key }
    }

    static let options: [Option] = [
        Option(key: "auto", label: "Automático", note: "El DNS de tu red (recomendado)", endpoints: []),
        Option(key: "cloudflare", label: "Cloudflare", note: "Rápido y privado", endpoints: ["https://1.1.1.1/dns-query", "https://cloudflare-dns.com/dns-query"]),
        Option(key: "google", label: "Google", note: "Estable en todo el mundo", endpoints: ["https://8.8.8.8/dns-query", "https://dns.google/dns-query"]),
        Option(key: "quad9", label: "Quad9", note: "Bloquea sitios peligrosos", endpoints: ["https://9.9.9.9/dns-query", "https://dns.quad9.net/dns-query"]),
        Option(key: "adguard", label: "AdGuard", note: "Sin rastreo ni anuncios", endpoints: ["https://94.140.14.14/dns-query", "https://dns.adguard-dns.com/dns-query"]),
        // NextDNS no tiene una IP fija para DoH: por nombre
        Option(key: "nextdns", label: "NextDNS", note: "Anti-bloqueo geográfico", endpoints: ["https://dns.nextdns.io/dns-query"]),
        Option(key: "opendns", label: "OpenDNS", note: "Filtro de Cisco", endpoints: ["https://208.67.222.222/dns-query", "https://doh.opendns.com/dns-query"]),
    ]

    static var current: Option { options.first { $0.key == Store.dns } ?? options[0] }
    /** hay un DNS elegido (no «Automático») */
    static var chosen: Bool { !current.endpoints.isEmpty }

    /** DNS a probar: el elegido; con «Automático» y fallback, Cloudflare y Google (primero el que contestó antes) */
    static func order(_ key: String, fallback: Bool, last: String) -> [String] {
        if key != "auto" { return [key] }
        if !fallback { return [] }
        return last == "google" ? ["google", "cloudflare"] : ["cloudflare", "google"]
    }

    private static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 6
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }()
    private static let lock = NSLock()
    private static var cache: [String: (String, Double)] = [:]

    static func select(_ key: String) {
        Store.dns = key
        lock.locked { cache.removeAll() }
    }

    static func isIp(_ host: String) -> Bool {
        let p = host.split(separator: ".")
        return (p.count == 4 && p.allSatisfy { UInt8($0) != nil }) || host.contains(":")
    }

    /** IPv4 del nombre con el DNS elegido (o, con fallback, el de «Automático»); nil si no aplica o no responde */
    static func resolve(_ host: String, fallback: Bool = false) async -> String? {
        if host.isEmpty || isIp(host) { return nil }
        let q = query(host).base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        for key in order(Store.dns, fallback: fallback, last: Store.dnsAuto) {
            guard let opt = options.first(where: { $0.key == key }) else { continue }
            let k = opt.key + "|" + host.lowercased()
            let now = Date().timeIntervalSince1970
            if let c = lock.locked({ cache[k] }), c.1 > now { return c.0 }
            for ep in opt.endpoints {
                guard let u = URL(string: ep + "?dns=" + q) else { continue }
                var r = URLRequest(url: u)
                r.setValue("application/dns-message", forHTTPHeaderField: "Accept")
                guard let (d, resp) = try? await session.data(for: r), (resp as? HTTPURLResponse)?.statusCode == 200,
                      let ip = firstA(d) else { continue }
                lock.locked { cache[k] = (ip, now + 600) }
                if Store.dns == "auto" { Store.dnsAuto = key }
                return ip
            }
        }
        return nil
    }

    /** misma dirección con la IP del DNS elegido (y el nombre para el encabezado Host), o nil si no aplica */
    static func rewrite(_ url: URL, fallback: Bool = false) async -> (URL, String)? {
        guard url.scheme?.lowercased() == "http", let host = url.host, let ip = await resolve(host, fallback: fallback),
              var c = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        c.host = ip
        guard let nu = c.url else { return nil }
        return (nu, url.port.map { "\(host):\($0)" } ?? host)
    }

    /**
     * Direcciones para el reproductor: primero las de siempre y después las mismas por la IP del DNS
     * elegido (VLC no puede mandar el nombre en Host, así que la IP solo sirve de respaldo).
     */
    static func playable(_ urls: [String]) async -> [String] {
        var out = urls
        for s in urls {
            if let u = URL(string: s), let (nu, _) = await rewrite(u) { out.append(nu.absoluteString) }
        }
        var seen = Set<String>()
        return out.filter { seen.insert($0).inserted }
    }

    #if DEBUG
    /** autocomprobación (Debug, al abrir): DoH por IP, orden de «Automático» y orden de las puertas del panel */
    static func selfCheck() {
        for o in options where o.key != "auto" && o.key != "nextdns" {
            assert(o.endpoints.count == 2 && isIp(URL(string: o.endpoints[0])?.host ?? ""), o.key)
        }
        assert(order("quad9", fallback: true, last: "") == ["quad9"])
        assert(order("auto", fallback: false, last: "") == [])
        assert(order("auto", fallback: true, last: "") == ["cloudflare", "google"])
        assert(order("auto", fallback: true, last: "google") == ["google", "cloudflare"])
        assert(!Net.Door.pick(storedPub: false, at: 0, now: 100, provider: false))
        assert(Net.Door.pick(storedPub: false, at: 0, now: 100, provider: true))
        assert(Net.Door.pick(storedPub: true, at: 1000, now: 1000 + 5 * 3600, provider: false))
        assert(!Net.Door.pick(storedPub: true, at: 1000, now: 1000 + 7 * 3600, provider: false))
        assert(firstA(Data([0, 0, 0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0x61, 0, 0, 1, 0, 1,
                            0xC0, 0x0C, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 1, 2, 3, 4])) == "1.2.3.4")
    }
    #endif

    /* ---------- mensaje DNS (pregunta A) ---------- */
    static func query(_ host: String) -> Data {
        var d = Data([0x00, 0x00, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])
        for label in host.split(separator: ".") {
            let b = Array(label.utf8.prefix(63))
            d.append(UInt8(b.count)); d.append(contentsOf: b)
        }
        d.append(contentsOf: [0x00, 0x00, 0x01, 0x00, 0x01])
        return d
    }

    /** primera respuesta A de un mensaje DNS */
    static func firstA(_ d: Data) -> String? {
        let b = [UInt8](d)
        guard b.count >= 12 else { return nil }
        let qd = Int(b[4]) << 8 | Int(b[5]), an = Int(b[6]) << 8 | Int(b[7])
        var i = 12
        func skipName() -> Bool {
            while i < b.count {
                let l = Int(b[i])
                if l == 0 { i += 1; return true }
                if l & 0xC0 == 0xC0 { i += 2; return true }
                i += l + 1
            }
            return false
        }
        for _ in 0..<qd { guard skipName() else { return nil }; i += 4 }
        for _ in 0..<an {
            guard skipName(), i + 10 <= b.count else { return nil }
            let type = Int(b[i]) << 8 | Int(b[i + 1])
            let len = Int(b[i + 8]) << 8 | Int(b[i + 9])
            i += 10
            guard i + len <= b.count else { return nil }
            if type == 1 && len == 4 { return "\(b[i]).\(b[i + 1]).\(b[i + 2]).\(b[i + 3])" }
            i += len
        }
        return nil
    }
}
