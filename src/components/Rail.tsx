// Filas de carátulas de Inicio, Películas y Series (y la de «Más títulos como este»). Reemplazan a FlatList, que en el
// televisor armaba la fila siguiente al apretar la flecha y guardaba una capa de dibujo de 4 pantallas por fila:
//   - Rail: una fila; solo existen las tarjetas que se ven y unas pocas a cada lado
//   - RowStack: las filas; la de abajo se arma antes de que se pida
// La tarjeta enfocada siempre queda entera a la vista con media de la siguiente: antes llegaba casi afuera de la
// pantalla (la pulsación parecía perdida) y la próxima saltaba media pantalla.
import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { whenQuiet } from '../../web/quiet';
import { onSmartTv } from '../lib/platform';

type Range = [number, number];

// Con el control la fila se desliza con una transición CSS: la hace el chip de video del televisor y el JavaScript solo
// dice a dónde. En celulares y tabletas se corre con el dedo (desplazamiento normal del navegador)
const nav: any = typeof navigator === 'undefined' ? {} : navigator;
const SLIDE = onSmartTv() || !(nav.maxTouchPoints > 0 || (nav.maxTouchPoints === undefined && 'ontouchstart' in globalThis));

// un televisor que no llega a 25 cuadros por segundo al deslizar pasa a saltar directo (se mide en los primeros pasos)
let glide = 160;
let tried = 0;
let slow = 0;
function watch(): void {
  if (!glide || tried >= 6) return;
  tried++;
  let frames = 0;
  const t0 = performance.now();
  const count = () => {
    frames++;
    if (performance.now() - t0 < 160) requestAnimationFrame(count);
    else if (frames < 4 && ++slow >= 3) glide = 0;
  };
  requestAnimationFrame(count);
}

/** el desplazamiento de una caja en un eje, deslizando o con el del navegador */
function useSlide(axis: 'X' | 'Y') {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const pos = useRef(0);
  const prop = axis === 'X' ? 'scrollLeft' : 'scrollTop';
  const size = axis === 'X' ? 'offsetWidth' : 'offsetHeight';
  // lo que mide la caja, sin preguntarlo en cada flecha (medir obliga al navegador a recalcular la página)
  const view = useRef({ key: '', v: 0 });
  const len = useCallback(() => {
    const key = window.innerWidth + 'x' + window.innerHeight;
    if (view.current.key !== key || !view.current.v) view.current = { key, v: box.current?.[size] || 0 };
    return view.current.v;
  }, [size]);
  const get = useCallback(() => (SLIDE ? pos.current : box.current?.[prop] || 0), [prop]);
  const set = useCallback((v: number) => {
    const b = box.current;
    const n = inner.current;
    if (!b || !n) return;
    if (!SLIDE) {
      b[prop] = v;
      return;
    }
    const to = Math.max(0, v);
    if (to === pos.current) return;
    pos.current = to;
    n.style.transition = glide ? 'transform ' + glide + 'ms cubic-bezier(.2,.7,.3,1)' : 'none';
    n.style.transform = 'translate' + axis + '(' + -to + 'px)';
    watch();
  }, [axis, prop]);
  // rueda del control de LG o del mouse
  const wheel = useCallback((d: number) => {
    const b = box.current;
    const n = inner.current;
    if (b && n) set(Math.min(get() + d, n[size] - b[size]));
  }, [get, set, size]);
  // al enfocar, el navegador corre la caja por su cuenta: aquí la posición es la de la transición
  const onScroll = useCallback(() => {
    const b = box.current;
    if (SLIDE && b && b[prop]) b[prop] = 0;
  }, [prop]);
  return { box, inner, get, set, len, wheel, onScroll };
}

// capa propia: al correrse, la tele solo mueve lo ya dibujado (sin esto volvía a dibujar la portada y las filas enteras)
const boxStyle = (axis: 'X' | 'Y'): React.CSSProperties =>
  SLIDE ? { overflow: 'hidden' } : { [axis === 'X' ? 'overflowX' : 'overflowY']: 'auto', [axis === 'X' ? 'overflowY' : 'overflowX']: 'hidden', transform: 'translateZ(0)' };
