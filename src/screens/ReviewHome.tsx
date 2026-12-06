// Inicio del tema de prueba: tablero de bloques de colores (fondo morado). Sin imágenes del panel.
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import type { ReviewVideo } from '../api/panel';
import { Focusable } from '../components/ui';
import { t } from '../lib/i18n';
import { alpha, px } from '../theme';

export type Page = 'home' | 'movies' | 'series' | 'settings' | 'about';

// Degradado de dos o tres colores: CSS en los televisores con la app web; en Vega (sin LinearGradient en el repo) el
// color medio. shortcut: color medio simple en Vega, cámbialo si se agrega un componente de degradado.
export function grad(...cols: string[]): any {
  const n = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const m = n(cols[0]).map((_, i) => Math.round(cols.reduce((a, c) => a + n(c)[i], 0) / cols.length));
  const base = { backgroundColor: '#' + m.map(v => v.toString(16).padStart(2, '0')).join('') };
  return Platform.OS === 'web' ? { ...base, backgroundImage: 'linear-gradient(135deg, ' + cols.join(', ') + ')', backgroundOrigin: 'border-box' } : base;
}

const TILES: { page: Page; title: string; sub: string; cols: [string, string]; dark?: boolean }[] = [
  { page: 'movies', title: 'Películas', sub: '', cols: ['#4BB3FD', '#3A5BD9'] },
  { page: 'series', title: 'Series', sub: '', cols: ['#35D0A0', '#178A6B'] },
  { page: 'settings', title: 'Ajustes', sub: 'Idioma y sesión', cols: ['#FFC94D', '#E08A1E'], dark: true },
  { page: 'about', title: 'Acerca de', sub: 'Versión y términos', cols: ['#A06BFF', '#6A3FD1'] },
];

function hhmm(): string {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

export function ReviewHome({ movies, series, focus, onGo, onPlay }: { movies: ReviewVideo[]; series: ReviewVideo[]; focus: Page; onGo: (p: Page) => void; onPlay: (v: ReviewVideo) => void }) {
  const [clock, setClock] = useState(hhmm());
  useEffect(() => {
    const id = setInterval(() => setClock(hhmm()), 20000);
    return () => clearInterval(id);
  }, []);
  const first = movies[0] || series[0];
  const preferBig = focus === 'home';
  return (
    <View style={s.root}>
      <View style={s.top}>
        <Text style={s.brand}>MPX Player · Demo</Text>
        <Text style={s.clock}>{clock}</Text>
      </View>
      <View style={s.board}>
        <Focusable preferred={preferBig} onPress={() => first && onPlay(first)} style={f => [s.big, grad('#FF7A59', '#C2375B'), f && s.focused]}>
          <View style={s.bigMid}>
            <Text style={s.bigPlay}>▶</Text>
          </View>
          <Text style={s.bigTitle}>{t('Reproducir demostración')}</Text>
          <Text style={s.bigSub} numberOfLines={1}>
            {first ? first.name : t('Todavía no hay videos de prueba.')}
          </Text>
        </Focusable>
        <View style={s.grid}>
          {TILES.map((x, i) => {
            const sub = x.page === 'movies' ? t('{n} videos', { n: movies.length }) : x.page === 'series' ? t('{n} videos', { n: series.length }) : t(x.sub as any);
            const ink = x.dark ? '#2B1A00' : '#fff';
            return (
              <Focusable key={x.page} preferred={focus === x.page} onPress={() => onGo(x.page)} style={f => [s.tile, grad(...x.cols), i % 2 === 0 ? s.tileL : null, i < 2 ? s.tileT : null, f && s.focused]}>
                <View style={s.chip} />
                <View>
                  <Text style={[s.tileTitle, { color: ink }]}>{t(x.title as any)}</Text>
                  <Text style={[s.tileSub, { color: x.dark ? '#2B1A00' : alpha('#FFFFFF', 0.85) }]}>{sub}</Text>
                </View>
              </Focusable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1B1530', paddingHorizontal: px(80), paddingVertical: px(44) },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: px(32) },
  brand: { color: '#fff', fontSize: px(40), fontWeight: '700' },
  clock: { color: '#C9BFF0', fontSize: px(36), fontWeight: '600' },
  board: { flex: 1, flexDirection: 'row' },
  big: { flex: 9, borderRadius: px(24), padding: px(36), justifyContent: 'flex-end', borderWidth: px(6), borderColor: 'transparent' },
  bigMid: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bigPlay: { color: '#fff', fontSize: px(190) },
  bigTitle: { color: '#fff', fontSize: px(46), fontWeight: '700' },
  bigSub: { color: alpha('#FFFFFF', 0.85), fontSize: px(30), marginTop: px(6) },
  grid: { flex: 11, flexDirection: 'row', flexWrap: 'wrap', marginLeft: px(28) },
  // cada bloque ocupa la mitad del ancho y de la altura; el margen se reparte con tileL / tileT
  tile: { width: '48.8%', height: '48.5%', borderRadius: px(24), padding: px(30), justifyContent: 'space-between', borderWidth: px(6), borderColor: 'transparent' },
  tileL: { marginRight: '2.4%' },
  tileT: { marginBottom: '2.4%' },
  chip: { width: px(64), height: px(64), borderRadius: px(16), backgroundColor: 'rgba(255,255,255,0.25)' },
  tileTitle: { fontSize: px(48), fontWeight: '700' },
  tileSub: { fontSize: px(26), marginTop: px(4) },
  focused: { borderColor: '#fff' },
});
