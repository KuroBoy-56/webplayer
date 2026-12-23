// Catálogo en memoria: filas del inicio, plataformas, géneros, búsqueda y TV en vivo
// (misma lógica que la app de Roku y Android).
import { imgPath, Kind } from '../api/xtream';
import { fold, float, isAdult, str } from '../lib/util';
import { pref, readJson } from '../lib/storage';
import { Key, lang, t } from '../lib/i18n';
import { buildTitleIndexChunked, lookupTitle, TitleIndex, titleKeys } from '../lib/titles';
import { TopEntry, weekShuffle, weekTop } from './top10';
import { blockedName, CatClass, catClass, itemLevel, rateKey, ratePass } from '../lib/kids';
import { askVerdicts, RateNeed, verdict } from './kidsrate';
import { askGenres, genreKnown, genreRev, tmdbGenres } from './genrerate';

// nombre en el idioma de la app (las marcas como Netflix no están en los diccionarios y quedan igual);
// las palabras clave (kw) siguen en español: buscan en los nombres de categoría del servidor
export const label = (p: { label: string }) => t(p.label as Key);

export type Item = {
  kind: Kind;
  id: string;
  name: string;
  poster: string;
  backdrop: string;
  plot: string;
  cat: string;
  ext: string;
  rating: number;
  year: string;
  epg: string;
  num: string;
  // id de TMDB que manda el servidor IPTV (tmdb / tmdb_id): la carátula del panel es una por título
  tm?: string;
};

// live: un partido de «En vivo ahora» (data/liveTv.ts, solo con perfiles)
export type Special = { kind: 'platform' | 'genre' | 'more' | 'live'; key: string; label: string; image?: number; color: string; extra?: string; live?: import('./liveTv').LiveCard; art?: number; feat?: Item };
export type Row = { title: string; type: 'poster' | 'top10' | 'platform' | 'genre' | 'live'; items: (Item | Special)[] };

// art = dibujo de líneas de los géneros (assets/image/genre_*.png, fuentes SVG en tools/genre-art de Roku)
export type Platform = { key: string; label: string; image?: number; color: string; kw: string[]; art?: number };

export const PLATFORMS: Platform[] = [
  { key: 'netflix', label: 'Netflix', image: require('../../assets/image/plat_netflix.png'), color: '#E50914', kw: ['netflix'] },
  { key: 'disney', label: 'Disney+', image: require('../../assets/image/plat_disney.png'), color: '#113CCF', kw: ['disney', 'pixar', 'star+', 'star plus'] },
  { key: 'max', label: 'HBO Max', image: require('../../assets/image/plat_max.png'), color: '#5822B4', kw: ['hbo', '\\bmax\\b'] },
  { key: 'prime', label: 'Prime Video', image: require('../../assets/image/plat_prime.png'), color: '#00A8E1', kw: ['amazon', 'prime'] },
  { key: 'marvel', label: 'Marvel', image: require('../../assets/image/plat_marvel.png'), color: '#EC1D24', kw: ['marvel', '\\bmcu\\b'] },
  { key: 'apple', label: 'Apple TV+', image: require('../../assets/image/plat_apple.png'), color: '#555555', kw: ['apple'] },
  { key: 'paramount', label: 'Paramount+', image: require('../../assets/image/plat_paramount.png'), color: '#0064FF', kw: ['paramount'] },
  { key: 'dc', label: 'DC', image: require('../../assets/image/plat_dc.png'), color: '#0476F2', kw: ['\\bdc\\b', 'dc comics'] },
  { key: 'xmas', label: 'Navidad', image: require('../../assets/image/plat_xmas.png'), color: '#1F7A3A', kw: ['navidad', 'navide', 'christmas', 'xmas'] },
  { key: 'halloween', label: 'Halloween', image: require('../../assets/image/plat_halloween.png'), color: '#FF6A00', kw: ['halloween', 'terror', 'horror'] },
];

export const GENRES: Platform[] = [
  { key: 'accion', label: 'Acción', color: '#B71C1C', kw: ['accion', 'action', 'artes marciales'], art: require('../../assets/image/genre_accion.png') },
  { key: 'suspenso', label: 'Suspenso', color: '#37474F', kw: ['suspenso', 'suspense', 'thriller', 'misterio', 'mystery', 'intriga'], art: require('../../assets/image/genre_suspenso.png') },
  { key: 'aventura', label: 'Aventura', color: '#2E7D32', kw: ['aventura', 'adventure'], art: require('../../assets/image/genre_aventura.png') },
  { key: 'anime', label: 'Anime', color: '#D81B60', kw: ['anime', 'crunchyroll', 'otaku'], art: require('../../assets/image/genre_anime.png') },
  { key: 'drama', label: 'Drama', color: '#6A1B9A', kw: ['drama'], art: require('../../assets/image/genre_drama.png') },
  { key: 'comedia', label: 'Comedia', color: '#F9A825', kw: ['comedia', 'comedy', 'humor'], art: require('../../assets/image/genre_comedia.png') },
  { key: 'terror', label: 'Terror', color: '#212121', kw: ['terror', 'horror', 'miedo'], art: require('../../assets/image/genre_terror.png') },
  { key: 'scifi', label: 'Ciencia ficción', color: '#1565C0', kw: ['ciencia ficcion', 'sci-fi', 'scifi', 'science fiction'], art: require('../../assets/image/genre_scifi.png') },
  { key: 'fantasia', label: 'Fantasía', color: '#4527A0', kw: ['fantasia', 'fantasy'], art: require('../../assets/image/genre_fantasia.png') },
  { key: 'romance', label: 'Romance', color: '#C2185B', kw: ['romance', 'romantic', 'romantica', 'amor'], art: require('../../assets/image/genre_romance.png') },
  { key: 'crimen', label: 'Crimen', color: '#424242', kw: ['crimen', 'crime', 'policia', 'mafia'], art: require('../../assets/image/genre_crimen.png') },
  { key: 'animacion', label: 'Animación', color: '#00897B', kw: ['animacion', 'animation', 'animada', 'infantil', 'kids', 'cartoon'], art: require('../../assets/image/genre_animacion.png') },
  { key: 'documental', label: 'Documental', color: '#5D4037', kw: ['documental', 'documentary', 'docu'], art: require('../../assets/image/genre_documental.png') },
  { key: '4k', label: '4K', color: '#000000', kw: ['4k', 'uhd', '2160'], art: require('../../assets/image/genre_4k.png') },
];

const reCache = new Map<string, RegExp>();
// ¿el nombre (de categoría) coincide con alguna palabra clave? (\b es límite de palabra)
export function matchesKw(name: string, kw: string[]): boolean {
  const n = fold(name);
  for (const k of kw) {
    if (k.includes('\\b')) {
      let re = reCache.get(k);
      if (!re) {
        re = new RegExp(k);
        reCache.set(k, re);
      }
      if (re.test(n)) return true;
    } else if (n.includes(k)) return true;
  }
  return false;
}

