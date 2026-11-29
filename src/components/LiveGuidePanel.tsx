// Guía dentro del canal (◀ en un canal), como Android TV y Roku, en una sola vista: los canales de la carpeta con lo que
// da cada uno ahora (amarillo; «Sin información» sin guía) y su avance; la programación del canal enfocado de ayer a
// pasado mañana (el día cuando cambia, lo de ahora marcado y EN VIVO al final); la columna de días y el recuadro con la
// descripción. ▶ desde un canal pasa el foco a lo de ahora; recorriendo, la marca de los días sigue al día del programa
// y elegir un día lleva la lista a ese día. OK: el de ahora pone el canal, uno terminado lo dice y uno que viene activa
// su aviso en la nube (como Deportes: el celular y Windows avisan). ◀ / Atrás vuelven a los canales.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, StyleSheet, Text, View } from 'react-native';
import { HWEvent, useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { EpgEntry } from '../api/xtream';
import { catalog, Item } from '../data/catalog';
import { dayStart, fullCached, fullGuide, GuideCh, nowOf, panelBatch, panelCached } from '../data/liveGuide';
import { lang, t } from '../lib/i18n';
import { clock, nowSec } from '../lib/util';
import { getState } from '../state';
import { liveTvOn, markedIds, setProgramReminder } from '../data/liveTv';
import { alpha, C, px, themed } from '../theme';
import { ChannelLogo, Focusable } from './ui';

const YELLOW = '#FFD54F';
const ROW = 108;
const PROG = 66;
const DAYROW = 44;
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

// lista de filas de alto conocido que mueve la app al cambiar el foco (una fila de margen arriba y abajo), como en Vega
function useScroller(tops: number[], total: number) {
  const ref = useRef<FlatList<any>>(null);
  const y = useRef(0);
  const view = useRef(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    view.current = e.nativeEvent.layout.height;
  }, []);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    y.current = e.nativeEvent.contentOffset.y;
  }, []);
  const go = (to: number) => {
    to = Math.max(0, Math.min(to, total - view.current));
    if (to === y.current) return;
    y.current = to;
    ref.current?.scrollToOffset({ offset: to, animated: false });
  };
  // la fila i a la vista (con margen); top: arriba de todo (otro día)
  const show = (i: number, top = false) => {
    if (!view.current || i < 0 || i >= tops.length) return;
    const t0 = tops[i];
    const h = (tops[i + 1] ?? total) - t0;
    if (top) go(t0 - px(DAYROW));
    else if (t0 - h < y.current) go(t0 - h);
    else if (t0 + 2 * h > y.current + view.current) go(t0 + 2 * h - view.current);
  };
  return { ref, onLayout, onScroll, show, y };
}

// avance con el color del panel (el del distribuidor o el del dueño), como el resto de la app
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

const ProgCell = memo(function ProgCell({ p, j, now, pref, marked, focus, pick }: { p: EpgEntry; j: number; now: number; pref: boolean; marked: boolean; focus: (j: number) => void; pick: (j: number) => void }) {
  const live = p.s <= now && now < p.e;
  const past = p.e <= now;
  return (
    <Focusable preferred={pref} onFocus={() => focus(j)} onPress={() => pick(j)} style={f => [s.prog, live && s.chOn, f && s.chF]}>
      <Text style={[s.progTime, live && s.yellow, past && s.dim]} numberOfLines={1}>
        {clock(p.s)}
      </Text>
      <Text style={[s.progTitle, live && s.pvLive, past && s.dim]} numberOfLines={1}>
        {p.t}
      </Text>
      {marked ? <Text style={s.bell}>🔔</Text> : null}
      {/* EN VIVO al final de la fila, como la referencia */}
      {live ? <Text style={s.liveTag}>▶ {t('EN VIVO')}</Text> : null}
    </Focusable>
  );
});

type Props = { channels: Item[]; index: number; epg: EpgEntry[]; guideFor: number; setGuideFor: (i: number) => void; onPlay: (i: number) => void };
type PRow = { day: number; j: number };

