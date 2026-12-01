// Ficha de película o serie: sinopsis, reparto, temporadas, episodios y "Más títulos como este".
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { openItem, playEpisodes, playMovie } from '../actions';
import { CastMember, castFor, overviewFor, searchArt } from '../api/tmdb';
import { warmStop, warmVideo as warmPlay } from '../player/warm';
import { idxWarmHold } from '../player/idxwarm';
import { setLineMax } from '../player/readahead';
import { Episode, episodeUrl, lineFree, movieUrl, SeriesInfo, seriesInfo, VodInfo, vodInfo } from '../api/xtream';
import { warmTracks } from '../api/media';
import { Button, Focusable } from '../components/ui';
import { RowView } from '../components/Tiles';
import { ChainImage, useImagesOff } from '../components/ChainImage';
import { backdropSources, posterSources } from '../lib/images';
import { catalog, Item } from '../data/catalog';
import { savedArt } from '../data/heroart';
import { useNav } from '../nav';
import { getState, isFav, playHintFor, progressEpisodeId, progressMovie, progressSeries, resumePosition, showNotice, toggleFav, useAppSelector } from '../state';
import { t } from '../lib/i18n';
import { alpha, C, px, SIDE, themed } from '../theme';

const episodeLayout = (_: ArrayLike<Episode> | null | undefined, index: number) => {
  const length = px(400) + px(22);
  return { length, offset: SIDE + length * index, index };
};

const actorLayout = (_: ArrayLike<CastMember> | null | undefined, index: number) => {
  const length = px(170) + px(26);
  return { length, offset: SIDE + length * index, index };
};