export function isItem(x: Item | Special): x is Item {
  // las tarjetas de «En vivo ahora» también son kind 'live', pero no tienen id (tienen key): antes salían como
  // carátulas vacías en lugar de la cancha con los escudos
  return (x.kind === 'vod' || x.kind === 'series' || x.kind === 'live') && (x as Item).id !== undefined;
}

type KindData = { cats: { id: string; name: string }[]; items: any[]; byCat: Map<string, number[]>; index: Map<string, number> };

const EXPLORE_CACHE_BYTES = 768 * 1024;
const EXPLORE_CACHE_ENTRIES = 2;

// Explorar recorre miles de títulos: cada recorrido sirve de una vez (drain) o en trozos de unos 8 ms (sliced; null = ya no
// hace falta, alive() dijo que no), para que el control nunca espere
type Steps<T> = Generator<void, T, void>;
const STEP = 200;
function drain<T>(g: Steps<T>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
async function sliced<T>(g: Steps<T>, alive: () => boolean): Promise<T | null> {
  let t0 = Date.now();
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
    if (Date.now() - t0 < 8) continue;
    await new Promise<void>(res => setTimeout(res, 4));
    if (!alive()) return null;
    t0 = Date.now();
  }
}
export type ExFilter = { type: 'all' | 'vod' | 'series'; sort: 'recent' | 'az' | 'za' | 'rating'; platform: string; genre: string; q: string; cat: string; catKind: string };
// posiciones de los títulos de un filtro: 2 * índice, más 1 para series
export type ExList = ArrayLike<number>;

export function toItem(kind: Kind, it: any): Item {
  let rating = float(it.rating);
  if (rating > 10) rating = rating / 10;
  const bd = imgPath(it.backdrop_path, 'w1280');
  return {
    kind,
    id: kind === 'series' ? str(it.series_id) : str(it.stream_id),
    name: str(it.name),
    poster: imgPath(kind === 'series' ? it.cover : it.stream_icon, 'w500'),
    backdrop: bd,
    plot: str(it.plot),
    cat: str(it.category_id),
    ext: str(it.container_extension),
    rating,
    year: str(it.year) || str(it.releaseDate).slice(0, 4) || str(it.release_date).slice(0, 4),
    epg: str(it.epg_channel_id),
    num: str(it.num),
    tm: tmdbId(it),
  };
}

function tmdbId(it: any): string {
  const v = str(it.tmdb) || str(it.tmdb_id);
  return /^[1-9]\d{0,8}$/.test(v) ? v : '';
}

// clave de TMDB del título (la misma de kids_rate) y lo que se manda por él a api/genres.php. Se calcula al usarla: no
// se guarda una lista por título (memoria del Fire TV)
function rateQ(kind: Kind, it: any): string {
  return rateKey(kind === 'series' ? 'series' : 'vod', str(it?.name), str(it?.year) || str(it?.releaseDate).slice(0, 4), tmdbId(it));
}
function rateNeed(kind: Kind, it: any): RateNeed {
  const tm = tmdbId(it);
  return { t: kind === 'series' ? 's' : 'm', ...(tm ? { id: tm } : { n: str(it?.name), y: str(it?.year) || str(it?.releaseDate).slice(0, 4) }) };
}

// aviso de cálculos lentos (lo conecta state.ts a runtrace; aquí no se importa para no cruzar módulos)
// 3.2.7: el azar de Inicio, Películas y Series (destacado, «para ti», portada) es el mismo en cada armado de esta sesión:
// rehacer las filas (llega el Top 10 o el índice de la semana) ya no cambia de golpe todas las carátulas y el fondo (otra
// tanda de imágenes a decodificar en 1 GB, justo antes de un cierre). Otra sesión, otro azar
const RUN = Math.floor(Math.random() * 1e9);
export const runShuffle = <T>(list: T[], salt: number): T[] => weekShuffle(list, RUN + salt);
const runPick = (n: number) => RUN % Math.max(1, n);

let slowHook: (name: string, since: number) => void = () => {};
export const onSlow = (f: typeof slowHook) => {
  slowHook = f;
};
// avisa cuando termina algo armado en segundo plano (índice de la semana, vista infantil): state.ts rehace las filas
let readyHook: () => void = () => {};
export const onCatalogReady = (f: () => void) => {
  readyHook = f;
};

// lo que se calcula una sola vez mientras se arma una pantalla (Inicio llamaba allIdx / visibleCats / top decenas de veces)
type Build = { blocked: Set<string>; vis: Partial<Record<Kind, { id: string; name: string }[]>>; all: Partial<Record<Kind, number[]>>; kw: Map<string, number[]>; top: Map<number[], Map<string, number[]>> };

class Catalog {
  k: Partial<Record<Kind, KindData>> = {};
  unlocked = false;
  // perfil infantil: k tiene solo lo permitido; raw es siempre el catálogo completo del servidor (el principal nunca ve
  // el catálogo recortado)
  kidsOn = false;
  private raw: Partial<Record<Kind, KindData>> = {};

  clear() {
    this.k = {};
    this.raw = {};
    this.kidsGen = {};
    this.trimDerived();
  }

  // El catálogo activo se conserva; los índices derivados se vuelven a crear al necesitarlos.
  trimDerived() {
    this.tIdx = {};
    this.tBuilding = {};
    this.folded = {};
    this.sortKeys = new WeakMap();
    this.rowsMemo.clear();
    this.clearExplore();
  }

  // Género por título (regla del web player, includes/core.php wp_filter): carpeta del género (category_id / category_ids),
  // campo «genre» de Xtream, mismo título en una carpeta del género, o «anime» en el nombre. Los nombres de las carpetas
  // se arman una vez por (tipo, género). O TMDB le da ese género (api/genres.php, data/genrerate.ts).
  private gNames = new Map<string, Set<string>>();
  private *genreFilter(kind: Kind, g: Platform, idx: number[]): Steps<number[]> {
    const d = this.k[kind]!;
    const gen = this.exGen;
    const folders = new Set<string>();
    for (const c of this.visibleCats(kind)) if (matchesKw(c.name, g.kw)) folders.add(c.id);
    const nk = kind + '|' + g.key;
    let names = this.gNames.get(nk);
    if (!names) {
      names = new Set();
      let n = 0;
      for (const id of folders)
        for (const i of d.byCat.get(id) || []) {
          if (n++ % STEP === 0) yield;
          names.add(titleKeys(str(d.items[i]?.name)).base);
        }
      if (gen === this.exGen) this.gNames.set(nk, names);
    }
    const inFolder = (it: any) => {
      const ids = Array.isArray(it?.category_ids) && it.category_ids.length ? it.category_ids : [it?.category_id];
      return ids.some((id: any) => folders.has(str(id)));
    };
    const pass = (it: any) => {
      if (inFolder(it)) return true;
      const gs = str(it?.genre).slice(0, 120);
      if (gs && matchesKw(gs, g.kw)) return true;
      if (g.key === 'anime' && fold(str(it?.name)).includes('anime')) return true;
      if ((',' + tmdbGenres(rateQ(kind, it)) + ',').includes(',' + g.key + ',')) return true;
      return names!.size > 0 && names!.has(titleKeys(str(it?.name)).base);
    };
    const out: number[] = [];
    for (let n = 0; n < idx.length; n++) {
      if (n % STEP === 0) yield;
      if (pass(d.items[idx[n]])) out.push(idx[n]);
    }
    return out;
  }

