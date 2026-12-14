// 3.3.7: géneros (api/genres.php) y clasificación infantil (api/kids_rate.php) en segundo plano, cuidando al panel (el
// hosting bloqueaba la IP del cliente por pedidos seguidos): un lote de hasta 400 por vuelta y nunca los dos pedidos a
// la vez; nada con un video abierto ni con la app en segundo plano (sigue al volver). Con todo contestado la vuelta
// siguiente va a los 15 s; con «wait», error o sin respuesta, a max(60, retry) s, y el doble (hasta 10 min) mientras
// las vueltas no traigan nada nuevo.
import { AppState } from 'react-native';
import { whenNoVideo } from '../player/membudget';

export const BATCH = 400;
const FAST = 15000;
const MAX_GAP = 600000;

// ms hasta la próxima vuelta. done: el panel contestó todo el lote; got: trajo alguna respuesta nueva; retry: el
// «retry» (s) de la respuesta; prev: la espera anterior
export function nextGap(prev: number, done: boolean, got: boolean, retry?: unknown): number {
  if (done) return FAST;
  const base = Math.max(60, Number(retry) || 0) * 1000;
  return got ? base : Math.max(base, Math.min(MAX_GAP, prev * 2));
}

// sin video abierto (y 10 s después de cerrarlo) y con la app a la vista
async function whenFree(): Promise<void> {
  for (;;) {
    await whenNoVideo();
    if (AppState.currentState !== 'background') return;
    await new Promise<void>(r => {
      const sub = AppState.addEventListener('change', st => {
        if (st === 'background') return;
        sub.remove();
        r();
      });
    });
  }
}

// una vuelta a la vez entre los dos (géneros y kids_rate esperan su turno)
let turn: Promise<unknown> = Promise.resolve();
export function inTurn(run: () => Promise<void>): Promise<void> {
  const p = turn.then(whenFree).then(run);
  turn = p.catch(() => {});
  return p;
}
