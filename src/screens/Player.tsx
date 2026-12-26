// Reproductor Vega: Shaka/MSE para HLS/DASH, MSE local MP4 y modo URL para los otros archivos, sin límite de
// resolución ni de bitrate (4K si el equipo y el archivo lo tienen).
// Películas y episodios: continuar donde quedó, adelantar/retroceder, audio y subtítulos (con el
// motor del panel cuando el equipo no puede: player/playback.ts), siguiente episodio automático.
// TV en vivo: cambio de canal con arriba/abajo, la lista de la carpeta (OK) y guía. Abierto desde TV en vivo hereda el
// reproductor de la miniatura y al salir se lo devuelve (sin cortes, como Roku y Vega OS: player/preview-session.ts).
import { HWEvent, useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { KeplerCaptionsView, KeplerVideoSurfaceView, VideoPlayer } from '@amazon-devices/react-native-w3cmedia';
import { reportError } from '../api/report';
import { engineDenied, warmTracks } from '../api/media';
import { viaDns } from '../lib/securedns';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, FlatList, Image, StyleSheet, Text, View } from 'react-native';
import { channelEpg, EpgEntry, episodeUrl, LIVE_FORMATS, liveFormatStart, liveUrl, movieUrl, otherScheme, setLiveFormat, setStreamFlip, streamFlip } from '../api/xtream';
import LiveGuidePanel from '../components/LiveGuidePanel';
import TrackMenu from '../components/TrackMenu';
import { Button, ChannelLogo, Focusable, Loader } from '../components/ui';
import { catalog, Item } from '../data/catalog';
import { clock, hms, nowSec } from '../lib/util';
import { PlayParams, useNav } from '../nav';
import { Hooks, MenuItem, Playback } from '../player/playback';
import { dropReturn, offerReturn, setLastLive, stopLivePreview, takeLiveOrigin, takePreview } from '../player/preview-session';
import { prefetchList, prefetchRange } from '../player/prefetch';
import { StreamCheck, streamCheck } from '../player/streamcheck';
import { setPlayerOpen } from '../lib/cacheclear';
import { probeTracks } from '../lib/probe';
import { getState, isFav, saveProgress, showNotice, toggleFav } from '../state';
import { t } from '../lib/i18n';
import { alpha, C, px, themed } from '../theme';

// aviso según la página de error del servidor (XUI.one en «Debug Mode» contesta 200 con el código del motivo)
function serverText(r: StreamCheck, live: boolean): string {
  const x = r.xui || '';
  if (/STREAM_ID|OFFLINE|NOT_FOUND|NO_SERVER|BOUQUET/.test(x)) return live ? t('Canal no disponible en el servidor') : t('Video no disponible');
  if (/EXPIRED/.test(x)) return t('Línea vencida');
  if (/CREDENTIAL|DISABLED|NOT_ACTIVE|INVALID_USER|AUTH/.test(x)) return t('Línea no activa');
  if (/CONNECTION|MAX_|LIMIT/.test(x)) return t('Línea en uso en otro equipo');
  if (/BLOCK|BAN|FLOOD|RESTREAM|ASN|COUNTRY|ISP|USER_AGENT|_IP/.test(x)) return t('El servidor bloqueó este equipo ({x})', { x });
  return t('El servidor no entregó el video ({x})', { x: x || 'HTML' });
}

// alto de cada canal de la lista (fijo: la lista abre ya en el canal que suena)
const CH_ROW = 76;