  // Al abrir Explorar: los géneros de TMDB de todo el tipo visible, primero la plataforma / carpeta abierta (en segundo
  // plano, data/genrerate.ts; lo ya sabido no se pide). La cola guarda solo clave → lo que se manda.
  async exploreGenres(type: 'all' | 'vod' | 'series', platform: string, cat = '', catKind = '', alive: () => boolean = () => true): Promise<void> {
    const need = await sliced(this.genreNeeds(type, platform, cat, catKind), alive);
    if (need?.size) askGenres(need);
  }
  private *genreNeeds(type: 'all' | 'vod' | 'series', platform: string, cat: string, catKind: string): Steps<Map<string, RateNeed>> {
    const kinds: Kind[] = type === 'all' ? ['vod', 'series'] : [type];
    const p = PLATFORMS.find(x => x.key === platform);
    const need = new Map<string, RateNeed>();
    const lists: [Kind, number[]][] = [];
    const add = (k: Kind, idx: number[]) => lists.push([k, idx]);
    if (cat) {
      const k: Kind = catKind === 'vod' || catKind === 'series' ? catKind : kinds[0];
      if (this.visibleCats(k).some(c => c.id === cat)) add(k, this.k[k]?.byCat.get(cat) || []);
    } else if (p) for (const k of kinds) add(k, this.idxForKw(k, p.kw));
    for (const k of kinds) add(k, this.allIdx(k));
    for (const [k, idx] of lists) {
      const d = this.k[k];
      if (!d) continue;
      for (let n = 0; n < idx.length; n++) {
        if (n % STEP === 0) yield;
        const i = idx[n];
        const q = rateQ(k, d.items[i]);
        if (!need.has(q) && !genreKnown(q)) need.set(q, rateNeed(k, d.items[i]));
      }
    }
    return need;
  }

  private clearExplore() {
    this.gNames.clear();
    this.gKeys.clear();
    // lo que se esté armando por partes con el catálogo anterior no se guarda
    this.exGen++;
    this.exCache.clear();
    this.exBytes = 0;
  }

  // ---------- filas ya armadas (2.6.11) ----------
  // Inicio, Series y Películas se arman una vez por catálogo y se reusan al volver a la sección: antes cada cambio de
  // sección en el menú rehacía todas las filas (con un catálogo grande, cerca de un segundo de la app trabada en el
  // Fire TV). Se rehacen solas si cambia algo de lo que las arma: las listas del servidor, el control parental, la lista
  // de la semana, el idioma o el día.
  private rowsMemo = new Map<string, { sig: unknown[]; out: unknown }>();
  private rowsSig(): unknown[] {
    return [this.k.vod, this.k.series, this.unlocked, pref('hide_adult', '1'), [...this.blocked()].join(','), weekTop(), lang(), Math.floor(Date.now() / 86400000), this.tIdx.vod?.idx, this.tIdx.series?.idx];
  }
  private bc: Build | null = null;
  private memoRows<T>(key: string, make: () => T): T {
    const sig = this.rowsSig();
    const c = this.rowsMemo.get(key);
    if (c && c.sig.length === sig.length && c.sig.every((x, i) => x === sig[i])) return c.out as T;
    const t0 = Date.now();
    this.bc = { blocked: this.blocked(), vis: {}, all: {}, kw: new Map(), top: new Map() };
    let out: T;
    try {
      out = make();
    } finally {
      this.bc = null;
    }
    slowHook('filas ' + key, t0);
    this.rowsMemo.set(key, { sig, out });
    return out;
  }

  // claves de orden de cada título (fecha y calificación) leídas una sola vez por lista (antes en cada orden)
  private sortKeys = new WeakMap<KindData, Partial<Record<'added' | 'rating', Float64Array>>>();
  private keysOf(kind: Kind, by: 'added' | 'rating'): Float64Array {
    const d = this.k[kind]!;
    let c = this.sortKeys.get(d);
    if (!c) {
      c = {};
      this.sortKeys.set(d, c);
    }
    let a = c[by];
    if (!a) {
      a = new Float64Array(d.items.length);
      for (let i = 0; i < d.items.length; i++) a[i] = d.items[i] ? this.sortKey(kind, d.items[i], by) : 0;
      c[by] = a;
    }
    return a;
  }

  setKids(on: boolean) {
    // 3.2.9: el catálogo de la línea es el mismo para todos los perfiles: otro perfil con el mismo filtro no tira los
    // índices, las filas ni Explorar (antes se rehacía todo al cambiar de perfil y la app se cerraba al volver a Inicio)
    if (on === this.kidsOn) return;
    this.kidsOn = on;
    // mientras se arma la vista infantil no se ve nada del catálogo completo
    if (on) for (const kind of Object.keys(this.raw) as Kind[]) this.k[kind] = this.emptyView(this.raw[kind]!);
    this.refreshKids();
  }

  private emptyView(d: KindData): KindData {
    return { cats: [], items: d.items, byCat: new Map(), index: new Map() };
  }

  // las listas o los veredictos de TMDB cambiaron: se vuelve a armar lo que ve el perfil infantil (por trozos; la vista
  // anterior se queda hasta que la nueva esté lista)
  refreshKids() {
    for (const kind of Object.keys(this.raw) as Kind[]) this.applyKids(kind);
    if (!this.kidsOn) this.resetDerived();
  }

  private kidsGen: Partial<Record<Kind, object>> = {};
  private applyKids(kind: Kind) {
    const raw = this.raw[kind]!;
    const tok = {};
    this.kidsGen[kind] = tok;
    if (!this.kidsOn) {
      this.k[kind] = raw;
      return;
    }
    this.kidsViewChunked(kind, raw).then(v => {
      if (this.kidsGen[kind] !== tok || !this.kidsOn) return;
      this.k[kind] = v;
      this.resetDerived();
      readyHook();
    });
  }

  private resetDerived() {
    this.tIdx = {};
    this.tBuilding = {};
    this.rowsMemo.clear();
    this.clearExplore();
  }

