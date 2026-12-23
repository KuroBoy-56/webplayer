// Explorar (la lupa de la barra, solo con perfiles): como browse.php del web player en horizontal. «Explorar» y su
// subtítulo sobre el degradado del color, la cápsula Todo / Películas / Series, el orden, «Filtrar por título…» (abre el teclado de la app), el total, los géneros, las plataformas, el divisor y la cuadrícula
// de carátulas. Todo con el control; una plataforma elegida se quita con «Todas las plataformas». El orden: Agregados
// recientemente / A - Z / Z - A / Mejor valorados. Sin botón de categorías: una carpeta solo llega por su «Ver todo». «Ver todo» de una fila la abre como pantalla
// (init = el filtro de esa fila: plataforma, género, tipo, categoría y orden); Atrás vuelve a la fila.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Platform as RNPlatform, ScrollView, StyleSheet, Text, View } from 'react-native';
import KeyboardModal from '../components/KeyboardModal';
import { Button, Focusable, Message } from '../components/ui';
import { Shade } from '../components/Shade';
import { catalog, ExFilter, ExList, GENRES, Item, label, PLATFORMS } from '../data/catalog';
import { features } from '../lib/tenant';
import { useAppSelector } from '../state';
import type { ExploreInit, ExploreSort } from '../nav';
import { t } from '../lib/i18n';
import { alpha, C, px, SIDE, themed } from '../theme';
import { ItemGrid } from './Grid';

type Type = 'all' | 'vod' | 'series';
type Cat = { id: string; name: string; kind: 'vod' | 'series' };

// 12 filas por tramo, y 2000 fichas como mucho (memoria del Fire TV)
const PAGE = 84;
const MAX = 2000;
const NONE: Item[] = [];
type Shown = { list: ExList; items: Item[]; at: number };
const firstPage = (list: ExList | null, at = PAGE): Shown | null => (list ? { list, items: catalog.exploreItems(list, 0, at), at } : null);

const SORTS: [ExploreSort, string][] = [
  ['recent', 'Agregados recientemente'],
  ['az', 'A - Z'],
  ['za', 'Z - A'],
  ['rating', 'Mejor valorados'],
];

