// @amazon-devices/react-native-w3cmedia en el televisor: el mismo VideoPlayer (forma de <video>) que usa
// la app de Vega. En una TV Samsung va sobre AVPlay (webapis.avplay: MKV, MP4, TS, HLS, 4K, varias pistas
// de audio y subtítulos del archivo); en un navegador (pruebas) es un <video> normal.
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native-web';
import { UA } from '../../src/lib/http';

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
  // traspaso entre la miniatura de TV en vivo y la pantalla grande (src/player/preview-session.ts): el video sigue sonando
  // donde está hasta que la otra superficie lo toma (AVPlay: sigue en su plano; <video>: no sale de la página)
  park?(): void;
}

const g = globalThis as any;

// ---------- pantalla transparente sobre el video de AVPlay (el video va en un plano debajo de la página) ----------

let cleared: { el: HTMLElement; bg: string }[] = [];
// el reproductor que dejó transparente el camino hasta su superficie: otro (uno viejo que se cierra después de entregar
// AVPlay) no se lo vuelve a tapar
let clearedBy: unknown = null;
function seeThrough(from: HTMLElement | null, by?: unknown) {
  restore();
  clearedBy = by ?? null;
  for (let el = from; el; el = el.parentElement) {
    cleared.push({ el, bg: el.style.getPropertyValue('background-color') });
    el.style.setProperty('background-color', 'transparent', 'important');
  }
}
function restore(by?: unknown) {
  if (by !== undefined && by !== clearedBy) return;
  for (const c of cleared) c.el.style.setProperty('background-color', c.bg);
  cleared = [];
  clearedBy = null;
}

// ---------- lista de pistas con la forma de audioTracks / textTracks ----------

function trackList(): any {
  const list: any = [];
  const ls: Listener[] = [];
  list.addEventListener = (_t: string, l: Listener) => ls.push(l);
  list.removeEventListener = (_t: string, l: Listener) => {
    const i = ls.indexOf(l);
    if (i >= 0) ls.splice(i, 1);
  };
  list.fire = () => ls.slice().forEach(l => l());
  return list;
}

function info(t: any): any {
  try {
    return typeof t.extra_info === 'string' ? JSON.parse(t.extra_info) : t.extra_info || {};
  } catch {
    return {};
  }
}

// ---------- AVPlay ----------

// AVPlay es uno solo para toda la app: el VideoPlayer que lo abrió por última vez es el dueño. Uno viejo que se cierra
// después (la miniatura que entregó su canal, un reproductor que nadie tomó) no detiene ni pausa el del dueño
let avOwner: unknown = null;

class AvPlayer implements VideoPlayer {
  autoplay = false;
  paused = true;
  error: any = null;
  // HLS del motor del panel: AVPlay lo abre directo (sin Media Source Extensions)
  readonly nativeHls = true;
  // MP4 / MKV / TS los abre AVPlay por hardware (playback.ts no usa sus lectores propios, que necesitan MSE: AVPlay no
  // recibe un MediaSource) y cambia el audio y los subtítulos del archivo él mismo (tvSelectTrack): el servidor del
  // panel queda como último recurso, igual que en LG
  readonly nativeFiles = true;
  readonly noMse = true;
  // los canales (HLS y MPEG-TS) también los abre AVPlay (playback.ts: tvLivePlayer)
  readonly nativeLive = true;
  // canal en vivo (playback.ts lo marca antes de abrir): cuenta como empezado apenas suena y nunca recibe el salto corto
  liveHint = false;
  readonly audioTracks = trackList();
  readonly textTracks = trackList();
  private url = '';
  private time = 0;
  private dur = NaN;
  private gen = 0;
  private prepared = false;
  private wantPlay = false;
  // el video ya avanza (primer oncurrentplaytime tras play): antes de eso «playing» no se avisa (AVPlay puede quedarse
  // juntando datos con la pantalla en negro) y los cambios de pista esperan (setSelectTrack en pleno arranque lo trababa)
  private started = false;
  private pending: { type: string; index: number }[] = [];
  private host: HTMLElement | null = null;
  private subEl: HTMLDivElement | null = null;
  private subTimer: any = null;
  private ls: Record<string, Listener[]> = {};
  private av = g.webapis.avplay;
  private onVisibility = () => {
    try {
      if (document.hidden) this.av.suspend();
      else this.av.restore();
    } catch {
      // modelo sin suspend/restore
    }
  };

