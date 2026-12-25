// Inicio, Series y Películas como Roku y Netflix: la portada grande queda fija arriba y solo se mueven las filas.
// Con el foco en los botones de la portada (Reproducir / Más información / Mi lista) las filas asoman abajo; al bajar
// a las filas, la portada muestra el título enfocado (fondo, nombre, año y sinopsis) y la fila enfocada queda
// siempre en el mismo lugar, con las de abajo asomando. Arriba desde la primera fila vuelve a los botones.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { openItem, openSpecial, playMovie } from '../actions';
import { Button, Message, Spinner } from '../components/ui';
import { LiveMenu } from '../components/LiveMenu';
import { RowStack, StackHandle } from '../components/Rail';
import { RowView, rowHeight } from '../components/Tiles';
import { ChainImage } from '../components/ChainImage';
import { Shade } from '../components/Shade';
import { ScrollingText } from '../components/ScrollingText';
import { backdropSources, isHuge, posterSources } from '../lib/images';
import { catalog, isItem, Item, Row, Special } from '../data/catalog';
import { continueItems, favItems } from '../data/personal';
import { Art, heroArt, heroArtList, savedArt } from '../data/heroart';
import { digits, whenVisible } from '../lib/util';
import { useNav } from '../nav';
import { isFav, setMenuHidden, toggleFav, useAppState } from '../state';
import { t } from '../lib/i18n';
import { brandInitial, features, useBrandRev } from '../lib/tenant';
import { alpha, C, px, SIDE, themed } from '../theme';
import { hidesPlatforms, LiveCard, liveClock, liveTvOn, loadLiveCardsCached } from '../data/liveTv';
import { LiveBackdrop } from '../components/LiveTile';
import { whenQuiet } from '../../web/quiet';

// última imagen de la portada: queda de fondo mientras carga la siguiente (nunca la pantalla en negro)
let lastBanner = '';
export const bannerUri = () => lastBanner;

// dónde empiezan las filas: con los botones de la portada (asoman) o recorriéndolas (la enfocada arriba)
const ROWS_HERO = 818;
const ROWS_IN = 560;

// live: con el foco en un partido de «En vivo ahora» la portada muestra su cancha con los escudos (o la imagen del evento)
// feat = el título destacado de un género: va de fondo (o su carátula a la derecha) sin cambiar el texto
type Info = { item: Item | null; title?: string; plot?: string; live?: LiveCard; feat?: Item };

// el título con lo que se encontró para la portada (fondo, sinopsis, año y nota si el servidor no los tenía)
const withArt = (x: Item, a: Art): Item => ({
  ...x,
  backdrop: x.backdrop || a.backdrop,
  plot: x.plot || a.plot,
  year: x.year || a.year,
  rating: x.rating || Number(a.rating) || 0,
});

// Fondo de la portada: se baja y se abre aparte, y recién entra cuando está listo y con el control quieto (antes la tele lo
// abría en medio del movimiento y la flecha siguiente esperaba). Mientras tanto queda el anterior.
const HeroArt = memo(function HeroArt({ sources }: { sources: string[] }) {
  const [shown, setShown] = useState('');
  useEffect(() => {
    let on = true;
    let cancel = () => {};
    let late: ReturnType<typeof setTimeout> | undefined;
    const load = (i: number) => {
      clearTimeout(late);
      const u = sources[i];
      if (!on || !u) return;
      const im = new window.Image();
      let done = false;
      const next = () => {
        if (!done) load(i + 1);
        done = true;
      };
      const put = () => {
        if (done || !on) return;
        done = true;
        clearTimeout(late);
        cancel = whenQuiet(() => setShown(u), 'hero');
      };
      // un fondo 4K del servidor: abrirlo entero cuesta más que dibujarlo achicado
      im.onload = () => (typeof im.decode === 'function' && im.naturalWidth <= 2000 ? im.decode().then(put, put) : put());
      im.onerror = next;
      im.src = u;
      // una dirección que no contesta: la siguiente, si hay
      if (sources[i + 1]) late = setTimeout(next, 6000);
    };
    load(0);
    return () => {
      on = false;
      clearTimeout(late);
      cancel();
    };
  }, [sources]);
  return shown ? <img className="mt-h" src={shown} alt="" draggable={false} /> : null;
});