function DetailScreen({ item, active }: { item: Item; active: boolean }) {
  const nav = useNav();
  // debajo del reproductor: sin las imágenes de los capítulos ni de los actores (2.8.0, ChainImage.tsx)
  const imgOff = useImagesOff();
  // el avance y Mi lista (botones Continuar / Mi lista y la barra de cada episodio); antes cualquier cambio del estado
  const progress = useAppSelector(x => x.progress);
  useAppSelector(x => x.favorites);
  const [vod, setVod] = useState<VodInfo | null>(null);
  const [ser, setSer] = useState<SeriesInfo | null>(null);
  const [season, setSeason] = useState(0);
  const [loading, setLoading] = useState(true);
  const [cast, setCast] = useState<CastMember[]>([]);
  // sinopsis de TMDB en el idioma de la app (en español queda la del servidor)
  const [tmdbPlot, setTmdbPlot] = useState('');

  useEffect(() => {
    const s = getState().session;
    if (!s) return;
    let alive = true;
    (item.kind === 'series' ? seriesInfo(s, item.id).then(r => alive && setSer(r)) : vodInfo(s, item.id).then(r => alive && setVod(r))).finally(
      () => alive && setLoading(false),
    );
    return () => {
      alive = false;
    };
  }, [item]);

  // temporada del último episodio visto
  const resumeEp = item.kind === 'series' ? progressSeries(item.id) : undefined;
  const resumeId = progressEpisodeId(resumeEp);
  const episodeAt = resumePosition(resumeEp);
  useEffect(() => {
    if (!ser || !resumeId) return;
    const idx = ser.seasons.findIndex(x => x.episodes.some(e => e.id === resumeId));
    if (idx >= 0) setSeason(idx);
  }, [ser, resumeId]);

  const info = item.kind === 'series' ? ser : vod;

  // idiomas del video que se va a ver, pedidos apenas se abre la ficha (como Roku): al pulsar Reproducir ya se saben y
  // empieza con el idioma elegido. Película: la de la ficha; serie: el episodio de Continuar o el primero
  useEffect(() => {
    const s = getState().session;
    if (!active || !s || loading) return;
    if (item.kind !== 'series') {
      warmTracks(movieUrl(s, item.id, vod?.ext || item.ext));
      warmVideo(movieUrl(s, item.id, vod?.ext || item.ext), resumePosition(progressMovie(item.id)));
      return;
    }
    if (!ser || !ser.seasons.length) return;
    const want = resumeId;
    const ep = (want && ser.seasons.flatMap(x => x.episodes).find(e => e.id === want)) || ser.seasons[0].episodes[0];
    if (ep) warmTracks(episodeUrl(s, ep.id, ep.ext));
    if (ep) warmVideo(episodeUrl(s, ep.id, ep.ext), resumeId === ep.id ? episodeAt : 0, ep.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, item, loading, ser, vod, resumeId, episodeAt]);
  // el índice del video que se va a ver, leído mientras se mira la ficha (warm.ts): al pulsar Reproducir solo falta el
  // video. Empieza cuando la ficha (o el capítulo enfocado) lleva 1,2 s; al salir de la ficha se corta
  const idxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warmVideo = (url: string, at: number, id = '') => {
    if (idxTimer.current) clearTimeout(idxTimer.current);
    const hint = item.kind === 'series' ? playHintFor('episode', id, item.id) : playHintFor('movie', item.id, '');
    idxTimer.current = setTimeout(() => {
      setLineMax(Number(getState().session?.max) || 0);
      const ses = getState().session;
      // (2.6.8: líneas de una conexión, solo con la línea libre)
      warmPlay(url, at > 5 ? at : 0, hint, ses ? lineFree(ses) : undefined);
    }, 1200);
  };
  useEffect(() => {
    if (!active) return;
    idxWarmHold(true);
    return () => {
      if (idxTimer.current) clearTimeout(idxTimer.current);
      idxWarmHold(false);
    };
  }, [active]);
  useEffect(() => warmStop, []);
  // el episodio que se queda enfocado un momento también
  const warmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (warmTimer.current) clearTimeout(warmTimer.current);
  }, [active]);
  const warmEp = (id: string, ext: string) => {
    if (!active) return;
    if (warmTimer.current) clearTimeout(warmTimer.current);
    warmTimer.current = setTimeout(() => {
      const s = getState().session;
      if (s) warmTracks(episodeUrl(s, id, ext));
      if (s) warmVideo(episodeUrl(s, id, ext), resumeId === id ? episodeAt : 0, id);
    }, 600);
  };

  // reparto con foto (TMDB): al elegir a alguien se abre su filmografía en el servidor
  useEffect(() => {
    if (loading) return;
    let alive = true;
    setCast([]);
    setTmdbPlot('');
    castFor(item, info?.tmdb || '', info?.year || item.year).then(c => alive && setCast(c));
    overviewFor(item, info?.tmdb || '', info?.year || item.year).then(p => alive && setTmdbPlot(p));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, loading]);
  // sin fondo del servidor ni guardado (p. ej. abierta desde Buscar, sin pasar por la portada de Inicio): el de TMDB
  // por el título, como hace la portada; antes quedaba la carátula borrosa de fondo
  const [tmdbWide, setTmdbWide] = useState('');
  useEffect(() => {
    setTmdbWide('');
    if (loading || info?.backdrop || item.backdrop || savedArt(item)?.backdrop) return;
    let alive = true;
    searchArt(item, info?.year || item.year)
      .then(a => alive && a?.backdrop && setTmdbWide(a.backdrop))
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, loading]);
  // fondo horizontal: el del servidor, el que ya encontró la portada (servidor o TMDB), el de TMDB o, si no hay, la carátula
  const wide = info?.backdrop || item.backdrop || savedArt(item)?.backdrop || tmdbWide;
  const backdrop = wide || info?.poster || item.poster;
  const bdSrc = useMemo(
    () => (wide ? backdropSources(wide) : posterSources(item.kind, info?.poster || item.poster, item.name, item.year, item.tm)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [info, item, wide],
  );
  const fav = isFav(item.kind, item.id);

  const similar = useMemo(() => {
    // solo los primeros de la categoría (antes se armaba la categoría entera, miles de fichas)
    const list = catalog.grid('cat', item.cat, item.kind === 'series' ? 'series' : 'vod', 31).filter(x => x.id !== item.id);
    return list.slice(0, 30);
  }, [item]);

  const movieProg = item.kind === 'vod' ? progressMovie(item.id) : undefined;
  const canResume = resumePosition(movieProg) > 0;
  const eps = ser?.seasons[season]?.episodes || [];
  const episodeProgress = useMemo(() => {
    const byId = new Map<string, (typeof progress)[number]>();
    if (item.kind === 'series') {
      for (const p of progress) {
        const id = progressEpisodeId(p);
        if (id && !byId.has(id)) byId.set(id, p);
      }
    }
    return byId;
  }, [item.kind, progress]);

  const playSeries = () => {
    if (!ser || !ser.seasons.length) return;
    if (episodeAt && resumeId) {
      for (const sn of ser.seasons) {
        const i = sn.episodes.findIndex(e => e.id === resumeId);
        if (i >= 0) {
          playEpisodes(nav, item, sn.episodes, i, episodeAt);
          return;
        }
      }
    }
    playEpisodes(nav, item, ser.seasons[0].episodes, 0, 0);
  };

  const meta = [info?.year || item.year, (info?.rating || '') !== '' && Number(info?.rating) > 0 ? '★ ' + Number(info?.rating).toFixed(1) : item.rating > 0 ? '★ ' + item.rating.toFixed(1) : '', vod?.duration || '', ser ? (ser.seasons.length === 1 ? t('1 temporada') : t('{n} temporadas', { n: ser.seasons.length })) : '']
    .filter(Boolean)
    .join('   ');

  return (
    <View style={s.root}>
      {/* como Roku: la imagen arriba a la derecha (1440×810), color liso a la izquierda con degradado sobre la imagen,
          degradado abajo y color liso debajo; los textos se leen sobre cualquier imagen */}
      {backdrop || bdSrc.length ? <ChainImage sources={bdSrc} style={s.bg} resizeMode="cover" blurRadius={wide ? undefined : 18} /> : null}
      <Image source={require('../../assets/image/grad_left.png')} style={[s.bgLeft, { tintColor: C.bg }]} resizeMode="stretch" />
      <View style={s.bgSolidLeft} />
      <Image source={require('../../assets/image/grad_bottom.png')} style={[s.bgBottom, { tintColor: C.bg }]} resizeMode="stretch" />
      <View style={s.bgSolidBottom} />
      <ScrollView contentContainerStyle={{ paddingBottom: px(80) }}>
        <View style={s.head}>
          <Text style={s.title} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={s.meta}>{meta}</Text>
          {info?.genre ? <Text style={s.genre}>{info.genre}</Text> : null}
          <Text style={s.plot} numberOfLines={5}>
            {tmdbPlot || info?.plot || item.plot || (loading ? t('Cargando…') : '')}
          </Text>
          {info?.cast && !cast.length ? (
            <Text style={s.small} numberOfLines={2}>
              {t('Reparto:')} {info.cast}
            </Text>
          ) : null}
          {info?.director ? <Text style={s.small}>{t('Dirección:')} {info.director}</Text> : null}
          <View style={s.btns}>
            {item.kind === 'vod' ? (
              <>
                <Button label={canResume ? t('Continuar') : t('Reproducir')} icon="▶" primary preferred onPress={() => playMovie(nav, item, vod?.ext || item.ext, false, vod?.duration)} />
                {canResume ? <Button label={t('Desde el inicio')} icon="↺" onPress={() => playMovie(nav, item, vod?.ext || item.ext, true, vod?.duration)} /> : null}
              </>
            ) : (
              <Button label={episodeAt && resumeId ? t('Continuar') : t('Reproducir')} icon="▶" primary preferred onPress={playSeries} />
            )}
            <Button label={fav ? t('En mi lista') : t('Mi lista')} icon={fav ? '✓' : '+'} last onPress={() => toggleFav(item.kind, item.id, item.name, item.poster, item.cat)} />
          </View>
        </View>

        {ser && ser.seasons.length ? (
          <View>
            <FlatList
              horizontal
              data={ser.seasons}
              keyExtractor={x => String(x.season)}
              contentContainerStyle={{ paddingHorizontal: SIDE }}
              style={{ marginTop: px(30) }}
              initialNumToRender={8}
              maxToRenderPerBatch={5}
              windowSize={5}
              renderItem={({ item: sn, index }) => (
                <Focusable onFocus={() => setSeason(index)} onPress={() => setSeason(index)} style={f => [s.season, index === season && s.seasonOn, f && s.seasonF]}>
                  {f => <Text style={[s.seasonText, f && { color: C.onFocus }]}>{t('Temporada {n}', { n: sn.season })}</Text>}
                </Focusable>
              )}
            />
            <FlatList
              horizontal
              data={eps}
              keyExtractor={e => e.id}
              contentContainerStyle={{ paddingHorizontal: SIDE, paddingRight: px(200) }}
              style={{ marginTop: px(16) }}
              initialNumToRender={6}
              maxToRenderPerBatch={4}
              windowSize={3}
              getItemLayout={episodeLayout}
              renderItem={({ item: e, index }) => {
                const p = episodeProgress.get(e.id);
                const image = e.image || item.poster;
                return (
                  <Focusable onFocus={() => warmEp(e.id, e.ext)} onPress={() => playEpisodes(nav, item, eps, index, resumePosition(p))} style={f => [s.ep, f && s.epF]}>
                    <View style={s.epImgBox}>
                      {image && !imgOff ? <ChainImage sources={[image]} style={s.epImg} resizeMode="cover" /> : null}
                      {p && p.duration > 0 ? (
                        <View style={s.bar}>
                          <View style={[s.barFill, { width: `${Math.min(100, (p.position / p.duration) * 100)}%` }]} />
                        </View>
                      ) : null}
                    </View>
                    <Text style={s.epTitle} numberOfLines={1}>
                      {e.num}. {e.title || t('Episodio {n}', { n: e.num })}
                    </Text>
                    {e.plot ? (
                      <Text style={s.epPlot} numberOfLines={2}>
                        {e.plot}
                      </Text>
                    ) : null}
                  </Focusable>
                );
              }}
            />
          </View>
        ) : null}

        {cast.length ? (
          <View style={{ marginTop: px(30) }}>
            <Text style={s.rowTitle}>{t('Reparto')}</Text>
            <FlatList
              horizontal
              data={cast}
              keyExtractor={a => String(a.id)}
              // aire arriba y abajo: la foto enfocada crece y su borde se cortaba contra el borde de la fila
              contentContainerStyle={{ paddingHorizontal: SIDE, paddingRight: px(200), paddingTop: px(16), paddingBottom: px(8) }}
              initialNumToRender={10}
              maxToRenderPerBatch={6}
              windowSize={3}
              getItemLayout={actorLayout}
              renderItem={({ item: a }) => (
                <Focusable onPress={() => nav.push({ name: 'actor', personId: a.id, actorName: a.name })} style={s.actor}>
                  {f => (
                    <>
                      <View style={[s.actorImgBox, f && s.actorImgF]}>
                        {a.photo && !imgOff ? <ChainImage sources={[a.photo]} style={s.actorImg} resizeMode="cover" /> : <Text style={s.actorInitial}>{a.name.slice(0, 1)}</Text>}
                      </View>
                      <Text style={[s.actorName, f && { color: C.text }]} numberOfLines={2}>
                        {a.name}
                      </Text>
                      {a.character ? (
                        <Text style={s.actorChar} numberOfLines={1}>
                          {a.character}
                        </Text>
                      ) : null}
                    </>
                  )}
                </Focusable>
              )}
            />
          </View>
        ) : null}

        {similar.length ? (
          <View style={{ marginTop: px(30) }}>
            <RowView row={{ title: t('Más títulos como este'), type: 'poster', items: similar }} onItem={it => openItem(nav, it)} onSpecial={() => {}} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg },
    // medidas de Roku (DetailView.xml); ancho y alto fijos: Vega dibuja las imágenes del paquete a su tamaño real si solo
    // se estiran
    bg: { position: 'absolute', left: px(480), top: 0, width: px(1440), height: px(810) },
    bgLeft: { position: 'absolute', left: px(480), top: 0, width: px(900), height: px(810) },
    bgSolidLeft: { position: 'absolute', left: 0, top: 0, width: px(481), height: px(810), backgroundColor: C.bg },
    bgBottom: { position: 'absolute', left: 0, top: px(400), width: px(1920), height: px(420) },
    bgSolidBottom: { position: 'absolute', left: 0, top: px(810), width: px(1920), height: px(1200), backgroundColor: C.bg },
    head: { paddingLeft: SIDE, paddingTop: px(110), width: px(1300) },
    title: { color: C.text, fontSize: px(72), fontWeight: '900' },
    meta: { color: C.green, fontSize: px(28), fontWeight: '700', marginTop: px(12) },
    genre: { color: C.sub, fontSize: px(26), marginTop: px(8) },
    plot: { color: C.text, fontSize: px(30), lineHeight: px(42), marginTop: px(18) },
    small: { color: C.sub, fontSize: px(24), marginTop: px(10) },
    btns: { flexDirection: 'row', marginTop: px(34) },
    season: { paddingHorizontal: px(26), height: px(56), borderRadius: px(28), justifyContent: 'center', marginRight: px(14), backgroundColor: alpha(C.text, 0.12), borderWidth: px(3), borderColor: 'transparent' },
    seasonOn: { borderColor: C.red },
    seasonF: { backgroundColor: C.focus },
    seasonText: { color: C.text, fontSize: px(26), fontWeight: '700' },
    ep: { width: px(400), marginRight: px(22), borderWidth: px(4), borderColor: 'transparent', borderRadius: px(8), padding: px(4) },
    epF: { borderColor: C.focus, transform: [{ scale: 1.05 }] },
    epImgBox: { width: '100%', height: px(220), backgroundColor: C.card, borderRadius: px(6), overflow: 'hidden' },
    epImg: { width: '100%', height: '100%' },
    epTitle: { color: C.text, fontSize: px(26), fontWeight: '700', marginTop: px(10) },
    epPlot: { color: C.sub, fontSize: px(22), marginTop: px(4) },
    bar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: px(7), backgroundColor: alpha(C.text, 0.35) },
    barFill: { height: '100%', backgroundColor: C.red },
    rowTitle: { color: C.text, fontSize: px(34), fontWeight: '800', marginLeft: SIDE, marginBottom: px(14) },
    actor: { width: px(170), marginRight: px(26), alignItems: 'center' },
    actorImgBox: { width: px(140), height: px(140), borderRadius: px(70), overflow: 'hidden', backgroundColor: C.card, borderWidth: px(4), borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
    actorImgF: { borderColor: C.focus, transform: [{ scale: 1.08 }] },
    actorImg: { width: '100%', height: '100%' },
    actorInitial: { color: C.text, fontSize: px(56), fontWeight: '800' },
    actorName: { color: C.sub, fontSize: px(22), fontWeight: '700', marginTop: px(10), textAlign: 'center' },
    actorChar: { color: C.dim, fontSize: px(20), marginTop: px(2), textAlign: 'center' },
  }),
);

// perfil infantil: lo que no pasa el filtro no se abre aunque llegue por otro camino (Continuar viendo de otro equipo,
// la página de un actor…): vuelve a la pantalla anterior
export default function Detail({ item, active }: { item: Item; active: boolean }) {
  const nav = useNav();
  const blocked = !catalog.allowed(item.kind, item.id);
  React.useEffect(() => {
    if (!active || !blocked) return;
    showNotice(t('No disponible en este perfil'));
    nav.pop();
  }, [active, blocked, nav]);
  return blocked ? null : <DetailScreen item={item} active={active} />;
}
