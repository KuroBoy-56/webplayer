// Filas de Inicio, Series y Películas (src/data/catalog.ts, 2.6.11): se arman una vez por catálogo y el orden «los n
// primeros» da exactamente lo mismo que ordenar todo y cortar. `node --test tools/test-catalog.cjs`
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
const store = new Map();
let week = null;
let appLang = 'es';
// orden al azar de la semana: identidad, salvo en la prueba del azar fijo (3.2.7)
let shuf = a => a;
Module._load = function (request, parent, isMain) {
  if (request === '../api/xtream') return { imgPath: x => x || '' };
  if (request === '../lib/storage') return { pref: (k, d) => (store.has(k) ? store.get(k) : d), readJson: k => (store.has(k) ? JSON.parse(store.get(k)) : null), read: () => '', write() {} };
  if (request === '../lib/i18n' || request === './i18n') return { t: k => k, lang: () => appLang };
  if (request === './top10') return { weekTop: () => week, weekShuffle: (a, salt) => shuf(a, salt) };
  // perfil infantil (2.7.0): la prueba es del catálogo completo
  if (request === './kidsrate') return { askVerdicts() {}, verdict: () => '' };
  if (request === '../lib/kids') return { catClass: () => '', itemLevel: () => '', ratePass: () => false, rateKey: () => '', blockedName: () => false };
  if (/\.png$/.test(request)) return 1;
  if (request === 'react-native') return { Platform: { OS: 'kepler', constants: {} } };
  return originalLoad.call(this, request, parent, isMain);
};
after(() => {
  Module._load = originalLoad;
  require.extensions['.ts'] = previousTs;
});
const { catalog, onCatalogReady } = require('../src/data/catalog.ts');

function fill(nv, ns) {
  const NM = ['Netflix', 'Disney+', 'HBO Max', 'Accion', 'Comedia', 'Terror', 'Drama', 'Estrenos', 'Adultos XXX'];
  const cats = n => Array.from({ length: n }, (_, c) => ({ category_id: String(c), category_name: NM[c % NM.length] + ' ' + c }));
  // fechas y notas repetidas a propósito (empates)
  const vod = Array.from({ length: nv }, (_, i) => ({ stream_id: String(i), name: 'P' + i, stream_icon: 'x', category_id: String(i % 20), added: String(1000 + (i * 7919) % 50), rating: String((i * 31) % 11) }));
  const ser = Array.from({ length: ns }, (_, i) => ({ series_id: String(i), name: 'S' + i, cover: 'x', category_id: String(i % 12), last_modified: String(2000 + (i * 104729) % 40), rating: String((i * 17) % 9) }));
  catalog.set('vod', cats(20), vod);
  catalog.set('series', cats(12), ser);
}

test('los n primeros: lo mismo que ordenar toda la lista y cortar (con empates, en su orden)', () => {
  fill(5000, 2000);
  const d = catalog.k.vod;
  const all = catalog.allIdx('vod');
  for (const by of ['added', 'rating']) {
    for (const n of [1, 10, 30, 40, 150, 300, 3000, 6000]) {
      const want = all.map(i => ({ i, v: catalog.sortKey('vod', d.items[i], by) })).sort((a, b) => b.v - a.v).slice(0, n).map(p => p.i);
      assert.deepEqual(catalog.top('vod', all, by, n), want, by + ' n=' + n);
    }
  }
  assert.deepEqual(catalog.top('vod', all, 'added', 0), []);
  assert.deepEqual(catalog.top('vod', [], 'added', 5), []);
});

test('volver a Inicio, Series o Películas no vuelve a armar las filas', () => {
  fill(3000, 1500);
  const h1 = catalog.home(true);
  assert.equal(catalog.home(true), h1, 'mismas filas al volver');
  assert.notEqual(catalog.home(false), h1, 'sin plataformas son otras filas');
  const s1 = catalog.browse('series');
  assert.equal(catalog.browse('series'), s1);
  assert.notEqual(catalog.browse('vod'), s1);
});

