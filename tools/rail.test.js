// Filas de Inicio, Películas y Series (src/components/Rail.tsx) y trabajo con el control quieto (web/quiet.ts)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const code = esbuild.buildSync({
  stdin: { contents: "export { windowAt, revealAt } from './src/components/Rail'; export { nextJob } from './web/quiet';", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'cjs', platform: 'node', write: false, jsx: 'automatic', logLevel: 'error',
}).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', 'exports', 'require', code)(mod, mod.exports, require);
const { windowAt, revealAt, nextJob } = mod.exports;

// 25 carátulas de 226 px desde el margen de 80, en una pantalla de 1920
const offs = Array.from({ length: 26 }, (_, i) => 80 + i * 226);
const shift = (x, i) => revealAt(x, 1920, offs[i], offs[i + 1]);

test('la tarjeta enfocada siempre queda entera a la vista, con parte de la siguiente', () => {
  let x = 0;
  for (const i of [...Array(25).keys(), ...[...Array(25).keys()].reverse()]) {
    x = shift(x, i);
    assert.ok(offs[i] >= x && offs[i + 1] <= x + 1920, 'tarjeta ' + i);
    if (i < 24) assert.ok(offs[i + 1] + 100 <= x + 1920 || i === 0, 'se ve la siguiente a la ' + i);
  }
  assert.equal(x, 0);
});

test('la fila avanza de a una tarjeta, nunca media pantalla', () => {
  let x = 0;
  for (let i = 0; i < 25; i++) {
    const to = shift(x, i);
    assert.ok(to - x <= 226, 'paso ' + (to - x) + ' en la ' + i);
    x = to;
  }
});

test('solo existen las tarjetas que se ven y las de al lado', () => {
  assert.deepEqual(windowAt(offs, 0, 1920, 0), [0, 9]);
  const [from, to] = windowAt(offs, 2260, 1920, 0.6);
  assert.ok(from >= 4 && from <= 6 && to >= 23, from + '-' + to);
  assert.deepEqual(windowAt([80, 306], 0, 1920, 0.6), [0, 1]);
});

test('con teclas seguidas no se arma nada; con la flecha sostenida las filas siguen apareciendo', () => {
  const last = { row: 0, huge: 0, hero: 0 };
  const row = [{ at: 1000, kind: 'row' }];
  assert.equal(nextJob(row, 1100, 1050, last), -1);
  assert.equal(nextJob(row, 1171, 1050, last), 0);
  assert.equal(nextJob(row, 1301, 1290, last), 0);
});

test('el fondo de la portada y las carátulas enormes esperan al control quieto y no frenan a las filas', () => {
  const last = { row: 0, huge: 9900, hero: 0 };
  const list = [{ at: 1000, kind: 'hero' }, { at: 1000, kind: 'huge' }, { at: 9950, kind: 'row' }];
  assert.equal(nextJob(list, 10000, 9870, last), 2);
  assert.equal(nextJob(list, 10000, 9500, last), 2); // la enorme anterior entró hace 100 ms
  assert.equal(nextJob(list, 10200, 9500, last), 0);
});
