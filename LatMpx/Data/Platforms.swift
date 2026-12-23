import Foundation

/** Plataformas y géneros detectados por el nombre de la categoría, igual que la web y Android. */
struct Platform: Hashable, Identifiable {
    let key: String
    let label: String
    let image: String   // nombre en Assets ("" = sin imagen)
    let color: UInt32
    let kw: [String]
    var id: String { key }
}

enum Platforms {
    static let list: [Platform] = [
        Platform(key: "netflix", label: "Netflix", image: "plat_netflix", color: 0xE50914, kw: ["netflix"]),
        Platform(key: "disney", label: "Disney+", image: "plat_disney", color: 0x113CCF, kw: ["disney", "pixar", "star+", "star plus"]),
        Platform(key: "max", label: "HBO Max", image: "plat_max", color: 0x5822B4, kw: ["hbo", "\\bmax\\b"]),
        Platform(key: "prime", label: "Prime Video", image: "plat_prime", color: 0x00A8E1, kw: ["amazon", "prime"]),
        Platform(key: "marvel", label: "Marvel", image: "plat_marvel", color: 0xEC1D24, kw: ["marvel", "\\bmcu\\b"]),
        Platform(key: "apple", label: "Apple TV+", image: "plat_apple", color: 0x555555, kw: ["apple"]),
        Platform(key: "paramount", label: "Paramount+", image: "plat_paramount", color: 0x0064FF, kw: ["paramount"]),
        Platform(key: "dc", label: "DC", image: "plat_dc", color: 0x0476F2, kw: ["\\bdc\\b", "dc comics"]),
        Platform(key: "xmas", label: "Navidad", image: "plat_xmas", color: 0x1F7A3A, kw: ["navidad", "navide", "christmas", "xmas"]),
        Platform(key: "halloween", label: "Halloween", image: "plat_halloween", color: 0xFF6A00, kw: ["halloween", "terror", "horror"]),
    ]

    static let genres: [(String, [String])] = [
        ("Acción", ["accion", "action", "artes marciales"]),
        ("Suspenso", ["suspenso", "suspense", "thriller", "misterio", "mystery", "intriga"]),
        ("Aventura", ["aventura", "adventure"]),
        ("Anime", ["anime", "crunchyroll", "otaku"]),
        ("Drama", ["drama"]),
        ("Comedia", ["comedia", "comedy", "humor"]),
        ("Terror", ["terror", "horror", "miedo"]),
        ("Ciencia ficción", ["ciencia ficcion", "sci-fi", "scifi", "science fiction"]),
        ("Fantasía", ["fantasia", "fantasy"]),
        ("Romance", ["romance", "romantic", "romantica", "amor"]),
        ("Crimen", ["crimen", "crime", "policia", "mafia"]),
        ("Animación", ["animacion", "animation", "animada", "infantil", "kids", "cartoon"]),
        ("Documental", ["documental", "documentary", "docu"]),
        ("4K", ["4k", "uhd", "2160"]),
    ]

    static func matches(_ name: String, _ kw: [String]) -> Bool {
        let n = name.folded
        return kw.contains { k in k.contains("\\b") ? Rx.has(n, k) : n.contains(k) }
    }

    static func categoriesFor(_ cats: [Category], _ kw: [String]) -> Set<String> {
        Set(cats.filter { matches($0.name, kw) }.map { $0.id })
    }

    /** igual que wp_norm_title del web player: el mismo título en otra carpeta cuenta como el mismo */
    static func normTitle(_ s: String) -> String {
        if let c = cacheLock.locked({ normCache[s] }) { return c }
        let n = Rx.replace(Rx.replace(s.folded, noise, " "), "[^a-z0-9]+", "")
        cacheLock.locked {
            if normCache.count > 200_000 { normCache.removeAll() }
            normCache[s] = n
        }
        return n
    }
    private static let noise = "\\[[^\\]]*\\]|\\([^)]*\\)|\\b(19|20)\\d{2}\\b|\\b(4k|uhd|fhd|hd|sd|lat|latino|cast|castellano|sub|subt|subtitulado|dual|multi|es|en|vose|1080p|720p)\\b"
    // Explorar filtra en segundo plano: las dos cachés se tocan con el candado puesto
    private static let cacheLock = NSLock()
    private static var normCache: [String: String] = [:]
    private static var titleSets: [String: Set<String>] = [:]

    /**
     * El título es del género si: carpeta del género, `genre` del servidor, mismo nombre en una carpeta del género o
     * «anime» en el nombre (regla de core.php, igual que Android) o TMDB le da ese género (Genres, api/genres.php). `items` = todo el catálogo del tipo; el conjunto de
     * nombres de las carpetas se arma una vez por (tipo, género) y se guarda.
     */
    static func genreFilter(_ items: [Item], _ genreCats: Set<String>, _ kw: [String], label: String) -> (Item) -> Bool {
        var titles = Set<String>()
        if !genreCats.isEmpty {
            let ck = "\(items.first?.kind.rawValue ?? "")|\(label)|\(items.count)|\(genreCats.count)"
            if let t = cacheLock.locked({ titleSets[ck] }) { titles = t }
            else {
                for it in items where genreCats.contains(it.categoryId) { titles.insert("\(it.kind.rawValue):\(normTitle(it.name))") }
                let done = titles
                cacheLock.locked {
                    if titleSets.count > 60 { titleSets.removeAll() }
                    titleSets[ck] = done
                }
            }
        }
        let anime = kw.contains("anime")
        let tmdb = Genres.keys[label]
        var byGenre = [String: Bool]() // pocos valores distintos: se evalúa cada uno una vez
        return { it in
            if genreCats.contains(it.categoryId) { return true }
            if let g = it.genre, !g.isEmpty {
                if let b = byGenre[g] { if b { return true } }
                else { let b = matches(g, kw); byGenre[g] = b; if b { return true } }
            }
            if anime && it.name.folded.contains("anime") { return true }
            if let k = tmdb, Genres.has(it, k) { return true }
            return !titles.isEmpty && titles.contains("\(it.kind.rawValue):\(normTitle(it.name))")
        }
    }

    /** ¿hay carpeta del género, algún título con ese `genre` o uno al que TMDB le dio el género (`tmdb`)? (chips de género) */
    static func genreAvailable(_ cats: [Category], _ genres: Set<String>, _ kw: [String], label: String = "", tmdb: Set<String> = []) -> Bool {
        !categoriesFor(cats, kw).isEmpty || genres.contains { matches($0, kw) } || Genres.keys[label].map { tmdb.contains($0) } == true
    }
}
