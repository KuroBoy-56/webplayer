// Explorar: un título entra en un género también si TMDB se lo da (api/genres.php, src/data/genrerate.ts). Las películas
// que solo están en la carpeta «Netflix» salían vacías en «Netflix + Terror». `npm test`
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
  catalog.set('vod', cats, items);
  assert.strictEqual(await catalog.exploreList(f, () => false), null);
});

// menos pedidos al panel (el hosting bloqueaba la IP del cliente): src/data/ratequeue.ts
const rq = require('../src/data/ratequeue.ts');
const kr = require('../src/data/kidsrate.ts');
const flush = () => new Promise(r => setImmediate(r));

test('géneros y kids_rate: 15 s si contestó todo; con «wait» o error 60 s (o retry); sin nada nuevo se duplica hasta 10 min', () => {
  assert.strictEqual(rq.nextWait(0, true, true), 15);
  assert.strictEqual(rq.nextWait(15, false, true, 60), 60);
  assert.strictEqual(rq.nextWait(15, false, true, 90), 90);
  const seq = [];
  for (let i = 0, w = 15; i < 6; i++) seq.push((w = rq.nextWait(w, false, false)));
  assert.deepStrictEqual(seq, [60, 120, 240, 480, 600, 600]);
  assert.strictEqual(rq.nextWait(600, false, true), 60);
});

test('géneros y kids_rate: nunca dos pedidos a la vez y nada con la pestaña oculta', async () => {
  let inFlight = 0;
  let max = 0;
  const job = () => rq.inTurn(async () => {
    max = Math.max(max, ++inFlight);
    await new Promise(r => setTimeout(r, 5));
    inFlight--;
  });
  await Promise.all([job(), job()]);
  assert.strictEqual(max, 1);
  const ls = new Set();
  globalThis.document = { hidden: true, addEventListener: (_e, f) => ls.add(f), removeEventListener: (_e, f) => ls.delete(f) };
  let ran = false;
  const p = rq.inTurn(async () => (ran = true));
  await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(ran, false);
  globalThis.document.hidden = false;
  for (const f of [...ls]) f();
  await p;
  assert.ok(ran);
  delete globalThis.document;
});

test('kids_rate: un lote de 400 por vuelta; «wait» espera 60 s y una vuelta sin nada nuevo, el doble', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const calls = [];
  kr.bindKidsRate(async items => {
    calls.push(items.length);
    return { success: true, retry: 60, r: Object.fromEntries(items.map(x => [x.q, 'wait'])) };
  }, () => 'kids_rate');
  const need = {};
  for (let i = 0; i < 900; i++) need['m:' + i] = { t: 'm', id: String(i) };
  kr.askVerdicts(need);
  t.mock.timers.tick(0);
  await flush();
  assert.deepStrictEqual(calls, [400]);
  t.mock.timers.tick(59000);
  await flush();
  assert.deepStrictEqual(calls, [400]);
  t.mock.timers.tick(1000);
  await flush();
  assert.deepStrictEqual(calls, [400, 400]);
  t.mock.timers.tick(119000);
  await flush();
  assert.strictEqual(calls.length, 2);
  t.mock.timers.tick(1000);
  await flush();
  assert.strictEqual(calls.length, 3);
  t.mock.timers.reset();
});
