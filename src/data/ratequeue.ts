// Turno de los pedidos de fondo a api/genres.php y api/kids_rate.php (menos pedidos al panel: el hosting bloqueaba la
// IP del cliente): de a uno (nunca los dos a la vez) y nada con la app en segundo plano (sigue al volver a la vista).
import { whenVisible } from '../lib/util';

let turn: Promise<unknown> = Promise.resolve();

export function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const p = turn.then(whenVisible).then(fn);
  turn = p.catch(() => {});
  return p;
}

// espera hasta la próxima vuelta (s): 15 si el panel contestó todo el lote; con «wait», error o sin respuesta
// max(60, retry); una vuelta sin ninguna respuesta nueva duplica la espera anterior (hasta 10 min)
export function nextWait(prev: number, done: boolean, gotNew: boolean, retry?: unknown): number {
  if (done) return 15;
  const base = Math.max(60, Number(retry) || 0);
  return gotNew ? base : Math.max(base, Math.min(600, prev * 2));
}