const LAYER: React.CSSProperties = SLIDE ? { willChange: 'transform' } : {};

/** tarjetas que tocan [x, x + w] con `side` pantallas de más a cada lado. offs: dónde empieza cada una y el final */
export function windowAt(offs: number[], x: number, w: number, side: number): Range {
  const n = offs.length - 1;
  let from = 0;
  while (from < n - 1 && offs[from + 1] <= x - w * side) from++;
  let to = from;
  while (to < n && offs[to] < x + w * (1 + side)) to++;
  return [from, to];
}

/** a dónde se corre la fila para que la tarjeta [l, r] se vea entera con media de la vecina */
export function revealAt(x: number, w: number, l: number, r: number): number {
  const peek = (r - l) / 2;
  if (r + peek > x + w) x = r + peek - w;
  if (l - peek < x) x = l - peek;
  return Math.max(0, Math.round(x));
}

const CHUNK = 5;

export const Rail = memo(function Rail({ count, offs, height, side, end, cell }: {
  count: number;
  // posición fija de cada tarjeta y el final; sin ella (Top 10: el ancho del número cambia) existen todas
  offs?: number[];
  height: number;
  // margen antes de la primera y después de la última
  side: number;
  end: number;
  cell: (i: number) => React.ReactNode;
}) {
  const { box, inner, get, set, len, wheel, onScroll } = useSlide('X');
  // arranca con pocas y suma de a pocas: armar una fila entera de una vez se nota si justo se aprieta una flecha
  const [win, setWin] = useState<Range>([0, offs ? Math.min(CHUNK, count) : count]);
  const now = useRef(win);
  now.current = win;
  const job = useRef<(() => void) | null>(null);

  // las que faltan alrededor de lo que se ve (y se van las que quedaron lejos)
  const grow = useCallback((all?: boolean) => {
    job.current = null;
    if (!box.current || !offs) return;
    const [from, to] = now.current;
    const need = windowAt(offs, get(), len(), 0.3);
    if (need[0] >= from && need[1] <= to && to <= count) return;
    const want = windowAt(offs, get(), len(), 0.6);
    // lejos de lo que hay (rueda, dedo) o con prisa: todo de una vez
    setWin(all || want[0] >= to || want[1] <= from ? want : [Math.max(want[0], from - CHUNK), Math.min(want[1], to + CHUNK)]);
  }, [offs, count, box, get, len]);
  const later = useCallback(() => {
    if (!job.current) job.current = whenQuiet(() => grow());
  }, [grow]);
  useEffect(() => {
    later();
  }, [later, win]);
  useEffect(() => {
    return () => {
      job.current?.();
      job.current = null;
    };
  }, [later]);

  // con el dedo o el mouse la fila no se corre al enfocar: la tarjeta se iría de abajo antes de soltar
  const hand = useRef(false);
  const onMouseDown = () => {
    hand.current = true;
    setTimeout(() => (hand.current = false), 0);
  };
  const onFocus = (e: React.FocusEvent) => {
    if (hand.current) return later();
    const c = (e.target as Element).closest<HTMLElement>('[data-cell]');
    if (!c) return;
    const i = Number(c.getAttribute('data-cell'));
    const l = offs ? offs[i] : c.offsetLeft;
    set(revealAt(get(), len(), l, offs ? offs[i + 1] : l + c.offsetWidth));
    const [from, to] = now.current;
    // flecha sostenida: no hubo un momento quieto y se acaban las tarjetas
    if ((i >= to - 2 && to < count) || (i <= from + 1 && from > 0)) flushSync(() => grow(true));
    else later();
  };

  const cells: React.ReactNode[] = [];
  for (let i = win[0]; i < Math.min(win[1], count); i++) {
    cells.push(
      <div key={i} data-cell={i} style={offs ? { position: 'absolute', top: 0, left: offs[i], width: offs[i + 1] - offs[i] } : { flex: 'none' }}>
        {cell(i)}
      </div>,
    );
  }
  return (
    <div
      ref={box}
      data-rail=""
      onMouseDown={onMouseDown}
      onFocus={onFocus}
      onScroll={() => {
        onScroll();
        if (offs) later();
      }}
      onWheel={SLIDE ? e => {
        if (!e.deltaX) return;
        wheel(e.deltaX);
        if (offs) later();
      } : undefined}
      style={{ position: 'relative', height, ...boxStyle('X') }}>
      <div
        ref={inner}
        style={{
          position: 'relative',
          height,
          ...LAYER,
          ...(offs ? { width: offs[count] + end } : { display: 'inline-flex', paddingLeft: side, paddingRight: end, boxSizing: 'border-box' }),
        }}>
        {cells}
      </div>
    </div>
  );
});

