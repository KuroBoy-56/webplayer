// Control remoto del televisor (Media Station X): las teclas llegan como keydown. Se pasan a los useTVEventHandler (como en Vega),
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
  33: 'channel_up', 34: 'channel_down', 427: 'channel_up', 428: 'channel_down', 457: 'info',
  // colores: rojo y verde abren el menú de audio y subtítulos (como TOOLS en Samsung)
  403: 'menu', 404: 'menu',
};
const BACK = new Set([461, 10009, 27]);
const ARROWS: Record<number, 'left' | 'up' | 'right' | 'down'> = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };

function inText(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
}

// Atrás que la app ya atendió (keydown): si el navegador igual va hacia atrás, no se cuenta dos veces
let handledAt = 0;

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
      if (Date.now() - handledAt > 800) pressBack();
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

export function installRemote(): void {
  keepFocus();
  trapHistory();

  // en captura: las casillas de texto no se quedan con las flechas
  document.addEventListener('keydown', e => {
    const el = document.activeElement;
    const typing = inText(el);
    const repeat = e.repeat || held === e.keyCode;
    held = e.keyCode;
    // Atrás (en una casilla de texto, Borrar sigue borrando)
    if (BACK.has(e.keyCode) || (e.keyCode === 8 && !typing)) {
      e.preventDefault();
      handledAt = Date.now();
      pressBack();
      return;
    }
    const type = EVENTS[e.keyCode];
    if (type) for (const l of listeners.slice()) l({ eventType: type, eventKeyAction: 0 });
    const dir = ARROWS[e.keyCode];
    if (!dir) return;
    // en una casilla de texto ◀▶ mueven el cursor; se sale por el borde
    if (typing && (dir === 'left' || dir === 'right')) {
      const t = el as HTMLInputElement;
      const end = dir === 'left' ? t.selectionStart === 0 : t.selectionEnd === t.value.length;
      if (!end) return;
    }
    e.preventDefault();
    step(dir, repeat);
  }, true);
  document.addEventListener('keyup', () => (held = 0), true);
}