function PlayerScreen({ params }: { params: PlayParams }) {
  const nav = useNav();
  const video = useRef<VideoPlayer | null>(null);
  const ctl = useRef<Playback | null>(null);
  const ready = useRef(false);
  const surface = useRef('');
  const captions = useRef('');
  const [index, setIndex] = useState(params.index);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [paused, setPaused] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [overlay, setOverlay] = useState(true);
  const overlayVisible = useRef(true);
  overlayVisible.current = overlay;
  const [controlsFocused, setControlsFocused] = useState(false);
  const controlsFocus = useRef(false);
  controlsFocus.current = controlsFocused;
  const [error, setError] = useState('');
  const errorRef = useRef('');
  errorRef.current = error;
  // abierto desde TV en vivo (OK en el canal de la miniatura): al salir, el reproductor vuelve a la miniatura
  const [fromLive] = useState(() => params.kind === 'live' && takeLiveOrigin());
  // al cerrarse: el canal sigue sonando y vuelve a la miniatura (se decide antes de quitar la pantalla, useLayoutEffect)
  const returning = useRef(false);
  const [menu, setMenu] = useState<MenuItem[] | null>(null);
  const [menuMode, setMenuMode] = useState<'audio' | 'all'>('all');
  const [audioLabel, setAudioLabel] = useState('');
  // botón de la barra central que se ilumina un instante al usarlo con el control (◀◀ 10 s, pausa, 10 s ▶▶)
  // (los botones ◀◀ / pausa / ▶▶ se quitaron: ◀ ▶ y OK del control lo hacen directo, sin redibujar la pantalla)
  const flashKey = (_k: 'back' | 'play' | 'fwd') => {};
  const menuOpen = useRef(false);
  menuOpen.current = !!menu;
  // el menú se vuelve a dibujar solo si cambió algo (antes cada aviso del reproductor lo rehacía entero y, con el
  // video del panel, el control se trababa al moverse por el menú)
  const menuSig = useRef('');
  const showMenu = useCallback((items: MenuItem[] | null) => {
    const sig = items ? items.map(m => m.kind + m.key + (m.on ? '1' : '0') + m.label).join('|') : '';
    if (items && sig === menuSig.current && menuOpen.current) return;
    // Los eventos de Shaka pueden llegar antes del siguiente render de React.
    // Cerrar también la referencia evita que uno de ellos vuelva a abrir el menú.
    menuOpen.current = !!items;
    menuSig.current = sig;
    setMenu(items);
  }, []);
  const [epg, setEpg] = useState<EpgEntry[]>([]);
  const [status, setStatus] = useState('');
  const [work, setWork] = useState('');
  const [toast, setToast] = useState('');
  const [sub, setSub] = useState('');
  // capítulo en el que se pulsó Cancelar en el aviso del siguiente; «¿Salir del video?» abierto
  const [nextOff, setNextOff] = useState(-1);
  const [askExit, setAskExit] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastUi = useRef(0);
  const retried = useRef(false);
  const firstResume = useRef(params.kind === 'live' ? 0 : params.resume);
  const indexRef = useRef(index);
  indexRef.current = index;
  const zapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadRev = useRef(0);

  const live = params.kind === 'live';
  const channel: Item | null = live ? params.channels[index] || params.channel : null;
  const entry = !live ? params.queue[index] : null;
  const title = live ? channel!.name : entry!.title;

  // el servidor no entrega el video por el protocolo de la sesión (quedó en https y el video solo va por
  // http, o al revés): tras un error se prueba una vez el otro antes de dar el error
  // empieza con el protocolo que ya funcionó en esta sesión; triedOther: ya se probó el otro en este video
  const flipped = useRef(streamFlip());
  const triedOther = useRef(false);
  // vueltas automáticas por todas las formas (http, https, DNS, motor) antes de rendirse: nada de «Reintentar»
  const rounds = useRef(0);
  // botón DNS: si tampoco abre, una vez por la IP que da el DNS elegido (solo ese video)
  const triedDns = useRef(false);
  // TV en vivo: formato que se está probando (LIVE_FORMATS)
  const fmtAt = useRef(liveFormatStart());
  const dnsUrl = useRef<{ i: number; url: string } | null>(null);
  // película o episodio que todavía no sonó: ya se le preguntó al servidor (checked), se esperaron 10 s tras un 403
  // (waited), se corrigió la extensión (extFixed); Continuar viendo: 0 = directo, 1 = el panel, 2 = otra vez directo
  // (retried); intentos para el reporte. Se reinicia con cada video (vodIdx)
  const vod = useRef({ idx: -1, checked: false, waited: false, extFixed: false, stage: 0, retried: false, gone: false, inUse: false, format: false, srv: 0, acct: '', attempts: [] as string[], live: null as StreamCheck | null, xui: null as StreamCheck | null });
  // vigilante: si el video no empieza a sonar a tiempo, se prueba otra forma (antes podía quedar cargando para siempre)
  const startDog = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ya se le dieron 15 s más a este canal porque seguía bajando video
  const liveWait = useRef(false);
  const onErrorRef = useRef<() => void>(() => {});
  // canal: motivo del último intento que no salió del reproductor (lector HLS, vigilante)
  const liveNote = useRef('');
  // canal que ya se estaba viendo y se cortó: reconexiones seguidas (n), cuándo sonó la última vez (ok) y desde cuándo
  // se ve el canal (since, para el reporte)
  const liveRecon = useRef({ n: 0, ok: 0, since: 0 });
  // la orden de borrar la caché del panel espera a que se cierre el reproductor
  useEffect(() => {
    setPlayerOpen(true);
    return () => {
      setPlayerOpen(false);
      if (startDog.current) clearTimeout(startDog.current);
    };
  }, []);
  const urlFor = useCallback(
    (i: number): string => {
      const s = getState().session!;
      let u: string;
      if (params.kind === 'live') u = liveUrl(s, (params.channels[i] || params.channel).id, LIVE_FORMATS[fmtAt.current]);
      else {
        const e = params.queue[i];
        u = params.kind === 'movie' ? movieUrl(s, e.id, e.ext) : episodeUrl(s, e.id, e.ext);
      }
      return flipped.current ? otherScheme(u) : u;
    },
    [params],
  );

  // canal abierto por el reproductor del televisor (LG: el <video> anuncia nativeLive), no por el lector de la app
  const tvLive = () => !!(video.current as any)?.nativeLive && !ctl.current?.liveDiag();

  const showOverlay = useCallback(() => {
    setOverlay(true);
    if (ctl.current && ready.current) {
      setPos(Math.floor(ctl.current.realPos()));
      setDur(ctl.current.duration());
    }
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (!menuOpen.current && !controlsFocus.current) setOverlay(false);
    }, 5000);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 4500);
  }, []);

  // ---------- progreso ----------
  const save = useCallback(
    (force: boolean) => {
      const c = ctl.current;
      if (params.kind === 'live' || !c || !ready.current) return;
      const e = params.queue[indexRef.current];
      const position = Math.floor(c.realPos());
      // el motor del panel no sabe la duración total: la del servidor, para que Continuar viendo tenga su avance
      const duration = Math.floor(c.duration()) || e.dur || 0;
      // abriendo desde el principio para saltar a donde quedó: no se pisa el avance guardado
      if (position < 5 || !Number.isFinite(duration) || c.seeking()) return;
      saveProgress(
        {
          title: params.kind === 'episode' ? params.saveTitle : e.title,
          position,
          duration,
          url: urlFor(indexRef.current),
          poster: params.kind === 'episode' ? params.savePoster : e.poster,
          type: params.kind,
          id: e.id,
          seriesId: params.seriesId,
          categoryId: params.cat,
        },
        force,
      );
    },
    [params, urlFor],
  );

  // ---------- carga ----------
  // Continuar viendo: segundo pedido y hora en que empezó a sonar
  const resumed = useRef({ at: 0, t: 0 });
  const load = useCallback(
    (i: number, resume = 0) => {
      const c = ctl.current;
      if (!c || !ready.current) return;
      loadRev.current++;
      resumed.current = { at: resume, t: 0 };
      setError('');
      setBuffering(true);
      setPos(0);
      setDur(0);
      setSub('');
      setAudioLabel('');
      setWork('');
      setStatus(live ? t('Conectando con el canal…') : t('Cargando…'));
      if (vod.current.idx !== i) vod.current = { idx: i, checked: false, waited: false, extFixed: false, stage: 0, retried: false, gone: false, inUse: false, format: false, srv: 0, acct: '', attempts: [], live: null, xui: null };
      c.load(dnsUrl.current && dnsUrl.current.i === i ? dnsUrl.current.url : urlFor(i), resume, live);
      if (startDog.current) clearTimeout(startDog.current);
      startDog.current = null;
      liveWait.current = false;
      // 20 s para empezar a sonar (15 s en Continuar viendo, 30 s si lo abre el reproductor del televisor, que busca solo el
      // segundo guardado y tarda más; 25 s en los canales: la app baja la lista y los primeros
      // segmentos); con el panel, sus propios plazos
      startDog.current = setTimeout(() => {
        startDog.current = null;
        if (!ctl.current || ctl.current.hasPlayed()) return;
        // yendo al segundo guardado con su propio plazo: ese plazo avisa si no llega
        if (!live && ctl.current.resumeWaiting()) return;
        if (ctl.current.panelActive()) {
          // abierto por el panel (así se vio antes este archivo): 45 s más para empezar; si no, se deja y siguen los
          // pasos (antes no había plazo y quedaba cargando sin fin)
          startDog.current = setTimeout(() => {
            startDog.current = null;
            const c2 = ctl.current;
            if (!c2 || c2.hasPlayed() || !c2.panelActive() || indexRef.current !== i) return;
            c2.panelStop();
            onErrorRef.current();
          }, 45000);
          return;
        }
        // el canal sigue bajando (segmentos largos, servidor lento): 15 s más una vez antes de probar otra forma
        if (live && ctl.current.liveBusy() && !liveWait.current) {
          liveWait.current = true;
          startDog.current = setTimeout(() => {
            startDog.current = null;
            const c2 = ctl.current;
            if (!c2 || c2.hasPlayed() || indexRef.current !== i) return;
            liveNote.current = 'sin imagen en 40 s';
            onErrorRef.current();
          }, 15000);
          return;
        }
        // televisor (reproductor de LG): ya tiene el video y todavía no suena: 10 s más una vez
        const tv = video.current as any;
        if (live && tvLive() && !liveWait.current && tv && (tv.readyState >= 1 || (tv.buffered && tv.buffered.length > 0))) {
          liveWait.current = true;
          startDog.current = setTimeout(() => {
            startDog.current = null;
            const c2 = ctl.current;
            if (!c2 || c2.hasPlayed() || indexRef.current !== i) return;
            liveNote.current = 'sin imagen en 22 s';
            onErrorRef.current();
          }, 10000);
          return;
        }
        if (live) liveNote.current = 'sin imagen en ' + (tvLive() ? 12 : 25) + ' s';
        // el MP4 que lee la app (índice al final del archivo) puede tardar más en empezar: 25 s más
        // el lector propio sin el índice del archivo en 20 s: el servidor no lo entrega así; se sigue ya con lo demás
        // (antes se esperaban 25 s más: 45 s con la pantalla cargando)
        // si el servidor sigue entregando (XUI da las películas a la velocidad del video y el índice de muchos MP4 está
        // al final y pesa varios MB) se espera mientras llegue algo, hasta 2 min; sin nada llegando, se sigue ya
        if (!live && ctl.current.mp4Starting() && !ctl.current.mp4Indexed()) {
          const t0 = Date.now();
          const waitIndex = () => {
            startDog.current = null;
            const c2 = ctl.current;
            if (!c2 || c2.hasPlayed() || indexRef.current !== i || !c2.mp4Starting()) return;
            if (c2.mp4Indexed()) {
              // ya tiene el índice: 25 s más para empezar a sonar
              startDog.current = setTimeout(() => {
                startDog.current = null;
                const c3 = ctl.current;
                if (!c3 || c3.hasPlayed() || indexRef.current !== i) return;
                if (!c3.mp4Fallback('sin empezar tras leer el índice')) onErrorRef.current();
              }, 25000);
              return;
            }
            if (c2.mp4Busy() && Date.now() - t0 < 100000) {
              setStatus(t('Cargando…'));
              startDog.current = setTimeout(waitIndex, 5000);
              return;
            }
            if (!c2.mp4Fallback('sin índice en ' + Math.round(20 + (Date.now() - t0) / 1000) + ' s')) onErrorRef.current();
          };
          waitIndex();
          return;
        }
        if (!live && ctl.current.mp4Starting()) {
          startDog.current = setTimeout(() => {
            startDog.current = null;
            const c2 = ctl.current;
            if (!c2 || c2.hasPlayed() || indexRef.current !== i) return;
            if (!c2.mp4Fallback('sin empezar en 45 s')) onErrorRef.current();
          }, 25000);
          return;
        }
        onErrorRef.current();
      }, live ? (tvLive() ? 12000 : 25000) : resume > 0 && !(video.current as any)?.nativeFiles ? 15000 : resume > 0 ? 30000 : 20000);
    },
    [urlFor, live],
  );

  const next = useCallback(() => {
    if (params.kind !== 'episode') return false;
    const n = indexRef.current + 1;
    if (n >= params.queue.length) return false;
    setIndex(n);
    load(n);
    showOverlay();
    return true;
  }, [params, load, showOverlay]);

  // capítulo anterior (botón |◀ de las series)
  const prevEp = useCallback(() => {
    if (params.kind !== 'episode') return;
    const n = indexRef.current - 1;
    if (n < 0) return;
    setIndex(n);
    load(n);
    showOverlay();
  }, [params, load, showOverlay]);

  // canal n de la carpeta (▲▼ o la lista de canales)
  const goTo = useCallback(
    (n: number) => {
      if (params.kind !== 'live' || n === indexRef.current || !params.channels[n]) return;
      retried.current = false;
      triedDns.current = false;
      triedOther.current = false;
      fmtAt.current = liveFormatStart();
      rounds.current = 0;
      liveRecon.current = { n: 0, ok: 0, since: 0 };
      // El índice cambia ya, incluso si llegan varias flechas antes del render.
      // Al mantener la tecla, solo abre el último canal elegido tras 120 ms.
      indexRef.current = n;
      loadRev.current++;
      if (zapTimer.current) clearTimeout(zapTimer.current);
      if (startDog.current) clearTimeout(startDog.current);
      startDog.current = null;
      setIndex(n);
      setEpg([]);
      setError('');
      setBuffering(true);
      setStatus(t('Conectando con el canal…'));
      zapTimer.current = setTimeout(() => {
        zapTimer.current = null;
        load(n);
      }, 120);
      showOverlay();
    },
    [params, load, showOverlay],
  );
  const zap = useCallback(
    (delta: number) => {
      if (params.kind !== 'live' || params.channels.length < 2) return;
      goTo((indexRef.current + delta + params.channels.length) % params.channels.length);
    },
    [params, goTo],
  );
  // lista de canales de la carpeta a la izquierda (OK en un canal, como Roku)
  const [chList, setChList] = useState(false);
  const chListRef = useRef(false);
  chListRef.current = chList;
  // guía de un canal abierta desde la lista (▶ sobre el canal): su posición en la carpeta; -1 = cerrada
  const [guideFor, setGuideFor] = useState(-1);
  const guideRef = useRef(-1);
  guideRef.current = guideFor;

  // Al salir con el canal sonando (abierto desde TV en vivo): el video se queda en la página, en su lugar, antes de que se
  // quite esta pantalla (quitarlo de la página lo pausaría); el cierre de abajo se lo da a la miniatura
  useLayoutEffect(
    () => () => {
      const v = video.current;
      const c = ctl.current;
      if (!fromLive || params.kind !== 'live' || !v || !c || !ready.current || errorRef.current || zapTimer.current || !c.hasPlayed()) return;
      returning.current = true;
      try {
        v.park?.();
      } catch {
        // sigue igual
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    // el canal que ya suena en la miniatura: la pantalla grande se queda con ese reproductor (sin cerrarlo ni abrir el
    // canal de nuevo; solo cambia la superficie), como Roku y Vega OS
    const inherited = params.kind === 'live' ? takePreview(urlFor(indexRef.current)) : null;
    const v = inherited ? inherited.v : new VideoPlayer();
    video.current = v;
    const hooks: Hooks = {
      toast: showToast,
      status: setWork,
      changed: () => {
        const items = c.menu();
        setAudioLabel(items.find(item => item.kind === 'audio' && item.on)?.label || '');
        if (menuOpen.current) showMenu(items);
      },
      subText: setSub,
      fatal: msg => {
        setBuffering(false);
        setError(msg);
      },
      // el panel no pudo preparar el video que el equipo no abrió: siguen los otros pasos
      panelFailed: () => onErrorRef.current(),
      // Continuar viendo: el salto al segundo guardado no llegó en 15 s; siguen los pasos (el panel desde ese segundo)
      resumeFailed: () => onErrorRef.current(),
      // el canal se detiene seguido: al panel una vez por canal con el estado del lector (bajada, descifrado, cortes)
      liveStalls: diag => {
        const ch = params.kind === 'live' ? params.channels[indexRef.current] || params.channel : null;
        reportError('warning', 'Canal en vivo se detiene seguido', 'canal=' + (ch?.name || '') + ' id=' + (ch?.id || '') + ' ' + diag, 'Reproductor');
      },
      // canal por HLS (lector propio) que no abrió: el siguiente formato
      liveFailed: why => {
        liveNote.current = 'HLS: ' + why;
        onErrorRef.current();
      },
    };
    const c = inherited ? inherited.c : new Playback(v, hooks);
    if (inherited) c.setHooks(hooks);
    ctl.current = c;
    let alive = true;
    let initialized = false;
    let initializing: Promise<void> | null = null;
    let released: Promise<void> = Promise.resolve();

    // Los reintentos pertenecen al intento que los creó; otro canal o una
    // conexión más reciente invalida el temporizador y sus respuestas.
    // el lector de la app abrió el canal sin load() (respaldo del televisor o reabierto por congelado): su propio plazo,
    // 25 s y 15 s más si sigue llegando video
    const readerDog = (i: number) => {
      if (startDog.current) clearTimeout(startDog.current);
      liveWait.current = false;
      const revision = loadRev.current;
      const fire = () => {
        startDog.current = null;
        const c2 = ctl.current;
        if (!alive || !c2 || c2.hasPlayed() || indexRef.current !== i || loadRev.current !== revision) return;
        if (c2.liveBusy() && !liveWait.current) {
          liveWait.current = true;
          startDog.current = setTimeout(fire, 15000);
          return;
        }
        liveNote.current = 'lector de la app: sin imagen';
        onErrorRef.current();
      };
      startDog.current = setTimeout(fire, 25000);
    };

    const retryLive = (i: number, delay: number) => {
      const revision = loadRev.current;
      setTimeout(() => {
        if (alive && !zapTimer.current && indexRef.current === i && loadRev.current === revision) load(i);
      }, delay);
    };

    const onMeta = () => c.onMeta();
    const onTime = () => {
      const before = c.hasPlayed();
      c.onTime();
      // Continuar viendo llegó al segundo guardado: fuera el «Preparando…» y los plazos (antes quedaba encima del video)
      if (!before && c.hasPlayed()) onPlaying();
      const now = Date.now();
      if (now - lastUi.current < 1000) return;
      lastUi.current = now;
      save(false);
      // con el menú abierto la barra no se ve: no se redibuja el reproductor cada medio segundo (el menú se trababa);
      // en los canales no hay barra: sin redibujar, la app queda libre para bajar y descifrar el canal
      if (menuOpen.current || live) return;
      const remaining = c.duration() - c.realPos();
      const nextSoon = params.kind === 'episode' && indexRef.current + 1 < params.queue.length && remaining > 0 && remaining <= 20;
      if (!overlayVisible.current && !nextSoon) return;
      setPos(Math.floor(c.realPos()));
      setDur(c.duration());
    };
    const onPlaying = () => {
      if (!alive || zapTimer.current) return;
      if (startDog.current) clearTimeout(startDog.current);
      startDog.current = null;
      if (!resumed.current.t) resumed.current.t = Date.now();
      // ya suena: un aviso que quedó de un paso anterior no se queda encima del video
      setError('');
      setBuffering(false);
      setPaused(false);
      setStatus('');
      rounds.current = 0;
      liveRecon.current.ok = Date.now();
      if (!liveRecon.current.since) liveRecon.current.since = Date.now();
      c.onPlaying();
      // por este protocolo entrega el video el servidor: los siguientes videos van primero por él
      setStreamFlip(flipped.current);
      // y por este formato los canales (con el lector de la app, el .m3u8)
      if (live) setLiveFormat(c.liveDiag() ? 0 : fmtAt.current);
      // los idiomas del episodio siguiente, para que también empiece con el idioma elegido
      if (params.kind === 'episode' && indexRef.current + 1 < params.queue.length) warmTracks(urlFor(indexRef.current + 1));
    };
    const onWaiting = () => alive && !zapTimer.current && setBuffering(true);
    const onPause = () => {
      if (!alive || zapTimer.current) return;
      // el lector del canal juntando margen: se ve «cargando», no la pausa
      if (c.liveHolding()) {
        setBuffering(true);
        return;
      }
      setPaused(true);
      save(true);
    };
    const onEnded = () => {
      if (!alive || zapTimer.current) return;
      // se cortó antes del final (servidor, audio del panel): no es el fin del capítulo, se trata como error
      const d = c.duration();
      const p = c.realPos();
      if (params.kind !== 'live' && (d > 0 ? p < d - 90 && p < d * 0.9 : p < 60)) {
        onError();
        return;
      }
      // Continuar viendo con un segundo guardado que este video no tiene: «terminaba» al abrir y volvía a la ficha (el
      // botón Continuar parecía no hacer nada). Empieza desde el principio
      if (resumed.current.at > 0 && (!resumed.current.t || Date.now() - resumed.current.t < 10000)) {
        load(indexRef.current);
        return;
      }
      save(true);
      if (!next()) {
        if (params.kind === 'live') load(indexRef.current);
        else nav.pop();
      }
    };
    // aviso final y reporte al panel (con cada intento y lo que contestó el servidor)
    const failVod = (text: string) => {
      const vs = vod.current;
      setBuffering(false);
      setStatus('');
      setError(text);
      const base = 'kind=' + params.kind + ' ext=' + (entry?.ext || '') + ' servidor=' + vs.srv + vs.acct + ' intentos=[' + vs.attempts.join(' | ') + ']';
      if (params.kind === 'live') {
        reportError('playback', 'No se pudo reproducir (' + params.kind + ')', base, 'Reproductor');
        return;
      }
      // ya sin reproductor: qué trae el archivo (códec del video y de los audios, índice del MP4 al final) para saber por
      // qué el equipo no lo abre directo
      probeTracks(urlFor(indexRef.current))
        .catch(() => null)
        .then(p => {
          const file = p && p.headOk ? ' archivo=' + (p.container || '?') + ' video=' + (p.video || '?') + ' audio=' + (p.audio.map(a => a.codec + (a.lang ? '(' + a.lang + ')' : '')).join(',') || '?') + (p.container === 'mp4' ? ' moov=' + (p.moovEnd ? 'final' : 'inicio') : '') : ' archivo=sin leer';
          reportError('playback', 'No se pudo reproducir (' + params.kind + ')', base + file, 'Reproductor');
        });
    };
    const failText = (): string => {
      const vs = vod.current;
      if (vs.xui) return serverText(vs.xui, false) + (vs.xui.xui ? '\n' + vs.xui.xui + (vs.xui.xuiText ? ' · ' + vs.xui.xuiText : '') : '');
      if (vs.gone || vs.srv === 404 || vs.srv === 410) return t('Video no disponible');
      if (vs.inUse) return t('Línea en uso en otro equipo');
      if (vs.stage >= 2) return t('No se pudo continuar donde quedó');
      if (vs.srv >= 400) return t('Error de comunicación con el servidor');
      // el equipo no lo abre de ninguna forma y el servidor (VPS / VDS) está apagado o sin permiso: se dice qué falta
      if (engineDenied()) return t('Este video no se puede abrir en este equipo: es necesario encender el servidor.');
      return t('No se pudo reproducir este contenido.');
    };
    // película o episodio que todavía no sonó (Roku: onError → streamCheck, Continuar viendo por pasos)
    const vodError = (): boolean => {
      const vs = vod.current;
      const i = indexRef.current;
      const e = params.kind === 'live' ? null : params.queue[i];
      if (!e || c.hasPlayed() || c.panelActive()) return false;
      const err: any = (v as any).error;
      if (vs.attempts.length < 12) vs.attempts.push((flipped.current ? 'otro protocolo' : 'directo') + ': ' + (err?.code ?? '') + ' ' + String(err?.message || '').slice(0, 80) + (c.mp4Note() ? ' (lector MP4: ' + c.mp4Note() + ')' : ''));
      const at = c.resumePos();
      // 1) una vez: qué contesta el servidor (código, cuenta, si la película sigue y con qué extensión)
      if (!vs.checked) {
        vs.checked = true;
        setStatus(t('Cargando…'));
        streamCheck(urlFor(i), getState().session!, params.kind === 'movie' ? e.id : '', true).then(r => {
          // mientras el servidor contestaba, el video empezó solo: se queda como está
          if (!alive || indexRef.current !== i || c.hasPlayed()) return;
          vs.srv = r.code;
          if (r.status !== undefined) vs.acct = ' cuenta=' + r.status + ' conexiones=' + r.active + '/' + r.max;
          vs.inUse = r.code >= 400 && !!r.max && (r.active || 0) >= r.max;
          // el servidor sí entrega el video y el equipo no lo abre: es el formato; directo al panel (sin el otro
          // protocolo, el DNS ni otra vuelta: antes el panel lo preparaba hasta 3 veces y tardaba mucho)
          vs.format = r.code >= 200 && r.code < 300 && !r.html && /video|octet|matroska|mp4|msvideo|mpeg/i.test(r.type || '');
          vs.attempts.push('servidor: ' + r.code + ' tipo=' + (r.type || '?') + (r.size ? ' tamaño=' + Math.round(r.size / 1048576) + 'MB' : '') + (r.ranges ? ' rangos=' + r.ranges : '') + (r.moved ? ' redirige=' + r.moved : '') + (r.xui ? ' xui=' + r.xui + ' (' + (r.xuiText || '') + ')' : r.html ? ' html=«' + (r.page || '') + '»' : '') + vs.acct + (r.exists !== undefined ? ' existe=' + r.exists + ' ext=' + r.ext : ''));
          if (r.xui) {
            // el servidor contestó con la página de error de XUI («Debug Mode»): el motivo exacto, sin insistir
            vs.xui = r;
            return failVod(failText());
          }
          if (r.exists === false) {
            // la película ya no está en el servidor (el catálogo guardado quedó viejo)
            vs.gone = true;
            return failVod(failText());
          }
          if (r.ext && e.ext && r.ext !== e.ext.toLowerCase() && !vs.extFixed) {
            // el servidor la tiene con otra extensión: se abre con la de verdad
            vs.extFixed = true;
            vs.checked = false;
            e.ext = r.ext;
            setTimeout(() => alive && load(i, at), 1000);
            return;
          }
          if (r.code === 404 || r.code === 410) return failVod(failText());
          if (r.status && r.status !== 'active') return failVod(t('Línea no activa'));
          if (r.code >= 400 && !vs.waited) {
            // 403 de una línea de pocas conexiones: el servidor sigue contando el intento anterior unos segundos
            vs.waited = true;
            setStatus(t('Reintentando…'));
            setTimeout(() => alive && load(i, at), 10000);
            return;
          }
          onErrorRef.current();
        });
        return true;
      }
      // 2) Continuar viendo: nunca empieza solo desde el principio (eso es el botón «Desde el principio»)
      if (at > 5 && c.seeking()) {
        if (vs.stage === 0) {
          vs.stage = 1;
          setStatus(t('Preparando desde donde quedó…'));
          setTimeout(() => {
            // ya suena donde quedó (el televisor tardó): no se le quita el video
            if (!alive || indexRef.current !== i || c.hasPlayed()) return;
            c.panelOpen(at).then(ok => !ok && alive && onErrorRef.current());
            // el panel tampoco empieza a sonar en 60 s (antes quedaba en «Preparando desde donde quedó…» sin fin): se
            // deja y sigue el último paso (otra vez directo en el segundo guardado; si no, el aviso)
            setTimeout(() => {
              if (!alive || indexRef.current !== i || vod.current.stage !== 1 || c.hasPlayed()) return;
              c.panelStop();
              onErrorRef.current();
            }, 60000);
          }, 4000);
          return true;
        }
        if (vs.stage === 1) {
          // el panel no pudo (o no está): otra vez directo en el segundo guardado 10 s después
          vs.stage = 2;
          setStatus(t('Preparando desde donde quedó…'));
          setTimeout(() => alive && indexRef.current === i && !c.hasPlayed() && load(i, at), 10000);
          return true;
        }
        failVod(failText());
        return true;
      }
      return false;
    };
    // canal que no abrió de ninguna forma: se le pregunta al servidor qué pasa y el aviso dice el motivo (igual que
    // Roku); al panel va cada intento (formato, protocolo, lo que dijo el reproductor) y lo que contestó el servidor
    // canal que no abrió: el aviso dice el motivo (igual que Roku) según lo que contestó el servidor; al panel va cada
    // intento (formato, protocolo, lo que dijo el reproductor) y la respuesta del servidor (código, página de XUI, cuenta)
    const showLive = (r: StreamCheck) => {
      const vs = vod.current;
      const i = indexRef.current;
      const ch = params.kind === 'live' ? params.channels[i] || params.channel : null;
      const acct = r.status !== undefined ? ' cuenta=' + r.status + ' conexiones=' + r.active + '/' + r.max : '';
      let text: string;
      if (r.xui) text = serverText(r, true);
      else if (r.status && r.status !== 'active') text = t('Línea no activa');
      else if (r.code >= 400 && r.max && (r.active || 0) >= r.max) text = t('Línea en uso en otro equipo');
      else if (r.code === 404 || r.code === 410) text = t('Canal no disponible en el servidor');
      else if (r.code === 401 || r.code === 403) text = t('El servidor rechazó el canal ({x})', { x: String(r.code) });
      else if (r.code >= 500) text = t('El servidor del canal tiene problemas ({x})', { x: String(r.code) });
      else if (r.code === 0) text = t('Sin conexión con el servidor del canal');
      else if (r.code >= 400) text = t('Error de comunicación con el servidor');
      else text = t('El equipo no pudo abrir el video de este canal');
      setBuffering(false);
      setStatus('');
      setError(text + (r.xui ? '\n' + r.xui + (r.xuiText ? ' · ' + r.xuiText : '') : ''));
      reportError(
        'playback',
        'No se pudo reproducir (live): ' + text,
        'canal=' + (ch?.name || '') + ' id=' + (ch?.id || '') + ' servidor=' + r.code + ' tipo=' + (r.type || '') + (r.xui ? ' xui=' + r.xui + ' (' + (r.xuiText || '') + ')' : r.html ? ' html=«' + (r.page || '') + '»' : '') + acct +
          ' formatos=' + LIVE_FORMATS.join(',') + ' dnsElegido=' + (dnsUrl.current?.i === i) + ' intentos=[' + vs.attempts.join(' | ') + ']',
        'Reproductor',
      );
    };
    const failLive = () => {
      const vs = vod.current;
      if (vs.live) return showLive(vs.live);
      const i = indexRef.current;
      const revision = loadRev.current;
      setStatus(t('Revisando el canal…'));
      streamCheck(urlFor(i), getState().session!, '', true).then(r => alive && indexRef.current === i && loadRev.current === revision && showLive(r));
    };
    // siguiente forma de abrir el canal: los otros formatos, luego el otro protocolo (http / https) con los formatos
    // otra vez y, si hay un DNS elegido, por él. Sin vueltas extra: muchos intentos seguidos hacen que el servidor
    // (XUI) bloquee el equipo un rato y luego tampoco abren las películas
    const nextLive = () => {
      const i = indexRef.current;
      // televisor: su reproductor no abrió el .m3u8 ni el .ts; el mismo canal (.m3u8) con el lector de la app antes de la
      // dirección corta. En los demás equipos no hace nada
      const cur = dnsUrl.current && dnsUrl.current.i === i ? dnsUrl.current.url : urlFor(i);
      if (LIVE_FORMATS[fmtAt.current] === 'ts' && c.liveReader(cur.replace(/\.ts(\?|$)/i, '.m3u8$1'))) {
        setStatus(t('Reintentando…'));
        setBuffering(true);
        readerDog(i);
        return;
      }
      if (fmtAt.current < LIVE_FORMATS.length - 1) {
        fmtAt.current++;
        setStatus(t('Reintentando…'));
        retryLive(i, 1000);
        return;
      }
      if (!triedOther.current) {
        triedOther.current = true;
        flipped.current = !flipped.current;
        fmtAt.current = 0;
        setStatus(t('Reintentando…'));
        retryLive(i, 1500);
        return;
      }
      if (!triedDns.current) {
        triedDns.current = true;
        const revision = loadRev.current;
        viaDns(urlFor(i)).then(url => {
          if (!alive || indexRef.current !== i || loadRev.current !== revision) return;
          if (!url) return failLive();
          dnsUrl.current = { i, url };
          setStatus(t('Reintentando con el DNS elegido…'));
          load(i);
        });
        return;
      }
      failLive();
    };
    const onError = () => {
      if (!alive || zapTimer.current) return;
      if (startDog.current) clearTimeout(startDog.current);
      startDog.current = null;
      if (c.adaptiveFallback()) return;
      if (c.cutByRead()) {
        setStatus(t('Reconectando…'));
        setBuffering(true);
        return;
      }
      if (params.kind === 'live') {
        // Android: el lector de la app no pudo con el canal; el reproductor del equipo, con su plazo
        if (c.liveNative()) {
          liveNote.current = '';
          setStatus(t('Reintentando…'));
          setBuffering(true);
          const i = indexRef.current;
          const revision = loadRev.current;
          startDog.current = setTimeout(() => {
            startDog.current = null;
            if (!alive || indexRef.current !== i || loadRev.current !== revision || !ctl.current || ctl.current.hasPlayed()) return;
            liveNote.current = 'sin imagen en 20 s';
            onErrorRef.current();
          }, 20000);
          return;
        }
        // el reproductor rechazó el video convertido por el lector (MP4): el mismo canal otra vez en MPEG-TS
        const before = c.liveDiag();
        if (c.liveRetryTs()) {
          const ch = params.channels[indexRef.current] || params.channel;
          reportError('warning', 'Canal en vivo: el equipo no aceptó el MP4 del lector (se vuelve a abrir en MPEG-TS o solo con el video)', 'canal=' + (ch?.name || '') + ' id=' + (ch?.id || '') + ' motivo=' + (liveNote.current || 'error del reproductor') + ' · ' + before, 'Reproductor');
          liveNote.current = '';
          setStatus(t('Reconectando…'));
          setBuffering(true);
          // reabierto antes de que se viera: con plazo (antes podía quedar «Reconectando…» sin fin)
          if (!c.hasPlayed()) readerDog(indexRef.current);
          return;
        }
        // qué pasó en este intento (formato, protocolo, código del reproductor o motivo del lector HLS)
        const vs = vod.current;
        const err: any = (v as any).error;
        const diag = c.liveDiag();
        const why = (liveNote.current || (err ? 'error ' + (err.code ?? '') + ' ' + String(err.message || '').slice(0, 80) : 'error')) + (diag ? ' · ' + diag : '');
        liveNote.current = '';
        // El canal ya se estaba viendo y se cortó (servidor, token vencido, red): se vuelve a conectar igual (mismo
        // formato y protocolo, que funcionaban), sin aviso, como cualquier app IPTV. Hasta 5 veces seguidas; si volvió
        // a sonar más de 90 s, la cuenta empieza de nuevo. Antes se trataba como un canal que no abre: probaba otras
        // formas y terminaba en «El equipo no pudo abrir el video de este canal».
        const rc = liveRecon.current;
        if (c.hasPlayed() && Date.now() - rc.ok > 90000) rc.n = 0;
        if ((c.hasPlayed() || rc.n > 0) && rc.n < 5) {
          rc.n++;
          if (rc.n === 1) {
            const ch = params.channels[indexRef.current] || params.channel;
            reportError('warning', 'Canal cortado mientras se veía (se reconecta solo)', 'canal=' + (ch?.name || '') + ' id=' + (ch?.id || '') + ' minutos=' + Math.round((Date.now() - (rc.since || Date.now())) / 60000) + ' motivo=' + why, 'Reproductor');
          }
          setStatus(t('Reconectando…'));
          setBuffering(true);
          const i = indexRef.current;
          retryLive(i, [300, 1000, 2000, 4000, 8000][rc.n - 1]);
          return;
        }
        if (vs.attempts.length < 16) vs.attempts.push(LIVE_FORMATS[fmtAt.current] + (diag ? ' (lector de la app)' : (v as any).nativeLive ? ' (reproductor del equipo)' : '') + (flipped.current ? ' (otro protocolo)' : '') + (dnsUrl.current ? ' (DNS)' : '') + ': ' + why);
        // al primer fallo se le pregunta una vez al servidor: si contesta con un error (página de XUI, 4xx, cuenta no
        // activa) no se insiste, se dice el motivo
        if (!vs.checked) {
          vs.checked = true;
          const i = indexRef.current;
          const revision = loadRev.current;
          setStatus(t('Revisando el canal…'));
          streamCheck(urlFor(i), getState().session!, '', true).then(r => {
            if (!alive || indexRef.current !== i || loadRev.current !== revision) return;
            vs.live = r;
            // una página sin código de XUI no dice el motivo: se siguen probando las otras formas
            if (r.xui || r.code >= 400 || (r.status && r.status !== 'active')) return showLive(r);
            nextLive();
          });
          return;
        }
        nextLive();
        return;
      }
      // el panel prepara o ya entrega este video: lo resuelve él. Antes se probaba primero el otro protocolo con el video
      // directo y el idioma o el subtítulo pedido se perdía
      if (c.panelActive()) {
        void c.onError();
        return;
      }
      // el MP4 que lee la app no le gustó al reproductor: el modo directo de siempre (y sus pasos) con este video
      if (c.mp4Fallback()) return;
      if (vodError()) return;
      if (vod.current.format) {
        triedOther.current = true;
        triedDns.current = true;
      }
      if (!triedOther.current) {
        triedOther.current = true;
        flipped.current = !flipped.current;
        setStatus(t('Reintentando…'));
        const at = Math.floor(c.resumePos());
        // 2 s después: el servidor suelta la conexión del intento anterior
        setTimeout(() => alive && load(indexRef.current, at), 2000);
        return;
      }
      // audio que el equipo no decodifica (DTS…): lo prepara el panel
      const giveUp = () =>
        c.onError().then(handled => {
          if (!alive || handled) return;
          // una vuelta más tras una pausa (no más: muchos intentos seguidos y el servidor bloquea el equipo)
          if (rounds.current < 1 && !vod.current.format) {
            // otra vuelta sola tras una pausa (el servidor pudo cortar un momento)
            rounds.current++;
            retried.current = false;
            triedOther.current = false;
            triedDns.current = false;
            setStatus(t('Reconectando…'));
            const at = Math.floor(c.resumePos());
            setTimeout(() => alive && load(indexRef.current, at), 5000);
            return;
          }
          failVod(failText());
        });
      if (!triedDns.current) {
        triedDns.current = true;
        const i = indexRef.current;
        const at = Math.floor(c.resumePos());
        viaDns(urlFor(i)).then(url => {
          if (!alive) return;
          if (!url) return giveUp();
          dnsUrl.current = { i, url };
          setStatus(t('Reintentando con el DNS elegido…'));
          load(i, at);
        });
        return;
      }
      giveUp();
    };
    onErrorRef.current = onError;
    const onTrack = () => {
      c.schedulePrefs();
      if (menuOpen.current) showMenu(c.menu());
    };

    // un reproductor que volvía a la miniatura y nadie tomó se cierra antes de abrir este
    if (!inherited) dropReturn();
    const begin: Promise<void> = inherited
      ? Promise.resolve().then(() => {
        initialized = true;
      })
      : stopLivePreview().then(() => {
        if (!alive) return;
        // el primer pedido del video va mientras el reproductor se inicia (antes esperaba a que terminara)
        const first = dnsUrl.current && dnsUrl.current.i === indexRef.current ? dnsUrl.current.url : urlFor(indexRef.current);
        // en el televisor (LG) el video lo pide su propio reproductor: nada adelantado (sería una conexión de más)
        if ((v as any).nativeFiles) {
          // nada
        } else if (live && /\.m3u8(\?|$)/i.test(first)) prefetchList(first);
        else if (!live && /\.mkv(\?|$)/i.test(first)) prefetchRange(first, 0, 262144);
        else if (!live && /\.(mp4|m4v|mov)(\?|$)/i.test(first)) prefetchRange(first, 0, 65536);
        initializing = v.initialize().then(() => { initialized = true; });
        return initializing;
      });
    begin
      .then(() => {
        if (!alive) return;
        ready.current = true;
        v.autoplay = false;
        v.addEventListener('loadedmetadata', onMeta);
        v.addEventListener('timeupdate', onTime);
        v.addEventListener('playing', onPlaying);
        v.addEventListener('waiting', onWaiting);
        v.addEventListener('pause', onPause);
        v.addEventListener('ended', onEnded);
        v.addEventListener('error', onError);
        (v as any).audioTracks?.addEventListener?.('addtrack', onTrack);
        (v as any).audioTracks?.addEventListener?.('change', onTrack);
        (v as any).textTracks?.addEventListener?.('addtrack', onTrack);
        if (surface.current) v.setSurfaceHandle(surface.current);
        if (captions.current) v.setCaptionViewHandle(captions.current);
        if (inherited) {
          vod.current = { idx: indexRef.current, checked: false, waited: false, extFixed: false, stage: 0, retried: false, gone: false, inUse: false, format: false, srv: 0, acct: '', attempts: [], live: null, xui: null };
          // ya suena: se quita el «cargando» y sigue igual (abrirlo otra vez pediría el canal con la conexión de la
          // miniatura todavía contada)
          if (c.hasPlayed()) {
            if (v.paused) void v.play();
            onPlaying();
            return;
          }
          // la miniatura todavía conectaba: sigue con esa misma conexión; si en 25 s no suena, los pasos de siempre
          setBuffering(true);
          setStatus(t('Conectando con el canal…'));
          const i = indexRef.current;
          startDog.current = setTimeout(() => {
            startDog.current = null;
            if (!alive || indexRef.current !== i || !ctl.current || ctl.current.hasPlayed()) return;
            liveNote.current = 'sin imagen en 25 s (miniatura)';
            onErrorRef.current();
          }, 25000);
          return;
        }
        load(indexRef.current, firstResume.current);
      })
      .catch(() => alive && setError(t('No se pudo iniciar el reproductor.')));

    return () => {
      alive = false;
      loadRev.current++;
      if (params.kind === 'live') setLastLive((params.channels[indexRef.current] || params.channel)?.id || '');
      // Se vuelve a TV en vivo con el canal sonando: la miniatura se queda con este mismo reproductor (solo cambia de
      // superficie, como Roku y Vega OS): el canal no se corta ni se abre otra vez (preview-session.ts)
      const backCh = returning.current && params.kind === 'live' ? params.channels[indexRef.current] || params.channel : null;
      if (backCh) {
        if (hideTimer.current) clearTimeout(hideTimer.current);
        if (toastTimer.current) clearTimeout(toastTimer.current);
        if (zapTimer.current) clearTimeout(zapTimer.current);
        zapTimer.current = null;
        if (startDog.current) clearTimeout(startDog.current);
        startDog.current = null;
        try {
          v.removeEventListener('loadedmetadata', onMeta);
          v.removeEventListener('timeupdate', onTime);
          v.removeEventListener('playing', onPlaying);
          v.removeEventListener('waiting', onWaiting);
          v.removeEventListener('pause', onPause);
          v.removeEventListener('ended', onEnded);
          v.removeEventListener('error', onError);
          (v as any).audioTracks?.removeEventListener?.('addtrack', onTrack);
          (v as any).audioTracks?.removeEventListener?.('change', onTrack);
          (v as any).textTracks?.removeEventListener?.('addtrack', onTrack);
        } catch {
          // sigue igual
        }
        offerReturn(backCh.id, v, c);
        video.current = null;
        ctl.current = null;
        ready.current = false;
        return;
      }
      try {
        save(true);
        released = c.destroy();
      } catch {
        // nada que guardar o el motor ya estaba cerrado
      }
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (zapTimer.current) clearTimeout(zapTimer.current);
      zapTimer.current = null;
      try {
        if (initialized) {
          v.removeEventListener('loadedmetadata', onMeta);
          v.removeEventListener('timeupdate', onTime);
          v.removeEventListener('playing', onPlaying);
          v.removeEventListener('waiting', onWaiting);
          v.removeEventListener('pause', onPause);
          v.removeEventListener('ended', onEnded);
          v.removeEventListener('error', onError);
          (v as any).audioTracks?.removeEventListener?.('addtrack', onTrack);
          (v as any).audioTracks?.removeEventListener?.('change', onTrack);
          (v as any).textTracks?.removeEventListener?.('addtrack', onTrack);
          v.pause();
          if (surface.current) v.clearSurfaceHandle(surface.current);
        }
      } catch {
        // el reproductor ya estaba cerrado
      }
      // se libera en segundo plano: deinitializeSync() bloqueaba la app hasta 3 s al salir de un canal que
      // todavía conectaba (deportes) y los Atrás que se apretaban mientras tanto llegaban después a la pantalla de abajo
      try {
        Promise.all([released, initializing?.catch(() => {})]).then(() => initialized ? v.deinitialize() : undefined).catch(() => {});
      } catch {
        // el reproductor ya estaba cerrado
      }
      video.current = null;
      ctl.current = null;
      ready.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // guía del canal actual
  useEffect(() => {
    if (!channel) return;
    let alive = true;
    const s = getState().session;
    // Un barrido con las flechas no necesita descargar la guía de cada paso.
    const timer = setTimeout(() => {
      if (s) channelEpg(s, { id: channel.id, epg: channel.epg, name: channel.name }).then(l => alive && setEpg(l)).catch(() => {});
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [channel]);

  useEffect(() => {
    showOverlay();
  }, [showOverlay]);

  // Atrás: cierra el menú de pistas o sale del reproductor (una sola vez: los Atrás repetidos no pasan a la pantalla de abajo).
  // Se registra una sola vez y lee el estado por referencias: antes se volvía a registrar con cada cambio del menú y un
  // Atrás que llegaba en ese momento lo tomaba el sistema y cerraba la app
  const leaving = useRef(false);
  const askRef = useRef(false);
  askRef.current = askExit;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (leaving.current) return true;
      if (chListRef.current && guideRef.current >= 0) {
        guideRef.current = -1;
        setGuideFor(-1);
        return true;
      }
      if (chListRef.current) {
        chListRef.current = false;
        setChList(false);
        return true;
      }
      if (menuOpen.current) {
        menuOpen.current = false;
        menuSig.current = '';
        setMenu(null);
        showOverlay();
        return true;
      }
      if (controlsFocus.current) {
        setControlsFocused(false);
        showOverlay();
        return true;
      }
      if (askRef.current) {
        askRef.current = false;
        setAskExit(false);
        return true;
      }
      // película o capítulo: se pregunta antes de salir; en vivo, Atrás oculta la información del canal y, con todo
      // oculto, sale
      if (!live) {
        askRef.current = true;
        setAskExit(true);
        return true;
      }
      if (overlayVisible.current) {
        if (hideTimer.current) clearTimeout(hideTimer.current);
        setOverlay(false);
        return true;
      }
      leave();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const leave = () => {
    leaving.current = true;
    try {
      // canal abierto desde TV en vivo: sigue sonando y vuelve a la miniatura (sin pausa: se cortaría un momento); si
      // al cerrarse no puede volver (error, sin sonar), el cierre lo detiene igual
      if (ready.current && !(live && fromLive)) video.current?.pause();
    } catch {
      // ya estaba detenido
    }
    nav.pop();
  };

  // siguiente capítulo como Netflix: aviso en los últimos 15 s; Ver ahora pasa ya, Cancelar deja ver el final y al
  // terminar pasa solo (onEnded)
  const left = dur - pos;
  const nextSecs =
    params.kind === 'episode' && index + 1 < params.queue.length && nextOff !== index && !error && dur > 120 && pos > 60 && left > 0 && left <= 15
      ? Math.ceil(left)
      : 0;

  const openMenu = (mode: 'audio' | 'all' = 'all') => {
    if (!ctl.current || !ready.current) return;
    setMenuMode(mode);
    setControlsFocused(false);
    showMenu(ctl.current.menu());
    ctl.current.wantTracks();
  };

  const chanRef = useRef(channel);
  chanRef.current = channel;
  const onFav = useCallback(() => {
    const ch = chanRef.current;
    if (!ch) return;
    toggleFav('live', ch.id, ch.name, ch.poster, ch.cat);
    menuSig.current = '';
    if (ctl.current) setMenu(ctl.current.menu());
  }, []);
  const onPick = useCallback((m: MenuItem) => {
    ctl.current?.select(m);
    if (m.kind === 'audio') {
      showMenu(null);
      showOverlay();
    } else if (ctl.current) showMenu(ctl.current.menu());
  }, [showMenu, showOverlay]);

  const seek = (delta: number) => {
    const c = ctl.current;
    if (!c || !ready.current || live) return;
    flashKey(delta < 0 ? 'back' : 'fwd');
    const d = c.duration();
    let t = c.realPos() + delta;
    if (d > 0) t = Math.min(t, d - 2);
    t = Math.max(0, t);
    c.seek(t);
    setPos(t);
    showOverlay();
  };

  const togglePause = () => {
    const v = video.current;
    if (!v || !ready.current) return;
    flashKey('play');
    if (v.paused) v.play();
    else v.pause();
    showOverlay();
  };

  // OK: reintentar tras un error; en vivo, la información del canal (nombre y guía); en películas y capítulos, pausa
  const onSelect = () => {
    if (error) {
      retried.current = false;
      load(indexRef.current, Math.floor(pos));
    } else if (live) showOverlay();
    else togglePause();
  };
  // en vivo, ◀: la lista de canales de la carpeta a la izquierda (como Roku)
  const openChList = () => {
    if (params.kind === 'live' && params.channels.length > 1) {
      setGuideFor(-1);
      setChList(true);
    }
    else showOverlay();
  };
  // ancla de foco: un botón invisible a pantalla completa que tiene el foco mientras no hay menú ni aviso. Sin él, al
  // abrir un canal desde la lista el foco se quedaba en la lista de abajo (oculta) y OK, ▲ y ▼ no llegaban al reproductor
  const anchorOn = !menu && !askExit && !chList && !(nextSecs > 0) && !controlsFocused;
  useTVEventHandler((evt: HWEvent) => {
    if (evt.eventKeyAction !== undefined && evt.eventKeyAction !== 0) return;
    if (menu || askExit || nextSecs > 0 || chList) return; // menú, lista de canales, aviso del siguiente y «¿Salir?» usan el foco normal
    if (controlsFocused) {
      if (evt.eventType === 'down') { setControlsFocused(false); showOverlay(); }
      if (['menu', 'info', 'more', 'context_menu'].includes(evt.eventType)) openMenu();
      return;
    }
    // en vivo solo OK y ▶ (información del canal), ◀ (lista de canales), ▲▼ (cambiar de canal) y MENÚ: pausa y adelantar
    // no hacen nada (pausar un canal en vivo lo dejaba trabado)
    if (live && !['select', 'left', 'right', 'up', 'down', 'channel_up', 'channel_down', 'menu', 'info', 'more', 'context_menu'].includes(evt.eventType)) return;
    switch (evt.eventType) {
      case 'select':
        // OK lo atiende el ancla de foco (onSelect); aquí solo si no está (no se hace dos veces)
        if (!anchorOn) onSelect();
        break;
      case 'playpause':
      case 'play':
      case 'pause':
        togglePause();
        break;
      case 'left':
        live ? openChList() : seek(-10);
        break;
      case 'right':
        live ? showOverlay() : seek(10);
        break;
      case 'skip_backward':
      case 'rewind':
        seek(-30);
        break;
      case 'skip_forward':
      case 'forward':
      case 'fastforward':
        seek(30);
        break;
      case 'up':
      case 'channel_up':
        if (live) zap(-1);
        else {
          showOverlay();
          // solo las series tienen botones (capítulo anterior / siguiente)
          if (params.kind === 'episode') setControlsFocused(true);
        }
        break;
      case 'channel_down':
        zap(1);
        break;
      case 'down':
        if (live) zap(1);
        else openMenu();
        break;
      case 'menu':
      case 'info':
      case 'more':
      case 'context_menu':
        openMenu();
        break;
      default:
        showOverlay();
    }
  });

  const now = nowSec();
  const cur = epg.find(e => e.s <= now && now < e.e);
  // el reproductor de Vega no siempre da la duración (la barra quedaba en 0 % aunque el tiempo avanzara): la del
  // servidor, como el avance de Continuar viendo
  const total = dur || (params.kind !== 'live' ? params.queue[index]?.dur || 0 : 0);
  const pct = total > 0 ? Math.min(100, (pos / total) * 100) : 0;

  return (
    <View style={s.root}>
      <KeplerVideoSurfaceView
        style={s.video}
        onSurfaceViewCreated={(h: string) => {
          surface.current = h;
          if (ready.current) video.current?.setSurfaceHandle(h);
        }}
        onSurfaceViewDestroyed={(h: string) => {
          // solo si es la superficie que usa el video (si ya se creó otra, no se le quita)
          if (h !== surface.current) return;
          video.current?.clearSurfaceHandle(h);
          surface.current = '';
        }}
      />
      {/* en vivo sin capa de subtítulos: con ella, los canales que traen subtítulos ocultos (CC) en el video (HBO,
          Warner…) se congelaban en pantalla grande con el audio sonando; la miniatura, sin esa capa, iba bien */}
      {live ? null : (
        <KeplerCaptionsView
          style={s.captions}
          onCaptionViewCreated={(h: string) => {
            captions.current = h;
            if (ready.current) video.current?.setCaptionViewHandle(h);
          }}
        />
      )}

      {/* subtítulos que prepara el panel (WebVTT) */}
      {sub ? (
        <View style={[s.subBox, (overlay || paused) && !live && s.subBoxUp]} pointerEvents="none">
          <Text style={s.subText}>{sub}</Text>
        </View>
      ) : null}

      {buffering && !error ? (
        <View style={s.center}>
          <Loader />
          {status || work ? <Text style={s.status}>{work || status}</Text> : null}
        </View>
      ) : null}

      {nextSecs > 0 && !askExit ? (
        <View style={s.nextCard}>
          <Text style={s.nextTitle}>{t('Siguiente episodio')}</Text>
          <Text style={s.hint}>{t('Empieza en {x} s', { x: nextSecs })}</Text>
          <View style={s.nextRow}>
            <Button label={t('Ver ahora')} primary preferred onPress={() => next()} />
            <Button label={t('Cancelar')} onPress={() => setNextOff(index)} />
          </View>
        </View>
      ) : null}

      {error && !askExit ? (
        <View style={s.center}>
          <Text style={s.error}>{error}</Text>
          <Text style={s.hint}>{t('Atrás para salir')}</Text>
        </View>
      ) : null}

      {anchorOn ? <Focusable preferred onPress={onSelect} style={s.anchor}>{null}</Focusable> : null}
      {/* series: solo capítulo anterior |◀ y siguiente ▶| (adelantar, atrasar y pausa van con ◀ ▶ y OK del control, sin
          botones en pantalla); con ▲ se eligen (◀ ▶ para moverse, OK para usar, ▼ vuelve) */}
      {params.kind === 'episode' && (overlay || paused) && !buffering && !error && !menu && !askExit && !(nextSecs > 0) ? (
        <View style={s.centerCtl} pointerEvents={controlsFocused ? 'auto' : 'none'}>
          <CtlButton icon="prev" on={false} focusable={controlsFocused} disabled={index === 0} onPress={prevEp} />
          <CtlButton icon="next" on={false} focusable={controlsFocused} preferred disabled={index + 1 >= params.queue.length} onPress={() => next()} />
        </View>
      ) : null}
      {overlay || paused ? (
        <View style={s.overlay}>
          <View style={s.topBar}>
            {live && channel ? <ChannelLogo uri={channel.poster} style={s.chLogo} /> : null}
            <Text style={s.title} numberOfLines={1}>
              {title}
            </Text>
            {live && channel && isFav('live', channel.id) ? <Text style={s.star}>★</Text> : null}
            {/* sin botón de audio arriba: los idiomas salen con ▼ (películas y series) o MENÚ (canales) */}
          </View>
          <View style={s.bottom}>
            {live ? (
              <>
                {cur ? (
                  <>
                    <Text style={s.now}>
                      {t('AHORA')} · {clock(cur.s)} - {clock(cur.e)}
                    </Text>
                    <Text style={s.prog} numberOfLines={1}>
                      {cur.t}
                    </Text>
                    <ProgressBar pct={Math.min(100, ((now - cur.s) / Math.max(1, cur.e - cur.s)) * 100)} />
                  </>
                ) : null}
                <Text style={s.hint}>
                  {t('▲▼ cambiar canal ({x}/{y}) · ◀ lista de canales · MENÚ audio y subtítulos', { x: index + 1, y: params.kind === 'live' ? params.channels.length : 1 })}
                </Text>
              </>
            ) : (
              <>
                <ProgressBar pct={pct} />
                <View style={s.times}>
                  <Text style={s.time}>{hms(pos)}</Text>
                  <Text style={s.time}>{paused ? '❚❚ ' + t('En pausa') : ''}</Text>
                  <Text style={s.time}>{dur > 0 ? '-' + hms(Math.max(0, dur - pos)) : ''}</Text>
                </View>
                <Text style={s.hint}>{t('◀▶ 10 s · OK pausa · ▼ audio y subtítulos')}{params.kind === 'episode' && index + 1 < params.queue.length ? ' · ' + t('al terminar sigue el próximo episodio') : ''}</Text>
              </>
            )}
          </View>
        </View>
      ) : null}

      {work && !buffering ? (
        <View style={s.workBox} pointerEvents="none">
          <Text style={s.workText}>{work}</Text>
        </View>
      ) : null}

      {toast ? (
        <View style={s.toast} pointerEvents="none">
          <Text style={s.toastText}>{toast}</Text>
        </View>
      ) : null}

      {menu ? (
        <TrackMenu
          items={menu}
          audioOnly={menuMode === 'audio'}
          favLabel={live && channel ? (isFav('live', channel.id) ? '★ ' + t('Quitar de favoritos') : '☆ ' + t('Agregar a favoritos')) : ''}
          onFav={onFav}
          onPick={onPick}
        />
      ) : null}
      {chList && params.kind === 'live' ? (
        <LiveGuidePanel
          channels={params.channels}
          index={index}
          epg={epg}
          guideFor={guideFor}
          setGuideFor={setGuideFor}
          onPlay={i => {
            setGuideFor(-1);
            setChList(false);
            goTo(i);
          }}
        />
      ) : null}
      {/* «¿Salir del video?» al frente de todo (aviso de error, barra, menú) con fondo oscuro: antes el aviso de error
          se dibujaba encima y los dos textos se mezclaban */}
      {askExit ? (
        <View style={s.exitShade}>
          <View style={s.exitBox}>
            <Text style={s.nextTitle}>{t('¿Salir del video?')}</Text>
            <View style={s.nextRow}>
              <Button label={t('Salir')} onPress={leave} />
              <Button label={t('Seguir viendo')} primary preferred onPress={() => setAskExit(false)} />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

// Iconos de reproductor dibujados con formas (triángulos con bordes y barras): se ven igual en todo Fire TV, sin
// depender de los símbolos de la fuente
type CtlIconKind = 'play' | 'pause' | 'rew' | 'ffw' | 'prev' | 'next';
function Tri({ dir, size, color }: { dir: 'l' | 'r'; size: number; color: string }) {
  const h = px(size);
  const w = Math.round(h * 0.87);
  return (
    <View style={{ width: 0, height: 0, borderTopWidth: h / 2, borderBottomWidth: h / 2, borderTopColor: 'transparent', borderBottomColor: 'transparent',
      ...(dir === 'r' ? { borderLeftWidth: w, borderLeftColor: color } : { borderRightWidth: w, borderRightColor: color }) }} />
  );
}
function Bar({ size, color }: { size: number; color: string }) {
  return <View style={{ width: px(size * 0.22), height: px(size), backgroundColor: color, borderRadius: px(2) }} />;
}
function CtlIcon({ kind, color, big }: { kind: CtlIconKind; color: string; big?: boolean }) {
  const n = big ? 56 : 36;
  const row = { flexDirection: 'row' as const, alignItems: 'center' as const };
  if (kind === 'play') return <View style={{ marginLeft: px(8) }}><Tri dir="r" size={n} color={color} /></View>;
  if (kind === 'pause') return <View style={[row, { gap: px(n * 0.22) }]}><Bar size={n} color={color} /><Bar size={n} color={color} /></View>;
  if (kind === 'rew') return <View style={row}><Tri dir="l" size={n} color={color} /><Tri dir="l" size={n} color={color} /></View>;
  if (kind === 'ffw') return <View style={row}><Tri dir="r" size={n} color={color} /><Tri dir="r" size={n} color={color} /></View>;
  if (kind === 'prev') return <View style={row}><Bar size={n} color={color} /><Tri dir="l" size={n} color={color} /></View>;
  return <View style={row}><Tri dir="r" size={n} color={color} /><Bar size={n} color={color} /></View>;
}
function CtlButton({ icon, big, on, focusable, preferred, disabled, onPress }: { icon: CtlIconKind; big?: boolean; on: boolean; focusable: boolean; preferred?: boolean; disabled?: boolean; onPress: () => void }) {
  const face = (f: boolean) => {
    const lit = (f || on) && !disabled;
    return (
      <View style={[s.ctlBtn, big && s.ctlBig, lit && s.ctlBtnOn, disabled && s.ctlOff]}>
        <CtlIcon kind={icon} big={big} color={lit ? '#000' : '#fff'} />
      </View>
    );
  };
  if (!focusable) return face(false);
  return (
    <Focusable preferred={preferred} disabled={disabled} onPress={() => !disabled && onPress()}>
      {(f: boolean) => face(f)}
    </Focusable>
  );
}

// Barra de avance con un punto grande donde va el video. Todo en píxeles fijos (ancho de diseño 1760 = 1920 menos los
// márgenes), sin porcentajes, sin flex y sin medir: sobre el video de Vega ninguna de esas formas pintaba el relleno.
// El punto va en el flujo normal (margen izquierdo) y sube sobre la barra con un margen negativo.
const BAR_W = 1760;
const DOT = 30;
function ProgressBar({ pct }: { pct: number }) {
  const p = Math.max(0, Math.min(100, pct || 0));
  const fill = Math.round((px(BAR_W) * p) / 100);
  return (
    <View style={s.barWrap}>
      <View style={s.bar}>
        <View style={[s.barFill, { width: fill }]} />
      </View>
      <View style={[s.dot, { marginLeft: Math.max(0, Math.min(px(BAR_W) - px(DOT), fill - px(DOT / 2))) }]} />
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: '#000' },
    video: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 0 },
    captions: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 2 },
    subBox: { position: 'absolute', left: px(160), right: px(160), bottom: px(70), alignItems: 'center', zIndex: 3 },
    subBoxUp: { bottom: px(260) },
    subText: { color: '#fff', fontSize: px(44), fontWeight: '700', textAlign: 'center', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: px(16), paddingVertical: px(4), textShadowColor: '#000', textShadowRadius: px(4), textShadowOffset: { width: 0, height: 0 } },
    center: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', zIndex: 5 },
    status: { color: C.green, fontSize: px(28), marginTop: px(20) },
    error: { color: '#fff', fontSize: px(38), fontWeight: '700', textAlign: 'center' },
    overlay: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, justifyContent: 'space-between', zIndex: 6 },
    topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: px(80), paddingTop: px(50), paddingBottom: px(40), backgroundColor: alpha(C.bg, 0.6) },
    chLogo: { width: px(130), height: px(74), marginRight: px(24) },
    title: { color: C.text, fontSize: px(44), fontWeight: '800', flex: 1 },
    star: { color: '#f5c518', fontSize: px(40) },
    audioButton: { marginLeft: px(24), minWidth: px(180) },
    bottom: { paddingHorizontal: px(80), paddingBottom: px(60), paddingTop: px(40), backgroundColor: alpha(C.bg, 0.65) },
    barWrap: { width: px(BAR_W), height: px(DOT), marginTop: px(12) },
    bar: { width: px(BAR_W), height: px(8), marginTop: px((DOT - 8) / 2), backgroundColor: alpha(C.text, 0.3), borderRadius: px(4) },
    barFill: { height: px(8), backgroundColor: C.red, borderRadius: px(4) },
    dot: { width: px(DOT), height: px(DOT), marginTop: -px((DOT + 8) / 2), borderRadius: px(DOT / 2), backgroundColor: C.red, borderWidth: px(3), borderColor: '#fff' },
    times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: px(10) },
    time: { color: C.text, fontSize: px(28) },
    now: { color: C.red, fontSize: px(26), fontWeight: '800' },
    prog: { color: C.text, fontSize: px(34), fontWeight: '700', marginTop: px(4) },
    hint: { color: C.sub, fontSize: px(24), marginTop: px(14) },
    workBox: { position: 'absolute', top: px(60), alignSelf: 'center', backgroundColor: alpha(C.bg2, 0.92), borderRadius: px(12), paddingHorizontal: px(30), paddingVertical: px(14), zIndex: 8 },
    workText: { color: C.text, fontSize: px(26), fontWeight: '700' },
    toast: { position: 'absolute', bottom: px(200), alignSelf: 'center', maxWidth: px(1300), backgroundColor: alpha(C.bg2, 0.95), borderRadius: px(12), borderLeftWidth: px(6), borderLeftColor: C.red, paddingHorizontal: px(30), paddingVertical: px(16), zIndex: 9 },
    toastText: { color: C.text, fontSize: px(26) },
    nextCard: { position: 'absolute', right: px(80), bottom: px(140), backgroundColor: alpha(C.bg2, 0.95), borderRadius: px(12), padding: px(30), zIndex: 10 },
    centerCtl: { position: 'absolute', left: 0, right: 0, top: px(430), flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: px(70), zIndex: 7 },
    ctlBtn: { width: px(130), height: px(130), borderRadius: px(65), backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: px(3), borderColor: 'rgba(255,255,255,0.55)', alignItems: 'center', justifyContent: 'center' },
    ctlBig: { width: px(170), height: px(170), borderRadius: px(85) },
    ctlBtnOn: { backgroundColor: C.text, borderColor: C.text, transform: [{ scale: 1.08 }] },
    ctlOff: { opacity: 0.35 },
    anchor: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 1 },
    exitShade: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 50, backgroundColor: 'rgba(0,0,0,0.82)', justifyContent: 'center', alignItems: 'center' },
    exitBox: { backgroundColor: alpha(C.bg2, 0.97), borderRadius: px(12), padding: px(40), alignItems: 'center' },
    nextTitle: { color: C.text, fontSize: px(34), fontWeight: '800' },
    nextRow: { flexDirection: 'row', gap: px(20), marginTop: px(24) },
  }),
);

// perfil infantil: lo que no pasa el filtro no se reproduce aunque llegue por otro camino
function playAllowed(p: PlayParams): boolean {
  if (p.kind === 'live') return catalog.allowed('live', p.channel.id);
  if (p.kind === 'episode') return catalog.allowed('series', p.seriesId);
  return catalog.allowed('vod', p.queue[p.index]?.id || '');
}

export default function Player({ params }: { params: PlayParams }) {
  const nav = useNav();
  const blocked = !playAllowed(params);
  React.useEffect(() => {
    if (!blocked) return;
    showNotice(t('No disponible en este perfil'));
    nav.pop();
  }, [blocked, nav]);
  return blocked ? null : <PlayerScreen params={params} />;
}
