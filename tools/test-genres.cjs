// Explorar (Vega): un título entra en un género también si TMDB se lo da (api/genres.php, src/data/genrerate.ts). Las películas
// que solo están en la carpeta «Netflix» salían vacías en «Netflix + Terror». `npm run test:genres`
const { test, after } = require('node:test');
const assert = require('node:assert');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');
const originalLoad = Module._load;
const previousTs = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }, fileName: filename,
}).outputText, filename);
const mem = {};
// app a la vista o en segundo plano (3.3.7: géneros y kids_rate no piden nada en segundo plano)
const appListeners = new Set();
const AppState = { currentState: 'active', addEventListener: (_e, fn) => { appListeners.add(fn); return { remove: () => appListeners.delete(fn) }; } };
const storage = {
  read: (k, d = '') => (k in mem ? mem[k] : d),
  write: (k, v) => { mem[k] = v; },
  readJson: k => (k in mem ? JSON.parse(mem[k]) : null),
  writeJson: (k, v) => { mem[k] = JSON.stringify(v); },
  pref: (_k, d) => d,
  setPref: () => {},
};
Module._load = function (request, parent, isMain) {
  if (request === '../lib/storage' || request === './storage') return storage;
  if (request === '../api/xtream') return { imgPath: s => s };
  if (/\.png$/.test(request)) return 1;
  if (request === 'react-native') return { Platform: { OS: 'kepler', constants: {} }, AppState };
  if (request === './top10') return { weekTop: () => null, weekShuffle: a => a };
  if (request === '../lib/i18n' || request === './i18n') return { t: s => s, lang: () => 'es' };
  return originalLoad.call(this, request, parent, isMain);
};
after(() => {
  Module._load = originalLoad;
  if (previousTs) require.extensions['.ts'] = previousTs; else delete require.extensions['.ts'];
});
const { catalog } = require('../src/data/catalog.ts');
const gr = require('../src/data/genrerate.ts');

test('Netflix + Terror: vacío sin TMDB, con el título cuando TMDB dice terror', async () => {
  catalog.set('vod', [{ category_id: '1', category_name: 'Netflix' }, { category_id: '2', category_name: 'Comedia' }], [
    { stream_id: 10, name: 'El Conjuro', category_id: '1', tmdb: '138843', added: '2' },
    { stream_id: 11, name: 'Otra', category_id: '1', year: '2020', added: '1' },
    { stream_id: 12, name: 'Risas', category_id: '2', added: '3' },
  ]);
  assert.strictEqual(catalog.explore('vod', 'recent', 'netflix', 'terror', '').total, 0);
  assert.ok(!catalog.exploreTags('vod', true).genres.some(g => g.key === 'terror'));

  const sent = [];
  gr.bindGenreRate(async items => {
    sent.push(...items);
    return { success: true, source: 'tmdb', r: Object.fromEntries(items.map(x => [x.q, x.id === '138843' ? 'terror,suspenso' : '?'])) };
  }, () => 'genre_rate');
  let changed = 0;
  gr.onGenres(() => changed++);
  catalog.exploreGenres('vod', 'netflix');
  await new Promise(r => setTimeout(r, 20));
  // primero la plataforma abierta, después el resto; con id de TMDB o con nombre y año, como kids_rate
  assert.deepStrictEqual(sent.map(x => x.q.slice(0, 2)), ['m:', 'mn', 'mn']);
  assert.deepStrictEqual(sent[0], { q: 'm:138843', t: 'm', id: '138843' });
  assert.deepStrictEqual({ ...sent[1], q: '' }, { q: '', t: 'm', n: 'Otra', y: '2020' });
  assert.strictEqual(changed, 1);

  const r = catalog.explore('vod', 'recent', 'netflix', 'terror', '');
  // los botones de género que salen de cada título se calculan aparte, por partes
  assert.strictEqual(await catalog.exploreGenreKeys('vod', () => true), true);
  assert.strictEqual(await catalog.exploreGenreKeys('vod', () => true), false);
  assert.deepStrictEqual(r.items.map(x => x.name), ['El Conjuro']);
  assert.ok(catalog.exploreTags('vod', true).genres.some(g => g.key === 'terror'));
  // las reglas de siempre siguen: la carpeta «Comedia»
  assert.deepStrictEqual(catalog.explore('vod', 'recent', '', 'comedia', '').items.map(x => x.name), ['Risas']);
  // lo sabido no se vuelve a pedir
  sent.length = 0;
  catalog.exploreGenres('vod', '');
  await new Promise(r => setTimeout(r, 20));
  assert.strictEqual(sent.length, 0);
});