  addEventListener(t: string, l: Listener) {
    (this.ls[t] = this.ls[t] || []).push(l);
  }
  removeEventListener(t: string, l: Listener) {
    const a = this.ls[t] || [];
    const i = a.indexOf(l);
    if (i >= 0) a.splice(i, 1);
  }
  private fire(t: string) {
    for (const l of (this.ls[t] || []).slice()) l({ type: t });
  }

  get src() {
    return this.url;
  }
  set src(u: string) {
    this.open(u);
  }
  get currentTime() {
    return this.time;
  }
  set currentTime(t: number) {
    if (!this.prepared || this.dur === 0 || avOwner !== this) return;
    this.time = t;
    this.fire('seeking');
    try {
      this.av.seekTo(Math.max(0, Math.floor(t * 1000)), () => this.fire('seeked'), () => {});
    } catch {
      // en vivo no se puede adelantar
    }
  }
  get duration() {
    return this.dur;
  }

  play() {
    this.wantPlay = true;
    if (!this.prepared || avOwner !== this) return Promise.resolve();
    try {
      this.av.play();
      this.paused = false;
      this.fire('play');
      if (!this.started && !this.liveHint) this.nudge(this.gen);
      // canal en vivo: suena apenas arranca (no todos los modelos avisan el tiempo en vivo); archivos: al avanzar
      if (this.started) this.fire('playing');
      else if (this.liveHint) this.begin();
    } catch {
      // el estado no permite reproducir todavía
    }
    return Promise.resolve();
  }
  pause() {
    this.wantPlay = false;
    if (!this.prepared || avOwner !== this) {
      this.paused = true;
      return;
    }
    try {
      this.av.pause();
    } catch {
      // ya en pausa
    }
    this.paused = true;
    this.fire('pause');
  }

  // force: abrir otro video (AVPlay se cierra aunque lo tuviera otro VideoPlayer); si no, solo si es el dueño
  private close(force = false) {
    if (!force && avOwner !== this) return;
    try {
      this.av.stop();
    } catch {}
    try {
      this.av.close();
    } catch {}
    if (avOwner === this) avOwner = null;
  }

  private open(url: string) {
    const g0 = ++this.gen;
    this.close(true);
    avOwner = this;
    this.url = url;
    this.error = null;
    this.prepared = false;
    this.started = false;
    this.pending = [];
    this.time = 0;
    this.dur = NaN;
    this.paused = true;
    this.showSub('', 0);
    this.audioTracks.length = 0;
    this.textTracks.length = 0;
    if (!url) return;
    const fail = (why: string) => {
      if (g0 !== this.gen) return;
      this.error = { code: 4, message: why };
      this.fire('error');
    };
    try {
      this.av.open(url);
      try {
        this.av.setStreamingProperty('USER_AGENT', UA);
      } catch {}
      try {
        // contenido UHD en HLS / DASH (sin efecto en los demás)
        this.av.setStreamingProperty('SET_MODE_4K', 'TRUE');
      } catch {}
      // canales: el margen de AVPlay queda el de fábrica (con setBufferingParam a 4 s los canales no abrían, 1.8.0-1.8.3)
      this.av.setListener({
        onbufferingstart: () => g0 === this.gen && this.fire('waiting'),
        onbufferingcomplete: () => {
          if (g0 !== this.gen || this.paused) return;
          // canal en vivo: por si el modelo no avisa el tiempo en vivo, el búfer lleno ya cuenta como empezado
          if (!this.started && this.liveHint) this.begin();
          else if (this.started) this.fire('playing');
        },
        oncurrentplaytime: (ms: number) => {
          if (g0 !== this.gen) return;
          this.time = ms / 1000;
          // AVPlay puede avisar 0 ms una y otra vez sin mostrar nada (episodios con el índice al final, desde el
          // principio): cuenta como empezado recién cuando el tiempo pasa de 0
          if (!this.started && !this.paused && ms > 0) this.begin();
          this.fire('timeupdate');
        },
        onstreamcompleted: () => {
          if (g0 !== this.gen) return;
          this.paused = true;
          this.fire('ended');
        },
        onerror: (e: any) => fail(String(e)),
        onsubtitlechange: (d: number, text: string) => g0 === this.gen && this.showSub(text, d),
        onevent: () => {},
      });
      this.layout();
      try {
        this.av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
      } catch {}
      this.av.prepareAsync(
        () => {
          if (g0 !== this.gen) return;
          this.prepared = true;
          const d = this.av.getDuration();
          this.dur = d > 0 ? d / 1000 : Infinity;
          this.readTracks();
          this.fire('loadedmetadata');
          this.fire('canplay');
          if (this.wantPlay || this.autoplay) this.play();
        },
        (e: any) => fail(String(e)),
      );
    } catch (e) {
      setTimeout(() => fail(String(e)), 0);
    }
  }

