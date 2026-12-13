// AES-128-CBC (solo descifrado) en JavaScript para los canales cifrados cuando el nativo de Vega (aesnative.ts) no está o
// no sirve. 3.3.0: tablas T precalculadas (Uint32Array), la llave expandida una vez y nada creado por bloque. @noble creaba
// un objeto por cada bloque de 16 bytes (unos 130 mil por segmento de 2 MB) y llamaba 20 funciones por bloque: en Hermes
// (sin JIT) y con la memoria llena tras horas de canal el recolector llevaba un segmento a 5 s (reporte 3.2.9). Cede el
// hilo cada SLICE_MS de cálculo; busy = ms de cálculo sin las esperas (para la caja negra). Misma salida que @noble
// (tools/test-aes.cjs).
// shortcut: lee los bloques con Uint32Array (orden de bytes del equipo); todos los Vega (ARM, x86) son little-endian.
const SBOX = new Uint8Array(256);
const INV = new Uint8Array(256);
const TD0 = new Uint32Array(256);
const TD1 = new Uint32Array(256);
const TD2 = new Uint32Array(256);
const TD3 = new Uint32Array(256);
const LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

const xtime = (a: number) => ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
function mul(a: number, b: number): number {
  let r = 0;
  for (; b; b >>= 1, a = xtime(a)) if (b & 1) r ^= a;
  return r;
}
(() => {
  // S-box por el inverso multiplicativo (p recorre el grupo con ×3, q con ÷3) y la transformación afín
  let p = 1;
  let q = 1;
  do {
    p = p ^ xtime(p);
    q ^= q << 1;
    q ^= q << 2;
    q ^= q << 4;
    q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    const r = (x: number, n: number) => ((x << n) | (x >> (8 - n))) & 0xff;
    SBOX[p] = q ^ r(q, 1) ^ r(q, 2) ^ r(q, 3) ^ r(q, 4) ^ 0x63;
  } while (p !== 1);
  SBOX[0] = 0x63;
  for (let i = 0; i < 256; i++) INV[SBOX[i]] = i;
  for (let i = 0; i < 256; i++) {
    const s = INV[i];
    // columna de InvMixColumns del byte de la fila 0 (14, 9, 13, 11), con el byte de la fila 0 en los 8 bits bajos
    const w = (mul(s, 14) | (mul(s, 9) << 8) | (mul(s, 13) << 16) | (mul(s, 11) << 24)) >>> 0;
    TD0[i] = w;
    TD1[i] = ((w << 8) | (w >>> 24)) >>> 0;
    TD2[i] = ((w << 16) | (w >>> 16)) >>> 0;
    TD3[i] = ((w << 24) | (w >>> 8)) >>> 0;
  }
})();

const sub = (t: number) => SBOX[t & 255] | (SBOX[(t >>> 8) & 255] << 8) | (SBOX[(t >>> 16) & 255] << 16) | (SBOX[t >>> 24] << 24);

// llave de descifrado (cifrado inverso equivalente, 44 palabras); la misma llave se expande una sola vez
const keys = new WeakMap<Uint8Array, Uint32Array>();
export function cbcKey(key: Uint8Array): Uint32Array {
  let dk = keys.get(key);
  if (dk) return dk;
  if (key.length !== 16) throw new Error('llave de ' + key.length + ' bytes');
  const w = new Uint32Array(44);
  for (let i = 0; i < 4; i++) w[i] = key[4 * i] | (key[4 * i + 1] << 8) | (key[4 * i + 2] << 16) | (key[4 * i + 3] << 24);
  let rcon = 1;
  for (let i = 4; i < 44; i++) {
    let t = w[i - 1];
    if (i % 4 === 0) {
      t = sub((t >>> 8) | (t << 24)) ^ rcon;
      rcon = xtime(rcon);
    }
    w[i] = w[i - 4] ^ t;
  }
  dk = new Uint32Array(44);
  for (let j = 0; j < 4; j++) {
    dk[j] = w[40 + j];
    dk[40 + j] = w[j];
  }
  for (let r = 1; r < 10; r++) {
    for (let j = 0; j < 4; j++) {
      const x = w[4 * (10 - r) + j];
      dk[4 * r + j] = TD0[SBOX[x & 255]] ^ TD1[SBOX[(x >>> 8) & 255]] ^ TD2[SBOX[(x >>> 16) & 255]] ^ TD3[SBOX[x >>> 24]];
    }
  }
  keys.set(key, dk);
  return dk;
}