  // ¿este título se puede abrir? (en el perfil infantil, solo lo que pasa el filtro)
  allowed(kind: Kind, id: string): boolean {
    return !this.kidsOn || !!this.k[kind]?.index.has(id);
  }

  // el mismo catálogo (las mismas posiciones) con solo lo permitido para niños (lib/kids.ts), por trozos para no trabar el hilo
  private async kidsViewChunked(kind: Kind, d: KindData): Promise<KindData> {
    const t0 = Date.now();
    let n = 0;
    const live = kind === 'live';
    const cls = new Map<string, CatClass>();
    for (const c of d.cats) cls.set(c.id, catClass(c.name, live));
    const out: KindData = { cats: [], items: d.items, byCat: new Map(), index: new Map() };
    const need: Record<string, RateNeed> = {};
    const idKey = kind === 'series' ? 'series_id' : 'stream_id';
    for (const c of d.cats) {
      const list: number[] = [];
      for (const i of d.byCat.get(c.id) || []) {
        if (++n % 1500 === 0) await new Promise<void>(r => setTimeout(r, 0));
        const it = d.items[i];
        const name = str(it?.name);
        if (live) {
          if (cls.get(c.id) !== 'kids' || blockedName(name)) continue;
        } else {
          const ids: string[] = Array.isArray(it?.category_ids) && it.category_ids.length ? it.category_ids.map(String) : [c.id];
          const level = itemLevel(name, str(it?.genre), ids.map(id => cls.get(id) || ''));
          if (!level) continue;
          const year = str(it?.year) || str(it?.releaseDate).slice(0, 4);
          const tm = tmdbId(it);
          const q = rateKey(kind, name, year, tm);
          const v = verdict(q);
          if (!v && !need[q]) need[q] = { t: kind === 'series' ? 's' : 'm', ...(tm ? { id: tm } : { n: name, y: year }) };
          if (!ratePass(level, v)) continue;
        }
        list.push(i);
        out.index.set(str(it?.[idKey]), i);
      }
      if (list.length) {
        out.cats.push(c);
        out.byCat.set(c.id, list);
      }
    }
    if (Object.keys(need).length) askVerdicts(need);
    slowHook('kidsView ' + kind, t0);
    return out;
  }

  // ---------- Top 10 de la semana ----------
  // títulos del catálogo visible por tipo (para cruzar la lista de la semana del panel); id = posición en items
  private tIdx: Partial<Record<Kind, { rev: string; idx: TitleIndex }>> = {};
  private tBuilding: Partial<Record<Kind, { rev: string }>> = {};
  // null = todavía se arma por trozos en segundo plano; al terminar se avisa (readyHook) y las filas se rehacen
  private titleIdx(kind: Kind, vis: number[]): TitleIndex | null {
    const d = this.k[kind]!;
    const rev = JSON.stringify([vis.length, this.unlocked, pref('hide_adult', '1'), [...this.blocked()]]);
    const c = this.tIdx[kind];
    if (c && c.rev === rev) return c.idx;
    if (this.tBuilding[kind]?.rev === rev) return null;
    const tok = { rev };
    this.tBuilding[kind] = tok;
    const rows = vis.map(i => ({ id: String(i), name: str(d.items[i]?.name), year: str(d.items[i]?.year) || str(d.items[i]?.releaseDate).slice(0, 4) }));
    buildTitleIndexChunked(rows).then(idx => {
      if (this.tBuilding[kind] !== tok) return; // el catálogo cambió mientras tanto
      delete this.tBuilding[kind];
      this.tIdx[kind] = { rev, idx };
      // 3.2.7: películas y series terminan casi juntas: Inicio se rehace una vez, no una por cada una
      if (!Object.values(this.tBuilding).some(Boolean)) readyHook();
    });
    return null;
  }

  // posiciones del catálogo de la lista de la semana, en su orden (sin repetir)
  private weekMatches(kind: Kind, list: TopEntry[], vis: number[], n: number): number[] {
    if (!list.length || !vis.length) return [];
    const ti = this.titleIdx(kind, vis);
    if (!ti) return [];
    const out: number[] = [];
    for (const e of list) {
      const id = lookupTitle(ti, [e.t, e.o].filter(Boolean), e.y || null);
      if (id && !out.includes(Number(id))) out.push(Number(id));
      if (out.length >= n) break;
    }
    return out;
  }

  // relleno: de las 40 mejor calificadas, unas distintas cada semana (ordenadas por calificación)
  private weekFill(kind: Kind, vis: number[], skip: number[], n: number, salt: number): number[] {
    if (n <= 0) return [];
    const pool = this.top(kind, vis, 'rating', 40).filter(i => !skip.includes(i));
    const pick = new Set(weekShuffle(pool, salt).slice(0, n));
    return pool.filter(i => pick.has(i));
  }

  // Top 10 de un tipo (Películas o Series)
  weekTop10(kind: Kind, vis: number[]): number[] {
    const w = weekTop();
    const got = this.weekMatches(kind, (kind === 'series' ? w?.series : w?.movies) || [], vis, 10);
    return [...got, ...this.weekFill(kind, vis, got, 10 - got.length, kind === 'series' ? 2 : 1)];
  }

  set(kind: Kind, cats: any[], items: any[]) {
    const d: KindData = { cats: [], items, byCat: new Map(), index: new Map() };
    for (const c of cats) {
      const id = str(c?.category_id);
      d.cats.push({ id, name: str(c?.category_name) });
      d.byCat.set(id, []);
    }
    const idKey = kind === 'series' ? 'series_id' : 'stream_id';
    items.forEach((it, i) => {
      const id = str(it?.[idKey]);
      if (!id || d.index.has(id)) return;
      d.index.set(id, i);
      const cid = str(it.category_id);
      if (!d.byCat.has(cid)) {
        d.byCat.set(cid, []);
        d.cats.push({ id: cid, name: t('Otros') });
      }
      d.byCat.get(cid)!.push(i);
    });
    this.raw[kind] = d;
    this.k[kind] = this.kidsOn ? this.emptyView(d) : d;
    if (this.kidsOn) this.applyKids(kind);
    delete this.tIdx[kind];
    delete this.tBuilding[kind];
    delete this.folded[kind];
    if (kind !== 'live') {
      this.rowsMemo.clear();
      this.clearExplore();
      // el índice de la semana se arma ya, por trozos, sin esperar a que se abra Inicio
      setTimeout(() => this.k[kind] && weekTop()?.all.length && this.titleIdx(kind, this.allIdx(kind)), 0);
    }
  }

  has(kind: Kind) {
    return !!this.k[kind];
  }

  blocked(): Set<string> {
    if (this.bc) return this.bc.blocked;
    return new Set((readJson<string[]>('blocked_cats') || []).map(String));
  }

