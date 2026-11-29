// Guía dentro del canal (◀ en un canal), como Android TV y Roku: tres columnas sobre el video. A la izquierda los
// canales de la carpeta con lo que da cada uno ahora (amarillo; «Sin información» sin guía) y su avance; al centro la
// programación del canal enfocado y a la derecha el recuadro con la descripción. ▶ sobre un canal abre su guía: los
// programas del día, la columna de días (de ayer a pasado mañana) y la descripción del elegido; ◀ o Atrás vuelven.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, StyleSheet, Text, View } from 'react-native';
import { HWEvent, useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { EpgEntry } from '../api/xtream';
import { catalog, Item } from '../data/catalog';
import { dayStart, fullCached, fullGuide, GuideCh, nowOf, panelBatch, panelCached } from '../data/liveGuide';
import { lang, t } from '../lib/i18n';
import { clock, nowSec } from '../lib/util';
import { getState } from '../state';
import { alpha, C, px, themed } from '../theme';
import { ChannelLogo, Focusable } from './ui';

const YELLOW = '#FFD54F';
const ROW = 112;
const PROG = 76;
const WD: Record<string, string[]> = {
  es: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  pt: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'],
  fr: ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'],
};
const MO: Record<string, string[]> = {
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  fr: ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'],
};

function lng(): string {
  return WD[lang()] ? lang() : 'es';
}

// «mié 25 nov»
function dayDate(sec: number): string {
  const d = new Date(sec * 1000);
  return WD[lng()][d.getDay()] + ' ' + d.getDate() + ' ' + MO[lng()][d.getMonth()];
}

// Hoy / Mañana / Ayer; los demás días, «mié 25 nov»
function dayLabel(sec: number, now: number): string {
  const diff = Math.round((dayStart(sec) - dayStart(now)) / 86400);
  if (diff === 0) return t('Hoy');
  if (diff === 1) return t('Mañana');
  if (diff === -1) return t('Ayer');
  return dayDate(sec);
}

// columna de días: arriba Hoy / Mañana / Ayer o el día de la semana, abajo «25 nov»
function dayName(sec: number, now: number): string {
  const diff = Math.round((dayStart(sec) - dayStart(now)) / 86400);
  if (diff >= -1 && diff <= 1) return dayLabel(sec, now);
  const w = WD[lng()][new Date(sec * 1000).getDay()];
  return w.charAt(0).toUpperCase() + w.slice(1);
}

function dayShort(sec: number): string {
  const d = new Date(sec * 1000);
  return d.getDate() + ' ' + MO[lng()][d.getMonth()];
}

function guideCh(c: Item): GuideCh {
  return { id: c.id, epg: c.epg, name: c.name };
}

// lista de filas de alto fijo que mueve la app al cambiar el foco (una fila de margen arriba y abajo), como en Vega
function useScroller(rowH: number, count: number, start: number) {
  const ref = useRef<FlatList<any>>(null);
  const y = useRef(start * rowH);
  const view = useRef(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    view.current = e.nativeEvent.layout.height;
  }, []);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    y.current = e.nativeEvent.contentOffset.y;
  }, []);
  const show = useCallback(
    (i: number) => {
      if (!view.current) return;
      const top = i * rowH;
      let to = y.current;
      if (top - rowH < to) to = top - rowH;
      else if (top + 2 * rowH > to + view.current) to = top + 2 * rowH - view.current;
      to = Math.max(0, Math.min(to, count * rowH - view.current));
      if (to === y.current) return;
      y.current = to;
      ref.current?.scrollToOffset({ offset: to, animated: false });
    },
    [rowH, count],
  );
  return { ref, onLayout, onScroll, show };
}

function Bar({ p, now, style }: { p: EpgEntry; now: number; style?: any }) {
  const pct = p.e > p.s ? Math.max(0, Math.min(100, ((now - p.s) / (p.e - p.s)) * 100)) : 0;
  return (
    <View style={[s.bar, style]}>
      <View style={[s.barIn, { width: `${pct}%` as `${number}%` }]} />
    </View>
  );
}

