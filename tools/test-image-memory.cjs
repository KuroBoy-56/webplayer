// Ejercita las cachés de URL sin red ni decodificadores nativos.
const { after, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');

const originalLoad = Module._load;
const previousTs = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }, fileName: filename,
}).outputText, filename);
let token = 'test-token';
let line = 'test-line';
let session = {};
let previousHeroArt;
let savedArtJson;
let vod = async () => null;
Module._load = function (request, parent, isMain) {
  if (request === '../api/panel') return {
    panelApiBase: () => 'https://panel.example/api/', panelScheme: () => 'https', lineKey: () => line,
  };
  if (request === '../api/tmdb') return { searchArt: async () => null };
  if (request === '../api/xtream') return { vodInfo: (...args) => vod(...args) };
  if (request === '../state') return { getState: () => ({ session }) };
  if (request === '../lib/storage') return { readJson: () => previousHeroArt, writeJson: (_key, value) => { savedArtJson = value; } };
  if (request === './storage') return { read: key => key === 'cloud_token2' ? token : '', write: () => {} };
  if (request === './tenant') return { scoped: key => key };
  return originalLoad.call(this, request, parent, isMain);
};
after(() => {
  Module._load = originalLoad;
  if (previousTs) require.extensions['.ts'] = previousTs; else delete require.extensions['.ts'];
});

const { clearImageMemory, firstSource, sourceFailed, sourceLoaded } = require('../src/lib/imagememory.ts');
const { backdropSources, clearImageSources, posterSources } = require('../src/lib/images.ts');
const { heroArt, heroArtList, savedArt } = require('../src/data/heroart.ts');
const { noteKey } = require('../src/lib/keyidle.ts');

beforeEach(() => {
  token = 'test-token';
  line = 'test-line';
  session = {};
  previousHeroArt = null;
  clearImageMemory();
  clearImageSources();
});

test('solo quedan las 3000 selecciones de carátula más recientes', () => {
  const sources = n => ['https://primary.example/' + n, 'https://fallback.example/' + n];
  for (let n = 0; n < 3000; n++) sourceLoaded(sources(n), sources(n)[1]);
  assert.equal(firstSource(sources(0)), 1);
  sourceLoaded(sources(3000), sources(3000)[1]);
  assert.equal(firstSource(sources(0)), 1, 'una carátula consultada sigue caliente');
  assert.equal(firstSource(sources(1)), 0, 'sale solo la entrada más antigua');
});

test('una fuente recordada que falla se omite y puede recuperarse', context => {
  let now = 1000;
  context.mock.method(Date, 'now', () => now);
  const sources = ['https://primary.example/poster', 'https://fallback.example/poster'];
  sourceLoaded(sources, sources[1]);
  sourceFailed(sources[1]);
  assert.equal(firstSource(sources), 0);
  now += 120000;
  assert.equal(firstSource(sources), 1, 'un fallo transitorio no se recuerda indefinidamente');
  clearImageMemory();
  assert.equal(firstSource(sources), 0);
});

test('el historial de fuentes que fallaron también se limita a 2000 URLs', () => {
  const sources = n => ['https://primary.example/' + n, 'https://fallback.example/' + n];
  for (let n = 0; n < 2000; n++) sourceFailed(sources(n)[0]);
  assert.equal(firstSource(sources(0)), 1);
  sourceFailed(sources(2000)[0]);
  assert.equal(firstSource(sources(0)), 1);
  assert.equal(firstSource(sources(1)), 0);
});

test('la generación de URLs conserva las últimas 3000 carátulas y 200 fondos', () => {
  const poster = n => posterSources('vod', 'https://stream.example/' + n + '.jpg', 'Título ' + n, '2026');
  const backdrop = n => backdropSources('https://image.tmdb.org/t/p/w1280/' + n + '.jpg');
  for (const [select, limit] of [[poster, 3000], [backdrop, 200]]) {
    const hot = select(0);
    const cold = select(1);
    for (let n = 2; n < limit; n++) select(n);
    assert.equal(select(0), hot);
    select(limit);
    assert.equal(select(0), hot);
    assert.notEqual(select(1), cold);
  }
});

test('cambiar el token o liberar memoria descarta las cadenas anteriores', () => {
  const backdrop = () => backdropSources('https://image.tmdb.org/t/p/w1280/backdrop.jpg');
  const prev = backdrop();
  token = 'new-test-token';
  const next = backdrop();
  assert.notEqual(prev, next);
  assert.equal(new URL(next[0]).searchParams.get('token'), token);
  assert.equal(next[1], prev[1]);
  clearImageSources();
  assert.notEqual(backdrop(), next);
});

test('la portada comparte un pedido pendiente y espera una pausa del control para guardar', async context => {
  context.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000000 });
  const item = { kind: 'vod', id: 'hero-1' };
  let requests = 0;
  let finish;
  vod = () => {
    requests++;
    return new Promise(resolve => { finish = resolve; });
  };
  const focused = new Promise(resolve => heroArt(item, resolve));
  let slideshow;
  const list = heroArtList([item], (_item, art) => { slideshow = art; }, () => true);
  assert.equal(requests, 1);
  finish({ backdrop: 'https://stream.example/hero.jpg' });
  assert.equal((await focused).backdrop, 'https://stream.example/hero.jpg');
  await list;
  assert.equal(slideshow.backdrop, savedArt(item).backdrop);
  context.mock.timers.tick(2950);
  noteKey();
  context.mock.timers.tick(50);
  assert.equal(savedArtJson, undefined);
  context.mock.timers.tick(450);
  assert.equal(savedArtJson['test-line|vod|hero-1'].backdrop, slideshow.backdrop);
});

test('un fondo que llegó de la sesión anterior no se guarda en la nueva', async () => {
  const item = { kind: 'vod', id: 'hero-2' };
  let finish;
  vod = () => new Promise(resolve => { finish = resolve; });
  const focused = new Promise(resolve => heroArt(item, resolve));
  session = {};
  line = 'next-line';
  finish({ backdrop: 'https://stream.example/old-line.jpg' });
  assert.equal(await focused, null);
  assert.equal(savedArt(item), null);
});

test('la caché de fondos anterior se lee y conserva los 400 más recientes', async context => {
  const now = Date.now();
  context.mock.timers.enable({ apis: ['Date', 'setTimeout'], now });
  const key = n => 'test-line|vod|' + n;
  const item = n => ({ kind: 'vod', id: String(n) });
  previousHeroArt = Object.fromEntries(Array.from({ length: 410 }, (_, n) => [
    key(n), { backdrop: 'https://stream.example/' + n + '.jpg', t: now - 410 + n },
  ]));
  const modulePath = require.resolve('../src/data/heroart.ts');
  delete require.cache[modulePath];
  const fresh = require(modulePath);
  assert.equal(fresh.savedArt(item(9)), null);
  assert.equal(fresh.savedArt(item(10)).backdrop, previousHeroArt[key(10)].backdrop);
  vod = async () => ({ backdrop: 'https://stream.example/new.jpg' });
  await new Promise(resolve => fresh.heroArt(item(410), resolve));
  context.mock.timers.tick(3000);
  assert.equal(Object.keys(savedArtJson).length, 400);
  assert.equal(savedArtJson[key(10)], undefined);
  assert.equal(savedArtJson[key(410)].backdrop, 'https://stream.example/new.jpg');
});
