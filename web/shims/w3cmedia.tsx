// @amazon-devices/react-native-w3cmedia en el televisor: el mismo VideoPlayer (forma de <video>) que usa
// la app de Vega. En MPX Station el <video> es el reproductor del televisor (HLS, MP4 y lo que su equipo decodifica,
// varias pistas de audio si las informa con audioTracks); en un navegador (pruebas) es el <video> de Chrome.
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native-web';
import { onSmartTv, onTvBrowser } from '../../src/lib/platform';

type Listener = (e?: any) => void;

export interface VideoPlayer {
  src: string;
  autoplay: boolean;
  readonly paused: boolean;
  currentTime: number;
  readonly duration: number;
  readonly error: any;
  play(): Promise<void> | void;
  pause(): void;
  addEventListener(type: string, l: Listener): void;
  removeEventListener(type: string, l: Listener): void;
  initialize(): Promise<void>;
  deinitialize(): Promise<void>;
  setSurfaceHandle(h: string): void;
  clearSurfaceHandle(h: string): void;
  setCaptionViewHandle(h: string): void;
  // traspaso entre la miniatura de TV en vivo y la pantalla grande (src/player/preview-session.ts): el video sigue en la
  // página, en el mismo lugar y sonando, hasta que la otra superficie lo toma (sin cerrarlo ni abrir el canal otra vez)
  park?(): void;
}

const g = globalThis as any;

// ---------- <video> del televisor ----------

// ¿el reproductor abre HLS solo? (el televisor sí; Chrome de escritorio no: ahí el HLS del panel va por MSE)
function hlsByItself(v: HTMLVideoElement): boolean {
  try {
    return !!v.canPlayType('application/vnd.apple.mpegurl') || !!v.canPlayType('application/x-mpegURL');
  } catch {
    return false;
  }
}

// ¿el reproductor del televisor Hisense? (en un navegador de pruebas no: ahí los lectores de la app, como en Vega).
// En MPX Station la app es una página: los lectores propios leen el video con fetch y casi ningún servidor IPTV lo permite
// (CORS), así que el video lo abre siempre primero el <video> del televisor, que no tiene esa traba.
// Cualquier otro televisor con MSX (LG, Samsung, Titan OS, Sony, Fire TV…) cuyo navegador abre HLS solo: igual que el
// Hisense. Antes allí los canales iban solo por el lector de la app (fetch con CORS) y en un LG no abría ninguno.
// Celulares y computadoras siguen con los lectores de la app para películas y series; los canales, si su navegador abre
// HLS solo, también van primero por él (el lector de la app queda de respaldo: necesita que el servidor permita CORS).
const onTv = () => onTvBrowser() || (onSmartTv() && hlsByItself(document.createElement('video')));

// ---------- tipo del video para el reproductor del televisor (LG, Samsung y demás; no Hisense) ----------
//
// Un LG solo usa su reproductor por hardware (HLS, MKV, Dolby, varias pistas de audio en audioTracks) si el <video> lleva
// el tipo en un <source>; con solo src mira la dirección: el HLS que prepara la VPS / VDS (…?do=hls…, sin .m3u8) lo abría
// como archivo y fallaba siempre («No se pudo cambiar a …»). Lo mismo que ya hace la app de LG (rama webOS).
// Los canales no se tocan: abren bien con su .m3u8. Hisense tampoco: abre todo con solo src.
const otherTv = () => onSmartTv() && !onTvBrowser();
const onLg = () => otherTv() && (!!g.PalmSystem || /Web0S|webOS/i.test(String(g.navigator?.userAgent || '')));

