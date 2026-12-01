// Portada de Inicio / Series / Películas: fondo horizontal del título enfocado (como Roku, source/HeroArt.brs). Primero
// el servidor IPTV (get_vod_info / get_series_info) y, si no tiene fondo, TMDB por el panel. Cada título se pregunta
// una sola vez: lo encontrado se guarda en el equipo por línea (7 días, los 400 más recientes) y la próxima vez sale
// al instante. Solo se atiende el último pedido (recorrer una fila no deja una cola de consultas al servidor).
import { lineKey, Session } from '../api/panel';
import { searchArt } from '../api/tmdb';
import { seriesInfo, vodInfo } from '../api/xtream';
import { keyIdleMs } from '../lib/keyidle';
import { readJson, writeJson } from '../lib/storage';
import { getState } from '../state';
import { Item } from './catalog';

export type Art = { backdrop: string; plot: string; year: string; rating: string; genre: string };
type Saved = Art & { t: number };

const KEY = 'hero_art';
const DAY = 86400000;
const MAX_SAVED = 400;
const SAVE_IDLE_MS = 500;
let saved: Map<string, Saved> | null = null;
let busy = false;
let wanted: { item: Item; done: (a: Art | null) => void } | null = null;
const pending = new Map<string, Promise<Art | null>>();

const keyOf = (it: Item, line = lineKey()) => line + '|' + it.kind + '|' + it.id;

function store(): Map<string, Saved> {
  if (!saved) {
    const previous = readJson<Record<string, Saved>>(KEY) || {};
    const entries = Object.entries(previous).sort(([, a], [, b]) => a.t - b.t);
    saved = new Map(entries.slice(-MAX_SAVED));
  }
  return saved;
}

// lo ya sabido de este título (sin red); null si nunca se preguntó o pasó una semana
export function savedArt(it: Item): Art | null {
  const e = store().get(keyOf(it));
  return e && Date.now() - e.t < 7 * DAY ? e : null;
}

// Se guarda en el equipo 3 s después del último fondo encontrado (una vez por tanda): guardar los 400 títulos con su
// sinopsis a cada título nuevo trababa un momento la app mientras se recorrían las filas
let flush: ReturnType<typeof setTimeout> | null = null;
function flushWhenIdle(): void {
  const remaining = SAVE_IDLE_MS - keyIdleMs();
  if (remaining > 0) {
    flush = setTimeout(flushWhenIdle, remaining);
    return;
  }
  flush = null;
  writeJson(KEY, Object.fromEntries(store()));
}

function remember(key: string, a: Art): void {
  const all = store();
  all.delete(key);
  all.set(key, { ...a, t: Date.now() });
  if (all.size > MAX_SAVED) {
    const oldest = all.keys().next();
    if (!oldest.done) all.delete(oldest.value);
  }
  if (flush) clearTimeout(flush);
  flush = setTimeout(flushWhenIdle, 3000);
}

function ask(it: Item): Promise<Art | null> {
  const s = getState().session;
  if (!s) return Promise.resolve(null);
  const line = lineKey();
  const key = keyOf(it, line);
  const existing = pending.get(key);
  if (existing) return existing;
  const request = fetchArt(it, s, line, key).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

async function fetchArt(it: Item, s: Session, line: string, key: string): Promise<Art | null> {
  const sameLine = () => getState().session === s && lineKey() === line;
  const info = it.kind === 'series' ? await seriesInfo(s, it.id) : await vodInfo(s, it.id);
  if (!sameLine()) return null;
  const a: Art = { backdrop: info?.backdrop || '', plot: info?.plot || '', year: info?.year || '', rating: info?.rating || '', genre: info?.genre || '' };
  let answered = !!info;
  if (!a.backdrop) {
    const t = await searchArt(it, a.year).catch(() => null);
    if (!sameLine()) return null;
    if (t) {
      answered = true;
      a.backdrop = t.backdrop;
      if (!a.plot) a.plot = t.plot;
      if (!a.rating) a.rating = t.rating;
    }
  }
  // sin respuesta (sin red) no se guarda: se vuelve a preguntar la próxima vez
  if (answered) remember(key, a);
  return answered ? a : null;
}

// fondo del título enfocado; done se llama solo para el último pedido
export function heroArt(it: Item, done: (a: Art | null) => void): void {
  const hit = savedArt(it);
  if (hit) return done(hit);
  wanted = { item: it, done };
  if (busy) return;
  busy = true;
  (async () => {
    while (wanted) {
      const w = wanted;
      wanted = null;
      const a = await ask(w.item).catch(() => null);
      if (!wanted) w.done(a);
    }
    busy = false;
  })();
}

// fondos de varios destacados: uno tras otro (sin llenar de pedidos al servidor IPTV); each recibe cada uno al llegar
export async function heroArtList(items: Item[], each: (it: Item, a: Art | null) => void, alive: () => boolean): Promise<void> {
  for (const it of items) {
    if (!alive()) return;
    const hit = savedArt(it);
    if (hit) {
      each(it, hit);
      continue;
    }
    const a = await ask(it).catch(() => null);
    if (alive()) each(it, a);
  }
}