const ChCell = memo(function ChCell({ c, i, playing, pref, cur, now, focus, pick }: { c: Item; i: number; playing: boolean; pref: boolean; cur?: EpgEntry; now: number; focus: (i: number) => void; pick: (i: number) => void }) {
  return (
    <Focusable preferred={pref} onFocus={() => focus(i)} onPress={() => pick(i)} style={f => [s.ch, playing && s.chOn, f && s.chF]}>
      <ChannelLogo uri={c.poster} style={s.chLogo} />
      <View style={s.chText}>
        <Text style={s.chName} numberOfLines={1}>
          {i + 1}  {c.name}
        </Text>
        <Text style={[s.chProg, !cur && s.dim]} numberOfLines={1}>
          {cur ? cur.t : t('Sin información')}
        </Text>
        {cur ? <Bar p={cur} now={now} style={s.chBar} /> : null}
      </View>
      {playing ? <View style={s.dot} /> : null}
    </Focusable>
  );
});

function Header({ c, n, folder }: { c: Item; n: number; folder: string }) {
  return (
    <View style={s.head}>
      <ChannelLogo uri={c.poster} style={s.headLogo} />
      <View style={s.headText}>
        <Text style={s.headName} numberOfLines={1}>
          {n}  {c.name}
        </Text>
        {folder ? (
          <Text style={s.headFolder} numberOfLines={1}>
            {folder}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Desc({ p, now, style }: { p?: EpgEntry; now: number; style?: any }) {
  if (!p)
    return (
      <View style={[s.card, style]}>
        <Text style={s.dimText}>{t('Sin información')}</Text>
      </View>
    );
  const live = p.s <= now && now < p.e;
  return (
    <View style={[s.card, style]}>
      <Text style={s.cardTitle} numberOfLines={3}>
        {p.t}
      </Text>
      <Text style={s.cardTime}>{(live ? '' : dayLabel(p.s, now) + '  ') + clock(p.s) + ' — ' + clock(p.e)}</Text>
      {live ? (
        <View style={s.cardRow}>
          <Bar p={p} now={now} style={s.cardBar} />
          <Text style={s.cardLeft}>{Math.max(1, Math.round((p.e - now) / 60))} min</Text>
        </View>
      ) : null}
      {p.d ? (
        <Text style={s.cardPlot} numberOfLines={12}>
          {p.d}
        </Text>
      ) : null}
    </View>
  );
}

function Preview({ g, now }: { g?: EpgEntry[]; now: number }) {
  if (!g) return <Text style={s.dimText}>{t('Cargando guía…')}</Text>;
  const next = g.filter(e => e.e > now).slice(0, 14);
  if (!next.length) return <Text style={s.dimText}>{t('Sin información')}</Text>;
  let last = dayStart(now);
  const out: React.ReactNode[] = [];
  for (const p of next) {
    const d = dayStart(p.s);
    if (d !== last) {
      last = d;
      out.push(
        <Text key={'d' + d} style={s.pvDay}>
          {dayLabel(p.s, now)}
        </Text>,
      );
    }
    const live = p.s <= now && now < p.e;
    out.push(
      <View key={p.s} style={s.pvRow}>
        <Text style={[s.pvTime, live && s.yellow]} numberOfLines={1}>
          {clock(p.s)}
        </Text>
        <Text style={[s.pvTitle, live && s.pvLive]} numberOfLines={1}>
          {p.t}
        </Text>
      </View>,
    );
  }
  return <View style={s.pv}>{out}</View>;
}

const ProgCell = memo(function ProgCell({ p, j, now, pref, focus, pick }: { p: EpgEntry; j: number; now: number; pref: boolean; focus: (j: number) => void; pick: () => void }) {
  const live = p.s <= now && now < p.e;
  const past = p.e <= now;
  return (
    <Focusable preferred={pref} onFocus={() => focus(j)} onPress={pick} style={f => [s.prog, live && s.chOn, f && s.chF]}>
      <Text style={[s.progTime, live && s.yellow, past && s.dim]} numberOfLines={1}>
        {clock(p.s)}
      </Text>
      {live ? <Text style={s.liveTag}>▶ {t('EN VIVO')}</Text> : null}
      <Text style={[s.progTitle, live && s.pvLive, past && s.dim]} numberOfLines={1}>
        {p.t}
      </Text>
    </Focusable>
  );
});

type Props = { channels: Item[]; index: number; epg: EpgEntry[]; guideFor: number; setGuideFor: (i: number) => void; onPlay: (i: number) => void };

export default function LiveGuidePanel({ channels, index, epg, guideFor, setGuideFor, onPlay }: Props) {
  const [now, setNow] = useState(nowSec);
  const [focused, setFocused] = useState(Math.max(0, Math.min(index, channels.length - 1)));
  const [, setRev] = useState(0);
  const bump = useCallback(() => setRev(r => r + 1), []);
  useEffect(() => {
    const id = setInterval(() => setNow(nowSec()), 15000);
    return () => clearInterval(id);
  }, []);
  const ch = channels[guideFor >= 0 ? guideFor : focused];
  const folder = useMemo(() => {
    const cat = channels[index]?.cat;
    return catalog.visibleCats('live').find((c: any) => String(c.id) === String(cat))?.name || '';
  }, [channels, index]);

  // lo de ahora de cada canal: la guía del panel por lotes (el enfocado y sus vecinos)
  useEffect(() => {
    const from = Math.max(0, focused - 20);
    if (panelCached(channels[focused]?.id || '')) return;
    let alive = true;
    panelBatch(channels.slice(from, from + 400).map(guideCh)).then(() => alive && bump());
    return () => {
      alive = false;
    };
  }, [focused, channels, bump]);
  // guía completa del canal enfocado (con una pausa: recorrer la lista no la pide por cada canal)
  useEffect(() => {
    if (!ch || fullCached(ch.id)) return;
    let alive = true;
    const s = getState().session;
    const i = channels.indexOf(ch);
    const timer = setTimeout(() => {
      if (s) fullGuide(s, guideCh(ch), channels.slice(i, i + 400).map(guideCh)).then(() => alive && bump()).catch(() => {});
    }, guideFor >= 0 ? 0 : 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [ch, channels, guideFor, bump]);

  const guideOf = (i: number): EpgEntry[] | undefined => {
    const c = channels[i];
    if (!c) return undefined;
    return fullCached(c.id) || (i === index && epg.length ? epg : undefined);
  };

  // ▶ en un canal abre su guía; ◀ en los programas vuelve a la lista (si el foco no acaba de llegar desde los días)
  const zone = useRef<{ z: 'list' | 'prog' | 'day'; at: number }>({ z: 'list', at: 0 });
  const enter = (z: 'list' | 'prog' | 'day') => {
    if (zone.current.z !== z) zone.current = { z, at: Date.now() };
  };
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  useTVEventHandler((evt: HWEvent) => {
    if (evt.eventKeyAction !== undefined && evt.eventKeyAction !== 0) return;
    if (evt.eventType === 'right' && guideFor < 0 && zone.current.z === 'list') setGuideFor(focusedRef.current);
    else if (evt.eventType === 'left' && guideFor >= 0 && zone.current.z === 'prog' && Date.now() - zone.current.at > 150) setGuideFor(-1);
  });

  return (
    <View style={s.root}>
      <Text style={s.clock}>{clock(now)}</Text>
      {guideFor >= 0 && channels[guideFor] ? (
        <GuideMode c={channels[guideFor]} i={guideFor} folder={folder} g={guideOf(guideFor)} now={now} enter={enter} onPlay={onPlay} />
      ) : (
        <ListMode channels={channels} index={index} focused={focused} folder={folder} now={now} guideOf={guideOf} epg={epg}
          onFocus={i => {
            enter('list');
            setFocused(i);
          }}
          onPlay={onPlay} />
      )}
    </View>
  );
}

function ListMode({ channels, index, focused, folder, now, guideOf, epg, onFocus, onPlay }: { channels: Item[]; index: number; focused: number; folder: string; now: number; guideOf: (i: number) => EpgEntry[] | undefined; epg: EpgEntry[]; onFocus: (i: number) => void; onPlay: (i: number) => void }) {
  const start = Math.max(0, focused - 3);
  const sc = useScroller(px(ROW), channels.length, start);
  const [first] = useState(focused);
  const focus = useCallback(
    (i: number) => {
      sc.show(i);
      onFocus(i);
    },
    [sc, onFocus],
  );
  const curOf = (c: Item, i: number) => nowOf(fullCached(c.id), now) || (i === index ? nowOf(epg, now) : undefined) || nowOf(panelCached(c.id), now);
  const g = guideOf(focused);
  const c = channels[focused];
  return (
    <View style={s.cols}>
      <View style={s.colList}>
        <Text style={s.folder} numberOfLines={1}>
          {(folder || t('Canales')).toUpperCase()}
        </Text>
        <FlatList
          ref={sc.ref}
          style={s.list}
          data={channels}
          keyExtractor={(x, i) => x.id + ':' + i}
          initialScrollIndex={start}
          getItemLayout={(_, i) => ({ length: px(ROW), offset: px(ROW) * i, index: i })}
          initialNumToRender={10}
          windowSize={5}
          scrollEnabled={false}
          onLayout={sc.onLayout}
          onScroll={sc.onScroll}
          extraData={now + ':' + focused}
          renderItem={({ item: x, index: i }) => <ChCell c={x} i={i} playing={i === index} pref={i === first} cur={curOf(x, i)} now={now} focus={focus} pick={onPlay} />}
        />
        <Text style={s.hint}>{t('OK: ver  ·  ▶: guía del canal')}</Text>
      </View>
      <View style={s.colMid}>
        {c ? <Header c={c} n={focused + 1} folder={folder} /> : null}
        <Preview g={g} now={now} />
      </View>
      <Desc p={nowOf(g, now) || g?.find(e => e.s > now)} now={now} style={s.colDesc} />
    </View>
  );
}

function GuideMode({ c, i, folder, g, now, enter, onPlay }: { c: Item; i: number; folder: string; g?: EpgEntry[]; now: number; enter: (z: 'list' | 'prog' | 'day') => void; onPlay: (i: number) => void }) {
  const days = useMemo(() => Array.from(new Set((g || []).map(e => dayStart(e.s)))).sort((a, b) => a - b), [g]);
  const today = dayStart(now);
  const [day, setDay] = useState<number | null>(null);
  const sel = day !== null && days.includes(day) ? day : days.includes(today) ? today : days[0] ?? today;
  const progs = useMemo(() => (g || []).filter(e => dayStart(e.s) === sel), [g, sel]);
  const startAt = Math.max(0, progs.findIndex(e => e.e > now));
  const [pick, setPick] = useState(startAt);
  useEffect(() => setPick(startAt), [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const sc = useScroller(px(PROG), progs.length, Math.max(0, startAt - 2));
  const focus = useCallback(
    (j: number) => {
      enter('prog');
      sc.show(j);
      setPick(j);
    },
    [enter, sc],
  );
  const play = useCallback(() => onPlay(i), [onPlay, i]);
  return (
    <View style={s.guide}>
      <Header c={c} n={i + 1} folder={folder} />
      <View style={s.cols}>
        <View style={s.colProgs}>
          {progs.length ? (
            <FlatList
              key={'d' + sel}
              ref={sc.ref}
              style={s.list}
              data={progs}
              keyExtractor={p => String(p.s)}
              initialScrollIndex={Math.max(0, Math.min(startAt - 2, progs.length - 1))}
              getItemLayout={(_, j) => ({ length: px(PROG), offset: px(PROG) * j, index: j })}
              initialNumToRender={12}
              windowSize={5}
              scrollEnabled={false}
              onLayout={sc.onLayout}
              onScroll={sc.onScroll}
              extraData={now}
              renderItem={({ item: p, index: j }) => <ProgCell p={p} j={j} now={now} pref={day === null && j === startAt} focus={focus} pick={play} />}
            />
          ) : (
            <Focusable preferred onFocus={() => enter('prog')} onPress={play} style={f => [s.prog, f && s.chF]}>
              <Text style={s.dimText}>{g ? t('Sin guía de programación para {x}', { x: c.name }) : t('Cargando guía…')}</Text>
            </Focusable>
          )}
          <Text style={s.hint}>{t('OK: ver el canal  ·  ◀: volver a la lista')}</Text>
        </View>
        <View style={s.colDays}>
          {days.map(d => (
            <Focusable
              key={d}
              onFocus={() => {
                enter('day');
                setDay(d);
              }}
              onPress={play}
              style={f => [s.day, d === sel && s.daySel, d === today && s.dayToday, f && s.dayF]}>
              {f => (
                <>
                  <Text style={[s.dayName, f && s.dayTextF]} numberOfLines={1}>
                    {dayName(d, now)}
                  </Text>
                  <Text style={[s.dayDate, f && s.dayTextF]} numberOfLines={1}>
                    {dayShort(d)}
                  </Text>
                </>
              )}
            </Focusable>
          ))}
        </View>
        <Desc p={progs[pick] || nowOf(g, now)} now={now} style={s.colDescGuide} />
      </View>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    root: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 40, backgroundColor: 'rgba(0,0,0,0.88)', paddingHorizontal: px(48), paddingTop: px(36), paddingBottom: px(28) },
    clock: { position: 'absolute', top: px(28), right: px(52), color: '#fff', fontSize: px(36), fontWeight: '800' },
    cols: { flex: 1, flexDirection: 'row' },
    colList: { width: px(640) },
    colMid: { width: px(640), marginLeft: px(40), paddingTop: px(70), overflow: 'hidden' },
    colDesc: { flex: 1, marginLeft: px(40), marginTop: px(70) },
    colDescGuide: { flex: 1, marginLeft: px(40) },
    colProgs: { width: px(820) },
    colDays: { width: px(250), marginLeft: px(30) },
    folder: { color: '#fff', fontSize: px(30), fontWeight: '800', letterSpacing: px(1), marginLeft: px(10), marginBottom: px(16) },
    list: { flex: 1 },
    hint: { color: C.sub, fontSize: px(20), marginTop: px(10), marginLeft: px(10) },
    ch: { height: px(ROW - 8), marginBottom: px(8), flexDirection: 'row', alignItems: 'center', borderRadius: px(12), paddingHorizontal: px(14), backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: px(3), borderColor: 'transparent' },
    chOn: { backgroundColor: alpha(C.red, 0.22) },
    chF: { backgroundColor: '#34343F', borderColor: '#fff' },
    chLogo: { width: px(100), height: px(66), marginRight: px(16) },
    chText: { flex: 1 },
    chName: { color: '#fff', fontSize: px(26), fontWeight: '800' },
    chProg: { color: YELLOW, fontSize: px(22), marginTop: px(2) },
    chBar: { marginTop: px(8) },
    dot: { width: px(12), height: px(12), borderRadius: px(6), backgroundColor: C.red, marginLeft: px(10) },
    dim: { color: '#8A8A96' },
    dimText: { color: C.sub, fontSize: px(24) },
    yellow: { color: YELLOW },
    bar: { height: px(6), borderRadius: px(3), backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
    barIn: { height: '100%', backgroundColor: YELLOW },
    head: { flexDirection: 'row', alignItems: 'center', marginBottom: px(22) },
    headLogo: { width: px(120), height: px(80), marginRight: px(20) },
    headText: { flex: 1 },
    headName: { color: '#fff', fontSize: px(34), fontWeight: '800' },
    headFolder: { color: C.sub, fontSize: px(22) },
    pv: { overflow: 'hidden', flex: 1 },
    pvDay: { color: '#fff', fontSize: px(22), fontWeight: '800', marginTop: px(14), marginBottom: px(6) },
    pvRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: px(7) },
    pvTime: { color: '#CFCFD8', fontSize: px(24), fontWeight: '700', width: px(140) },
    pvTitle: { color: '#fff', fontSize: px(24), flex: 1 },
    pvLive: { color: YELLOW, fontWeight: '800' },
    card: { borderRadius: px(18), backgroundColor: 'rgba(27,27,33,0.94)', borderWidth: px(1), borderColor: 'rgba(255,255,255,0.13)', padding: px(34), alignSelf: 'flex-start', width: '100%' },
    cardTitle: { color: '#fff', fontSize: px(34), fontWeight: '800' },
    cardTime: { color: '#CFCFD8', fontSize: px(24), marginTop: px(10) },
    cardRow: { flexDirection: 'row', alignItems: 'center', marginTop: px(16) },
    cardBar: { flex: 1 },
    cardLeft: { color: '#CFCFD8', fontSize: px(22), fontWeight: '800', marginLeft: px(16) },
    cardPlot: { color: '#D0D0D8', fontSize: px(24), lineHeight: px(34), marginTop: px(20) },
    guide: { flex: 1 },
    prog: { height: px(PROG - 8), marginBottom: px(8), flexDirection: 'row', alignItems: 'center', borderRadius: px(12), paddingHorizontal: px(20), backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: px(3), borderColor: 'transparent' },
    progTime: { color: '#CFCFD8', fontSize: px(26), fontWeight: '800', width: px(150) },
    progTitle: { color: '#fff', fontSize: px(26), flex: 1 },
    liveTag: { color: '#fff', fontSize: px(18), fontWeight: '900', backgroundColor: C.red, borderRadius: px(6), paddingHorizontal: px(10), paddingVertical: px(3), marginRight: px(14), overflow: 'hidden' },
    day: { borderRadius: px(12), paddingHorizontal: px(20), paddingVertical: px(12), marginBottom: px(10), backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: px(2), borderColor: 'transparent' },
    daySel: { backgroundColor: 'rgba(255,255,255,0.2)' },
    dayToday: { borderColor: C.red },
    dayF: { backgroundColor: '#fff', borderColor: '#fff' },
    dayName: { color: '#fff', fontSize: px(24), fontWeight: '800' },
    dayDate: { color: C.sub, fontSize: px(20) },
    dayTextF: { color: '#111' },
  }),
);
