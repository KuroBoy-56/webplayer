// Carátulas y fondos por el panel (igual que Roku): una sola copia de cada imagen, lista en el panel.
// Orden de una carátula: la copia pública del panel (api/imgc/<sha1>.jpg, la sirve el servidor web sin PHP),
// después api/img.php (la achica la primera vez; con el título busca el póster en TMDB si el servidor IPTV no tiene)
// y al final la dirección original. Fondos de TMDB en Full HD hechos por el panel (el original pesa hasta 10 veces
// más). Si el dueño apagó la caché (Tmdb Settings, "img": false de progress.php ?v=2) todo va directo al servidor
// IPTV y a TMDB, sin pasar por el panel y sin avisar nada.
import { sha1 } from '@noble/hashes/sha1';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { panelApiBase, panelScheme } from '../api/panel';
import { LruCache } from './lru';
import { read, write } from './storage';
import { scoped } from './tenant';

export function imgCacheOn(): boolean {
  return read('img_cache') !== '0';
}

// lo que dice el panel (progress.php ?v=2): se guarda y vale desde las próximas carátulas
export function setImgCache(on: boolean): void {
  const v = on ? '1' : '0';
  if (read('img_cache') !== v) write('img_cache', v);
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// base64url sin "=" de los bytes UTF-8 (lo mismo que decodifica api/img.php)
function b64u(s: string): string {
  const b = utf8ToBytes(s);
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < b.length) out += B64[(n >> 6) & 63];
    if (i + 2 < b.length) out += B64[n & 63];
  }
  return out;
}

function hex1(s: string): string {
  return bytesToHex(sha1(utf8ToBytes(s)));
}

const isTmdb = (u: string) => u.includes('image.tmdb.org/');
const isHttp = (u: string) => /^https?:\/\//i.test(u);
const year4 = (y: string) => (/^(19|20)\d\d$/.test(y) ? y : '');

// Nombre de la copia del panel (igual que img_key / img_idkey de api/img.php): con el id de TMDB "500|tmdbid:<tipo>:<id>";
// si no, la imagen sin http / https y con el servidor en minúsculas, y las de TMDB por su archivo. Así se pide directo
// la única copia, sin depender de enlaces en el hosting (si no los permite, todo pasaba por img.php: lento)
function canonKey(poster: string, k: string, tm: string): string {
  if (tm) return '500|tmdbid:' + k + ':' + tm;
  const m = /image\.tmdb\.org\/t\/p\/[^/]+\/([A-Za-z0-9_\-]+\.(?:jpe?g|png|webp))/i.exec(poster);
  if (m) return '500|tmdb:' + m[1];
  const u = poster.replace(/^https?:\/\//i, '');
  const slash = u.indexOf('/');
  return '500|' + (slash < 0 ? u.toLowerCase() : u.slice(0, slash).toLowerCase() + u.slice(slash));
}

// direcciones ya armadas (con el sha1 del nombre de la copia): las filas montan y desmontan tarjetas al recorrerlas y
// cada una volvía a calcularlas
const posters = new LruCache<string[]>(3000);
const backdrops = new LruCache<string[]>(200);
let cachedBase = '';
let cachedToken = '';

export function clearImageSources(): void {
  posters.clear();
  backdrops.clear();
  cachedBase = '';
  cachedToken = '';
}

// Al cambiar la conexión, se sueltan las direcciones con el token anterior.
function syncImageSources(): void {
  const token = imgCacheOn() ? read(scoped('cloud_token2')) : '';
  let base = token ? panelApiBase() : '';
  if (base && panelScheme() === 'http') base = base.replace(/^https:/i, 'http:');
  if (base === cachedBase && token === cachedToken) return;
  clearImageSources();
  cachedBase = base;
  cachedToken = token;
}

/** direcciones de la carátula, en orden (la tarjeta pasa a la siguiente si una no carga) */
export function posterSources(kind: string, poster: string, name: string, year: string, tm = ''): string[] {
  syncImageSources();
  const memo = kind + '\n' + poster + '\n' + name + '\n' + year + '\n' + tm;
  const hit = posters.get(memo);
  if (hit) return hit;
  const out = buildPoster(cachedBase, kind, poster, name, year, tm);
  posters.set(memo, out);
  return out;
}

function buildPoster(b: string, kind: string, poster: string, name: string, year: string, tm: string): string[] {
  const out: string[] = [];
  const media = kind === 'vod' || kind === 'series' || kind === 'movie';
  // logos de canales y carátulas de TMDB: directo (ya son livianos)
  if (b && media && !isTmdb(poster) && (isHttp(poster) || name)) {
    const y = year4(year);
    const k = kind === 'series' ? 'series' : 'vod';
    const key = poster || tm ? canonKey(poster, k, tm) : '500|n|' + k + '|' + name.trim() + '|' + y;
    // ?v=2: el panel vació la caché (los pósteres de TMDB de antes podían ser de otra película); con la misma
    // dirección el equipo seguiría mostrando la imagen vieja que guardó por 30 días
    out.push(b + 'imgc/' + hex1(key) + '.jpg?v=2');
    let u = b + 'img.php?w=500&v=2&token=' + encodeURIComponent(cachedToken);
    if (poster) u += '&u=' + b64u(poster);
    if (name || tm) u += '&k=' + k;
    if (name) u += '&n=' + b64u(name.trim()) + (y ? '&y=' + y : '');
    // id de TMDB: una sola carátula por título en el panel, venga del servidor IPTV que venga
    if (tm) u += '&t=' + tm;
    out.push(u);
  }
  if (poster && !out.includes(poster)) out.push(poster);
  return out;
}

/** fondo: el de TMDB en Full HD hecho por el panel y, si falla, el de siempre */
export function backdropSources(url: string): string[] {
  if (!url) return [];
  syncImageSources();
  const hit = backdrops.get(url);
  if (hit) return hit;
  const sources = [url];
  if (cachedBase && isTmdb(url)) {
    const orig = url.replace(/(image\.tmdb\.org\/t\/p\/)[^/]+\//, '$1original/');
    sources.unshift(cachedBase + 'img.php?w=1920&token=' + encodeURIComponent(cachedToken) + '&u=' + b64u(orig));
  }
  backdrops.set(url, sources);
  return sources;
}
