// Filtro de canales de TV en vivo (src/data/catalog.ts liveCats / liveChannels) y del buscador de canales de Deportes
// (src/data/sportsPanel.ts searchChannels): adultos y categorías bloqueadas fuera sin el PIN (también en Favoritos y en
// el conteo de «Todos los canales»), perfil infantil solo con categorías de niños, buscar sin acentos y con todas las
// palabras. `npm test`
const { test, after, beforeEach } = require('node:test');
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
  remove: k => { delete mem[k]; },
  readJson: k => (k in mem ? JSON.parse(mem[k]) : null),
  writeJson: (k, v) => { mem[k] = JSON.stringify(v); },
  pref: (k, d) => storage.read('pref_' + k, d),
  setPref: (k, v) => storage.write('pref_' + k, v),
};
Module._load = function (request, parent, isMain) {
  if (request === '../lib/storage' || request === './storage') return storage;
  if (request === '../api/xtream') return { imgPath: s => s };
  if (request === '../api/panel') return { cloud: async () => ({}), lineKey: () => 'k' };
  if (request === '../lib/http') return { json: () => null };
  if (request === '../lib/tenant') return { tenantCode: () => '' };
  if (/\.png$/.test(request)) return 1;
  if (request === './top10') return { weekTop: () => null, weekShuffle: a => a };
  if (request === '../lib/i18n' || request === './i18n') return { t: s => s, lang: () => 'es' };
  if (request === 'react-native') return { Platform: { OS: 'kepler' }, AppState: { addEventListener: () => ({ remove() {} }), currentState: 'active' } };
  return originalLoad.call(this, request, parent, isMain);
};
after(() => {
  Module._load = originalLoad;
  if (previousTs) require.extensions['.ts'] = previousTs; else delete require.extensions['.ts'];
});
const { catalog } = require('../src/data/catalog.ts');
const { searchChannels } = require('../src/data/sportsPanel.ts');

const cats = [
  { category_id: '1', category_name: 'Deportes' },
  { category_id: '2', category_name: 'Adultos XXX' },
  { category_id: '3', category_name: 'Noticias' },
  { category_id: '4', category_name: 'Infantiles' },
  { category_id: '5', category_name: 'Vacía' },
];
const items = [
  { stream_id: 10, name: 'ESPN', category_id: '1' },
  { stream_id: 11, name: 'ESPN 2 HD', category_id: '1' },
  { stream_id: 12, name: 'Fútbol Telemundo', category_id: '1' },
  { stream_id: 20, name: 'Venus', category_id: '2' },
  { stream_id: 21, name: 'ESPN Hot', category_id: '2' },
  { stream_id: 30, name: 'CNN en Español', category_id: '3' },
  { stream_id: 31, name: 'ESPN Noticias', category_id: '3' },
  { stream_id: 40, name: 'Discovery Kids', category_id: '4' },
];
const ids = list => list.map(c => c.id);
const live = () => catalog.liveCats().map(c => [c.id, c.count, c.locked]);

beforeEach(() => {
  for (const k of Object.keys(mem)) delete mem[k];
  catalog.unlocked = false;
  catalog.setKids(false);
  catalog.set('live', cats, items);
});

test('bloqueado: adultos y bloqueadas con candado, sin canales y fuera de Todos (también del conteo)', () => {
  storage.writeJson('blocked_cats', ['live:3']);
  assert.deepStrictEqual(live(), [['fav', 0, false], ['all', 4, false], ['1', 3, false], ['2', 2, true], ['3', 2, true], ['4', 1, false]]);
  assert.deepStrictEqual(ids(catalog.liveChannels('all')), ['10', '11', '12', '40']);
  assert.deepStrictEqual(catalog.liveChannels('2'), []);
  assert.deepStrictEqual(catalog.liveChannels('3'), []);
  assert.deepStrictEqual(ids(catalog.liveChannels('1')), ['10', '11', '12']);
});

test('un favorito de una categoría para adultos o bloqueada no sale sin el PIN', () => {
  storage.writeJson('blocked_cats', ['live:3']);
  assert.deepStrictEqual(ids(catalog.liveChannels('fav', ['20', '30', '10', '99'])), ['10']);
  catalog.unlocked = true;
  assert.deepStrictEqual(ids(catalog.liveChannels('fav', ['20', '30', '10', '99'])), ['20', '30', '10']);
});

test('con el PIN (sesión desbloqueada) se ve todo', () => {
  catalog.unlocked = true;
  assert.deepStrictEqual(live().map(c => c[2]), [false, false, false, false, false, false]);
  assert.strictEqual(catalog.liveChannels('all').length, 8);
  assert.deepStrictEqual(ids(catalog.liveChannels('2')), ['20', '21']);
});

test('«Mostrar adultos» (hide_adult = 0) quita el candado de los adultos, no el de las bloqueadas', () => {
  storage.setPref('hide_adult', '0');
  storage.writeJson('blocked_cats', ['live:3']);
  assert.deepStrictEqual(live().find(c => c[0] === '2'), ['2', 2, false]);
  assert.deepStrictEqual(live().find(c => c[0] === '3'), ['3', 2, true]);
  assert.deepStrictEqual(ids(catalog.liveChannels('2')), ['20', '21']);
});

test('perfil infantil: solo las categorías de niños; sin ninguna, TV en vivo no tiene canales', async () => {
  catalog.setKids(true);
  // Vega arma la vista infantil por trozos (kidsViewChunked): se espera a que termine
  await new Promise(r => setTimeout(r, 200));
  assert.deepStrictEqual(live(), [['fav', 0, false], ['all', 1, false], ['4', 1, false]]);
  assert.deepStrictEqual(ids(catalog.liveChannels('all')), ['40']);
  assert.deepStrictEqual(ids(catalog.liveChannels('fav', ['10', '40'])), ['40']);
  assert.deepStrictEqual(catalog.liveChannels('1'), []);
  assert.deepStrictEqual(searchChannels('espn'), []);
  catalog.set('live', cats.filter(c => c.category_id !== '4'), items.filter(i => i.category_id !== '4'));
  await new Promise(r => setTimeout(r, 200));
  assert.strictEqual(catalog.visibleCats('live').length, 0); // Main.tsx quita TV en vivo del menú
});

test('buscador de canales: solo los visibles, sin acentos y con todas las palabras', () => {
  storage.writeJson('blocked_cats', ['live:3']);
  assert.deepStrictEqual(ids(searchChannels('espn')), ['10', '11']);
  assert.deepStrictEqual(ids(searchChannels('ESPN 2 hd')), ['11']);
  assert.deepStrictEqual(ids(searchChannels('futbol')), ['12']);
  assert.deepStrictEqual(ids(searchChannels('Fútbol Telemundo')), ['12']);
  assert.deepStrictEqual(searchChannels('venus'), []);
  catalog.unlocked = true;
  assert.deepStrictEqual(ids(searchChannels('espn')), ['10', '11', '21', '31']);
  assert.deepStrictEqual(ids(searchChannels('espanol')), ['30']);
});
