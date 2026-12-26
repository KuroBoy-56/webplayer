// Control remoto del televisor (Whale OS): las teclas llegan como keydown. Se pasan a los useTVEventHandler (como en Vega),
// las flechas mueven el foco (spatial.ts) y Atrás va al BackHandler. El navegador del televisor entrega todas las teclas sin registrarlas;
// Atrás llega como 8 (Retroceso) en la mayoría de los modelos, 461 o 10009 en otros (y Esc en un teclado).
import { pressBack } from './back';
import { keepFocus, move } from './spatial';

type Listener = (e: { eventType: string; eventKeyAction: number }) => void;
const listeners: Listener[] = [];

export function onRemote(l: Listener): () => void {
  listeners.push(l);
  return () => {
    const i = listeners.indexOf(l);
    if (i >= 0) listeners.splice(i, 1);
  };
}

// keyCode → evento de Vega (useTVEventHandler)
const EVENTS: Record<number, string> = {
  37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'select',
  415: 'play', 19: 'pause', 413: 'pause', 412: 'rewind', 417: 'fastforward',
  // Samsung y televisores Android (Whale OS, Fire TV, Google TV)
  10252: 'playpause', 179: 'playpause', 227: 'rewind', 228: 'fastforward',
  33: 'channel_up', 34: 'channel_down', 427: 'channel_up', 428: 'channel_down', 457: 'info',
  // colores: rojo y verde abren el menú de audio y subtítulos (como TOOLS en Samsung)
  403: 'menu', 404: 'menu',
};
const BACK = new Set([461, 10009, 27]);
// una vez por pulsación aunque se sostengan (las flechas, adelantar y cambiar de canal sí se repiten)
const ONCE = new Set(['select', 'play', 'pause', 'playpause', 'menu', 'info']);
const ARROWS: Record<number, 'left' | 'up' | 'right' | 'down'> = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };

// Whale TV: cada marca y año da su propio número a cada tecla y lo publica en constantes VK_*; las que no están en la
// tabla de arriba se agregan al abrir. Letras y números (48-90) nunca: son del teclado
const VK: Record<string, string> = {
  VK_LEFT: 'left', VK_UP: 'up', VK_RIGHT: 'right', VK_DOWN: 'down', VK_PLAY: 'play', VK_PAUSE: 'pause', VK_STOP: 'pause',
  VK_PLAY_PAUSE: 'playpause', VK_REWIND: 'rewind', VK_FAST_FWD: 'fastforward', VK_PAGE_UP: 'channel_up', VK_PAGE_DOWN: 'channel_down',
  VK_INFO: 'info', VK_MENU: 'menu', VK_SUBTITLE: 'menu', VK_RED: 'menu', VK_GREEN: 'menu',
};
function vkKeys(): void {
  const g = globalThis as any;
  const free = (c: any) => typeof c === 'number' && c > 0 && !EVENTS[c] && !(c >= 48 && c <= 90);
  for (const name of Object.keys(VK)) {
    const code = g[name];
    if (!free(code)) continue;
    EVENTS[code] = VK[name];
    if (/^(left|up|right|down)$/.test(VK[name])) ARROWS[code] = VK[name] as 'left';
  }
  // Retroceso (8) queda como está: en una casilla de texto borra
  for (const c of [g.VK_BACK, g.VK_BACK_SPACE]) if (c !== 8 && free(c)) BACK.add(c);
}

function inText(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
}

// Atrás puede llegar como tecla y además como «página anterior» del navegador, en cualquier orden: cuenta una vez
let backAt = 0;
let backBy = '';
function goBack(by: 'key' | 'history'): void {
  const now = Date.now();
  if (by !== backBy && now - backAt < 800) return;
  backAt = now;
  backBy = by;
  pressBack();
}

