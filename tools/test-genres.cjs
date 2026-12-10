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
  if (request === 'react-native') return { Platform: { OS: 'kepler', constants: {} } };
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