export default function Explore({ active, init }: { active: boolean; init?: ExploreInit }) {
  const catalogRev = useAppSelector(x => x.catalogRev);
  const genreRev = useAppSelector(x => x.genreRev);
  const [type, setType] = useState<Type>(init?.cat?.kind || init?.type || 'all');
  const [cat, setCat] = useState<Cat | null>(init?.cat || null);
  const [sort, setSort] = useState<ExploreSort>(init?.sort || 'recent');
  const [sortOpen, setSortOpen] = useState(false);
  const [genre, setGenre] = useState(init?.genre || '');
  const [platform, setPlatform] = useState(init?.platform || '');
  const [q, setQ] = useState('');
  const [typing, setTyping] = useState(false);
  const pendingQuery = useRef('');
  const queryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelQuery = useCallback(() => {
    if (queryTimer.current) clearTimeout(queryTimer.current);
    queryTimer.current = null;
  }, []);
  useEffect(() => cancelQuery, [cancelQuery]);
  // Conserva la búsqueda mientras se escribe. Un grupo de pulsaciones actualiza la cuadrícula una sola vez,
  // sin recorrer todo el catálogo en la misma pulsación que redibuja el teclado.
  const queueQuery = useCallback((value: string) => {
    pendingQuery.current = value;
    cancelQuery();
    queryTimer.current = setTimeout(() => setQ(value), 160);
  }, [cancelQuery]);
  // el foco: al abrir la lupa entra a «Filtrar por título…» (como la web y la computadora) y vuelve ahí al cerrar el
  // teclado sin escribir; con algo escrito baja a la primera carátula. De vuelta de una ficha, ItemGrid lo devuelve a la
  // carátula que se abrió.
  const [filterRev, setFilterRev] = useState(0);
  const [focusRev, setFocusRev] = useState(0);
  const withPlatforms = features().platforms;
  const plat = withPlatforms ? PLATFORMS.find(p => p.key === platform) : undefined;
  const gen = GENRES.find(g => g.key === genre);
  // Nada recorre el catálogo entero antes de dibujar: la barra sale enseguida, las carátulas al tener la lista (se arma
  // por partes, catalog.exploreList) y las fichas de a PAGE al ir bajando
  const filter: ExFilter = { type, sort, platform: plat?.key || '', genre, q, cat: cat?.id || '', catKind: cat?.kind || '' };
  const fkey = JSON.stringify(filter);
  const [view, setView] = useState<Shown | null>(() => firstPage(catalog.explorePeek(filter)));
  const [busy, setBusy] = useState(!view);
  // los géneros que van llegando de TMDB solo rehacen una lista corta: con la pantalla llena, las carátulas se moverían
  // bajo el foco (la próxima vez que se elija ese filtro ya salen)
  const shownKey = useRef(view ? fkey : '');
  // se escribió un título: el foco baja a la primera carátula cuando llega su lista
  const toFirst = useRef(false);
  const total = view?.list.length || 0;
  const again = genre && !cat && total < PAGE ? genreRev : 0;
  useEffect(() => {
    let alive = true;
    const put = (l: ExList | null) => {
      if (!l || !alive) return;
      setBusy(false);
      // el mismo filtro (el catálogo se actualizó): se conserva hasta dónde se había bajado
      const same = shownKey.current === fkey;
      shownKey.current = fkey;
      setView(v => (v?.list === l ? v : firstPage(l, same && v ? v.at : PAGE)));
      if (toFirst.current) {
        toFirst.current = false;
        setFocusRev(n => n + 1);
      }
    };
    const ready = catalog.explorePeek(filter);
    if (ready) put(ready);
    else {
      if (shownKey.current !== fkey) setBusy(true);
      catalog.exploreList(filter, () => alive).then(put);
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fkey, catalogRev, again]);
  const more = useCallback(
    () => setView(v => (v && v.at < Math.min(v.list.length, MAX) ? { list: v.list, at: v.at + PAGE, items: v.items.concat(catalog.exploreItems(v.list, v.at, v.at + PAGE)) } : v)),
    [],
  );
  const items = view?.items || NONE;
  const finishQuery = (value: string, done: boolean) => {
    cancelQuery();
    setQ(value);
    setTyping(false);
    if (done && value.trim()) {
      if (value === q && !busy) setFocusRev(n => n + 1);
      else toFirst.current = true;
    } else setFilterRev(n => n + 1);
  };
  // botones de género: los de las carpetas al momento; los que salen de cada título, después y por partes
  const [tagRev, setTagRev] = useState(0);
  const tags = useMemo(() => catalog.exploreTags(type, withPlatforms), [type, withPlatforms, catalogRev, tagRev]);
  // con las primeras carátulas ya en pantalla: los géneros de cada título y los de TMDB que falten
  useEffect(() => {
    if (!active || busy) return;
    let alive = true;
    const id = setTimeout(async () => {
      if (await catalog.exploreGenreKeys(type, () => alive)) if (alive) setTagRev(n => n + 1);
      if (alive) await catalog.exploreGenres(type, cat ? '' : plat?.key || '', cat?.id || '', cat?.kind || '', () => alive);
    }, 1200);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [active, busy, type, plat, cat, catalogRev, genreRev]);
  const pickType = (k: Type) => (setType(k), setCat(null), setGenre(''));

  const title = cat ? cat.name : plat ? label(plat) : gen ? label(gen) : t('Explorar');
  const sub = cat
    ? t(cat.kind === 'series' ? 'Series de la categoría {x}' : 'Películas de la categoría {x}', { x: cat.name })
    : plat
      ? t('Todo el contenido de {x}, filtra por género o tipo', { x: label(plat) })
      : gen
        ? t('Películas y series de {x}', { x: label(gen).toLowerCase() })
        : t('Todo el catálogo de películas y series');
  const accent = (!cat && plat?.color) || '#E50914';

  const header = (
    <View>
      <View style={[s.head, init && s.headPushed]}>
        {RNPlatform.OS === 'web' ? (
          <View pointerEvents="none" style={[s.glow, { backgroundImage: `radial-gradient(${px(1800)}px ${px(450)}px at 0% 0%, ${alpha(accent, 0.33)}, transparent 70%)` } as any]} />
        ) : (
          <View pointerEvents="none" style={s.glow}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(accent, 0.3) }]} />
            <Shade side="bottom" style={StyleSheet.absoluteFill as any} />
            <Shade side="left" style={[StyleSheet.absoluteFill as any, { transform: [{ scaleX: -1 }] }]} />
          </View>
        )}
        <View style={s.titleRow}>
          {plat?.image ? <Image source={plat.image} style={s.platImg} resizeMode="contain" /> : null}
          <Text style={s.title} numberOfLines={1}>{title}</Text>
        </View>
        <Text style={s.sub} numberOfLines={1}>{sub}</Text>
      </View>
      <View style={s.bar}>
        <View style={s.row1}>
          <View style={s.seg}>
            {(['all', 'vod', 'series'] as Type[]).map(k => (
              <Focusable key={k} onPress={() => pickType(k)} style={f => [s.segBtn, type === k && s.segOn, f && s.focus]}>
                {f => <Text style={[s.segText, type === k && s.segTextOn, f && s.focusText]}>{t(k === 'all' ? 'Todo' : k === 'vod' ? 'Películas' : 'Series')}</Text>}
              </Focusable>
            ))}
          </View>
          <Focusable onPress={() => setSortOpen(true)} style={f => [s.select, f && s.focus]}>
            {f => <Text style={[s.selectText, f && s.focusText]} numberOfLines={1}>{t(SORTS.find(x => x[0] === sort)![1] as any)}  ▾</Text>}
          </Focusable>
          <Focusable key={'filter:' + filterRev} preferred={!init} onPress={() => {
            pendingQuery.current = q;
            setTyping(true);
          }} style={f => [s.input, f && s.inputF]}>
            <Text style={[s.inputText, !q && s.ph]} numberOfLines={1}>{q || t('Filtrar por título…')}</Text>
          </Focusable>
          <Text style={s.count}>{busy ? t('Cargando…') : total ? t('{n} títulos', { n: total.toLocaleString() }) : ''}</Text>
        </View>
        {/* con una carpeta elegida no hay géneros ni plataformas (como el web player) */}
        {!cat ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            <Chip text={t('Todos los géneros')} on={!gen} onPress={() => setGenre('')} />
            {tags.genres.map(g => (
              <Chip key={g.key} text={label(g)} on={genre === g.key} onPress={() => setGenre(g.key)} />
            ))}
          </ScrollView>
        ) : null}
        {!cat && tags.platforms.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.chips, s.chips2]}>
            {plat ? <Chip text={t('Todas las plataformas')} on={false} onPress={() => setPlatform('')} /> : null}
            {tags.platforms.map(p => (
              <Chip key={p.key} text={label(p)} on={plat?.key === p.key} onPress={() => setPlatform(plat?.key === p.key ? '' : p.key)} />
            ))}
          </ScrollView>
        ) : null}
      </View>
      {!busy && !items.length ? <Message text={t('No hay títulos con estos filtros.')} /> : null}
    </View>
  );

  return (
    <View style={s.root}>
      <ItemGrid items={items} header={header} active={active} focusFirst={typing ? 0 : focusRev} onEnd={more} />
      {sortOpen ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => (setSortOpen(false), setFilterRev(n => n + 1))}>
          <View style={s.shade}>
            <View style={[s.box, s.boxSmall]}>
              <Text style={s.boxTitle}>{t('Ordenar')}</Text>
              {SORTS.map(([k, l]) => (
                <View key={k} style={s.listRow}>
                  <Button
                    label={(sort === k ? '✓  ' : '     ') + t(l as any)}
                    left
                    last
                    width={px(560)}
                    preferred={sort === k}
                    onPress={() => {
                      setSortOpen(false);
                      setSort(k);
                      setFilterRev(n => n + 1);
                    }}
                  />
                </View>
              ))}
            </View>
          </View>
        </Modal>
      ) : null}
      {typing ? (
        <KeyboardModal
          title={t('Filtrar por título…')}
          value={q}
          onChange={queueQuery}
          onClose={() => finishQuery(pendingQuery.current, false)}
          onDone={v => finishQuery(v, true)}
        />
      ) : null}
    </View>
  );
}

