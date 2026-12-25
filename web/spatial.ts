// Navegación con las flechas entre lo que tiene foco (como el foco de React Native TV): se elige el más
// cercano en esa dirección, prefiriendo los que están en la misma fila o columna.
const FOCUSABLE = '[tabindex]:not([tabindex="-1"]), input, textarea, select, button, a[href]';

type Dir = 'left' | 'up' | 'right' | 'down';

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden';
}

// con un Modal abierto (aria-modal) solo cuenta lo de adentro: lo de atrás no se ve pero está más cerca
function focusables(): HTMLElement[] {
  const modals = document.querySelectorAll<HTMLElement>('[aria-modal="true"]');
  const scope: ParentNode = modals.length ? modals[modals.length - 1] : document;
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE));
}

function candidates(): HTMLElement[] {
  return focusables().filter(visible);
}

// lo último que tuvo el foco: al volver a una pantalla (cerrar el reproductor, Atrás) se vuelve ahí
const history: HTMLElement[] = [];

function remembered(): HTMLElement | null {
  for (let i = history.length - 1; i >= 0; i--) if (history[i].isConnected && visible(history[i])) return history[i];
  return null;
}

// como en la TV de Vega siempre hay algo con foco: si se perdió (cambió la pantalla) vuelve solo
export function keepFocus(): void {
  document.addEventListener('focusin', e => {
    const el = e.target as HTMLElement;
    const i = history.indexOf(el);
    if (i >= 0) history.splice(i, 1);
    history.push(el);
    if (history.length > 30) history.shift();
  });
  // sin foco dos vueltas seguidas (≥ 250 ms): así el elemento con hasTVPreferredFocus que todavía se está dibujando
  // (p. ej. el canal al volver del reproductor) llega antes y no se le roba el foco
  let lost = 0;
  setInterval(() => {
    const a = document.activeElement as HTMLElement | null;
    if (a && a !== document.body && a.isConnected && visible(a)) {
      lost = 0;
      return;
    }
    if (++lost < 2) return;
    lost = 0;
    (remembered() || first())?.focus();
  }, 250);
}

// primer elemento con foco de la pantalla (arriba a la izquierda)
function first(): HTMLElement | null {
  const all = candidates();
  all.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return ra.top - rb.top || ra.left - rb.left;
  });
  return all[0] || null;
}

export function score(dir: Dir, from: DOMRect, to: DOMRect): number {
  const horiz = dir === 'left' || dir === 'right';
  // distancia en la dirección pedida (borde con borde) y desvío en la otra
  let main: number;
  if (dir === 'right') main = to.left - from.right;
  else if (dir === 'left') main = from.left - to.right;
  else if (dir === 'down') main = to.top - from.bottom;
  else main = from.top - to.bottom;
  const fromC = horiz ? from.top + from.height / 2 : from.left + from.width / 2;
  const toC = horiz ? to.top + to.height / 2 : to.left + to.width / 2;
  // si se superponen en el otro eje no hay desvío (misma fila o columna)
  const overlap = horiz ? to.bottom > from.top && to.top < from.bottom : to.right > from.left && to.left < from.right;
  const side = overlap ? 0 : Math.abs(toC - fromC);
  // centro detrás del elemento actual: no está en esa dirección
  const fromMain = horiz ? from.left + from.width / 2 : from.top + from.height / 2;
  const toMain = horiz ? to.left + to.width / 2 : to.top + to.height / 2;
  const ahead = dir === 'right' || dir === 'down' ? toMain > fromMain : toMain < fromMain;
  if (!ahead || main < -Math.min(horiz ? from.width : from.height, 40)) return Infinity;
  // fuera de la fila / columna solo vale lo que está dentro de un cono de 45° (no saltos en diagonal)
  if (!overlap && side > Math.max(main, 0) + (horiz ? from.height : from.width) / 2) return Infinity;
  return Math.max(0, main) + side * 2.5;
}

export function move(dir: Dir): void {
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || cur === document.body || !visible(cur)) {
    (remembered() || first())?.focus();
    return;
  }
  // a dónde ir pedido por la pantalla (Focusable: data-next-left / data-next-right): gana aunque otro esté más cerca,
  // p. ej. de «Inicio» al avatar aunque una carátula haya quedado detrás de la barra a la misma altura
  // (si apunta a sí mismo, en esa dirección el foco se queda: el borde del menú)
  const link = cur.getAttribute('data-next-' + dir);
  if (link) {
    const to = document.querySelector<HTMLElement>('[data-focus-id="' + link + '"]');
    if (to === cur) return;
    if (to && visible(to)) {
      to.focus();
      return;
    }
  }
  // en una fila de carátulas (components/Rail.tsx) izquierda y derecha van a la vecina, sin medir la pantalla; en la
  // punta el foco se queda. La fila se corre sola para mostrarla entera
  const cell = dir === 'left' || dir === 'right' ? cur.closest('[data-rail] [data-cell]') : null;
  if (cell) {
    const next = dir === 'right' ? cell.nextElementSibling : cell.previousElementSibling;
    next?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
    return;
  }
  // arriba y abajo en Inicio, Películas y Series (RowStack): solo se miran las tarjetas de la fila vecina
  const row = cur.closest('[data-row]');
  const near = row && (dir === 'down' ? row.nextElementSibling : row.previousElementSibling);
  const from = cur.getBoundingClientRect();
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  // la más cercana a lo ancho: una fila corta (pocas plataformas) no se salta aunque el foco esté más a la derecha
  let side: HTMLElement | null = null;
  let sideBy = Infinity;
  // un solo getBoundingClientRect por elemento y visible() solo si mejora al mejor: en la tele, con cientos de
  // carátulas, revisar todos con getComputedStyle en cada tecla se notaba
  for (const el of near ? Array.from(near.querySelectorAll<HTMLElement>(FOCUSABLE)) : focusables()) {
    if (el === cur) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const by = near ? Math.abs(r.left + r.width / 2 - from.left - from.width / 2) : Infinity;
    if (by < sideBy) {
      sideBy = by;
      side = el;
    }
    const s = score(dir, from, r);
    if (s < bestScore && !el.contains(cur) && !cur.contains(el) && visible(el)) {
      bestScore = s;
      best = el;
    }
  }
  best = best || side;
  // las filas de Inicio se deslizan solas hasta la enfocada
  if (best?.closest('[data-stack]')) best.focus({ preventScroll: true });
  else best?.focus();
}

// hasTVPreferredFocus: el foco empieza ahí cuando el elemento aparece
export function preferFocus(el: HTMLElement): void {
  setTimeout(() => {
    if (el.isConnected && visible(el)) {
      // sin preventScroll el navegador corre la página al enfocar y la app queda fuera de la pantalla
      try {
        (el as any).focus({ preventScroll: true });
      } catch {
        el.focus();
      }
    }
  }, 50);
}
