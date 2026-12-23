// "Ver todo": cuadrícula de una plataforma, género, categoría o lo más reciente.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, StyleSheet, Text, View } from 'react-native';
import KeyboardModal from '../components/KeyboardModal';
import { useImagesOff } from '../components/ChainImage';
import { openItem } from '../actions';
import { Focusable, Message } from '../components/ui';
import { posterH, PosterTile } from '../components/Tiles';
import { catalog, Item } from '../data/catalog';
import { continueItems, favItems } from '../data/personal';
import { fold } from '../lib/util';
import { useNav } from '../nav';
import { useAppSelector } from '../state';
import { t } from '../lib/i18n';
import { alpha, C, px, SIDE, themed } from '../theme';

export const COLS = 7;

// onEnd: faltan pocas filas para el final de lo que hay (Explorar agrega el tramo siguiente)
// focusFirst: cada vez que cambia, el foco va a la primera ficha (Buscar, al cerrar el teclado con resultados)
export function ItemGrid({ items, header, channels, active, focusFirst, onEnd }: { items: Item[]; header?: React.ReactElement; channels?: boolean; active?: boolean; focusFirst?: number; onEnd?: () => void }) {
  const nav = useNav();
  const rowH = posterH() + px(40);
  const list = useRef<FlatList<Item>>(null);
  // la última ficha con el foco: al volver de la ficha o del canal el foco vuelve a ella (se monta otra vez con
  // «preferred», como TV en vivo); sin esto caía en el buscador o en el menú de arriba
  const last = useRef('');
  const [target, setTarget] = useState({ k: '', n: 0 });
  // «preferred» solo un momento: si la ficha se volviera a montar al desplazarse no debe robar el foco
  const [pref, setPref] = useState('');
  // lleva el foco a una ficha: primero se desplaza la lista hasta su fila (si no está montada el foco caía arriba, en el
  // buscador o el menú) y se vuelve a montar con «preferred»
  const focusKey = (k: string) => {
    const i = items.findIndex(it => it.kind + it.id === k);
    if (i < 0) return () => {};
    if (!header) {
      try {
        list.current?.scrollToIndex({ index: Math.floor(i / COLS), animated: false, viewPosition: 0.3 });
      } catch {
        // fila todavía sin medir: se queda donde está
      }
    }
    setTarget(x => ({ k, n: x.n + 1 }));
    setPref(k);
    const id = setTimeout(() => setPref(''), 1000);
    return () => clearTimeout(id);
  };
  useEffect(() => {
    if (!active || !last.current) return;
    return focusKey(last.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  useEffect(() => {
    if (!focusFirst || !items.length) return;
    const k = items[0].kind + items[0].id;
    last.current = k;
    return focusKey(k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusFirst, items.length > 0]);
  // 2.6.11: las mismas funciones en cada dibujo: al mover el foco o cambiar «preferred» solo se dibujan las fichas que
  // cambian (antes toda la pantalla de fichas)
  const markFocus = useCallback((it: Item) => {
    last.current = it.kind + it.id;
  }, []);
  const open = useCallback((it: Item) => openItem(nav, it, channels ? items.filter(x => x.kind === 'live') : undefined), [nav, channels, items]);
  const renderTile = useCallback(
    ({ item }: { item: Item }) => <PosterTile item={item} preferred={item.kind + item.id === pref} onFocus={markFocus} onPress={open} />,
    [pref, markFocus, open],
  );
  return (
    <FlatList
      ref={list}
      data={items}
      numColumns={COLS}
      key={COLS}
      keyExtractor={(it, i) => it.kind + it.id + ':' + i + (it.kind + it.id === target.k ? ':' + target.n : '')}
      extraData={pref}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingHorizontal: SIDE, paddingBottom: px(120) }}
      // filas (no fichas): las que se ven al abrir; las demás se montan de a dos, sin trabar el control
      initialNumToRender={3}
      maxToRenderPerBatch={2}
      onEndReached={onEnd}
      onEndReachedThreshold={2}
      // una pantalla por encima y otra por debajo de lo visible (antes dos): menos carátulas montadas a la vez
      windowSize={3}
      getItemLayout={header ? undefined : (_, i) => ({ length: rowH, offset: rowH * i, index: i })}
      renderItem={renderTile}
    />
  );
}

// Lupa dibujada con vistas (no depende de fuentes de iconos ni emojis).
function MagnifierIcon({ color }: { color: string }) {
  return (
    <View style={s.mag}>
      <View style={[s.magRing, { borderColor: color }]} />
      <View style={[s.magHandle, { backgroundColor: color }]} />
    </View>
  );
}

export default function Grid({ title, mode, keyName, kind, active }: { title: string; mode: 'cat' | 'platform' | 'genre' | 'recent' | 'continue' | 'mylist'; keyName: string; kind?: 'vod' | 'series'; active: boolean }) {
  // debajo del reproductor: sin el fondo de arriba (2.8.0, ChainImage.tsx)
  const imgOff = useImagesOff();
  const progress = useAppSelector(x => x.progress);
  const favorites = useAppSelector(x => x.favorites);
  const catalogRev = useAppSelector(x => x.catalogRev);
  // «Ver todo» de Continuar viendo y de Mi lista: lo guardado en el panel, del más reciente al más antiguo
  const items = useMemo(
    () => (mode === 'continue' ? continueItems(progress, kind, 3000) : mode === 'mylist' ? favItems(favorites, 3000) : catalog.grid(mode, keyName, kind)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, keyName, kind, catalogRev, mode === 'continue' ? progress : mode === 'mylist' ? favorites : null],
  );
  const name = mode === 'cat' && kind ? catalog.k[kind]?.cats.find(c => c.id === keyName)?.name || title : title;
  const canSearch = mode === 'platform';
  // La lupa abre el teclado de la app (como Buscar e Iniciar sesión). Antes era un campo del sistema: se quedaba con las
  // flechas y, al volver a él con el control desde las carátulas, el teclado del sistema se abría solo.
  const [typing, setTyping] = useState(false);
  const [q, setQ] = useState('');
  // al cerrar el teclado con algo escrito, el foco baja a la primera carátula
  const [focusRev, setFocusRev] = useState(0);
  const needle = fold(q.trim());
  // de fondo, un destacado de la lista si tiene fondo propio; en plataformas, fondo liso (antes quedaba detrás la última
  // portada de Inicio, fija, que no tenía nada que ver con la plataforma)
  const banner = useMemo(() => (mode === 'platform' ? '' : items.slice(0, 40).find(it => it.backdrop)?.backdrop || ''), [items, mode]);
  const shown = useMemo(() => (needle ? items.filter(it => fold(it.name).includes(needle)) : items), [items, needle]);

  // lupa: escribir; con algo escrito (✕): borrarlo
  const toggle = () => {
    if (q) setQ('');
    else setTyping(true);
  };
  const close = (v: string) => {
    setQ(v);
    setTyping(false);
    if (v.trim()) setFocusRev(n => n + 1);
  };

  return (
    <View style={s.root}>
      {banner && !imgOff ? (
        <View style={s.banner} pointerEvents="none">
          <Image source={{ uri: banner }} style={s.bannerImg} resizeMode="cover" />
          <Image source={require('../../assets/image/grad_bottom.png')} style={[s.bannerGrad, { tintColor: C.bg }]} resizeMode="stretch" />
        </View>
      ) : null}
      <View style={s.head}>
        <Text style={s.title} numberOfLines={1}>
          {name} <Text style={s.count}>{shown.length ? '· ' + t('{n} títulos', { n: shown.length }) : ''}</Text>
        </Text>
        {canSearch ? (
          <View style={s.searchBox}>
            {q ? (
              <View style={s.qBox}>
                <Text style={s.qText} numberOfLines={1}>
                  {q}
                </Text>
              </View>
            ) : null}
            <Focusable onPress={toggle} style={f => [s.magBtn, f && s.magBtnF]}>
              {f => (q ? <Text style={[s.clear, f && s.clearF]}>✕</Text> : <MagnifierIcon color={f ? C.onFocus : C.text} />)}
            </Focusable>
          </View>
        ) : null}
      </View>
      {shown.length ? (
        <ItemGrid items={shown} active={active} focusFirst={typing ? 0 : focusRev} />
      ) : (
        <Message text={needle ? t('No hay títulos que coincidan con «{q}».', { q: q.trim() }) : t('No hay títulos en esta sección.')} />
      )}
      {typing ? (
        <KeyboardModal
          title={t('Buscar en {x}…', { x: name })}
          value={q}
          onChange={setQ}
          // Atrás también se queda con lo escrito (como Buscar)
          onClose={() => close(q)}
          onDone={close}
        />
      ) : null}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg, paddingTop: px(60) },
    banner: { position: 'absolute', left: 0, top: 0, right: 0, height: px(620), opacity: 0.45 },
    bannerImg: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
    // ancho y alto fijos (Vega dibuja las imágenes del paquete a su tamaño real si solo se estiran)
    bannerGrad: { position: 'absolute', left: 0, top: px(200), width: px(1920), height: px(420) },
    head: { flexDirection: 'row', alignItems: 'center', marginHorizontal: SIDE, marginBottom: px(10), minHeight: px(80) },
    title: { flex: 1, color: C.text, fontSize: px(52), fontWeight: '800' },
    searchBox: { flexDirection: 'row', alignItems: 'center', marginLeft: px(20) },
    qBox: { maxWidth: px(520), height: px(72), justifyContent: 'center', backgroundColor: C.card, borderRadius: px(8), paddingHorizontal: px(24), marginRight: px(14) },
    qText: { color: C.text, fontSize: px(30) },
    magBtn: { width: px(72), height: px(72), borderRadius: px(36), alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: alpha(C.text, 0.2), backgroundColor: alpha(C.text, 0.15) },
    magBtnF: { backgroundColor: C.focus, borderColor: C.focus, transform: [{ scale: 1.1 }] },
    mag: { width: px(40), height: px(40) },
    magRing: { position: 'absolute', left: 0, top: 0, width: px(28), height: px(28), borderRadius: px(14), borderWidth: px(4) },
    magHandle: { position: 'absolute', left: px(22), top: px(28), width: px(16), height: px(5), borderRadius: px(3), transform: [{ rotate: '45deg' }] },
    clear: { color: C.text, fontSize: px(34), fontWeight: '700' },
    clearF: { color: C.onFocus },
    count: { color: C.sub, fontSize: px(30), fontWeight: '400' },
  }),
);