  // pistas del archivo: el menú de audio y subtítulos las cambia con setSelectTrack
  private readTracks() {
    let all: any[] = [];
    let cur: any[] = [];
    try {
      all = this.av.getTotalTrackInfo() || [];
      cur = this.av.getCurrentStreamInfo() || [];
    } catch {
      return;
    }
    const on = (type: string) => cur.find(t => t.type === type)?.index;
    const audioOn = on('AUDIO');
    const self = this;
    for (const t of all) {
      const x = info(t);
      if (t.type === 'AUDIO') {
        let enabled = t.index === audioOn;
        this.audioTracks.push({
          kind: 'main',
          label: x.language || '',
          language: x.language || '',
          get enabled() {
            return enabled;
          },
          set enabled(v: boolean) {
            if (v && !enabled) {
              if (!self.select('AUDIO', t.index)) return;
              for (const o of self.audioTracks) if (o !== this) o.setOff();
            }
            enabled = v;
          },
          setOff() {
            enabled = false;
          },
        });
      } else if (t.type === 'TEXT') {
        let mode = 'disabled';
        this.textTracks.push({
          kind: 'subtitles',
          label: x.track_lang || x.language || '',
          language: x.track_lang || x.language || '',
          get mode() {
            return mode;
          },
          set mode(v: string) {
            mode = v;
            try {
              if (v === 'showing') {
                self.av.setSelectTrack('TEXT', t.index);
                self.av.setSilentSubtitle(false);
              } else if (!self.textTracks.some((o: any) => o.mode === 'showing')) {
                self.av.setSilentSubtitle(true);
                self.showSub('', 0);
              }
            } catch {
              // pista sin control
            }
          },
        });
      }
    }
    try {
      // sin elegir nada no se muestran subtítulos (Ajustes › idioma de subtítulos decide)
      this.av.setSilentSubtitle(true);
    } catch {}
    this.audioTracks.fire();
    this.textTracks.fire();
  }

  // pista n (orden en el archivo, como la lee probe.ts) del tipo pedido; true = AVPlay la tomó. Funciones flecha:
  // playback.ts las llama sueltas (const sel = v.tvSelectTrack; sel('audio', n))
  readonly tvSelectTrack = (type: 'audio' | 'text', n: number): boolean => {
    const want = type === 'audio' ? 'AUDIO' : 'TEXT';
    try {
      const tr = (this.av.getTotalTrackInfo() || []).filter((t: any) => t.type === want)[n];
      if (!tr) return false;
      if (!this.select(want, tr.index)) return false;
    } catch {
      return false;
    }
    // el menú de audio queda marcado igual que si se hubiera elegido en audioTracks
    if (want === 'AUDIO') this.audioTracks.forEach((o: any, i: number) => (i === n ? (o.enabled = true) : o.setOff()));
    return true;
  };

  // archivo que no arranca: AVPlay queda en 0 con la pantalla en negro hasta un salto (con Continuar viendo, que salta,
  // sí empezaba). A los 4 s y a los 10 s sin avanzar, un salto corto desde donde está
  private nudge(g0: number) {
    for (const [ms, step] of [[4000, 1000], [10000, 2000]]) {
      setTimeout(() => {
        if (g0 !== this.gen || this.started || this.paused || avOwner !== this) return;
        try {
          this.av.seekTo(Math.floor(this.time * 1000) + step, () => {}, () => {});
        } catch {
          // todavía sin poder saltar
        }
      }, ms);
    }
  }

  private begin() {
    this.started = true;
    for (const p of this.pending.splice(0)) this.select(p.type, p.index);
    this.fire('playing');
  }

  // cambio de pista: antes de que el video avance queda pendiente (se aplica al empezar)
  private select(type: string, index: number): boolean {
    // canal en vivo: al momento, como hasta la 1.7.9 (esperar lo mandaba en pleno play() y los canales no abrían)
    if (!this.started && !this.liveHint) {
      this.pending = this.pending.filter(p => p.type !== type).concat({ type, index });
      return true;
    }
    try {
      this.av.setSelectTrack(type, index);
      if (type === 'TEXT') this.av.setSilentSubtitle(false);
    } catch {
      return false;
    }
    return true;
  }