test('Explorar por partes: la misma lista que de una vez; si la pantalla se cerró, nada', async () => {
  const items = Array.from({ length: 30000 }, (_, i) => ({ stream_id: i + 1, name: 'Título ' + ((i * 7919) % 30000), category_id: String(1 + (i % 2)), added: String((i * 31) % 9973) }));
  const cats = [{ category_id: '1', category_name: 'Netflix' }, { category_id: '2', category_name: 'Terror' }];
  const f = { type: 'vod', sort: 'az', platform: '', genre: 'terror', q: 'titulo 12', cat: '', catKind: '' };
  catalog.set('vod', cats, items);
  let turns = 0;
  const id = setInterval(() => turns++, 1);
  const parts = await catalog.exploreList(f, () => true);
  clearInterval(id);
  assert.ok(turns > 1, 'deja pasar otras cosas mientras calcula');
  catalog.set('vod', cats, items);
  const once = catalog.explore('vod', 'az', '', 'terror', 'titulo 12', 50);
  assert.strictEqual(parts.length, once.total);
  assert.deepStrictEqual(catalog.exploreItems(parts, 0, 50), once.items);
  // soltar la memoria a medio camino (se abrió un video): la lista sale igual y no queda guardada a medias
  catalog.trimDerived();
  const going = catalog.exploreList(f, () => true);
  catalog.trimDerived();
  assert.strictEqual((await going).length, once.total);
  catalog.trimDerived();
  assert.strictEqual(await catalog.exploreList(f, () => false), null);
});

test('3.2.7: con un video abierto la cola de géneros espera (y hasta 10 s después de cerrarlo)', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 120000 });
  const mb = require('../src/player/membudget.ts');
  const sent = [];
  gr.bindGenreRate(async items => {
    sent.push(...items);
    return { success: true, r: Object.fromEntries(items.map(x => [x.q, '?'])) };
  }, () => 'genre_rate_video');
  const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  mb.setVideoOpen(true);
  gr.askGenres(new Map([['mn:x', { t: 'm', n: 'X' }]]));
  t.mock.timers.tick(20000);
  await flush();
  assert.strictEqual(sent.length, 0, 'nada con el video abierto');
  mb.setVideoOpen(false);
  t.mock.timers.tick(9000);
  await flush();
  assert.strictEqual(sent.length, 0, 'tampoco apenas se cierra');
  t.mock.timers.tick(1000);
  await flush();
  assert.strictEqual(sent.length, 1);
});

test('3.3.7: un lote de 400 por vuelta, 15 s con todo contestado, max(60, retry) con «wait» y el doble sin nada nuevo; géneros y kids_rate nunca a la vez; nada en segundo plano', async t => {
  const { nextGap } = require('../src/data/ratepace.ts');
  assert.strictEqual(nextGap(600000, true, true), 15000);
  assert.strictEqual(nextGap(15000, false, true, 90), 90000);
  assert.strictEqual(nextGap(60000, false, false), 120000);
  assert.strictEqual(nextGap(480000, false, false), 600000);
  assert.strictEqual(nextGap(600000, false, true), 60000, 'algo nuevo: otra vez 60 s');

  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() + 3600000 });
  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  const step = async ms => { t.mock.timers.tick(ms); await flush(); };
  const sizes = [];
  let answer = 'wait';
  gr.bindGenreRate(async items => {
    sizes.push(items.length);
    return { success: true, retry: 60, r: Object.fromEntries(items.map(x => [x.q, answer])) };
  }, () => 'genre_rate_pace');
  gr.askGenres(new Map(Array.from({ length: 900 }, (_, i) => ['mn:p' + i, { t: 'm', n: 'P' + i }])));
  await step(1);
  assert.deepStrictEqual(sizes, [400], 'un solo pedido por vuelta');
  await step(59000);
  assert.strictEqual(sizes.length, 1, 'con «wait», 60 s');
  await step(1000);
  assert.strictEqual(sizes.length, 2);
  await step(60000);
  assert.strictEqual(sizes.length, 2, 'otra vuelta sin nada nuevo: 120 s');
  answer = '?';
  await step(60000);
  assert.strictEqual(sizes.length, 3);
  await step(15000);
  assert.deepStrictEqual(sizes, [400, 400, 400, 400], 'todo contestado: 15 s');

  // el pedido de géneros sin contestar: kids_rate espera su turno
  let release;
  gr.bindGenreRate(items => new Promise(r => {
    sizes.push(items.length);
    release = () => r({ success: true, r: Object.fromEntries(items.map(x => [x.q, '?'])) });
  }), () => 'genre_rate_pace');
  const kr = require('../src/data/kidsrate.ts');
  const kids = [];
  kr.bindKidsRate(async items => {
    kids.push(items.length);
    return { success: true, r: Object.fromEntries(items.map(x => [x.q, 'ok'])) };
  }, () => 'kids_rate_pace');
  await step(15000);
  assert.strictEqual(sizes.length, 5);
  kr.askVerdicts({ 'mn:k1': { t: 'm', n: 'K1' } });
  await step(30000);
  assert.deepStrictEqual(kids, [], 'nunca los dos a la vez');
  release();
  await flush();
  assert.deepStrictEqual(kids, [1]);

  // en segundo plano nada; al volver, sigue
  AppState.currentState = 'background';
  kr.askVerdicts({ 'mn:k2': { t: 'm', n: 'K2' } });
  await step(60000);
  assert.deepStrictEqual(kids, [1]);
  AppState.currentState = 'active';
  for (const fn of [...appListeners]) fn('active');
  await flush();
  assert.deepStrictEqual(kids, [1, 1]);
});
