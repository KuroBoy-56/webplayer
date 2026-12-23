import Foundation
import Combine

/**
 * Multilistas del panel (includes/multilists.php): varias listas (líneas IPTV) en el mismo equipo. El panel decide quién
 * las tiene y cuántas (login.php «features» → lists) y qué pasa al agregar una: los datos de un servidor que el equipo ya
 * tiene reescriben su lista; los de otro servidor crean una nueva, hasta el máximo.
 */
final class Lists: ObservableObject {
    static let shared = Lists()
    /** cuántas listas puede tener este equipo; 0 = apagadas para esta app o sin permiso del distribuidor (no se ve el botón) */
    @Published var max = 0
    /** «features» ya contestó en esta sesión de la app */
    var asked = false

    /** otro distribuidor: otro permiso */
    func reset() { max = 0; asked = false }

    struct Entry: Identifiable, Equatable {
        let id: Int
        let name, base, user, pass: String
        let expires: Int
    }
    struct Reply { let max: Int; let lists: [Entry] }

    /** las listas de este equipo. use: la que se carga ahora (la que entra sola la próxima vez); del: eliminarla */
    static func ask(use: Int = 0, del: Int = 0) async -> Panel.Answer<Reply> {
        let a = await Panel.lists(use: use, del: del)
        guard let j = a.value else { return Panel.Answer(value: nil, error: a.error, code: a.code) }
        let lists = j.objs("lists").map { o in
            Entry(id: o.i("id"), name: o.s("name").ifEmpty(tr("Servidor")), base: Xtream.normalize(o.s("url")), user: o.s("username"), pass: o.s("password"), expires: o.i("expires"))
        }.filter { $0.id > 0 && !$0.user.isEmpty }
        return Panel.Answer(value: Reply(max: j.i("max"), lists: lists))
    }

    /** el mismo servidor (puede venir por http o https, con o sin el puerto de siempre) */
    static func sameServer(_ a: String, _ b: String) -> Bool { Xtream.serverKey(Xtream.normalize(a)) == Xtream.serverKey(Xtream.normalize(b)) }

    static func isCurrent(_ l: Entry, _ s: Session?) -> Bool {
        guard let s = s else { return false }
        return l.user == s.user && l.pass == s.pass && sameServer(l.base, s.base)
    }
}
