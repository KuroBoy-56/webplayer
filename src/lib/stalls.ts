// Contador de trabas del hilo de JS (lo alimenta el vigía de runtrace.ts). Aparte para poder probarlo sin la app.
const times: number[] = [];

export function recordStall(now = Date.now()): void {
  times.push(now);
  if (times.length > 20) times.shift();
}

// trabas anotadas en los últimos windowMs
export function recentStalls(windowMs: number, now = Date.now()): number {
  return times.filter(t => now - t <= windowMs).length;
}

// 3.2.9: segmentos seguidos con la conversión del canal (livehls.ts, tsmux) lenta: más de 1,2 s en total o más de 0,8 s
// de cálculo. Con 1,3-1,7 s por segmento de forma sostenida Vega cerraba la app a los 10 min. 0 = el último fue normal
export const MUX_SLOW_RUN = 3;
export function muxSlowRun(prev: number, totalMs: number, busyMs: number): number {
  return totalMs > 1200 || busyMs > 800 ? prev + 1 : 0;
}

export function resetStalls(): void {
  times.length = 0;
}
