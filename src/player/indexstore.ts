// Índices: desde 3.1.7 NUNCA se guardan en el equipo (la nube / VPS del panel los guarda: sharedindex.ts). Aquí quedan
// solo base64 (troceado) y la limpieza única de lo que versiones anteriores dejaron guardado.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { read, remove, write } from '../lib/storage';

const PREFIX = 'latmpxidx:';
const LIST = 'idx_list_1';
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const DEC = new Uint8Array(128);
for (let i = 0; i < 64; i++) DEC[B64.charCodeAt(i)] = i;
const ENC = new Uint8Array(64);
for (let i = 0; i < 64; i++) ENC[i] = B64.charCodeAt(i);

// 4096 letras por llamada a String.fromCharCode.apply: el tope seguro en todos los motores de JavaScript (el mismo que
// usa la biblioteca «buffer»); con más, algunos fallan por demasiados argumentos
const STEP = 3 * 1024;
const block = new Uint8Array((STEP / 3) * 4);
// base64 de d[p, end) (hasta STEP bytes)
function encodeBlock(d: Uint8Array, p: number, end: number): string {
  const out = block;
  let o = 0;
  let i = p;
  for (; i + 2 < end; i += 3) {
    const n = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    out[o++] = ENC[n >> 18];
    out[o++] = ENC[(n >> 12) & 63];
    out[o++] = ENC[(n >> 6) & 63];
    out[o++] = ENC[n & 63];
  }
  if (i < end) {
    const n = (d[i] << 16) | (i + 1 < end ? d[i + 1] << 8 : 0);
    out[o++] = ENC[n >> 18];
    out[o++] = ENC[(n >> 12) & 63];
    out[o++] = i + 1 < end ? ENC[(n >> 6) & 63] : 61;
    out[o++] = 61;
  }
  return String.fromCharCode.apply(null, out.subarray(0, o) as unknown as number[]);
}

// base64 de a pedazos, cediendo el turno entre uno y otro (son varios MB: de una vez trababa la imagen)
export async function toBase64(d: Uint8Array): Promise<string> {
  const parts: string[] = [];
  for (let p = 0; p < d.length; p += STEP) {
    parts.push(encodeBlock(d, p, Math.min(d.length, p + STEP)));
    if (parts.length % 128 === 0) await sleep(0);
  }
  return parts.join('');
}

// lo mismo de una vez (datos chicos: la descripción de una pista)
export function b64(d: Uint8Array): string {
  let s = '';
  for (let p = 0; p < d.length; p += STEP) s += encodeBlock(d, p, Math.min(d.length, p + STEP));
  return s;
}

// cede el turno cada ~64 KB de salida: decodificar 11 M de letras de una vez trababa el hilo de JS varios segundos
export async function fromBase64(s: string): Promise<Uint8Array> {
  let len = s.length;
  while (len > 0 && s.charCodeAt(len - 1) === 61) len--;
  const out = new Uint8Array(Math.floor((len * 3) / 4));
  let o = 0;
  let i = 0;
  let next = 65536;
  for (; i + 3 < len; i += 4) {
    const n = (DEC[s.charCodeAt(i) & 127] << 18) | (DEC[s.charCodeAt(i + 1) & 127] << 12) | (DEC[s.charCodeAt(i + 2) & 127] << 6) | DEC[s.charCodeAt(i + 3) & 127];
    out[o++] = n >> 16;
    out[o++] = (n >> 8) & 255;
    out[o++] = n & 255;
    if (o >= next) {
      next = o + 65536;
      await sleep(0);
    }
  }
  if (len - i === 3) {
    const n = (DEC[s.charCodeAt(i) & 127] << 18) | (DEC[s.charCodeAt(i + 1) & 127] << 12) | (DEC[s.charCodeAt(i + 2) & 127] << 6);
    out[o++] = n >> 16;
    out[o++] = (n >> 8) & 255;
  } else if (len - i === 2) {
    const n = (DEC[s.charCodeAt(i) & 127] << 18) | (DEC[s.charCodeAt(i + 1) & 127] << 12);
    out[o++] = n >> 16;
  }
  return out;
}

// motivo de los lectores cuando lo recibido ya no es de este archivo (playback lo abre otra vez leyendo del servidor)
export const STALE_INDEX = 'índice guardado viejo';

// sin almacenamiento local de índices: todo esto queda como no-op para los lectores
export const hasIndex = (_url: string): boolean => false;
export const hasIndexKind = (_url: string, _kind: string): boolean => false;
export async function loadText(_url: string, _kind: string): Promise<{ size: number; text: string } | null> {
  return null;
}
export async function loadIndex(_url: string): Promise<{ size: number; moov: Uint8Array } | null> {
  return null;
}
export function saveText(_url: string, _kind: string, _size: number, _make: () => Promise<string> | string): void {}
export function saveIndex(_url: string, _size: number, _moov: Uint8Array): void {}
export function dropIndex(_url: string): void {}
export const saved = (): Promise<void> => Promise.resolve();

const PURGED = 'idx_purged_1';
let purging = false;
// borra una sola vez lo que versiones anteriores guardaron (hasta ~32 MB), de a pocos y cediendo el turno
export async function clearIndexes(): Promise<void> {
  if (purging) return;
  purging = true;
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(PREFIX));
    for (let i = 0; i < keys.length; i += 2) {
      await AsyncStorage.multiRemove(keys.slice(i, i + 2)).catch(() => {});
      await sleep(50);
    }
    remove(LIST);
    write(PURGED, '1');
  } catch {
    // se reintenta en el próximo arranque
  } finally {
    purging = false;
  }
}

// al arrancar, sin bloquear el inicio
if (!read(PURGED)) (setTimeout(() => void clearIndexes(), 15000) as unknown as { unref?: () => void }).unref?.();