test('las filas se rehacen si cambia lo que las arma (listas, control parental, lista de la semana, idioma)', () => {
  fill(3000, 1500);
  let h = catalog.home(true);
  fill(3000, 1500);
  assert.notEqual(catalog.home(true), h, 'listas nuevas del servidor');
  h = catalog.home(true);
  catalog.unlocked = true;
  assert.notEqual(catalog.home(true), h, 'desbloqueado con el PIN');
  catalog.unlocked = false;
  h = catalog.home(true);
  store.set('blocked_cats', JSON.stringify(['vod:3']));
  const blocked = catalog.home(true);
  assert.notEqual(blocked, h, 'una categoría bloqueada');
  assert.ok(blocked.rows.every(r => r.items.every(x => !x.cat || x.kind !== 'vod' || x.cat !== '3')), 'sin la bloqueada');
  store.set('hide_adult', '0');
  assert.notEqual(catalog.home(true), blocked, 'adultos visibles');
  h = catalog.home(true);
  week = { week: 'w', movies: [], series: [], all: [] };
  assert.notEqual(catalog.home(true), h, 'llegó la lista de la semana');
  h = catalog.home(true);
  appLang = 'en';
  assert.notEqual(catalog.home(true), h, 'otro idioma');
  h = catalog.home(true);
  catalog.clear();
  assert.equal(catalog.home(true).rows.length, 0, 'sin catálogo (otra cuenta): nada de la anterior');
  store.clear();
  week = null;
  appLang = 'es';
});

test('una carpeta grande se navega sin expandir cientos de miles de argumentos', () => {
  catalog.clear();
  const count = 180000;
  catalog.set('vod', [{ category_id: '1', category_name: 'Todas' }], Array.from({ length: count }, (_, i) => ({
    stream_id: String(i + 1), name: 'Título ' + i, category_id: '1', added: i,
  })));
  assert.equal(catalog.allIdx('vod').length, count);
  const recent = catalog.explore('vod', 'recent', '', '', '', 2);
  assert.equal(recent.total, count);
  assert.deepEqual(recent.items.map(x => x.id), [String(count), String(count - 1)]);
  const matching = catalog.explore('vod', 'recent', '', '', 'titulo 179999', 2);
  assert.deepEqual(matching.items.map(x => x.id), [String(count)]);
  assert.equal(matching.total, 1);
  catalog.explore('vod', 'rating', '', '', '', 2);
  assert.equal(catalog.exCache.size, 1, 'dos índices de 720 kB superan el presupuesto');
  assert.equal(catalog.exBytes, count * 4);
  catalog.trimDerived();
  assert.equal(catalog.exBytes, 0);
  assert.equal(catalog.exCache.size, 0);
  assert.deepEqual(catalog.explore('vod', 'recent', '', '', '', 2), recent);
  catalog.clear();
});

test('Explorar respeta cambiar el bloqueo aunque quede el mismo número de carpetas visibles', () => {
  fill(30, 0);
  store.set('blocked_cats', JSON.stringify(['vod:0']));
  const first = catalog.explore('vod', 'az', '', '', '', 30);
  assert.ok(first.items.length > 0 && first.items.every(x => x.cat !== '0'));
  store.set('blocked_cats', JSON.stringify(['vod:1']));
  const next = catalog.explore('vod', 'az', '', '', '', 30);
  assert.ok(next.items.some(x => x.cat === '0') && next.items.every(x => x.cat !== '1'));
  store.clear();
  catalog.clear();
});

test('Explorar ordena posiciones de los dos tipos y conserva dos órdenes recientes', () => {
  catalog.clear();
  const cats = [{ category_id: '1', category_name: 'Todas' }];
  catalog.set('vod', cats, [
    { stream_id: '1', name: 'Árbol', category_id: '1', added: 10, rating: 70 },
    { stream_id: '2', name: 'Zorro', category_id: '1', added: 12, rating: 5 },
  ]);
  catalog.set('series', cats, [
    { series_id: '1', name: 'Árbol', category_id: '1', last_modified: 10, rating: 9 },
    { series_id: '2', name: 'Búho', category_id: '1', last_modified: 15, rating: 7 },
  ]);
  const sorted = sort => catalog.explore('all', sort, '', '', '').items.map(x => x.kind + ':' + x.id);
  assert.deepEqual(sorted('az'), ['vod:1', 'series:1', 'series:2', 'vod:2']);
  assert.deepEqual(sorted('za'), ['vod:2', 'series:2', 'vod:1', 'series:1']);
  assert.deepEqual(sorted('recent'), ['series:2', 'vod:2', 'vod:1', 'series:1']);
  assert.equal(catalog.exCache.size, 2);
  assert.deepEqual(sorted('rating'), ['series:1', 'vod:1', 'series:2', 'vod:2']);
  assert.equal(catalog.exCache.size, 2);
  catalog.clear();
});

