// Cuenta › Acerca de: los términos y condiciones de MPX Player (solo un reproductor: no da listas ni contenido, cada
// distribuidor responde por lo que transmite y las denuncias van a ese servidor). El mismo texto en Roku, Android, la
// computadora, webOS, Tizen, Media Station X y Vega. Cada apartado toma el foco del control y la lista baja sola; Atrás cierra.
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from './ui';
import { Key, t } from '../lib/i18n';
import { C, px, themed } from '../theme';
import { APP_VERSION } from '../version';

export const ABOUT_SECTIONS: [Key, Key][] = [
  ['1. Qué es MPX Player', 'MPX Player es únicamente una aplicación para reproducir contenido multimedia (un reproductor de IPTV). No incluye, aloja, vende, distribuye ni proporciona listas de reproducción, canales, películas, series, eventos deportivos ni contenido de ningún tipo. La aplicación se instala sin contenido.'],
  ['2. El contenido es de terceros', 'Todo lo que se reproduce en MPX Player proviene exclusivamente de servidores y servicios IPTV de terceros que el usuario contrata o configura por su cuenta, o que le asigna su distribuidor. MPX Player no tiene control sobre ese contenido, ni lo selecciona, produce, almacena, modifica, aprueba o verifica.'],
  ['3. Distribuidores y proveedores', 'Los distribuidores y proveedores de servicios IPTV son terceros independientes; no son socios, agentes ni representantes de MPX Player. Cada uno es el único responsable del contenido que transmite, de contar con las licencias y autorizaciones necesarias y de cumplir la ley y las normas de cada plataforma y tienda de aplicaciones.'],
  ['4. Exención de responsabilidad', 'MPX Player y sus desarrolladores no se hacen responsables del contenido transmitido por servidores de terceros, incluido el contenido sin licencia o que infrinja derechos de autor u otras normas, ni de su disponibilidad, calidad o legalidad. La aplicación se ofrece «tal cual», sin garantías de ningún tipo.'],
  ['5. Uso responsable', 'El usuario se compromete a usar MPX Player solo con contenido que tenga derecho a ver y a cumplir las leyes de su país. MPX Player no promueve ni respalda el acceso a contenido sin autorización.'],
  ['6. Denuncias y derechos de autor', 'Si considera que un contenido infringe sus derechos, la denuncia debe dirigirse directamente al proveedor o servidor que lo transmite, que es quien lo controla. MPX Player no aloja contenido y no puede retirar contenido de servidores de terceros.'],
  ['7. Información de películas y series', 'Los títulos, sinopsis, repartos e imágenes pueden provenir de servicios públicos como TMDB. Este producto usa la API de TMDB, pero no está respaldado ni certificado por TMDB. Las marcas mencionadas pertenecen a sus respectivos dueños.'],
  ['8. Aceptación', 'Al usar MPX Player, usted declara haber leído y aceptado estos términos. Si no está de acuerdo, no utilice la aplicación.'],
];

function Para({ title, body, preferred }: { title?: Key; body: Key; preferred?: boolean }) {
  const [f, setF] = useState(false);
  return (
    <Pressable focusable hasTVPreferredFocus={preferred} onFocus={() => setF(true)} onBlur={() => setF(false)} style={[s.para, f && s.paraF]}>
      {title ? <Text style={s.h}>{t(title)}</Text> : null}
      <Text style={[s.p, f && s.pF]}>{t(body)}</Text>
    </Pressable>
  );
}

export default function AboutModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.shade}>
        <View style={s.box}>
          <Text style={s.title}>{t('Acerca de MPX Player')}</Text>
          <Text style={s.sub}>{t('Términos y condiciones de uso')}</Text>
          <ScrollView style={s.list} contentContainerStyle={s.listIn}>
            <Para body="Lea con atención estos términos antes de usar MPX Player. Al instalar o usar la aplicación, usted los acepta." preferred />
            {ABOUT_SECTIONS.map(([h, p]) => (
              <Para key={h} title={h} body={p} />
            ))}
            <Text style={s.ver}>{'MPX Player ' + APP_VERSION}</Text>
          </ScrollView>
          <Button label={t('Cerrar')} primary last onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const s = themed(() =>
  StyleSheet.create({
    shade: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center' },
    box: { width: px(1300), height: px(940), backgroundColor: C.bg2, borderRadius: px(14), paddingHorizontal: px(50), paddingVertical: px(40) },
    title: { color: C.text, fontSize: px(44), fontWeight: '800' },
    sub: { color: C.sub, fontSize: px(26), marginTop: px(4) },
    list: { flex: 1, marginTop: px(20), marginBottom: px(24) },
    listIn: { paddingBottom: px(20) },
    para: { paddingHorizontal: px(18), paddingVertical: px(14), borderRadius: px(10), marginBottom: px(6) },
    paraF: { backgroundColor: 'rgba(255,255,255,0.1)' },
    h: { color: C.text, fontSize: px(28), fontWeight: '800', marginBottom: px(6) },
    p: { color: C.sub, fontSize: px(25), lineHeight: px(36) },
    pF: { color: C.text },
    ver: { color: C.dim, fontSize: px(22), marginTop: px(14), marginLeft: px(18) },
  }),
);