export type StackHandle = { scrollTo: (y: number) => void };

export const RowStack = memo(forwardRef<StackHandle, {
  // dónde empieza cada fila y el final
  tops: number[];
  // espacio debajo de la última: así también ella puede quedar arriba
  pad: number;
  keyOf: (i: number) => string;
  row: (i: number) => React.ReactNode;
}>(function RowStack({ tops, pad, keyOf, row }, ref) {
  const count = tops.length - 1;
  const { box, inner, get, set, wheel, onScroll } = useSlide('Y');
  const [win, setWin] = useState<Range>([0, 2]);
  const now = useRef(win);
  now.current = win;
  const job = useRef<(() => void) | null>(null);
  const topRow = useCallback(() => {
    const y = get() + 1;
    let i = 0;
    while (i < count - 1 && tops[i + 1] <= y) i++;
    return i;
  }, [tops, count, get]);
  // de a una fila por vez hasta tener dos por debajo y dos por encima de la primera que se ve; las que quedan lejos se van
  const grow = useCallback(() => {
    job.current = null;
    const i = topRow();
    const [from, to] = now.current;
    if (i < from || i >= to) return setWin([Math.max(0, i - 1), i + 2]);
    const a = from > Math.max(0, i - 2) ? from - 1 : from < i - 5 ? i - 3 : from;
    const b = to < Math.min(count, i + 3) ? to + 1 : to > i + 6 ? i + 4 : to;
    if (a !== from || b !== to) setWin([a, b]);
  }, [topRow, count]);
  const later = useCallback(() => {
    if (!job.current) job.current = whenQuiet(grow);
  }, [grow]);
  useEffect(() => {
    later();
  }, [later, win]);
  useEffect(() => () => {
    job.current?.();
    job.current = null;
  }, [later]);
  useImperativeHandle(ref, () => ({
    scrollTo: y => {
      set(y);
      const i = topRow();
      const [from, to] = now.current;
      // flecha sostenida: la fila siguiente todavía no existe
      if ((i + 1 >= to && to < count) || (i > 0 && i - 1 < from)) flushSync(grow);
      else later();
    },
  }), [set, topRow, grow, later, count]);

  const out: React.ReactNode[] = [];
  for (let i = win[0]; i < Math.min(win[1], count); i++) {
    out.push(
      <div key={keyOf(i)} data-row="" style={{ position: 'absolute', top: tops[i], left: 0, right: 0 }}>
        {row(i)}
      </div>,
    );
  }
  return (
    <div
      ref={box}
      data-stack=""
      onScroll={() => {
        onScroll();
        later();
      }}
      onWheel={SLIDE ? e => {
        if (!e.deltaY) return;
        wheel(e.deltaY);
        later();
      } : undefined}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, ...boxStyle('Y') }}>
      <div ref={inner} style={{ position: 'relative', height: tops[count] + pad, ...LAYER }}>{out}</div>
    </div>
  );
}));