// LG, Samsung y otros: en el reproductor la tecla Atrás puede no llegar a la página (o el navegador no deja anularla) y
// el navegador vuelve a la página anterior, la de Media Station X, que abre la app de nuevo: «se reinicia» y sale a
// perfiles. Una entrada de más en el historial se queda con ese «atrás»: la página no se va y cuenta como Atrás.
function trapHistory(): void {
  try {
    const h = window.history;
    if (!h || typeof h.pushState !== 'function') return;
    h.pushState({ mpx: 1 }, '');
    window.addEventListener('popstate', () => {
      try {
        h.pushState({ mpx: 1 }, '');
      } catch {}
      goBack('history');
    });
  } catch {
    // sin historial
  }
}

// Flecha sostenida en un televisor lento: las repeticiones que llegan antes de que se vea el paso anterior no cuentan. Se
// acumulaban y, al soltar la tecla, el foco seguía corriendo solo. Cada toque suelto cuenta siempre
let painting = false;
let held = 0;
function step(dir: 'left' | 'up' | 'right' | 'down', repeat: boolean): void {
  if (repeat && painting) return;
  painting = true;
  requestAnimationFrame(() => requestAnimationFrame(() => (painting = false)));
  move(dir);
}

// hora de la pulsación (los navegadores viejos dan la hora en que la atienden, en milisegundos desde 1970)
const stamp = (e: Event) => e.timeStamp || Date.now();
const DOUBLE = 80; // ms: nadie aprieta dos veces la misma tecla tan rápido; es la misma pulsación que llegó dos veces

export function installRemote(): void {
  vkKeys();
  keepFocus();
  trapHistory();
  let last = { code: 0, at: -1e9, first: false };
  let okAt = -1e9;
  let clickAt = -1e9;

  // en captura: las casillas de texto no se quedan con las flechas
  document.addEventListener('keydown', e => {
    const code = e.keyCode;
    const at = stamp(e);
    const gap = code === last.code ? at - last.at : Infinity;
    // la misma pulsación por segunda vez (229: letras del teclado del sistema, todas con el mismo número). En los
    // navegadores viejos, tras una traba, dos pulsaciones de verdad llegan juntas: ahí solo si no se soltó la tecla
    const twice = code && code !== 229 && last.first && gap < DOUBLE && (held === code || at < 1e12);
    if (twice || (code === 13 && at - clickAt < 300)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const el = document.activeElement;
    const typing = inText(el);
    const repeat = e.repeat || (held === code && gap < 250);
    held = code;
    last = { code, at, first: !repeat };
    if (code === 13) okAt = at;
    // Atrás (en una casilla de texto, Borrar sigue borrando)
    if (BACK.has(code) || (code === 8 && !typing)) {
      e.preventDefault();
      if (!repeat) goBack('key');
      return;
    }
    const type = EVENTS[code];
    if (type && !(repeat && ONCE.has(type))) for (const l of listeners.slice()) l({ eventType: type, eventKeyAction: 0 });
    const dir = ARROWS[code];
    if (!dir) {
      // que el televisor no pause ni adelante el video también por su cuenta
      if (type && type !== 'select') e.preventDefault();
      return;
    }
    // en una casilla de texto ◀▶ mueven el cursor; se sale por el borde
    if (typing && (dir === 'left' || dir === 'right')) {
      const t = el as HTMLInputElement;
      const end = dir === 'left' ? t.selectionStart === 0 : t.selectionEnd === t.value.length;
      if (!end) return;
    }
    e.preventDefault();
    step(dir, repeat);
  }, true);
  document.addEventListener('keyup', e => {
    held = 0;
    if (e.keyCode === 13) okAt = stamp(e);
  }, true);
  // Televisores Android: además de la tecla OK, su navegador hace clic en lo que tiene el foco y cada OK contaba dos
  // veces (un «1» escribía «11»). El clic que viene de un OK no cuenta; el del mouse o el dedo, sí
  document.addEventListener('click', e => {
    const at = stamp(e);
    if (at - okAt > 400) {
      clickAt = at;
      return;
    }
    if (inText(e.target as Element)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
}