// lo enfocado vive aquí (no en Browse): al cambiar de tarjeta solo se dibuja la portada, no los botones ni las filas
const Billboard = memo(function Billboard({ hero, compact, bind }: { hero: Item | null; compact: boolean; bind: React.MutableRefObject<(i: Info) => void> }) {
  const [focusInfo, setFocusInfo] = useState<Info>({ item: hero });
  bind.current = setFocusInfo;
  const info = compact ? focusInfo : { item: hero };
  const it = info.item;
  const ref = it || info.feat || null;
  const art = ref?.backdrop || '';
  const artSrc = useMemo(() => (art ? backdropSources(art) : []), [art]);
  const sideSrc = useMemo(() => {
    const src = ref && !art ? posterSources(ref.kind, ref.poster, ref.name, ref.year, ref.tm, compact ? 'w342' : 'w500') : [];
    return compact && src.length && isHuge(src[0]) ? [] : src;
  }, [ref, art, compact]);
  // sin fondo propio queda el último (nunca negro) y la carátula va a la derecha
  const [under, setUnder] = useState(lastBanner);
  useEffect(() => {
    if (art) {
      lastBanner = artSrc[0];
      setUnder(lastBanner);
    }
  }, [art, artSrc]);
  const title = info.title ?? it?.name ?? '';
  const plot = info.plot ?? it?.plot ?? '';
  return (
    <View style={s.hero} pointerEvents="none">
      {/* sin fondo propio: la carátula del mismo título agrandada y oscurecida (antes quedaba el fondo del último título
          enfocado, que no tenía nada que ver); el último fondo solo para plataformas, géneros y «Ver todo» */}
      {/* el destacado de un género sin imagen horizontal todavía: el último fondo, nunca su carátula estirada y borrosa */}
      {under && under !== artSrc[0] && (!ref || (info.feat && !art)) ? <Image source={{ uri: under }} style={s.heroImg} resizeMode="cover" /> : null}
      {/* MPX Station (web): sin la carátula desenfocada a pantalla completa: el desenfoque CSS de 1920 x 1080 era lo más
          caro de dibujar en la tele y se repetía en cada cambio de fila; queda el fondo del tema y la carátula a la derecha */}
      {!art && sideSrc.length && !info.feat && Platform.OS !== 'web' ? (
        <View style={s.heroDim}>
          <ChainImage sources={sideSrc} style={s.heroImg} resizeMode="cover" blurRadius={18} />
        </View>
      ) : null}
      {art ? <HeroArt sources={artSrc} /> : null}
      {/* partido: imagen del evento o cancha con los dos escudos; sin nada de eso queda el último fondo congelado */}
      {info.live ? <LiveBackdrop c={info.live} /> : null}
      <View style={s.heroShades}>
        <Shade side="bottom" style={s.heroGrad} />
        <Shade side="left" style={s.heroShade} />
      </View>
      {sideSrc.length ? <ChainImage sources={sideSrc} style={[s.side, compact && s.sideCompact]} resizeMode="cover" /> : null}
      <View style={[s.heroText, compact && s.heroTextCompact]}>
        {it ? (
          <Text style={s.heroKind}>
            {/* la "N" de Netflix: la inicial de la marca en su color de acento */}
            <Text style={s.heroMark}>{brandInitial()}</Text>
            {'  ' + (it.kind === 'series' ? t('SERIE') : it.kind === 'live' ? t('EN VIVO') : t('PELÍCULA')).split('').join(' ')}
          </Text>
        ) : null}
        <Text style={[s.heroTitle, compact && s.heroTitleCompact]} numberOfLines={2}>
          {title}
        </Text>
        {it ? <Text style={s.heroMeta}>{[it.year, it.rating > 0 ? '★ ' + it.rating.toFixed(1) : ''].filter(Boolean).join('   ')}</Text> : null}
        {/* la descripción larga sube sola en su lugar (3 líneas; 2 con el foco en las filas): nunca baja hasta las filas */}
        {plot ? <ScrollingText key={compact ? 'c' : 'h'} text={plot} style={s.heroPlot} box={[s.heroPlotBox, { maxHeight: px(38) * (compact ? 2 : 3) }]} line={px(38)} /> : null}
      </View>
    </View>
  );
});

