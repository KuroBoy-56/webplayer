// Secciones del tema de prueba (tema claro): pastillas arriba, Películas / Series con destacado y fila de tarjetas,
// Ajustes (Cerrar sesión) y Acerca de.
import React, { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import type { ReviewVideo } from '../api/panel';
import { Focusable } from '../components/ui';
import { t } from '../lib/i18n';
import { APP_VERSION } from '../version';
import { grad, Page } from './ReviewHome';
import { px } from '../theme';

const PILLS: { page: Page; label: string }[] = [
  { page: 'home', label: 'Inicio' },
  { page: 'movies', label: 'Películas' },
  { page: 'series', label: 'Series' },
  { page: 'settings', label: 'Ajustes' },
];

export function ReviewSections({ page, list, onGo, onPlay, onLogout }: { page: Page; list: ReviewVideo[]; onGo: (p: Page) => void; onPlay: (v: ReviewVideo) => void; onLogout: () => void }) {
  const [sel, setSel] = useState(0);
  const cur = list[Math.min(sel, list.length - 1)];
  const isList = page === 'movies' || page === 'series';
  return (
    <View style={s.root}>
      <View style={s.pills}>
        {PILLS.map(p => (
          <Focusable key={p.page} preferred={page === 'about' && p.page === 'home'} onPress={() => onGo(p.page)} style={f => [s.pill, p.page === page && s.pillOn, f && s.focused]}>
            <Text style={[s.pillText, p.page === page && s.pillTextOn]}>{t(p.label as any)}</Text>
          </Focusable>
        ))}
      </View>
      {isList ? (
        !list.length ? (
          <Text style={s.empty}>{t('Todavía no hay videos de prueba.')}</Text>
        ) : (
          <>
            <View style={s.hero}>
              <View style={[s.heroImg, grad('#FFB36B', '#FF6B8B', '#7A6BFF')]}>
                <Text style={s.heroPlay}>▶</Text>
              </View>
              <View style={s.heroInfo}>
                <Text style={s.heroName} numberOfLines={3}>
                  {cur.name}
                </Text>
                <Text style={s.heroSub}>{t('Video de demostración')}</Text>
                <Focusable onPress={() => onPlay(cur)} style={f => [s.btn, f && s.btnF]}>
                  <Text style={s.btnText}>{'▶ ' + t('Reproducir')}</Text>
                </Focusable>
              </View>
            </View>
            <FlatList
              horizontal
              data={list}
              keyExtractor={(v, i) => v.url + i}
              style={s.row}
              contentContainerStyle={s.rowIn}
              showsHorizontalScrollIndicator={false}
              renderItem={({ item, index }) => (
                <Focusable preferred={index === 0} onFocus={() => setSel(index)} onPress={() => onPlay(item)} style={f => [s.card, f && s.cardF]}>
                  <View style={s.cardTop}>
                    <Text style={s.cardPlay}>▶</Text>
                  </View>
                  <Text style={s.cardText} numberOfLines={1}>
                    {item.name}
                  </Text>
                </Focusable>
              )}
            />
          </>
        )
      ) : (
        <View style={s.panel}>
          {page === 'settings' ? (
            <>
              <Text style={s.panelTitle}>{t('Ajustes')}</Text>
              <Focusable preferred onPress={onLogout} style={f => [s.logout, f && s.btnF]}>
                <Text style={s.btnText}>{t('Cerrar sesión')}</Text>
              </Focusable>
            </>
          ) : (
            <>
              <Text style={s.panelTitle}>MPX Player</Text>
              <Text style={s.panelVer}>{t('Versión {v}', { v: APP_VERSION })}</Text>
              <Text style={s.panelText}>{t('Reproductor de video. No incluye canales ni contenido.')}</Text>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const INK = '#1D2433';
const GREY = '#566074';
const ORANGE = '#FF6B3D';
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#EEF1F5', paddingHorizontal: px(80), paddingVertical: px(40) },
  pills: { flexDirection: 'row', justifyContent: 'center', marginBottom: px(36) },
  pill: { paddingHorizontal: px(40), paddingVertical: px(14), borderRadius: px(40), backgroundColor: '#fff', marginHorizontal: px(8), borderWidth: px(4), borderColor: 'transparent' },
  pillOn: { backgroundColor: INK },
  pillText: { color: GREY, fontSize: px(30), fontWeight: '700' },
  pillTextOn: { color: '#fff' },
  focused: { borderColor: ORANGE },
  empty: { color: GREY, fontSize: px(32), textAlign: 'center', marginTop: px(120) },
  hero: { flexDirection: 'row', alignItems: 'center' },
  heroImg: { width: px(780), height: px(439), borderRadius: px(28), alignItems: 'center', justifyContent: 'center' },
  heroPlay: { color: '#fff', fontSize: px(130) },
  heroInfo: { flex: 1, marginLeft: px(64) },
  heroName: { color: INK, fontSize: px(60), fontWeight: '700' },
  heroSub: { color: GREY, fontSize: px(30), marginTop: px(12), marginBottom: px(36) },
  btn: { alignSelf: 'flex-start', backgroundColor: ORANGE, borderRadius: px(18), paddingHorizontal: px(48), paddingVertical: px(20), borderWidth: px(4), borderColor: 'transparent' },
  btnF: { borderColor: INK },
  btnText: { color: '#fff', fontSize: px(34), fontWeight: '700' },
  row: { flexGrow: 0, marginTop: px(28) },
  rowIn: { paddingVertical: px(14), paddingHorizontal: px(6) },
  card: { width: px(360), height: px(203), marginRight: px(28), borderRadius: px(18), backgroundColor: '#fff', overflow: 'hidden', borderWidth: px(5), borderColor: 'transparent', shadowColor: '#1D2433', shadowOpacity: 0.12, shadowRadius: px(14), shadowOffset: { width: 0, height: px(6) }, elevation: 4 },
  cardF: { borderColor: ORANGE },
  cardTop: { flex: 1, backgroundColor: '#DDE4FF', alignItems: 'center', justifyContent: 'center' },
  cardPlay: { color: '#7A86C8', fontSize: px(44) },
  cardText: { color: INK, fontSize: px(24), fontWeight: '700', paddingHorizontal: px(14), paddingVertical: px(12) },
  panel: { alignSelf: 'center', width: px(1000), marginTop: px(40), backgroundColor: '#fff', borderRadius: px(28), padding: px(64), alignItems: 'center', shadowColor: '#1D2433', shadowOpacity: 0.1, shadowRadius: px(24), shadowOffset: { width: 0, height: px(8) }, elevation: 4 },
  panelTitle: { color: INK, fontSize: px(56), fontWeight: '700', marginBottom: px(28) },
  panelVer: { color: GREY, fontSize: px(32), marginBottom: px(24) },
  panelText: { color: INK, fontSize: px(32), textAlign: 'center' },
  logout: { backgroundColor: ORANGE, borderRadius: px(20), paddingHorizontal: px(90), paddingVertical: px(30), borderWidth: px(4), borderColor: 'transparent' },
});