function Chip({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  return (
    <Focusable onPress={onPress} style={f => [s.chip, on && s.chipOn, f && s.focus]}>
      {f => <Text style={[s.chipText, on && s.chipTextOn, f && s.focusText]}>{text}</Text>}
    </Focusable>
  );
}

// medidas del web player (browse.php) un poco más grandes para verse de lejos en la TV
const s = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg },
    head: { paddingTop: px(150), paddingBottom: px(10), marginHorizontal: -SIDE, paddingHorizontal: SIDE },
    // abierta desde «Ver todo» no hay barra de arriba
    headPushed: { paddingTop: px(70) },
    glow: { position: 'absolute', left: 0, top: 0, width: px(1920), height: px(450) },
    titleRow: { flexDirection: 'row', alignItems: 'center' },
    platImg: { width: px(110), height: px(84), marginRight: px(22), borderRadius: px(8) },
    title: { color: '#fff', fontSize: px(66), fontWeight: '800' },
    sub: { color: C.sub, fontSize: px(26), marginTop: px(4) },
    bar: { borderBottomWidth: px(2), borderBottomColor: '#222', marginHorizontal: -SIDE, paddingHorizontal: SIDE, paddingBottom: px(8), marginBottom: px(28) },
    row1: { flexDirection: 'row', alignItems: 'center', paddingTop: px(16) },
    seg: { flexDirection: 'row', borderWidth: px(2), borderColor: '#444', borderRadius: px(40), overflow: 'hidden', marginRight: px(18) },
    segBtn: { paddingHorizontal: px(26), height: px(58), justifyContent: 'center' },
    segOn: { backgroundColor: '#fff' },
    segText: { color: '#ddd', fontSize: px(24) },
    segTextOn: { color: '#000', fontWeight: '700' },
    select: { height: px(58), justifyContent: 'center', paddingHorizontal: px(20), borderWidth: px(2), borderColor: '#555', borderRadius: px(6), backgroundColor: '#000', marginRight: px(18) },
    selectText: { color: '#fff', fontSize: px(24) },
    input: { width: px(380), height: px(58), justifyContent: 'center', paddingHorizontal: px(20), borderWidth: px(2), borderColor: '#555', borderRadius: px(6), backgroundColor: '#000' },
    inputF: { borderColor: C.focus, backgroundColor: alpha(C.text, 0.12) },
    inputText: { color: '#fff', fontSize: px(24) },
    ph: { color: C.dim },
    count: { flex: 1, textAlign: 'right', color: C.sub, fontSize: px(22) },
    chips: { paddingTop: px(22), paddingBottom: px(8), alignItems: 'center' },
    chips2: { paddingTop: px(4) },
    chip: { height: px(56), paddingHorizontal: px(26), borderRadius: px(28), justifyContent: 'center', marginRight: px(16), borderWidth: px(2), borderColor: alpha('#ffffff', 0.35), backgroundColor: alpha('#141414', 0.6) },
    chipOn: { backgroundColor: '#fff', borderColor: '#fff' },
    chipText: { color: '#fff', fontSize: px(24) },
    chipTextOn: { color: '#000', fontWeight: '700' },
    focus: { backgroundColor: C.focus, borderColor: C.red, transform: [{ scale: 1.08 }] },
    shade: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center' },
    box: { width: px(920), maxHeight: px(940), backgroundColor: C.bg2, borderRadius: px(12), padding: px(44) },
    boxSmall: { width: px(660) },
    boxTitle: { color: C.text, fontSize: px(40), fontWeight: '800', marginBottom: px(18) },
    list: { maxHeight: px(780) },
    listRow: { marginBottom: px(10) },
    focusText: { color: C.onFocus },
  }),
);