export default function Browse({ section, active = true, back = 0 }: { section: 'home' | 'series' | 'movies'; active?: boolean; back?: number }) {
  const nav = useNav();
  const st = useAppState();
  // el distribuidor puede no separar su contenido por plataformas
  const brandRev = useBrandRev();
  const platforms = features().platforms;
  const ready = section === 'home' ? st.loaded.vod || st.loaded.series : section === 'series' ? st.loaded.series : st.loaded.vod;

  // las filas del catálogo solo se rehacen cuando llega una lista nueva
  const base = useMemo(() => {
    if (!ready) return { rows: [] as Row[], hero: null as Item | null, heroes: [] as Item[] };
    return section === 'home' ? catalog.home(platforms) : catalog.browse(section === 'series' ? 'series' : 'vod');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, section, st.catalogRev, platforms, brandRev]);

  // «En vivo ahora» (solo con perfiles): se pregunta al panel cada ttl mientras Inicio está a la vista (con la app en
  // segundo plano no: sigue al volver)
  const [live, setLive] = useState<LiveCard[]>([]);
  useEffect(() => {
    if (section !== 'home' || !active || !liveTvOn()) return;
    let on = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      await whenVisible();
      if (!on) return;
      const r = await loadLiveCardsCached().catch(() => null);
      if (!on) return;
      setLive(r?.cards || []);
      timer = setTimeout(tick, (r?.ttl || 60) * 1000);
    };
    tick();
    return () => {
      on = false;
      if (timer) clearTimeout(timer);
    };
  }, [section, active, st.profile, st.loaded.live]);

  // Continuar viendo y Mi lista (del panel) solo en Inicio, después de las plataformas, con «Ver todo» al final
  const rows = useMemo(() => {
    const extra: Row[] = [];
    if (section === 'home') {
      const cont = continueItems(st.progress);
      if (cont.length) extra.push({ title: t('Continuar viendo'), type: 'poster', items: [...cont, { kind: 'more', key: 'continue', label: t('Ver todo'), color: '', extra: 'continue' }] });
      const f = favItems(st.favorites);
      if (f.length) extra.push({ title: t('Mi lista'), type: 'poster', items: [...f, { kind: 'more', key: 'mylist', label: t('Ver todo'), color: '', extra: 'mylist' }] });
    }
    const out = [...base.rows];
    // con partidos en vivo del panel las plataformas solo van (en su lugar de siempre, arriba) si se activaron en
    // Cuenta; mientras el panel contesta, lo de la última vez (no aparecen para irse después)
    if (section === 'home' && out.length && out[0].type === 'platform' && hidesPlatforms()) out.shift();
    const at = out.length && out[0].type === 'platform' ? 1 : 0;
    out.splice(at, 0, ...extra);
    // «En vivo ahora» después del Top 10 (sin Top 10, después de Continuar viendo y Mi lista)
    if (section === 'home' && live.length) {
      const top = out.findIndex(r => r.type === 'top10');
      out.splice(top >= 0 ? top + 1 : at + extra.length, 0, {
        title: t('En vivo ahora'),
        type: 'live',
        items: [...live.map(c => ({ kind: 'live' as const, key: c.id, label: c.solo ? c.ev : c.h + ' vs ' + c.a, color: '', live: c })), { kind: 'live' as const, key: 'go-sports', label: t('Ir a Deportes'), color: '', extra: 'sports' }],
      });
    }
    return out;
  }, [base, st.progress, st.favorites, section, live]);

  const progressOf = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of st.progress) {
      if (p.duration > 0) {
        const key = p.type === 'movie' ? 'vod' + digits(p.id) : 'series' + digits(p.type === 'episode' ? p.seriesId : p.seriesId || p.id);
        if (!map.has(key)) map.set(key, p.position / p.duration);
      }
    }
    return (it: Item) => map.get(it.kind + it.id);
  }, [st.progress]);

  // el destacado también busca su fondo (servidor y luego TMDB), como los títulos enfocados
  const [heroArtOf, setHeroArtOf] = useState<{ id: string; art: Art } | null>(null);
  useEffect(() => {
    const h = base.hero;
    if (!active || !h || h.backdrop || (h.kind !== 'vod' && h.kind !== 'series')) return;
    const known = savedArt(h);
    if (known) return setHeroArtOf({ id: h.kind + h.id, art: known });
    let live = true;
    heroArt(h, a => live && a && setHeroArtOf({ id: h.kind + h.id, art: a }));
    return () => {
      live = false;
    };
  }, [base.hero, active]);
  const firstHero = useMemo(() => {
    const h = base.hero;
    return h && heroArtOf && heroArtOf.id === h.kind + h.id ? withArt(h, heroArtOf.art) : h;
  }, [base.hero, heroArtOf]);
  // destacados que van pasando cada 8 s (como Roku): hasta 6 de los candidatos que tienen fondo horizontal, buscados
  // uno tras otro; mientras llega el primero queda el destacado de siempre
  const [heroes, setHeroes] = useState<Item[]>([]);
  const [heroIdx, setHeroIdx] = useState(0);
  useEffect(() => {
    if (!active) return;
    setHeroes([]);
    setHeroIdx(0);
    let live = true;
    const found: Item[] = [];
    heroArtList(
      base.heroes || [],
      (it, a) => {
        if (found.length >= 6 || !(it.backdrop || a?.backdrop)) return;
        found.push(a ? withArt(it, a) : it);
        setHeroes(found.slice());
      },
      () => live && found.length < 6,
    );
    return () => {
      live = false;
    };
  }, [base.heroes, active]);
  const hero = heroes.length ? heroes[heroIdx % heroes.length] : firstHero;
  const [inRows, setInRows] = useState(false);
  // recorriendo las filas el menú de arriba se esconde (Main), como Android TV
  useEffect(() => {
    if (active) setMenuHidden(inRows);
  }, [active, inRows]);
  useEffect(() => () => setMenuHidden(false), []);
  // cambia de destacado cada 8 s solo con la portada a la vista (no recorriendo las filas)
  useEffect(() => {
    if (!active || inRows || heroes.length < 2) return;
    const id = setInterval(() => setHeroIdx(i => (i + 1) % heroes.length), 8000);
    return () => clearInterval(id);
  }, [active, inRows, heroes.length]);
  // solo importa si es la primera fila (arriba vuelve a los botones): guardar el número volvía a dibujar Inicio en cada fila
  const [firstRow, setFirstRow] = useState(true);
  const infoSetter = useRef<(i: Info) => void>(() => {});
  const setInfo = useCallback((i: Info) => infoSetter.current(i), []);
  // el fondo del destacado puede llegar con el foco ya en las filas: ahí la portada sigue mostrando lo enfocado
  const inRowsRef = useRef(false);
  inRowsRef.current = inRows;
  useEffect(() => {
    if (!inRowsRef.current) setInfo({ item: hero });
  }, [hero]);
  const list = useRef<StackHandle>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const artTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // título enfocado (la respuesta del fondo solo se usa si sigue enfocado)
  const focused = useRef<Item | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    if (artTimer.current) clearTimeout(artTimer.current);
  }, []);

  // dónde empieza cada fila (alto fijo por tipo) y el final
  const offsets = useMemo(() => {
    const out: number[] = [];
    let y = 0;
    for (const r of rows) {
      out.push(y);
      y += rowHeight(r);
    }
    out.push(y);
    return out;
  }, [rows]);

  // foco en una tarjeta: su fila queda arriba y la portada muestra lo enfocado cuando el foco se detiene
  const onFocusAt = useCallback(
    (i: number, x: Item | Special) => {
      setInRows(true);
      setFirstRow(i === 0);
      // sin animación: al bajar o subir de fila el salto es inmediato (la animación hacía lenta la navegación)
      list.current?.scrollTo(offsets[i] || 0);
      if (timer.current) clearTimeout(timer.current);
      if (artTimer.current) clearTimeout(artTimer.current);
      focused.current = isItem(x) ? x : null;
      timer.current = setTimeout(() => {
        if (isItem(x)) {
          // como Roku: la portada cambia al título enfocado; sin fondo propio se busca (servidor y luego TMDB) tras una
          // pausa breve, y lo ya encontrado sale al instante
          const known = x.backdrop ? null : savedArt(x);
          setInfo({ item: known ? withArt(x, known) : x });
          if (!x.backdrop && !known && (x.kind === 'vod' || x.kind === 'series')) {
            artTimer.current = setTimeout(
              () =>
                heroArt(x, a => {
                  if (a && focused.current === x) setInfo({ item: withArt(x, a) });
                }),
              350,
            );
          }
        }
        else if (x.kind === 'live' && x.extra === 'sports') setInfo({ item: null, title: t('Ir a Deportes'), plot: t('Toda la agenda de hoy y mañana') });
        else if (x.kind === 'live' && x.live) {
          const c = x.live;
          const score = c.soon || !(c.hs || c.as) ? '' : '   ' + c.hs + ' - ' + c.as;
          setInfo({ item: null, title: c.solo ? c.ev : c.h && c.a ? c.h + ' vs ' + c.a : c.h, plot: [c.solo ? c.spl : '', c.lg, (c.soon ? t('Empieza') + ' ' : t('EN VIVO') + ' ') + liveClock(c, t('Descanso')) + (c.solo ? '' : score), c.best.name].filter(Boolean).join('  ·  '), live: c });
        }
        else if (x.kind === 'platform') setInfo({ item: null, title: x.label, plot: t('Todo el contenido de {x}: películas y series detectadas en tus categorías.', { x: x.label }) });
        else if (x.kind === 'genre') {
          const f = x.feat;
          const known = f && !f.backdrop ? savedArt(f) : null;
          const feat = f && known ? withArt(f, known) : f;
          const plot = t('Películas y series de {x}.', { x: x.label }) + (f ? '   ·   ' + t('Destacado: {x}', { x: f.name }) : '');
          setInfo({ item: null, title: x.label, plot, feat });
          // su imagen horizontal (servidor o TMDB), como con las carátulas
          focused.current = f || null;
          if (f && !f.backdrop && !known) artTimer.current = setTimeout(() => heroArt(f, a => a && focused.current === f && setInfo({ item: null, title: x.label, plot, feat: withArt(f, a) })), 350);
        }
        else setInfo({ item: null, title: rows[i]?.title || x.label, plot: t('Ver todo el contenido de esta fila.') });
      }, 300);
    },
    [offsets, rows, setInfo],
  );

  // los botones de la portada: vuelve el destacado y las filas bajan
  const toHero = () => {
    if (timer.current) clearTimeout(timer.current);
    setInRows(false);
    setFirstRow(true);
    setInfo({ item: hero });
    list.current?.scrollTo(0);
  };
  // Atrás desde las filas (Main): como Android, el contenido vuelve a la portada mientras el menú baja con el foco
  const toHeroRef = useRef(toHero);
  toHeroRef.current = toHero;
  useEffect(() => {
    if (back > 0) toHeroRef.current();
  }, [back]);

  const selectItem = useCallback((it: Item) => openItem(nav, it), [nav]);
  // un partido de «En vivo ahora»: el menú de canales (como en Deportes), no solo la primera coincidencia
  const [liveMenu, setLiveMenu] = useState<LiveCard | null>(null);
  const selectSpecial = useCallback((sp: Special) => (sp.kind === 'live' && sp.live ? setLiveMenu(sp.live) : openSpecial(nav, sp)), [nav]);
  const rowKey = useCallback((i: number) => rows[i].title + i, [rows]);
  const renderRow = useCallback((i: number) => (
    <RowView row={rows[i]} rowIndex={i} onItem={selectItem} onSpecial={selectSpecial} onFocusRow={onFocusAt} progressOf={progressOf} />
  ), [rows, selectItem, selectSpecial, onFocusAt, progressOf]);

  if (!ready) return <Spinner label={st.error || t('Cargando el catálogo…')} />;
  if (!rows.length) return <Message text={t('No hay contenido para mostrar.')} />;

  const fav = hero ? isFav(hero.kind, hero.id) : false;
  // arriba desde la primera fila vuelve a los botones; desde las demás, a la fila de arriba
  const btnsFocusable = !inRows || firstRow;

  return (
    <View style={s.root}>
      <Billboard hero={hero} compact={inRows} bind={infoSetter} />
      {!inRows && heroes.length > 1 ? (
        <View style={s.dots} pointerEvents="none">
          {heroes.map((h, i) => (
            <View key={h.kind + h.id} style={[s.dot, i === heroIdx % heroes.length && s.dotOn]} />
          ))}
        </View>
      ) : null}
      {hero ? (
        <View style={[s.btns, inRows && s.btnsHidden]}>
          <Button
            label={t('Reproducir')}
            icon="▶"
            primary
            preferred
            disabled={!btnsFocusable}
            onFocus={toHero}
            onPress={() => (hero.kind === 'vod' ? playMovie(nav, hero, hero.ext) : openItem(nav, hero))}
          />
          <Button label={t('Más información')} icon="ⓘ" disabled={!btnsFocusable} onFocus={toHero} onPress={() => openItem(nav, hero)} />
          <Button
            label={fav ? t('En mi lista') : t('Mi lista')}
            icon={fav ? '✓' : '+'}
            last
            disabled={!btnsFocusable}
            onFocus={toHero}
            onPress={() => toggleFav(hero.kind, hero.id, hero.name, hero.poster, hero.cat)}
          />
        </View>
      ) : null}
      <View style={[s.rowsBox, { top: px(inRows || !hero ? ROWS_IN : ROWS_HERO) }]}>
        <RowStack ref={list} tops={offsets} pad={px(600)} keyOf={rowKey} row={renderRow} />
      </View>
      {liveMenu ? <LiveMenu c={liveMenu} onClose={() => setLiveMenu(null)} /> : null}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    root: { flex: 1 },
    hero: { position: 'absolute', left: 0, top: 0, right: 0, height: px(1080) },
    heroImg: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
    dots: { position: 'absolute', right: SIDE, top: px(738), flexDirection: 'row' },
    dot: { width: px(14), height: px(14), borderRadius: px(7), marginLeft: px(10), backgroundColor: 'rgba(255,255,255,0.35)' },
    dotOn: { backgroundColor: '#fff', width: px(30) },
    heroDim: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: 0.45 },
    // degradados como Roku (izquierda 1500×1080 al 92 %, abajo 1920×520 desde la fila 560) con el color de fondo del
    // tema (el del distribuidor o el original). Con ancho y alto fijos: Vega dibuja las imágenes del paquete a su tamaño
    // real (4 px) si solo se estiran con left/right/top/bottom, y la portada quedaba sin degradado
    // capa propia (como el fondo y el texto): cambiar el título no vuelve a dibujar el fondo ni los degradados
    heroShades: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, willChange: 'transform' } as any,
    heroGrad: { position: 'absolute', left: 0, top: px(560), width: px(1920), height: px(520) },
    heroShade: { position: 'absolute', left: 0, top: 0, width: px(1500), height: px(1080), opacity: 0.92 },
    side: { position: 'absolute', right: SIDE, top: px(150), width: px(427), height: px(640), borderRadius: px(8) },
    sideCompact: { top: px(120), width: px(260), height: px(390) },
    // alto fijo: el texto nunca llega a los botones (700) ni a las filas (560 con el foco en ellas)
    heroText: { position: 'absolute', left: SIDE, top: px(230), width: px(980), height: px(450), overflow: 'hidden', willChange: 'transform' } as any,
    heroTextCompact: { top: px(140), width: px(1100), height: px(400) },
    heroKind: { color: C.sub, fontSize: px(24), fontWeight: '800', marginBottom: px(8), flexShrink: 0 },
    heroMark: { color: C.red, fontSize: px(44), fontWeight: '900' },
    heroTitle: { color: C.text, fontSize: px(76), fontWeight: '900', lineHeight: px(84), flexShrink: 0 },
    heroTitleCompact: { fontSize: px(58), lineHeight: px(66) },
    heroMeta: { color: C.green, fontSize: px(28), fontWeight: '700', marginTop: px(12), flexShrink: 0 },
    heroPlot: { color: C.text, fontSize: px(28), lineHeight: px(38) },
    heroPlotBox: { marginTop: px(16) },
    btns: { position: 'absolute', left: SIDE, top: px(700), flexDirection: 'row' },
    // recorriendo las filas los botones no se ven (siguen arriba para volver a ellos desde la primera fila)
    btnsHidden: { top: px(440), opacity: 0 },
    rowsBox: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  }),
);
