// Índice guardado en el equipo (src/player/indexstore.ts): ida y vuelta de base64, los 12 más recientes, archivo que
// cambió y almacenamiento lento. Sin Vega ni red: AsyncStorage es un mapa en memoria.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');
const originalLoad = Module._load;
const previousTs = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }, fileName: filename,
}).outputText, filename);
const disk = new Map();
let hang = false;
const AsyncStorage = {
  getItem: k => (hang ? new Promise(() => {}) : Promise.resolve(disk.has(k) ? disk.get(k) : null)),
  setItem: (k, v) => { disk.set(k, v); return Promise.resolve(); },
  removeItem: k => { disk.delete(k); return Promise.resolve(); },
  multiRemove: ks => { ks.forEach(k => disk.delete(k)); return Promise.resolve(); },
  getAllKeys: () => Promise.resolve([...disk.keys()]),
  multiGet: ks => Promise.resolve(ks.map(k => [k, disk.get(k) ?? null])),
};
Module._load = function (request, parent, isMain) {
  if (request === '@react-native-async-storage/async-storage') return { __esModule: true, default: AsyncStorage };
  return originalLoad.call(this, request, parent, isMain);
};
after(() => {
  Module._load = originalLoad;
  require.extensions['.ts'] = previousTs;
});
const ix = require('../src/player/indexstore.ts');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bytes = (n, seed = 1) => {
  const d = new Uint8Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; d[i] = x >> 16; }
  return d;
};
// espera a que termine la escritura en segundo plano
const settled = async url => { for (let i = 0; i < 200 && !ix.hasIndex(url); i++) await sleep(10); await sleep(20); };

test('base64 ida y vuelta, igual que el de Node, en todos los largos de borde', async () => {
  for (const n of [0, 1, 2, 3, 4, 5, 3071, 3072, 3073, 3074, 6145, 100000, 5 * 1048576 + 1]) {
    const d = bytes(n, n + 7);
    const a = await ix.toBase64(d);
    assert.equal(a, Buffer.from(d).toString('base64'), 'toBase64 n=' + n);
    if (n <= 100000) assert.equal(ix.b64(d), a, 'b64 n=' + n);
    assert.deepEqual(Buffer.from(await ix.fromBase64(a)), Buffer.from(d), 'fromBase64 n=' + n);
  }
});

test('los índices no se guardan ni se leen del equipo', async () => {
  ix.saveIndex('http://srv.test/movie/u/p/10.mp4', 343000000, bytes(700000, 3));
  ix.saveText('http://srv.test/movie/u/p/10.mp4', 'k', 1, () => 'x');
  await ix.saved();
  await sleep(30);
  assert.equal(ix.hasIndex('http://srv.test/movie/u/p/10.mp4'), false);
  assert.equal(await ix.loadIndex('http://srv.test/movie/u/p/10.mp4'), null);
  assert.equal(await ix.loadText('http://srv.test/movie/u/p/10.mp4', 'k'), null);
  assert.equal([...disk.keys()].filter(k => k.startsWith('latmpxidx:')).length, 0);
});

test('la limpieza borra lo que dejaron versiones anteriores y nada más', async () => {
  for (let i = 0; i < 5; i++) disk.set('latmpxidx:k' + i, 'x');
  disk.set('latmpx:otro', 'y');
  await ix.clearIndexes();
  assert.equal([...disk.keys()].filter(k => k.startsWith('latmpxidx:')).length, 0);
  assert.ok(disk.has('latmpx:otro'));
});
