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

export function resetStalls(): void {
  times.length = 0;
}