  // apaga los subtítulos que dibuja AVPlay
  readonly tvSubtitleOff = (): boolean => {
    this.pending = this.pending.filter(p => p.type !== 'TEXT');
    try {
      this.av.setSilentSubtitle(true);
    } catch {
      return false;
    }
    this.showSub('', 0);
    return true;
  };

  private showSub(text: string, ms: number) {
    if (this.subTimer) clearTimeout(this.subTimer);
    if (!this.subEl) return;
    this.subEl.textContent = text || '';
    this.subEl.style.display = text ? 'block' : 'none';
    if (text && ms > 0) this.subTimer = setTimeout(() => this.showSub('', 0), ms);
  }

  // AVPlay dibuja en coordenadas de 1920x1080 (la página se escala a la pantalla)
  private layout() {
    const r = this.host?.getBoundingClientRect();
    const k = 1920 / (window.innerWidth || 1920);
    try {
      if (r && r.width > 0) this.av.setDisplayRect(Math.round(r.left * k), Math.round(r.top * k), Math.round(r.width * k), Math.round(r.height * k));
      else this.av.setDisplayRect(0, 0, 1920, 1080);
    } catch {}
  }

  async initialize() {
    document.addEventListener('visibilitychange', this.onVisibility);
  }
  async deinitialize() {
    this.gen++;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.close();
    restore(this);
  }
  setSurfaceHandle(h: string) {
    this.host = document.getElementById(h);
    seeThrough(this.host, this);
    // la capa de subtítulos pasa a la superficie nueva (miniatura ↔ pantalla grande con el mismo reproductor)
    if (this.host && this.subEl && this.subEl.parentElement !== this.host) this.host.appendChild(this.subEl);
    if (this.host && !this.subEl) {
      const d = document.createElement('div');
      d.style.cssText =
        'position:absolute;left:8%;right:8%;bottom:7%;text-align:center;color:#fff;font-size:44px;font-weight:700;' +
        'text-shadow:0 0 6px #000,0 0 3px #000;white-space:pre-line;display:none;pointer-events:none';
      this.host.appendChild(d);
      this.subEl = d;
    }
    this.layout();
  }
  // solo si sigue en esa superficie (la miniatura que se desmonta después de entregar el canal no lo toca)
  clearSurfaceHandle(h?: string) {
    if (h && this.host && this.host.id !== h) return;
    this.subEl?.remove();
    this.subEl = null;
    this.host = null;
    restore(this);
  }
  setCaptionViewHandle() {}
  // traspaso miniatura ↔ pantalla grande: AVPlay sigue sonando en su plano, en el mismo rectángulo, hasta que la otra
  // superficie pone el suyo (setDisplayRect); nada se detiene ni se vuelve a abrir
  park() {}
}

// ---------- <video> (navegador / emulador sin AVPlay) ----------

// Traspaso sin cortes: quitar el <video> de la página lo pausa; en el traspaso queda «estacionado» encima de todo, en el
// mismo lugar y tamaño, y la superficie nueva lo mueve con un solo appendChild (como webOS). Si nadie lo toma en 1,5 s
// se oculta.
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

function unpark(): void {
  if (!parkBox || parkBox.childNodes.length > 0) return;
  if (parkTimer) clearTimeout(parkTimer);
  parkTimer = null;
  parkBox.style.cssText = 'display:none';
}

function htmlPlayer(): VideoPlayer {
  const v = document.createElement('video') as any;
  v.setAttribute('playsinline', '');
  v.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;background:#000';
  return Object.assign(v, {
    async initialize() {},
    async deinitialize() {
      v.pause();
      v.removeAttribute('src');
      try {
        v.load();
      } catch {}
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
      if (v.mpxWasPlaying && v.paused) {
        try {
          const p = v.play();
          if (p && p.catch) p.catch(() => {});
        } catch {}
      }
    },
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

// live: canales en vivo con el <video> del navegador del televisor (el lector HLS de la app por MSE, como LG y el
// navegador), no con AVPlay: en los Samsung AVPlay dejó de abrir los canales. Películas y series siguen en AVPlay
export const VideoPlayer: { new (live?: boolean): VideoPlayer } = function VideoPlayer(this: any, live?: boolean) {
  return g.webapis?.avplay && !live ? new AvPlayer() : htmlPlayer();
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

// los subtítulos del archivo los dibuja el propio reproductor (AVPlay: dentro de la superficie)
export function KeplerCaptionsView(_: any) {
  return null;
}