// descifra las palabras [from, to) (de a 4 por bloque) de src en dst; prev = el bloque cifrado anterior (al principio
// el IV) y queda con el último de este tramo
export function cbcWords(dk: Uint32Array, src: Uint32Array, dst: Uint32Array, from: number, to: number, prev: Uint32Array): void {
  let p0 = prev[0];
  let p1 = prev[1];
  let p2 = prev[2];
  let p3 = prev[3];
  for (let i = from; i < to; i += 4) {
    const c0 = src[i];
    const c1 = src[i + 1];
    const c2 = src[i + 2];
    const c3 = src[i + 3];
    let s0 = c0 ^ dk[0];
    let s1 = c1 ^ dk[1];
    let s2 = c2 ^ dk[2];
    let s3 = c3 ^ dk[3];
    let k = 4;
    for (let r = 1; r < 10; r++, k += 4) {
      const t0 = TD0[s0 & 255] ^ TD1[(s3 >>> 8) & 255] ^ TD2[(s2 >>> 16) & 255] ^ TD3[s1 >>> 24] ^ dk[k];
      const t1 = TD0[s1 & 255] ^ TD1[(s0 >>> 8) & 255] ^ TD2[(s3 >>> 16) & 255] ^ TD3[s2 >>> 24] ^ dk[k + 1];
      const t2 = TD0[s2 & 255] ^ TD1[(s1 >>> 8) & 255] ^ TD2[(s0 >>> 16) & 255] ^ TD3[s3 >>> 24] ^ dk[k + 2];
      const t3 = TD0[s3 & 255] ^ TD1[(s2 >>> 8) & 255] ^ TD2[(s1 >>> 16) & 255] ^ TD3[s0 >>> 24] ^ dk[k + 3];
      s0 = t0;
      s1 = t1;
      s2 = t2;
      s3 = t3;
    }
    dst[i] = (INV[s0 & 255] | (INV[(s3 >>> 8) & 255] << 8) | (INV[(s2 >>> 16) & 255] << 16) | (INV[s1 >>> 24] << 24)) ^ dk[40] ^ p0;
    dst[i + 1] = (INV[s1 & 255] | (INV[(s0 >>> 8) & 255] << 8) | (INV[(s3 >>> 16) & 255] << 16) | (INV[s2 >>> 24] << 24)) ^ dk[41] ^ p1;
    dst[i + 2] = (INV[s2 & 255] | (INV[(s1 >>> 8) & 255] << 8) | (INV[(s0 >>> 16) & 255] << 16) | (INV[s3 >>> 24] << 24)) ^ dk[42] ^ p2;
    dst[i + 3] = (INV[s3 & 255] | (INV[(s2 >>> 8) & 255] << 8) | (INV[(s1 >>> 16) & 255] << 16) | (INV[s0 >>> 24] << 24)) ^ dk[43] ^ p3;
    p0 = c0;
    p1 = c1;
    p2 = c2;
    p3 = c3;
  }
  prev[0] = p0;
  prev[1] = p1;
  prev[2] = p2;
  prev[3] = p3;
}

// trozo de cálculo entre una cesión y la siguiente, revisando la hora cada STEP bytes
const SLICE_MS = 10;
const STEP = 8192;

/** descifra todo el segmento cediendo el hilo; padding = quitar el relleno PKCS#7 (como @noble: inválido → error).
 *  null = alive() dejó de valer en una cesión */
export async function cbcDecrypt(
  key: Uint8Array,
  iv: Uint8Array,
  data: Uint8Array,
  opts: { padding?: boolean; pause: () => Promise<void>; alive?: () => boolean },
): Promise<{ out: Uint8Array; busy: number } | null> {
  if (data.length % 16) throw new Error('largo ' + data.length);
  if (!LE) throw new Error('equipo big-endian');
  if (iv.length !== 16) throw new Error('iv de ' + iv.length + ' bytes');
  const padding = opts.padding !== false;
  if (padding && !data.length) throw new Error('aes/pcks5: empty ciphertext not allowed');
  const t = Date.now();
  const dk = cbcKey(key);
  // el lector de Uint32Array necesita el inicio alineado a 4 (lo que baja fetch siempre lo está)
  const src8 = data.byteOffset % 4 ? data.slice() : data;
  const src = new Uint32Array(src8.buffer, src8.byteOffset, data.length >> 2);
  const out = new Uint8Array(data.length);
  const dst = new Uint32Array(out.buffer);
  const prev = new Uint32Array(4);
  const iv8 = new Uint8Array(prev.buffer);
  iv8.set(iv);
  let busy = 0;
  let slice = t;
  for (let w = 0; w < src.length; ) {
    const end = Math.min(src.length, w + (STEP >> 2));
    cbcWords(dk, src, dst, w, end, prev);
    w = end;
    const now = Date.now();
    if (w < src.length && now - slice >= SLICE_MS) {
      busy += now - slice;
      await opts.pause();
      if (opts.alive && !opts.alive()) return null;
      slice = Date.now();
    }
  }
  busy += Date.now() - slice;
  if (!padding) return { out, busy };
  const n = out[out.length - 1];
  if (n <= 0 || n > 16) throw new Error('aes/pcks5: wrong padding');
  for (let i = 1; i <= n; i++) if (out[out.length - i] !== n) throw new Error('aes/pcks5: wrong padding');
  return { out: out.subarray(0, out.length - n), busy };
}
