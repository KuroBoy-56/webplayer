import SwiftUI

/**
 * Cuenta › Acerca de: los términos y condiciones de MPX Player (solo un reproductor: no da listas ni contenido, cada
 * distribuidor responde por lo que transmite y las denuncias van a ese servidor). El mismo texto en Roku, Android, la
 * computadora y las TV. La clave de cada texto es el español (L10nStrings.swift).
 */
struct AboutView: View {
    @Environment(\.dismiss) private var dismiss
    private let sections: [(String, String)] = [
        ("1. Qué es MPX Player", "MPX Player es únicamente una aplicación para reproducir contenido multimedia (un reproductor de IPTV). No incluye, aloja, vende, distribuye ni proporciona listas de reproducción, canales, películas, series, eventos deportivos ni contenido de ningún tipo. La aplicación se instala sin contenido."),
        ("2. El contenido es de terceros", "Todo lo que se reproduce en MPX Player proviene exclusivamente de servidores y servicios IPTV de terceros que el usuario contrata o configura por su cuenta, o que le asigna su distribuidor. MPX Player no tiene control sobre ese contenido, ni lo selecciona, produce, almacena, modifica, aprueba o verifica."),
        ("3. Distribuidores y proveedores", "Los distribuidores y proveedores de servicios IPTV son terceros independientes; no son socios, agentes ni representantes de MPX Player. Cada uno es el único responsable del contenido que transmite, de contar con las licencias y autorizaciones necesarias y de cumplir la ley y las normas de cada plataforma y tienda de aplicaciones."),
        ("4. Exención de responsabilidad", "MPX Player y sus desarrolladores no se hacen responsables del contenido transmitido por servidores de terceros, incluido el contenido sin licencia o que infrinja derechos de autor u otras normas, ni de su disponibilidad, calidad o legalidad. La aplicación se ofrece «tal cual», sin garantías de ningún tipo."),
        ("5. Uso responsable", "El usuario se compromete a usar MPX Player solo con contenido que tenga derecho a ver y a cumplir las leyes de su país. MPX Player no promueve ni respalda el acceso a contenido sin autorización."),
        ("6. Denuncias y derechos de autor", "Si considera que un contenido infringe sus derechos, la denuncia debe dirigirse directamente al proveedor o servidor que lo transmite, que es quien lo controla. MPX Player no aloja contenido y no puede retirar contenido de servidores de terceros."),
        ("7. Información de películas y series", "Los títulos, sinopsis, repartos e imágenes pueden provenir de servicios públicos como TMDB. Este producto usa la API de TMDB, pero no está respaldado ni certificado por TMDB. Las marcas mencionadas pertenecen a sus respectivos dueños."),
        ("8. Aceptación", "Al usar MPX Player, usted declara haber leído y aceptado estos términos. Si no está de acuerdo, no utilice la aplicación."),
    ]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(tr("Términos y condiciones de uso")).font(.system(size: 15, weight: .semibold)).foregroundColor(Theme.muted)
                    Text(tr("Lea con atención estos términos antes de usar MPX Player. Al instalar o usar la aplicación, usted los acepta.")).font(.system(size: 15)).foregroundColor(.white)
                    ForEach(sections.indices, id: \.self) { i in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(tr(sections[i].0)).font(.system(size: 16, weight: .bold)).foregroundColor(.white)
                            Text(tr(sections[i].1)).font(.system(size: 15)).foregroundColor(Theme.muted).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    Text("MPX Player " + (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""))
                        .font(.system(size: 12)).foregroundColor(Theme.muted).padding(.top, 8)
                }
                .padding(20)
                .frame(maxWidth: 760, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
            .background(Theme.bg.ignoresSafeArea())
            .navigationTitle(tr("Acerca de MPX Player"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button(tr("Cerrar")) { dismiss() } }
            }
        }
        .preferredColorScheme(.dark)
    }
}