  // categorías visibles (oculta adultos y bloqueadas salvo que se haya desbloqueado con el PIN)
  visibleCats(kind: Kind) {
    const d = this.k[kind];
    if (!d) return [];
    if (this.unlocked) return d.cats;
    const m = this.bc?.vis[kind];
    if (m) return m;
    const hideAdult = pref('hide_adult', '1') === '1';
    const blocked = this.blocked();
    const out = d.cats.filter(c => !(blocked.has(kind + ':' + c.id) || (hideAdult && isAdult(c.name))));
    if (this.bc) this.bc.vis[kind] = out;
    return out;
  }

  isCatLocked(kind: Kind, name: string, id: string) {
    const hideAdult = pref('hide_adult', '1') === '1';
    return this.blocked().has(kind + ':' + id) || (hideAdult && isAdult(name));
  }

  allIdx(kind: Kind): number[] {
    const d = this.k[kind];
    if (!d) return [];
    const m = this.bc?.all[kind];
    if (m) return m;
    const out: number[] = [];
    for (const c of this.visibleCats(kind)) for (const i of d.byCat.get(c.id) || []) out.push(i);
    if (this.bc) this.bc.all[kind] = out;
    return out;
  }

  idxForKw(kind: Kind, kw: string[]): number[] {
    const d = this.k[kind];
    if (!d) return [];
    const mk = kind + '|' + kw.join('|');
    const m = this.bc?.kw.get(mk);
    if (m) return m;
    // un título en dos categorías de la misma plataforma sale una sola vez
    const out = new Set<number>();
    for (const c of this.visibleCats(kind)) if (matchesKw(c.name, kw)) for (const i of d.byCat.get(c.id) || []) out.add(i);
    const r = [...out];
    this.bc?.kw.set(mk, r);
    return r;
  }

  sortKey(kind: Kind, it: any, by: 'added' | 'rating'): number {
    if (by === 'rating') {
      const v = float(it.rating);
      return v > 10 ? v / 10 : v;
    }
    return float(kind === 'series' ? it.last_modified : it.added);
  }

  // los n primeros por fecha o calificación (de mayor a menor; con el mismo valor, en el orden de idx, igual que ordenar
  // todo y cortar). 2.6.11: sin ordenar la lista entera cuando se piden pocos (30 de 40.000)
  top(kind: Kind, idx: number[], by: 'added' | 'rating', n: number): number[] {
    const m = this.bc;
    if (!m) return this.topRaw(kind, idx, by, n);
    let per = m.top.get(idx);
    if (!per) m.top.set(idx, (per = new Map()));
    const k = kind + by + n;
    let r = per.get(k);
    if (!r) per.set(k, (r = this.topRaw(kind, idx, by, n)));
    return r;
  }

