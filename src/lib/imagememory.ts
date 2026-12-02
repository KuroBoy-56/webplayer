// Se recuerda qué dirección cargó cada imagen (ChainImage) y cuáles dieron error. Al volver a una fila
// la carátula sale de una vez de la caché del equipo, sin esperar otra vez a la que no existe (un tiempo agotado no cuenta
// como error: la red pudo estar lenta).
import { LruCache } from './lru';

// 3.1.3: topes subidos otra vez (cadenas diminutas): con 256 casi nada se recordaba y las carátulas volvían a la copia lenta
const loadedFrom = new LruCache<string>(3000);
const failed = new LruCache<number>(2000);
const RETRY_MS = 2 * 60000;

function recentlyFailed(uri: string): boolean {
  const retryAt = failed.get(uri);
  if (retryAt === undefined) return false;
  if (retryAt > Date.now()) return true;
  failed.delete(uri);
  return false;
}

// primera dirección que vale probar: la que ya cargó esta imagen o la primera que no dio error
export function firstSource(sources: string[]): number {
  const ok = loadedFrom.get(sources.join('\n'));
  const at = ok ? sources.indexOf(ok) : -1;
  if (ok && at >= 0 && !recentlyFailed(ok)) return at;
  const i = sources.findIndex(u => !recentlyFailed(u));
  return i < 0 ? sources.length - 1 : i;
}

export function sourceLoaded(sources: string[], uri: string): void {
  failed.delete(uri);
  loadedFrom.set(sources.join('\n'), uri);
}

export function sourceFailed(uri: string): void {
  failed.set(uri, Date.now() + RETRY_MS);
}

export function clearImageMemory(): void {
  loadedFrom.clear();
  failed.clear();
}