test('Explorar: plataforma + género filtra el género por título (carpetas, category_ids, genre y título repetido)', () => {
  catalog.clear();
  const cats = [
    { category_id: '1', category_name: 'Netflix' },
    { category_id: '2', category_name: 'Acción' },
    { category_id: '3', category_name: 'Otros' },
  ];
  catalog.set('vod', cats, [
    { stream_id: '1', name: 'Uno', category_id: '1', category_ids: [1, 2], added: 1 },
    { stream_id: '2', name: 'Dos', category_id: '1', genre: 'Drama, Action', added: 2 },
    { stream_id: '3', name: 'Tres (2020)', category_id: '1', added: 3 },
    { stream_id: '4', name: 'Tres', category_id: '2', added: 4 },
    { stream_id: '5', name: 'Cuatro', category_id: '1', genre: 'Comedia', added: 5 },
    { stream_id: '6', name: 'Anime Cinco', category_id: '1', added: 6 },
  ]);
  const ids = (g) => catalog.explore('vod', 'az', 'netflix', g, '').items.map(x => x.id).sort();
  assert.deepEqual(ids('accion'), ['1', '2', '3']);
  assert.deepEqual(ids('anime'), ['6']);
  catalog.clear();
});

test('3.2.7: rehacer Inicio (llega la lista de la semana) deja el mismo destacado y las mismas «para ti»: no otra tanda de carátulas', () => {
  // como el de top10.ts: mismo resultado con la misma semilla
  shuf = (list, salt) => {
    let x = salt >>> 0;
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      x = (x * 1664525 + 1013904223) >>> 0;
      const j = Math.floor((x / 4294967296) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  try {
    fill(3000, 1500);
    const sig = h => JSON.stringify([h.hero?.id, h.heroes.map(x => x.id), h.rows.filter(r => /para ti/.test(r.title)).map(r => r.items.map(x => x.id || x.key))]);
    const h1 = catalog.home(true);
    week = { week: 'w', movies: [], series: [], all: [] };
    const h2 = catalog.home(true);
    assert.notEqual(h2, h1, 'se rehízo');
    assert.equal(sig(h2), sig(h1));
    assert.equal(catalog.browse('vod').hero?.id, catalog.browse('vod').hero?.id);
  } finally {
    shuf = a => a;
    week = null;
    catalog.clear();
  }
});

test('3.2.7: con el índice de la semana de películas y series armándose a la vez, Inicio se rehace una sola vez', async () => {
  let ready = 0;
  onCatalogReady(() => ready++);
  try {
    week = { week: 'w', movies: [{ t: 'P1' }], series: [{ t: 'S1' }], all: [{ t: 'P1' }, { t: 'S1', k: 's' }] };
    fill(3000, 1500);
    for (let i = 0; i < 200 && (!catalog.tIdx.vod || !catalog.tIdx.series); i++) await new Promise(r => setTimeout(r, 10));
    assert.ok(catalog.tIdx.vod && catalog.tIdx.series, 'los dos índices armados');
    await new Promise(r => setTimeout(r, 30));
    assert.equal(ready, 1);
  } finally {
    onCatalogReady(() => {});
    week = null;
    catalog.clear();
  }
});

test('3.2.9: elegir otro perfil con el mismo filtro (principal → principal) no rehace filas, índices ni Explorar', () => {
  fill(3000, 1500);
  const h1 = catalog.home(true);
  const ex = catalog.explore('all', 'recent', '', '', '');
  catalog.setKids(false);
  assert.equal(catalog.home(true), h1, 'mismas filas');
  assert.equal(catalog.exCache.size > 0, true, 'Explorar sigue en memoria');
  assert.deepEqual(catalog.explore('all', 'recent', '', '', '').total, ex.total);
  catalog.clear();
});

test('3.3.0: Inicio con un catálogo grande: tiempo de «filas home» y carátulas que se piden al entrar (2 filas montadas)', () => {
  fill(40000, 15000);
  const t0 = Date.now();
  const home = catalog.home(true);
  const ms = Date.now() - t0;
  // FlatList de cada fila: initialNumToRender 6; antes se montaban 4 filas al entrar, ahora 2 (y de a una después)
  const first = rows => rows.reduce((n, r) => n + Math.min(6, r.items.length), 0);
  const now = first(home.rows.slice(0, 2));
  const before = first(home.rows.slice(0, 4));
  console.log('  filas home (40000 películas, 15000 series): ' + ms + ' ms, ' + home.rows.length + ' filas; carátulas al entrar ' + now + ' (antes ' + before + ')');
  assert.ok(home.rows.length >= 4);
  assert.ok(now < before);
  assert.ok(ms < 5000, 'filas home ' + ms + ' ms');
});
