// Filas montadas en Inicio, Series y Películas (como el RowList de Roku, que ya tiene listas las filas de abajo).
// Al bajar, la lista armaba la fila nueva justo al apretar la flecha (sus carátulas y su lista horizontal) y la app se
// trababa a cada paso; al subir no, porque las de arriba ya estaban. Ahora: las 2 filas junto a la enfocada se montan
// siempre; el resto de la ventana (3 abajo, 2 arriba) se monta de a una en los momentos quietos, y lo que queda más allá
// de una fila de margen se suelta también quieto. Dos espacios conservan el alto de las filas no montadas.
export type Win = { lo: number; hi: number };

export const NEAR = 2;
export const AHEAD = 3;
export const BEHIND = 2;
// tope de filas montadas recorriendo seguido (sin momentos quietos): se suelta lo más lejano
export const MAX_ROWS = 6;

// offsets incluye el alto total al final. Los espacios mantienen las coordenadas del ScrollView y el foco usa
// el índice original, aunque las filas lejanas ya no creen vistas nativas ni títulos.
export function rowSpacers(w: Win, offsets: readonly number[]) {
  const count = offsets.length - 1;
  const start = Math.min(w.lo, count);
  const end = Math.max(start, Math.min(w.hi + 1, count));
  return { start, end, before: offsets[start], after: offsets[count] - offsets[end] };
}

// foco en la fila r de n: solo agrega las cercanas que falten (nada se suelta al apretar)
export function onFocusWin(w: Win, r: number, n: number): Win {
  if (n === 0) return w.lo === 0 && w.hi === -1 ? w : { lo: 0, hi: -1 };
  r = Math.max(0, Math.min(r, n - 1));
  let lo = Math.max(0, Math.min(w.lo, r - NEAR));
  let hi = Math.min(n - 1, Math.max(w.hi, r + NEAR));
  if (hi - lo + 1 > MAX_ROWS) {
    if (r - lo > hi - r) lo = hi - MAX_ROWS + 1;
    else hi = lo + MAX_ROWS - 1;
  }
  return lo === w.lo && hi === w.hi ? w : { lo, hi };
}

// un paso en un momento quieto: una fila más abajo, después una más arriba y al final se sueltan las lejanas.
// null = ya está todo
export function idleStep(w: Win, r: number, n: number): Win | null {
  const fitted = onFocusWin(w, r, n);
  if (fitted !== w) return fitted;
  if (!n) return null;
  r = Math.max(0, Math.min(r, n - 1));
  if (w.hi < Math.min(n - 1, r + AHEAD)) {
    const hi = w.hi + 1;
    return { lo: Math.max(w.lo, hi - MAX_ROWS + 1), hi };
  }
  if (w.lo > Math.max(0, r - BEHIND)) {
    const lo = w.lo - 1;
    return { lo, hi: Math.min(w.hi, lo + MAX_ROWS - 1) };
  }
  const lo = Math.max(w.lo, r - BEHIND);
  // sin fila de margen: con MAX_ROWS 6 la ventana ya llena el tope
  const hi = Math.min(w.hi, r + AHEAD);
  return lo !== w.lo || hi !== w.hi ? { lo, hi } : null;
}