  private topRaw(kind: Kind, idx: number[], by: 'added' | 'rating', n: number): number[] {
    const d = this.k[kind];
    if (!d || n <= 0) return [];
    const keys = this.keysOf(kind, by);
    // muchos (las cuadrículas «Ver todo», hasta 3000): ordenar todo sigue siendo lo más rápido
    if (n >= idx.length || n > 256) {
      return idx
        .map(i => ({ i, v: keys[i] }))
        .sort((a, b) => b.v - a.v)
        .slice(0, n)
        .map(p => p.i);
    }
    const bi: number[] = [];
    const bv: number[] = [];
    for (const i of idx) {
      const v = keys[i];
      if (bi.length === n && !(v > bv[n - 1])) continue;
      // después de todos los que valen lo mismo o más (los iguales quedan en su orden)
      let lo = 0;
      let hi = bi.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (bv[mid] >= v) lo = mid + 1;
        else hi = mid;
      }
      bi.splice(lo, 0, i);
      bv.splice(lo, 0, v);
      if (bi.length > n) {
        bi.pop();
        bv.pop();
      }
    }
    return bi;
  }

  items(kind: Kind, idx: number[], max = 100000): Item[] {
    const d = this.k[kind];
    if (!d) return [];
    return idx.slice(0, max).map(i => toItem(kind, d.items[i]));
  }

  find(kind: Kind, id: string): Item | null {
    const d = this.k[kind];
    const i = d?.index.get(id);
    return d && i !== undefined ? toItem(kind, d.items[i]) : null;
  }

  // ---------- inicio (mismo orden que Roku) ----------
  // Plataformas, Top 10 de hoy (películas y series juntas), Películas agregadas recientemente, Series nuevas,
  // «Lo mejor de…» de 5 plataformas, Series para ti, los géneros y Películas para ti; «Ver todo» al final de cada fila.
  // platforms: false = el distribuidor no separa su contenido por plataformas (sin fila ni filas por plataforma)
  home(platforms = true): { rows: Row[]; hero: Item | null; heroes: Item[] } {
    return this.memoRows('home:' + platforms, () => this.buildHome(platforms));
  }

  private buildHome(platforms: boolean): { rows: Row[]; hero: Item | null; heroes: Item[] } {
    const rows: Row[] = [];
    let hero: Item | null = null;
    const vodIdx = this.allIdx('vod');
    const serIdx = this.allIdx('series');

    const plats: Row = { title: '', type: 'platform', items: [] };
    const platRows: { p: Platform; mv: number[]; sv: number[] }[] = [];
    for (const p of platforms ? PLATFORMS : []) {
      const mv = this.idxForKw('vod', p.kw);
      const sv = this.idxForKw('series', p.kw);
      if (mv.length + sv.length > 0) {
        plats.items.push({ kind: 'platform', key: p.key, label: label(p), image: p.image, color: p.color });
        platRows.push({ p, mv, sv });
      }
    }
    if (plats.items.length) rows.push(plats);

    // Top 10 de la semana: lo más popular de la semana (panel, TMDB) que está en el catálogo, películas y series en su
    // orden; lo que falte, de las mejor calificadas, distintas cada semana
    const w = weekTop();
    const picks: { kind: Kind; i: number }[] = [];
    if (w?.all.length) {
      const mv = this.k.vod ? this.weekMatches('vod', w.all.filter(e => e.k !== 's'), vodIdx, 10) : [];
      const sv = this.k.series ? this.weekMatches('series', w.all.filter(e => e.k === 's'), serIdx, 10) : [];
      // en el orden de la lista de la semana (alternada): la n-ésima película coincide con la n-ésima de la lista
      for (let a = 0, b = 0; picks.length < 10 && (a < mv.length || b < sv.length); ) {
        if (a < mv.length) picks.push({ kind: 'vod', i: mv[a++] });
        if (picks.length < 10 && b < sv.length) picks.push({ kind: 'series', i: sv[b++] });
      }
    }
    if (picks.length < 10) {
      const need = 10 - picks.length;
      const fill = [
        ...(this.k.vod ? this.weekFill('vod', vodIdx, picks.filter(p => p.kind === 'vod').map(p => p.i), need, 3).map(i => ({ kind: 'vod' as Kind, i })) : []),
        ...(this.k.series ? this.weekFill('series', serIdx, picks.filter(p => p.kind === 'series').map(p => p.i), need, 4).map(i => ({ kind: 'series' as Kind, i })) : []),
      ];
      picks.push(...weekShuffle(fill, 5).slice(0, need));
    }
    // «Ver todo» del Top 10: Explorar con Mejor valorados (como el web player)
    if (picks.length >= 5) rows.push({ title: t('Top 10 de la semana'), type: 'top10', items: [...picks.map(x => this.items(x.kind, [x.i])[0]), { kind: 'more', key: 'top', label: t('Ver todo'), color: '', extra: 'top:all' }] });

    const recentMovies = this.top('vod', vodIdx, 'added', 30);
    if (recentMovies.length) {
      hero = this.items('vod', [recentMovies[runPick(Math.min(10, recentMovies.length))]])[0];
      rows.push({
        title: t('Películas agregadas recientemente'),
        type: 'poster',
        items: [...this.items('vod', recentMovies), { kind: 'more', key: 'recent', label: t('Ver todo'), color: '', extra: 'vod' }],
      });
    }
    const recentSeries = this.top('series', serIdx, 'added', 30);
    if (recentSeries.length) {
      rows.push({
        title: t('Series nuevas'),
        type: 'poster',
        items: [...this.items('series', recentSeries), { kind: 'more', key: 'recent', label: t('Ver todo'), color: '', extra: 'series' }],
      });
      if (!hero) hero = this.items('series', [recentSeries[0]])[0];
    }

    // «Lo mejor de…»: películas y series intercaladas, lo más nuevo primero
    const mixed = (mv: number[], sv: number[]): Item[] => {
      const a = this.items('vod', this.top('vod', mv, 'added', 15));
      const b = this.items('series', this.top('series', sv, 'added', 15));
      const out: Item[] = [];
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        if (a[i]) out.push(a[i]);
        if (b[i]) out.push(b[i]);
      }
      return out;
    };
    for (const pr of platRows.filter(x => x.p.key !== 'xmas' && x.p.key !== 'halloween').slice(0, 5)) {
      const items = mixed(pr.mv, pr.sv);
      if (items.length) rows.push({ title: t('Lo mejor de {x}', { x: label(pr.p) }), type: 'poster', items: [...items, { kind: 'more', key: pr.p.key, label: t('Ver todo'), color: pr.p.color, extra: 'platform' }] });
    }

    const pick = (kind: Kind, idx: number[], n: number) => this.items(kind, runShuffle(idx, kind === 'vod' ? 11 : 12).slice(0, n));
    const seriesForYou = pick('series', serIdx, 24);
    if (seriesForYou.length) rows.push({ title: t('Series para ti'), type: 'poster', items: [...seriesForYou, { kind: 'more', key: 'recent', label: t('Ver todo'), color: '', extra: 'for:series' }] });

    for (const key of ['accion', 'comedia', 'terror', 'anime', 'drama', 'suspenso', 'aventura', 'animacion', 'scifi', 'romance', 'documental']) {
      const g = GENRES.find(x => x.key === key);
      if (!g) continue;
      const items = mixed(this.idxForKw('vod', g.kw), this.idxForKw('series', g.kw));
      if (items.length) rows.push({ title: label(g), type: 'poster', items: [...items, { kind: 'more', key: g.key, label: t('Ver todo'), color: g.color, extra: 'genre' }] });
    }

    const moviesForYou = pick('vod', vodIdx, 24);
    if (moviesForYou.length) rows.push({ title: t('Películas para ti'), type: 'poster', items: [...moviesForYou, { kind: 'more', key: 'recent', label: t('Ver todo'), color: '', extra: 'for:vod' }] });
    return { rows, hero, heroes: this.heroCandidates(['vod', 'series'], 4) };
  }

  // destacados que van pasando en la portada (como Roku): de lo más nuevo (150) con carátula, al azar, n por tipo; la
  // portada se queda con los que tienen fondo horizontal (servidor o TMDB)
  heroCandidates(kinds: Kind[], n: number): Item[] {
    const out: Item[] = [];
    for (const kind of kinds) {
      const d = this.k[kind];
      if (!d) continue;
      const withPic = this.top(kind, this.allIdx(kind), 'added', 150).filter(i => {
        const it = d.items[i];
        return str(kind === 'series' ? it?.cover : it?.stream_icon) !== '';
      });
      out.push(...this.items(kind, runShuffle(withPic, kind === 'vod' ? 21 : 22).slice(0, n)));
    }
    return runShuffle(out, 30);
  }

  // ---------- películas / series ----------
  browse(kind: 'vod' | 'series'): { rows: Row[]; hero: Item | null; heroes: Item[] } {
    return this.memoRows('browse:' + kind, () => this.buildBrowse(kind));
  }

  private buildBrowse(kind: 'vod' | 'series'): { rows: Row[]; hero: Item | null; heroes: Item[] } {
    const rows: Row[] = [];
    const d = this.k[kind];
    if (!d) return { rows, hero: null, heroes: [] };
    const all = this.allIdx(kind);
    const recent = this.top(kind, all, 'added', 30);
    const hero = recent.length ? this.items(kind, [recent[runPick(Math.min(10, recent.length))]])[0] : null;
    if (recent.length) {
      rows.push({
        title: t('Agregadas recientemente'),
        type: 'poster',
        items: [...this.items(kind, recent), { kind: 'more', key: 'recent', label: t('Ver todo'), color: '', extra: kind }],
      });
    }
    // cada género con su dibujo y el póster de su título más destacado: el de la lista de la semana de TMDB
    // (api/top10.php) que está en esas carpetas; si no hay, el mejor calificado (como las tarjetas de deportes)
    const gen: Row = { title: t('Géneros'), type: 'genre', items: [] };
    const wl = (kind === 'series' ? weekTop()?.series : weekTop()?.movies) || [];
    // la lista de la semana se cruza una sola vez con todo el catálogo visible (antes se rehacía el índice por género)
    const wm = this.weekMatches(kind, wl, all, wl.length);
    for (const g of GENRES) {
      const gi = this.idxForKw(kind, g.kw);
      if (!gi.length) continue;
      const gs = new Set(gi);
      const f = wm.find(i => gs.has(i)) ?? this.top(kind, gi, 'rating', 1)[0];
      gen.items.push({ kind: 'genre', key: g.key, label: label(g), color: g.color, extra: kind, art: g.art, feat: f !== undefined ? this.items(kind, [f])[0] : undefined });
    }
    if (gen.items.length) rows.push(gen);
    const top = this.weekTop10(kind, all);
    if (top.length >= 5) rows.push({ title: t('Top 10 de la semana'), type: 'top10', items: [...this.items(kind, top), { kind: 'more', key: 'top', label: t('Ver todo'), color: '', extra: 'top:' + kind }] });
    for (const c of this.visibleCats(kind)) {
      const idx = d.byCat.get(c.id) || [];
      if (!idx.length) continue;
      const items: (Item | Special)[] = this.items(kind, idx, 25);
      if (idx.length > 25) items.push({ kind: 'more', key: c.id, label: t('Ver todo'), color: '', extra: 'cat:' + kind });
      rows.push({ title: c.name, type: 'poster', items });
    }
    return { rows, hero, heroes: this.heroCandidates([kind], 8) };
  }

  // ---------- cuadrícula "Ver todo" ----------
  grid(mode: 'cat' | 'platform' | 'genre' | 'recent', key: string, kind?: Kind, max = 3000): Item[] {
    const kinds: Kind[] = kind ? [kind] : ['vod', 'series'];
    const out: Item[] = [];
    for (const k of kinds) {
      const d = this.k[k];
      if (!d) continue;
      let idx: number[] = [];
      if (mode === 'cat') {
        if (this.visibleCats(k).some(c => c.id === key)) idx = d.byCat.get(key) || [];
      } else if (mode === 'platform') {
        const p = PLATFORMS.find(x => x.key === key);
        if (p) idx = this.top(k, this.idxForKw(k, p.kw), 'added', 3000);
      } else if (mode === 'genre') {
        const g = GENRES.find(x => x.key === key);
        if (g) idx = this.top(k, this.idxForKw(k, g.kw), 'added', 3000);
      } else {
        idx = this.top(k, this.allIdx(k), 'added', 300);
      }
      out.push(...this.items(k, idx, max));
    }
    return out;
  }

  // ---------- Explorar (la lupa de la barra, como browse.php del web player) ----------
  // Películas y/o series de las categorías visibles, por plataforma y/o género o una carpeta del servidor (cat, como
  // «Categorías» de Películas / Series del web player), filtradas por título y ordenadas; total = cuántas hay (se arman
  // como mucho «max» fichas). El orden de cada combinación queda en memoria hasta que cambie el catálogo: la lupa abre
  // al momento al volver a un filtro reciente, sin ordenar todo otra vez.
  // Cada posición usa cuatro bytes: 2 * índice, más 1 para series.
  private exCache = new Map<string, Uint32Array>();
  private exBytes = 0;
  private exGen = 0;

  private exKinds(f: ExFilter): Kind[] {
    if (f.cat) return [f.catKind === 'vod' || f.catKind === 'series' ? f.catKind : f.type === 'series' ? 'series' : 'vod'];
    return f.type === 'all' ? ['vod', 'series'] : [f.type];
  }

  private exKey(f: ExFilter): string {
    const g = f.cat ? '' : f.genre;
    return JSON.stringify([this.exKinds(f), f.sort, f.cat ? '' : f.platform, g, f.cat, this.unlocked, pref('hide_adult', '1'), readJson<string[]>('blocked_cats'), g ? genreRev() : 0]);
  }

  private *exSteps(f: ExFilter): Steps<ExList> {
    const key = this.exKey(f);
    const gen = this.exGen;
    const kinds = this.exKinds(f);
    const needle = fold(f.q.trim());
    const names: string[][] = [[], []];
    const foldAll = function* (this: Catalog): Steps<void> {
      for (const k of kinds) if (this.k[k]) names[k === 'series' ? 1 : 0] = yield* this.foldSteps(k);
    };
    let list: Uint32Array | number[] | undefined = this.exCache.get(key);
    if (list) {
      this.exCache.delete(key);
      this.exCache.set(key, list as Uint32Array);
    } else {
      const p = f.cat ? undefined : PLATFORMS.find(x => x.key === f.platform);
      const g = f.cat ? undefined : GENRES.find(x => x.key === f.genre);
      const alpha = f.sort === 'az' || f.sort === 'za';
      if (alpha) yield* foldAll.call(this);
      const values: Float64Array[] = [new Float64Array(0), new Float64Array(0)];
      // Ordena posiciones enteras sin crear un objeto temporal por título.
      const all: number[] = [];
      for (const k of kinds) {
        const d = this.k[k];
        if (!d) continue;
        let idx = f.cat ? (this.visibleCats(k).some(c => c.id === f.cat) ? d.byCat.get(f.cat) || [] : []) : p ? this.idxForKw(k, p.kw) : this.allIdx(k);
        if (g) idx = yield* this.genreFilter(k, g, idx);
        const offset = k === 'series' ? 1 : 0;
        // la lista del servidor cambió mientras tanto: la pantalla vuelve a pedir todo (catalogRev)
        if (this.k[k] !== d) continue;
        for (const i of idx) all.push(2 * i + offset);
        if (!alpha) values[offset] = this.keysOf(k, f.sort === 'rating' ? 'rating' : 'added');
        yield;
      }
      if (alpha) {
        const direction = f.sort === 'az' ? 1 : -1;
        all.sort((a, b) => {
          const left = names[a & 1][a >>> 1];
          const right = names[b & 1][b >>> 1];
          return left < right ? -direction : left > right ? direction : 0;
        });
      } else all.sort((a, b) => values[b & 1][b >>> 1] - values[a & 1][a >>> 1]);
      list = all;
      if (all.length * Uint32Array.BYTES_PER_ELEMENT <= EXPLORE_CACHE_BYTES) {
        const packed = Uint32Array.from(all);
        list = packed;
        // otro pedido del mismo filtro pudo guardarla mientras esta se armaba
        if (gen === this.exGen && !this.exCache.has(key)) {
          while (this.exCache.size >= EXPLORE_CACHE_ENTRIES || this.exBytes + packed.byteLength > EXPLORE_CACHE_BYTES) {
            const oldest = this.exCache.keys().next().value!;
            this.exBytes -= this.exCache.get(oldest)!.byteLength;
            this.exCache.delete(oldest);
          }
          this.exCache.set(key, packed);
          this.exBytes += packed.byteLength;
        }
      }
    }
    if (!needle) return list;
    yield* foldAll.call(this);
    const hits: number[] = [];
    for (let n = 0; n < list.length; n++) {
      if (n % STEP === 0) yield;
      if (names[list[n] & 1][list[n] >>> 1]?.includes(needle)) hits.push(list[n]);
    }
    return hits;
  }

  // la lista ya armada de ese filtro (sin esperar) o null
  explorePeek(f: ExFilter): ExList | null {
    return f.q.trim() ? null : this.exCache.get(this.exKey(f)) || null;
  }

  exploreList(f: ExFilter, alive: () => boolean): Promise<ExList | null> {
    return sliced(this.exSteps(f), alive);
  }

  // las fichas de un tramo de la lista (se arman al bajar, no todas de una vez)
  exploreItems(list: ExList, from: number, to: number): Item[] {
    const out: Item[] = [];
    for (let n = from; n < Math.min(to, list.length); n++) {
      const k: Kind = list[n] & 1 ? 'series' : 'vod';
      const it = this.k[k]?.items[list[n] >>> 1];
      if (it) out.push(toItem(k, it));
    }
    return out;
  }

  explore(type: ExFilter['type'], sort: ExFilter['sort'], platform: string, genre: string, q: string, max = 2000, cat = '', catKind = ''): { items: Item[]; total: number } {
    const list = drain(this.exSteps({ type, sort, platform, genre, q, cat, catKind }));
    return { items: this.exploreItems(list, 0, max), total: list.length };
  }

  // géneros y plataformas de los botones de Explorar. Al momento, los que tienen una categoría visible con su nombre y lo
  // ya calculado por exploreGenreKeys
  exploreTags(type: 'all' | 'vod' | 'series', platforms: boolean): { genres: Platform[]; platforms: Platform[] } {
    const has = (kinds: Kind[], kw: string[]) => kinds.some(k => this.visibleCats(k).some(c => matchesKw(c.name, kw)));
    const kinds: Kind[] = type === 'all' ? ['vod', 'series'] : [type];
    const known = this.gKeys.get(type);
    return {
      genres: GENRES.filter(g => known?.has(g.key) || has(kinds, g.kw)),
      platforms: platforms ? PLATFORMS.filter(x => has(['vod', 'series'], x.kw)) : [],
    };
  }

  // además, los géneros que algún título visible trae en su campo «genre» o que TMDB le dio (recorre todo: por partes);
  // true = hay que volver a pedir exploreTags
  private gKeys = new Map<string, Set<string>>();
  async exploreGenreKeys(type: 'all' | 'vod' | 'series', alive: () => boolean): Promise<boolean> {
    const got = await sliced(this.genreKeys(type), alive);
    if (!got) return false;
    const old = this.gKeys.get(type);
    this.gKeys.set(type, got);
    return !old || old.size !== got.size || [...got].some(x => !old.has(x));
  }
  private *genreKeys(type: 'all' | 'vod' | 'series'): Steps<Set<string>> {
    const out = new Set<string>();
    for (const k of (type === 'all' ? ['vod', 'series'] : [type]) as Kind[]) {
      const d = this.k[k];
      if (!d) continue;
      const idx = this.allIdx(k);
      for (let n = 0; n < idx.length; n++) {
        if (n % STEP === 0) yield;
        if (out.size === GENRES.length) return out;
        const gs = str(d.items[idx[n]]?.genre).slice(0, 120);
        if (gs) for (const g of GENRES) if (!out.has(g.key) && matchesKw(gs, g.kw)) out.add(g.key);
        const tg = tmdbGenres(rateQ(k, d.items[idx[n]]));
        if (tg) for (const x of tg.split(',')) out.add(x);
      }
    }
    return out;
  }

  // ---------- búsqueda ----------
  // nombres normalizados una vez por catálogo (Buscar arma los resultados mientras se escribe: antes se normalizaban
  // todos los títulos en cada tecla y el Fire TV se trababa), como Android
  private folded: Partial<Record<Kind, { items: any[]; names: string[] }>> = {};
  private foldedNames(kind: Kind): string[] {
    return drain(this.foldSteps(kind));
  }
  private *foldSteps(kind: Kind): Steps<string[]> {
    const { items } = this.k[kind]!;
    const c = this.folded[kind];
    if (c && c.items === items) return c.names;
    const names: string[] = [];
    for (let i = 0; i < items.length; i++) {
      if (i % STEP === 0) yield;
      names.push(fold(str(items[i]?.name)));
    }
    if (this.k[kind]?.items === items) this.folded[kind] = { items, names };
    return names;
  }

  search(q: string): Item[] {
    const words = fold(q).split(' ').filter(Boolean);
    if (!words.length) return [];
    const first = words.join(' ');
    const out: Item[] = [];
    for (const kind of ['vod', 'series', 'live'] as Kind[]) {
      const d = this.k[kind];
      if (!d) continue;
      const vis = new Set(this.visibleCats(kind).map(c => c.id));
      const names = this.foldedNames(kind);
      // lo que empieza por lo buscado va primero (como Android), después el resto; hasta 80 por tipo
      const starts: number[] = [];
      const rest: number[] = [];
      const idKey = kind === 'series' ? 'series_id' : 'stream_id';
      for (let i = 0; i < d.items.length && starts.length < 80; i++) {
        const n = names[i];
        if (!words.every(w => n.includes(w)) || !vis.has(str(d.items[i].category_id))) continue;
        // perfil infantil: solo lo que pasó el filtro (la lista de items es la completa)
        if (this.kidsOn && d.index.get(str(d.items[i][idKey])) !== i) continue;
        if (n.startsWith(first)) starts.push(i);
        else if (rest.length < 80) rest.push(i);
      }
      for (const i of starts.concat(rest).slice(0, 80)) out.push(toItem(kind, d.items[i]));
    }
    return out;
  }

  // ---------- TV en vivo ----------
  liveCats(): { id: string; name: string; count: number; locked: boolean }[] {
    const d = this.k.live;
    const out = [{ id: 'fav', name: t('Favoritos'), count: 0, locked: false }];
    if (!d) return out;
    // los mismos que lista «Todos los canales» (sin adultos ni bloqueadas mientras están bloqueados)
    out.push({ id: 'all', name: t('Todos los canales'), count: this.allIdx('live').length, locked: false });
    for (const c of d.cats) {
      const n = (d.byCat.get(c.id) || []).length;
      if (n) out.push({ id: c.id, name: c.name, count: n, locked: !this.unlocked && this.isCatLocked('live', c.name, c.id) });
    }
    return out;
  }

  liveChannels(cat: string, favIds: string[] = []): Item[] {
    const d = this.k.live;
    if (!d) return [];
    // un favorito de una categoría para adultos o bloqueada no sale (ni se abre) sin el PIN, igual que su categoría
    const vis = new Set(this.visibleCats('live').map(c => c.id));
    if (cat === 'fav') {
      return favIds.map(id => d.index.get(id)).filter((i): i is number => i !== undefined && vis.has(str(d.items[i]?.category_id))).map(i => toItem('live', d.items[i]));
    }
    if (cat === 'all') return this.items('live', this.allIdx('live'), 6000);
    return vis.has(cat) ? this.items('live', d.byCat.get(cat) || []) : [];
  }

  allCategories(kind: Kind) {
    return (this.k[kind]?.cats || []).map(c => ({ ...c, adult: isAdult(c.name) }));
  }
}

export const catalog = new Catalog();
