// Celulares, tabletas y computadoras con pantalla táctil (Media Station X en iPhone / Android): la app se maneja con
// el control, así que al primer toque aparecen botones (flechas, OK, Atrás) y gestos que mandan las mismas teclas.
// En un televisor nunca hay un toque: no se crea nada y todo sigue igual.
//   - deslizar desde el borde izquierdo hacia la derecha: Atrás
//   - deslizar desde el borde de abajo hacia arriba: ▼ (en el reproductor abre audio y subtítulos)
//   - tocar el video: OK (pausa / reproduce y muestra los controles)
const HIDE_KEY = 'latmpx:touch_pad_off';
const KEYS = {
  up: [38, 'ArrowUp'],
  down: [40, 'ArrowDown'],
  left: [37, 'ArrowLeft'],
  right: [39, 'ArrowRight'],
  ok: [13, 'Enter'],
  back: [27, 'Escape'],
} as const;
type K = keyof typeof KEYS;

export function sendKey(k: K): void {
  const [code, key] = KEYS[k];
  const t = (document.activeElement as HTMLElement | null) || document.body;
  for (const type of ['keydown', 'keyup']) {
    const e = new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
    // keyCode no se puede poner al crear el evento en los navegadores viejos
    Object.defineProperty(e, 'keyCode', { get: () => code });
    Object.defineProperty(e, 'which', { get: () => code });
    t.dispatchEvent(e);
  }
}

function button(label: string, k: K | null, css: string): HTMLDivElement {
  const b = document.createElement('div');
  b.textContent = label;
  b.style.cssText =
    'position:absolute;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(20,20,20,.6);' +
    'color:#fff;font:bold 44px sans-serif;border:3px solid rgba(255,255,255,.35);user-select:none;-webkit-user-select:none;' + css;
  if (k) {
    let rep: ReturnType<typeof setTimeout> | null = null;
    const stop = () => {
      if (rep) clearTimeout(rep);
      rep = null;
      b.style.background = 'rgba(20,20,20,.6)';
    };
    b.addEventListener('touchstart', e => {
      e.preventDefault(); // sin el clic fantasma ni quitarle el foco a la app
      e.stopPropagation();
      b.style.background = 'rgba(229,9,20,.75)';
      sendKey(k);
      // flechas sostenidas: se repiten como en el control
      if (k !== 'ok' && k !== 'back') {
        const again = (ms: number) => (rep = setTimeout(() => (sendKey(k), again(130)), ms));
        again(450);
      }
    }, { passive: false });
    b.addEventListener('touchend', stop);
    b.addEventListener('touchcancel', stop);
  }
  return b;
}

function makePad(): void {
  const S = 120;
  const pad = document.createElement('div');
  pad.style.cssText = `position:fixed;right:40px;bottom:40px;width:${S * 3}px;height:${S * 3}px;z-index:2147483646;opacity:.85`;
  pad.appendChild(button('▲', 'up', `left:${S}px;top:0;width:${S}px;height:${S}px`));
  pad.appendChild(button('◀', 'left', `left:0;top:${S}px;width:${S}px;height:${S}px`));
  pad.appendChild(button('OK', 'ok', `left:${S}px;top:${S}px;width:${S}px;height:${S}px;font-size:36px`));
  pad.appendChild(button('▶', 'right', `left:${S * 2}px;top:${S}px;width:${S}px;height:${S}px`));
  pad.appendChild(button('▼', 'down', `left:${S}px;top:${S * 2}px;width:${S}px;height:${S}px`));
  const back = button('⟵', 'back', `position:fixed;left:40px;bottom:40px;width:${S}px;height:${S}px;z-index:2147483646;opacity:.85`);
  // ocultar / mostrar los botones (los gestos siguen); se recuerda en el equipo
  const toggle = button('', null, `position:fixed;right:40px;bottom:${S * 3 + 60}px;width:72px;height:72px;font-size:30px;z-index:2147483646;opacity:.7`);
  const show = (on: boolean) => {
    pad.style.display = back.style.display = on ? '' : 'none';
    toggle.textContent = on ? '✕' : '✥';
    try {
      on ? localStorage.removeItem(HIDE_KEY) : localStorage.setItem(HIDE_KEY, '1');
    } catch {}
  };
  toggle.addEventListener('touchstart', e => {
    e.preventDefault();
    e.stopPropagation();
    show(pad.style.display === 'none');
  }, { passive: false });
  document.body.appendChild(pad);
  document.body.appendChild(back);
  document.body.appendChild(toggle);
  let off = false;
  try {
    off = localStorage.getItem(HIDE_KEY) === '1';
  } catch {}
  show(!off);
}

// un video que ocupa casi toda la pantalla (el reproductor, no la miniatura de TV en vivo)
function playerOpen(): boolean {
  for (const v of Array.from(document.querySelectorAll('video'))) {
    const r = v.getBoundingClientRect();
    if (r.width > innerWidth * 0.8 && r.height > innerHeight * 0.8) return true;
  }
  return false;
}

const EDGE = 40;
const SWIPE = 90;

export function installTouch(): void {
  let made = false;
  let start: { x: number; y: number; t: number; target: EventTarget | null } | null = null;
  document.addEventListener('touchstart', e => {
    if (!made) {
      made = true;
      makePad();
    }
    const p = e.touches[0];
    start = e.touches.length === 1 && p ? { x: p.clientX, y: p.clientY, t: Date.now(), target: e.target } : null;
  }, { capture: true, passive: true });
  document.addEventListener('touchend', e => {
    const s = start;
    start = null;
    const p = e.changedTouches[0];
    if (!s || !p) return;
    const dx = p.clientX - s.x;
    const dy = p.clientY - s.y;
    if (s.x < EDGE && dx > SWIPE && Math.abs(dy) < SWIPE) return sendKey('back');
    if (s.y > innerHeight - EDGE && -dy > SWIPE && Math.abs(dx) < SWIPE) return sendKey('down');
    // toque corto en el reproductor (no sobre un botón de la app): OK
    const tap = Math.abs(dx) < 15 && Math.abs(dy) < 15 && Date.now() - s.t < 350;
    if (tap && playerOpen() && !(s.target instanceof Element && s.target.closest('[tabindex],button,input,textarea'))) sendKey('ok');
  }, { capture: true, passive: true });
}
