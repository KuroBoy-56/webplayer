// Lectura por trozos de las listas del catálogo (src/lib/jsonarray.ts, 3.3.1): mismo resultado que JSON.parse, también con
// «},{» dentro de los textos y objetos anidados. `node --test tools/test-jsonarray.cjs`
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const file = require.resolve('../src/lib/jsonarray.ts');
const m = { exports: {} };
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(m, m.exports, require);
const { parseJsonArray } = m.exports;

function list(n) {
  return Array.from({ length: n }, (_, i) => ({
    stream_id: i,
    name: i % 7 ? 'Película ' + i : 'Raro },{ "x": [1] } , { ' + i,
    category_ids: [i % 5, 3],
    backdrop_path: i % 3 ? [] : ['/a.jpg', '/b.jpg'],
    extra: i % 11 ? null : [{ a: 1 }, { b: '},{' }, { c: { d: [{ e: 2 }] } }],
    plot: 'ñ á \\" escape \n línea',
  }));
}

test('da lo mismo que JSON.parse, con cortes falsos dentro de textos y objetos anidados', async () => {
  const data = list(3000);
  for (const text of [JSON.stringify(data), JSON.stringify(data, null, 2), '  \n' + JSON.stringify(data) + '\n ']) {
    assert.deepEqual(await parseJsonArray(text, undefined, 1024), data);
  }
});

test('casos chicos, no listas y JSON roto', async () => {
  assert.deepEqual(await parseJsonArray('[]', undefined, 4), []);
  assert.deepEqual(await parseJsonArray('[{"a":1}]', undefined, 4), [{ a: 1 }]);
  assert.deepEqual(await parseJsonArray('[1,2,3,4,5,6,7,8,9,10]', undefined, 4), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(await parseJsonArray('{"user_info":{"auth":0}}', undefined, 4), { user_info: { auth: 0 } });
  assert.equal(await parseJsonArray('', undefined, 4), null);
  assert.equal(await parseJsonArray('<html>XUI.ONE</html>', undefined, 4), null);
  const cut = JSON.stringify(list(500)).slice(0, -40);
  assert.equal(await parseJsonArray(cut, undefined, 1024), null, 'cortada (tiempo agotado): null como JSON.parse');
});

test('cede el turno y se cancela a mitad', async () => {
  const text = JSON.stringify(list(80000));
  let ticks = 0;
  const iv = setInterval(() => ticks++, 1);
  const ctrl = new AbortController();
  const p = parseJsonArray(text, ctrl.signal, 2048);
  setTimeout(() => ctrl.abort(), 1);
  const r = await p;
  clearInterval(iv);
  assert.ok(r === null, 'cancelada: null'); // sin assert.equal: la diferencia de 80000 objetos no cabe en memoria
  assert.ok(ticks > 0, 'otras tareas corrieron mientras leía');
  const pre = new AbortController();
  pre.abort();
  assert.ok((await parseJsonArray(text, pre.signal, 2048)) === null);
});