// id del aviso de un programa en la nube (api/alerts.php, como un partido): canal, inicio y fin
const progId = (c: Item, p: EpgEntry) => 'tv:' + c.id + ':' + p.s + ':' + p.e;

export default function LiveGuidePanel({ channels, index, epg, guideFor, setGuideFor, onPlay }: Props) {
  const [now, setNow] = useState(nowSec);
  const [focused, setFocused] = useState(Math.max(0, Math.min(index, channels.length - 1)));
  const [, setRev] = useState(0);
  const bump = useCallback(() => setRev(r => r + 1), []);
  const [msg, setMsg] = useState('');
  const msgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = (x: string) => {
    setMsg(x);
    if (msgTimer.current) clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMsg(''), 3500);
  };
  useEffect(() => {
    const id = setInterval(() => setNow(nowSec()), 15000);
    return () => clearInterval(id);
  }, []);
  const inProgs = guideFor >= 0;
  const ch = channels[focused];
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
    const s0 = getState().session;
    const timer = setTimeout(() => {
      if (s0) fullGuide(s0, guideCh(ch), channels.slice(focused, focused + 400).map(guideCh)).then(() => alive && bump()).catch(() => {});
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [ch, channels, focused, bump]);

  const g = ch ? fullCached(ch.id) || (focused === index && epg.length ? epg : undefined) : undefined;
  const progs = g || [];
  const days = useMemo(() => Array.from(new Set(progs.map(e => dayStart(e.s)))).sort((a, b) => a - b), [progs]);
  const rows = useMemo(() => {
    const out: PRow[] = [];
    let last = -1;
    progs.forEach((p, j) => {
      const d = dayStart(p.s);
      if (d !== last) out.push({ day: d, j: -1 });
      last = d;
      out.push({ day: d, j });
    });
    return out;
  }, [progs]);
  const tops = useMemo(() => {
    const out: number[] = [];
    let y = 0;
    for (const r of rows) {
      out.push(y);
      y += px(r.j < 0 ? DAYROW : PROG);
    }
    out.push(y);
    return out;
  }, [rows]);
  const rowOf = (j: number) => rows.findIndex(r => r.j === j);
  const today = dayStart(now);
  const liveAt = Math.max(0, progs.findIndex(e => e.e > now));
  const [pick, setPick] = useState(liveAt);
  const sel = progs[pick] ? dayStart(progs[pick].s) : today;
  const pg = useScroller(tops.slice(0, -1), tops[tops.length - 1] || 0);
  // otro canal (o llegó su guía): la programación desde lo de ahora
  useEffect(() => {
    if (inProgs) return;
    setPick(liveAt);
    setTimeout(() => pg.show(rowOf(liveAt), true), 30);
  }, [ch?.id, progs.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // ▶ en un canal: el foco a lo de ahora (la lista se vuelve a montar con él preferido); ◀ en los programas: al canal
  const [progKey, setProgKey] = useState(0);
  const [chKey, setChKey] = useState(0);
  // fila que toma el foco al montarse (solo hasta que el foco llega a la lista: si no, al volver a dibujarse se lo robaba)
  const [progPref, setProgPref] = useState(false);
  const [chPref, setChPref] = useState(true);
  // al volver a los canales: el canal de la programación (el foco que la flecha dejó en otra fila no cuenta)
  const backTo = useRef(-1);
  useEffect(() => {
    const id = setTimeout(() => setChPref(false), 800);
    return () => clearTimeout(id);
  }, []);
  const zone = useRef<{ z: 'list' | 'prog' | 'day'; at: number }>({ z: 'list', at: 0 });
  const enter = (z: 'list' | 'prog' | 'day') => {
    if (zone.current.z !== z) zone.current = { z, at: Date.now() };
  };
  const was = useRef(inProgs);
  useEffect(() => {
    // Atrás desde la programación (Player): el foco vuelve al canal
    if (was.current && !inProgs && zone.current.z !== 'list') {
      setChPref(true);
      setChKey(k => k + 1);
      setTimeout(() => setChPref(false), 500);
    }
    was.current = inProgs;
  }, [inProgs]);
  const st = useRef({ focused, guideFor, liveAt });
  st.current = { focused, guideFor, liveAt };
  useTVEventHandler((evt: HWEvent) => {
    if (evt.eventKeyAction !== undefined && evt.eventKeyAction !== 0) return;
    if (evt.eventType === 'right' && zone.current.z === 'list') {
      setPick(st.current.liveAt);
      setGuideFor(st.current.focused);
      setProgPref(true);
      setProgKey(k => k + 1);
      setTimeout(() => setProgPref(false), 500);
      setTimeout(() => pg.show(rowOf(st.current.liveAt), true), 30);
    } else if (evt.eventType === 'left' && zone.current.z === 'prog' && Date.now() - zone.current.at > 150) {
      backTo.current = st.current.focused;
      setGuideFor(-1);
      setChPref(true);
      setChKey(k => k + 1);
      setTimeout(() => {
        setChPref(false);
        backTo.current = -1;
      }, 500);
    }
  });

  const pickProg = (j: number) => {
    const p = progs[j];
    if (!p || !ch) return;
    const n = nowSec();
    if (p.s <= n && n < p.e) return onPlay(focused);
    if (p.e <= n) return say(t('Este programa ya terminó'));
    if (!liveTvOn()) return say(t('Los avisos de programas necesitan un perfil elegido'));
    const id = progId(ch, p);
    const on = !markedIds().has(id);
    if (on && p.s <= n + 300) return say(t('Empieza en menos de 5 minutos: ya no se puede agendar'));
    setProgramReminder(id, p.t + ' · ' + ch.name, p.s, on).then(ok => {
      say(t(!ok ? 'No se pudo guardar el aviso. Inténtalo otra vez.' : on ? 'Listo: te avisaremos cuando empiece' : 'Aviso quitado'));
      bump();
    });
  };
  const hideList = inProgs && rows.length > 0;
  const marks = markedIds();
  const start = Math.max(0, focused - 3);
  const sc = useScroller(channels.map((_, i) => i * px(ROW)), channels.length * px(ROW));
  const [first, setFirst] = useState(focused);
  useEffect(() => setFirst(focused), [chKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const curOf = (c: Item, i: number) => nowOf(fullCached(c.id), now) || (i === index ? nowOf(epg, now) : undefined) || nowOf(panelCached(c.id), now);

  return (
    <View style={s.root}>
      <Text style={s.clock}>{clock(now)}</Text>
      <View style={s.cols}>
        {/* en la programación (▶) la lista de canales se esconde: la programación, los días y la descripción (más ancha)
            pasan a la izquierda; ◀ la vuelve a montar con el foco en el canal (chKey). Sin programas sigue a la vista */}
        {hideList ? null : (
        <View style={s.colList}>
          <Text style={s.folder} numberOfLines={1}>
            {(folder || t('Canales')).toUpperCase()}
          </Text>
          <FlatList
            key={'ch' + chKey}
            ref={sc.ref}
            style={s.list}
            data={channels}
            keyExtractor={(x, i) => x.id + ':' + i}
            initialScrollIndex={chKey ? Math.max(0, first - 3) : start}
            getItemLayout={(_, i) => ({ length: px(ROW), offset: px(ROW) * i, index: i })}
            initialNumToRender={10}
            windowSize={5}
            scrollEnabled={false}
            onLayout={sc.onLayout}
            onScroll={sc.onScroll}
            extraData={now + ':' + focused}
            renderItem={({ item: x, index: i }) => (
              <ChCell c={x} i={i} playing={i === index} pref={chPref && i === (backTo.current >= 0 ? backTo.current : chKey ? focused : first)} cur={curOf(x, i)} now={now}
                focus={i2 => {
                  if (backTo.current >= 0 && i2 !== backTo.current) return;
                  enter('list');
                  sc.show(i2);
                  if (guideFor >= 0) setGuideFor(-1);
                  setFocused(i2);
                }}
                pick={onPlay} />
            )}
          />
          <Text style={s.hint}>{inProgs ? t('OK: ver el de ahora o avisarme de uno que viene  ·  ◀: canales') : t('OK: ver  ·  ▶: programación')}</Text>
        </View>
        )}
        <View style={[s.colMid, hideList && s.colMidWide]}>
          {ch ? <Header c={ch} n={focused + 1} folder={folder} /> : null}
          {rows.length ? (
            <FlatList
              key={'pg' + progKey + ':' + (ch?.id || '')}
              ref={pg.ref}
              style={s.list}
              data={rows}
              keyExtractor={r => (r.j < 0 ? 'd' + r.day : 'p' + progs[r.j].s)}
              getItemLayout={(_, k) => ({ length: (tops[k + 1] ?? 0) - (tops[k] ?? 0), offset: tops[k] ?? 0, index: k })}
              initialNumToRender={14}
              windowSize={5}
              scrollEnabled={false}
              onLayout={pg.onLayout}
              onScroll={pg.onScroll}
              extraData={now + ':' + pick + ':' + marks.size}
              renderItem={({ item: r }) =>
                r.j < 0 ? (
                  <Text style={s.pvDay}>{dayLabel(r.day, now)}</Text>
                ) : (
                  <ProgCell p={progs[r.j]} j={r.j} now={now} pref={progPref && r.j === liveAt} marked={!!ch && marks.has(progId(ch, progs[r.j]))}
                    focus={j => {
                      enter('prog');
                      if (guideFor < 0) setGuideFor(focused);
                      setPick(j);
                      pg.show(rowOf(j));
                    }}
                    pick={pickProg} />
                )
              }
            />
          ) : (
            <Text style={s.dimText}>{g ? t('Sin información') : t('Cargando guía…')}</Text>
          )}
          {hideList ? <Text style={s.hint}>{t('OK: ver el de ahora o avisarme de uno que viene  ·  ◀: canales')}</Text> : null}
        </View>
        <View style={s.colDays}>
          {days.map(d => (
            <Focusable
              key={d}
              onFocus={() => {
                enter('day');
                if (guideFor < 0) setGuideFor(focused);
                const j = d === today ? liveAt : progs.findIndex(e => dayStart(e.s) === d);
                if (j >= 0) {
                  setPick(j);
                  pg.show(rowOf(j), true);
                }
              }}
              onPress={() => pickProg(pick)}
              style={f => [s.day, d === sel && s.daySel, d === today && d !== sel && s.dayToday, f && s.dayF]}>
              {f => (
                <>
                  <Text style={[s.dayName, f && s.dayTextF]} numberOfLines={1}>
                    {dayName(d, now)}
                  </Text>
                  <Text style={[s.dayDate, d === sel && s.dayDateSel, f && s.dayTextF]} numberOfLines={1}>
                    {dayShort(d)}
                  </Text>
                </>
              )}
            </Focusable>
          ))}
        </View>
        <Desc p={progs[pick] || nowOf(g, now)} now={now} style={s.colDesc} />
      </View>
      {msg ? (
        <View style={s.msg}>
          <Text style={s.msgText}>{msg}</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    root: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 40, backgroundColor: 'rgba(0,0,0,0.88)', paddingHorizontal: px(40), paddingTop: px(36), paddingBottom: px(28) },
    clock: { position: 'absolute', top: px(28), right: px(52), color: '#fff', fontSize: px(36), fontWeight: '800' },
    cols: { flex: 1, flexDirection: 'row' },
    colList: { width: px(520) },
    colMid: { width: px(600), marginLeft: px(24), paddingTop: px(60), overflow: 'hidden' },
    colMidWide: { marginLeft: 0 },
    colDays: { width: px(190), marginLeft: px(24), paddingTop: px(160) },
    colDesc: { flex: 1, marginLeft: px(24), marginTop: px(160) },
    folder: { color: '#fff', fontSize: px(30), fontWeight: '800', letterSpacing: px(1), marginLeft: px(10), marginBottom: px(16) },
    list: { flex: 1 },
    hint: { color: C.sub, fontSize: px(20), marginTop: px(10), marginLeft: px(10) },
    ch: { height: px(ROW - 8), marginBottom: px(8), flexDirection: 'row', alignItems: 'center', borderRadius: px(12), paddingHorizontal: px(14), backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: px(3), borderColor: 'transparent' },
    chOn: { backgroundColor: alpha(C.red, 0.22) },
    chF: { backgroundColor: '#34343F', borderColor: '#fff' },
    chLogo: { width: px(96), height: px(64), marginRight: px(14) },
    chText: { flex: 1 },
    chName: { color: '#fff', fontSize: px(25), fontWeight: '800' },
    chProg: { color: YELLOW, fontSize: px(21), marginTop: px(2) },
    chBar: { marginTop: px(8) },
    dim: { color: '#8A8A96' },
    dimText: { color: C.sub, fontSize: px(24) },
    yellow: { color: YELLOW },
    bar: { height: px(6), borderRadius: px(3), backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
    barIn: { height: '100%', backgroundColor: C.red },
    head: { flexDirection: 'row', alignItems: 'center', marginBottom: px(16) },
    headLogo: { width: px(110), height: px(74), marginRight: px(18) },
    headText: { flex: 1 },
    headName: { color: '#fff', fontSize: px(30), fontWeight: '800' },
    headFolder: { color: C.sub, fontSize: px(22) },
    pvDay: { height: px(DAYROW), color: '#fff', fontSize: px(22), fontWeight: '800', paddingTop: px(10), marginLeft: px(8) },
    pvLive: { color: YELLOW, fontWeight: '800' },
    card: { borderRadius: px(18), backgroundColor: 'rgba(27,27,33,0.94)', borderWidth: px(1), borderColor: 'rgba(255,255,255,0.13)', padding: px(28), alignSelf: 'flex-start', width: '100%' },
    cardTitle: { color: '#fff', fontSize: px(30), fontWeight: '800' },
    cardTime: { color: '#CFCFD8', fontSize: px(22), marginTop: px(10) },
    cardRow: { flexDirection: 'row', alignItems: 'center', marginTop: px(16) },
    cardBar: { flex: 1 },
    cardLeft: { color: '#CFCFD8', fontSize: px(20), fontWeight: '800', marginLeft: px(14) },
    cardPlot: { color: '#D0D0D8', fontSize: px(22), lineHeight: px(32), marginTop: px(18) },
    prog: { height: px(PROG - 8), marginBottom: px(8), flexDirection: 'row', alignItems: 'center', borderRadius: px(12), paddingHorizontal: px(18), backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: px(3), borderColor: 'transparent' },
    progTime: { color: '#CFCFD8', fontSize: px(24), fontWeight: '800', width: px(140) },
    progTitle: { color: '#fff', fontSize: px(24), flex: 1 },
    bell: { fontSize: px(20), marginLeft: px(8) },
    liveTag: { color: '#fff', fontSize: px(17), fontWeight: '900', backgroundColor: C.red, borderRadius: px(6), paddingHorizontal: px(10), paddingVertical: px(3), marginLeft: px(12), overflow: 'hidden' },
    day: { borderRadius: px(12), paddingHorizontal: px(18), paddingVertical: px(10), marginBottom: px(10), backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: px(2), borderColor: 'transparent' },
    // la marca de color (la del panel) en el día que se está recorriendo; hoy, con el borde fino
    daySel: { backgroundColor: C.red },
    dayToday: { borderColor: C.red },
    dayF: { backgroundColor: '#fff', borderColor: '#fff' },
    dayName: { color: '#fff', fontSize: px(24), fontWeight: '800' },
    dayDate: { color: C.sub, fontSize: px(20) },
    dayDateSel: { color: 'rgba(255,255,255,0.85)' },
    dayTextF: { color: '#111' },
    msg: { position: 'absolute', bottom: px(70), alignSelf: 'center', backgroundColor: alpha(C.bg2, 0.97), borderRadius: px(12), borderLeftWidth: px(6), borderLeftColor: C.red, paddingHorizontal: px(30), paddingVertical: px(16) },
    msgText: { color: C.text, fontSize: px(26) },
  }),
);
