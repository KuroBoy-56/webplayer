// Géneros de TMDB para Explorar (api/genres.php del panel: mismo pedido, token y claves de título que kids_rate.php).
// Un título entra en un género también si TMDB se lo da (así «Netflix + Terror» no sale vacío cuando las películas solo
// están en la carpeta «Netflix»). Se pide en segundo plano al abrir Explorar y se guarda por distribuidor; solo se
// guarda clave → géneros («accion,drama»; '' = en TMDB sin esos géneros; '?' = no está en TMDB).
import { readJson, writeJson } from '../lib/storage';
import type { RateNeed } from './kidsrate';
import { BATCH, inTurn, nextGap } from './ratepace';

type Store = Record<string, [string, number]>;

const DAY = 86400;
const MAX_KEEP = 30000;

// el pedido al panel y la clave por distribuidor los pone state.ts (así el catálogo no depende del panel)
let post: (items: unknown[]) => Promise<any> = async () => null;
let key: () => string = () => 'genre_rate';
export function bindGenreRate(request: (items: unknown[]) => Promise<any>, storeKey: () => string): void {
  post = request;
  key = storeKey;
}

let map: Store | null = null;
let mapKey = '';

function load(): Store {
  if (map && mapKey === key()) return map;
  mapKey = key();
  map = readJson<Store>(mapKey) || {};
  return map;
}

function fresh(e: [string, number] | undefined): boolean {
  return !!e && Date.now() / 1000 - e[1] <= (e[0] === '?' ? 7 : 30) * DAY;
}

// ¿ya se sabe (y no venció)? lo sabido no se vuelve a pedir
export function genreKnown(q: string): boolean {
  return fresh(load()[q]);
}

// claves de Explorar que TMDB da al título, separadas por comas ('' = ninguna o todavía no se sabe)
export function tmdbGenres(q: string): string {
  const e = load()[q];
  return fresh(e) && e![0] !== '?' ? e![0] : '';
}

// sube cuando llegan géneros nuevos (Explorar vuelve a armar la lista y los chips)
let rev = 0;
export const genreRev = (): number => rev;
let onChange: () => void = () => {};
export function onGenres(fn: () => void): void {
  onChange = fn;
}

// cola: clave → lo que se manda (los nombres son los mismos textos del catálogo, no copias)
let pending = new Map<string, RateNeed>();
let running = false;
let lastRun = 0;
// ms desde la última vuelta hasta la próxima (ratepace.ts)
let gap = 0;
// vueltas sin guardar en el equipo: escribir los miles de títulos cada vez trababa el televisor (se guarda cada 5 y al
// terminar; si la app se cierra antes, esos se vuelven a pedir)
let unsaved = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

// lo nuevo va primero (la plataforma / carpeta abierta), después lo que ya esperaba
export function askGenres(need: Map<string, RateNeed>): void {
  const next = new Map<string, RateNeed>();
  for (const [q, x] of need) if (!genreKnown(q)) next.set(q, x);
  for (const [q, x] of pending) if (!next.has(q)) next.set(q, x);
  pending = next;
  schedule();
}

function schedule(): void {
  if (timer || running || !pending.size) return;
  timer = setTimeout(() => {
    timer = null;
    // 3.2.7: con un video abierto (y hasta 10 s después de cerrarlo) espera; 3.3.7: también en segundo plano y al kids_rate
    running = true;
    inTurn(run).catch(() => {
      running = false;
    });
  }, Math.max(0, lastRun + gap - Date.now()));
}

// un pedido de hasta 400 por vuelta; lo que vuelve «wait» o sin respuesta se vuelve a pedir al final de la cola
async function run(): Promise<void> {
  running = true;
  let changed = false;
  let done = false;
  let got = false;
  let retry: unknown;
  try {
    const batch: [string, RateNeed][] = [];
    for (const e of pending) {
      batch.push(e);
      if (batch.length >= BATCH) break;
    }
    for (const [q] of batch) pending.delete(q);
    const j = await post(batch.map(([q, x]) => ({ q, ...x }))).catch(() => null);
    if (!j || !j.success || !j.r || typeof j.r !== 'object') {
      for (const [q, x] of batch) pending.set(q, x);
    } else {
      retry = j.retry;
      done = true;
      const m = load();
      const now = Math.floor(Date.now() / 1000);
      for (const [q, x] of batch) {
        const v = j.r[q];
        if (v === 'wait') {
          pending.set(q, x);
          done = false;
        }
        if (typeof v !== 'string' || v === 'wait') continue;
        got = true;
        if (!m[q] || m[q][0] !== v) changed = true;
        m[q] = [v, now];
      }
      if (++unsaved >= 5 || !pending.size) {
        unsaved = 0;
        const ks = Object.keys(m);
        // las más viejas fuera
        if (ks.length > MAX_KEEP) for (const q of ks.sort((a, b) => m[a][1] - m[b][1]).slice(0, ks.length - MAX_KEEP)) delete m[q];
        writeJson(mapKey, m);
      }
    }
  } finally {
    running = false;
    lastRun = Date.now();
    gap = nextGap(gap, done, got, retry);
  }
  if (changed) {
    rev++;
    onChange();
  }
  schedule();
}