const FILE_TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', webm: 'video/webm', avi: 'video/x-msvideo' };
// '' = sin tipo, como siempre
export function tvType(url: string): { type: string; hls: boolean } {
  if (!/^https?:\/\//i.test(url)) return { type: '', hls: false };
  if (/[?&]do=hls(&|$)/i.test(url)) return { type: 'application/vnd.apple.mpegurl', hls: true };
  const ext = (url.split(/[?#]/)[0].toLowerCase().match(/\/(?:movie|series)\/.*\.([a-z0-9]{2,4})$/) || [])[1] || '';
  return { type: onLg() ? FILE_TYPES[ext] || '' : '', hls: false };
}

function typed(v: HTMLVideoElement, url: string, at: number): string {
  const k = tvType(url);
  if (!k.type) return '';
  const can = (x: string) => {
    try {
      return !!v.canPlayType(x);
    } catch {
      return false;
    }
  };
  const type = [k.type, k.hls ? 'application/x-mpegURL' : 'video/mp4'].find(can);
  if (!type || !onLg()) return type || '';
  // LG: JSON escapado en el parámetro mediaOption del tipo. Continuar viendo empieza ya en ese segundo (playTime, en ms)
  const opt: any = { mediaTransportType: k.hls ? 'HLS' : 'URI' };
  if (at > 0 && !k.hls) opt.option = { transmission: { playTime: { start: Math.floor(at * 1000) } } };
  return type + ';mediaOption=' + encodeURIComponent(JSON.stringify(opt));
}

// src pone un <source> con el tipo. Si así no abre (o ya se probó y no llegó a sonar), la misma dirección con solo src,
// como antes
function typedSource(v: any): void {
  const srcProp = Object.getOwnPropertyDescriptor(g.HTMLMediaElement?.prototype || {}, 'src');
  if (!srcProp?.set) return;
  let cur = '';
  let tried = '';
  const clear = () => {
    for (const el of Array.from(v.querySelectorAll('source')) as HTMLElement[]) el.remove();
  };
  const plain = (url: string) => {
    clear();
    if (url) return srcProp.set!.call(v, url);
    v.removeAttribute('src');
    try {
      v.load();
    } catch {}
  };
  v.addEventListener('playing', () => (tried = ''));
  Object.defineProperty(v, 'src', {
    configurable: true,
    get: () => cur,
    set: (url: string) => {
      const mine = (cur = String(url || ''));
      const type = mine && mine !== tried ? typed(v, mine, Number(v.startAt) || 0) : '';
      v.startAt = 0;
      tried = type ? mine : '';
      if (!type) return plain(mine);
      clear();
      v.removeAttribute('src');
      const el = document.createElement('source');
      // el error de un <source> llega a él, no al <video>
      el.addEventListener('error', () => {
        if (cur !== mine || el.parentNode !== v) return;
        plain(mine);
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      });
      el.setAttribute('src', mine);
      el.setAttribute('type', type);
      v.appendChild(el);
      try {
        v.load();
      } catch {}
    },
  });
}

// servicio de medios del LG (com.webos.media, el mismo reproductor por hardware): cambia la pista cuando el <video> no
// informa audioTracks / textTracks. false = no está o no lo tomó
function luna(uri: string, params: object): Promise<boolean> {
  return new Promise(resolve => {
    try {
      if (!g.PalmServiceBridge) return resolve(false);
      const b = new g.PalmServiceBridge();
      b.onservicecallback = (msg: string) => {
        try {
          resolve(JSON.parse(msg).returnValue !== false);
        } catch {
          resolve(false);
        }
      };
      b.call(uri, JSON.stringify(params));
      setTimeout(() => resolve(false), 3000);
    } catch {
      resolve(false);
    }
  });
}
const mediaIdOf = (v: any): string => (onLg() ? String(v.mediaId || v.getAttribute?.('mediaId') || '') : '');

// ---------- traspaso sin cortes (miniatura ↔ pantalla grande) ----------
//
// Quitar el <video> de la página lo pausa (el motor lo detiene y en el televisor puede soltar su reproductor): en el
// traspaso nunca sale de la página. Mientras la otra pantalla se dibuja queda «estacionado» encima de todo, en el mismo
// lugar y del mismo tamaño en que se veía, y la superficie nueva lo mueve con un solo appendChild (mover un nodo de un
// lugar a otro de la página no lo pausa). Si nadie lo toma en 1,5 s se oculta (el que lo ofreció lo cierra a los 4-5 s).
let parkBox: HTMLElement | null = null;
let parkTimer: ReturnType<typeof setTimeout> | null = null;

function parkVideo(v: HTMLElement): void {
  if (!v.isConnected) return;
  const r = v.getBoundingClientRect();
  if (!parkBox) {
    parkBox = document.createElement('div');
    parkBox.id = 'mpx-park';
    document.body.appendChild(parkBox);
  }
  const w = r.width > 1 ? r.width : window.innerWidth;
  const h = r.height > 1 ? r.height : window.innerHeight;
  const x = r.width > 1 ? r.left : 0;
  const y = r.height > 1 ? r.top : 0;
  parkBox.style.cssText =
    'position:fixed;left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;overflow:hidden;pointer-events:none;z-index:2147483000;background:#000';
  (v as any).mpxWasPlaying = !(v as any).paused;
  parkBox.appendChild(v);
  if (parkTimer) clearTimeout(parkTimer);
  parkTimer = setTimeout(() => {
    parkTimer = null;
    if (parkBox && parkBox.childNodes.length > 0) parkBox.style.visibility = 'hidden';
  }, 1500);
}

// el video salió del estacionamiento (lo tomó una superficie o se cerró): la caja se oculta
function unpark(): void {
  if (!parkBox || parkBox.childNodes.length > 0) return;
  if (parkTimer) clearTimeout(parkTimer);
  parkTimer = null;
  parkBox.style.cssText = 'display:none';
}

// ---------- «playing» de verdad en los navegadores de Android ----------
//
// En Android el HLS (canales y lo que prepara la VPS / VDS) lo abre el reproductor del sistema, y el navegador avisa
// «playing» apenas se lo entrega, sin esperar imagen ni saber si va a abrir. La app lo creía: quitaba «Conectando…» y sus
// plazos, el canal quedaba en negro y nunca se probaba otra forma. Aquí ese aviso se guarda hasta que el tiempo avanza y
// hay imagen (o 4 s de sonido, en las radios), y entonces sale.
export function honestPlaying(v: any): void {
  let from = -1; // segundo en que se avisó antes de tiempo; -1 = nada pendiente
  let ok = false;
  const reset = () => {
    from = -1;
    ok = false;
  };
  const isHls = () => {
    const u = String(v.currentSrc || v.src || '');
    return /\.m3u8(\?|$)/i.test(u) || /[?&]do=hls(&|$)/i.test(u);
  };
  v.addEventListener('loadstart', reset);
  v.addEventListener('emptied', reset);
  v.addEventListener('playing', (e: any) => {
    if (ok || !isHls()) return;
    e.stopImmediatePropagation();
    if (from < 0) from = v.currentTime || 0;
  });
  const check = (opened: boolean) => {
    if (ok || from < 0 || v.paused) return;
    const ran = (v.currentTime || 0) - from;
    if (!(v.videoWidth > 0 && (opened || ran > 0.2)) && ran < 4) return;
    ok = true;
    v.dispatchEvent(new Event('playing'));
  };
  v.addEventListener('timeupdate', () => check(false));
  // ya sabe el tamaño de la imagen: abrió, aunque ese equipo no informe el tiempo del canal
  v.addEventListener('resize', () => setTimeout(() => check(true), 3000));
}
const onAndroid = () => /Android/i.test(String(g.navigator?.userAgent || ''));

const CLEAR = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function htmlPlayer(): VideoPlayer {
  const v = document.createElement('video') as any;
  v.setAttribute('playsinline', '');
  v.preload = 'auto';
  v.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;background:#000';
  // HLS del motor del panel: el televisor lo abre directo (src/player/hls.ts)
  Object.defineProperty(v, 'nativeHls', { value: hlsByItself(v) });
  // Android: su reproductor de HLS trata la lista que crece (la conversión en marcha) como un canal en vivo y empieza por el
  // final, no donde quedó; la app se la entrega por partes (src/player/hls.ts) y él queda para lo que así no se pueda (HEVC)
  Object.defineProperty(v, 'hlsByParts', { value: onAndroid() && !onTvBrowser() });
  // en el televisor, MP4 / MKV / MOV los abre su reproductor: src/player/playback.ts no usa los lectores propios de Vega
  // salvo para cambiar de audio o subtítulos si el televisor no puede (y si el servidor lo permite)
  Object.defineProperty(v, 'nativeFiles', { value: onTv() });
  // canales con el reproductor del equipo (HLS). Sin MSE (iPhone) ya van directo
  Object.defineProperty(v, 'nativeLive', { value: onTv() || (!!g.MediaSource && hlsByItself(v)) });
  // los navegadores de Android muestran un dibujo gris de «play», pixelado, hasta que llega el video: va uno transparente
  if (!onTvBrowser() && !/Web0S|webOS|Tizen/i.test(String(g.navigator?.userAgent || ''))) v.poster = CLEAR;
  // primero que nadie: los demás escuchan «playing» después
  if (onAndroid() && !onTvBrowser()) honestPlaying(v);
  if (otherTv()) typedSource(v);
  // suelta el video y su conexión con el servidor IPTV sin quitarlo de la pantalla
  const release = () => {
    v.pause();
    for (const el of Array.from(v.querySelectorAll('source')) as HTMLElement[]) el.remove();
    v.removeAttribute('src');
    try {
      v.load();
    } catch {}
  };
  return Object.assign(v, {
    async initialize() {},
    release,
    // pista de audio o subtítulo por su orden en el archivo (0:a:N / 0:s:N), con el servicio de medios del LG
    async tvSelectTrack(type: 'audio' | 'text', index: number): Promise<boolean> {
      const mediaId = mediaIdOf(v);
      if (!mediaId || index < 0 || !(await luna('luna://com.webos.media/selectTrack', { mediaId, type, index }))) return false;
      if (type === 'text') await luna('luna://com.webos.media/setSubtitleEnable', { mediaId, enable: true });
      return true;
    },
    async tvSubtitleOff(): Promise<boolean> {
      const mediaId = mediaIdOf(v);
      return !!mediaId && luna('luna://com.webos.media/setSubtitleEnable', { mediaId, enable: false });
    },
    async deinitialize() {
      release();
      v.remove();
      unpark();
    },
    setSurfaceHandle(h: string) {
      const el = document.getElementById(h);
      if (!el) return;
      const parked = !!parkBox && v.parentElement === parkBox;
      if (v.parentElement !== el) el.appendChild(v);
      if (!parked) return;
      unpark();
      // LG, Samsung y los demás televisores (no Hisense): el canal que abrió su propio reproductor queda en negro al mover
      // el <video> a la otra superficie, hasta cambiar de canal. Se vuelve a abrir la misma dirección: un momento de carga
      // en vez de la pantalla negra (no con los lectores de la app, blob:, que no se pueden volver a abrir así)
      const src = v.getAttribute('src') || '';
      if (onSmartTv() && !onTvBrowser() && /^https?:/i.test(src)) {
        v.src = src;
        try {
          const p = v.play();
          if (p && p.catch) p.catch(() => {});
        } catch {}
        return;
      }
      // en televisores con un motor más viejo, mover el <video> lo pausa: sigue sonando
      if (v.mpxWasPlaying && v.paused) {
        try {
          const p = v.play();
          if (p && p.catch) p.catch(() => {});
        } catch {}
      }
    },
    // solo si el video sigue en esa superficie: la miniatura que se desmonta después de entregarlo a la pantalla grande
    // (o al revés) ya no lo quita de la superficie nueva
    clearSurfaceHandle(h?: string) {
      if (h && v.parentElement && v.parentElement.id !== h) return;
      v.remove();
      unpark();
    },
    setCaptionViewHandle() {},
    park() {
      parkVideo(v);
    },
  });
}

export const VideoPlayer: { new (): VideoPlayer } = function VideoPlayer() {
  return htmlPlayer();
} as any;

export const MediaSource: any =
  g.MediaSource ||
  class {
    static isTypeSupported() {
      return false;
    }
  };

// ---------- superficie del video y capa de subtítulos ----------

let seq = 0;

export function KeplerVideoSurfaceView({ style, onSurfaceViewCreated, onSurfaceViewDestroyed }: any) {
  const ref = useRef<any>(null);
  useEffect(() => {
    const el = ref.current as HTMLElement;
    const id = 'mpx-surface-' + ++seq;
    el.id = id;
    onSurfaceViewCreated?.(id);
    return () => onSurfaceViewDestroyed?.(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <View ref={ref} style={style} />;
}

// los subtítulos del archivo los dibuja el propio reproductor (textTracks del <video>)
export function KeplerCaptionsView(_: any) {
  return null;
}
