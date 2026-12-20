// «Cerrar parámetro» (src/lib/msx.ts): vuelve a la dirección de MSX con su panel Start Parameter
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');
const code = esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/lib/msx.ts')], bundle: true, format: 'cjs', platform: 'node', write: false }).outputFiles[0].text;
const m = { exports: {} };
new Function('module', 'exports', 'require', code)(m, m.exports, require);
const { msxSettingsUrl, fromMsx, openedByMsx } = m.exports;
const menuOf = u => JSON.parse(Buffer.from(u.split('start=menu:json:')[1], 'base64').toString());

test('vuelve a la misma dirección de MSX (con sus datos) y abre Start Parameter', () => {
  const u = msxSettingsUrl('http://msx.benzac.de/?platform=tizen&start=menu:json:abc');
  assert.ok(u.startsWith('http://msx.benzac.de/?platform=tizen&start=menu:json:'));
  assert.equal(menuOf(u).action, 'settings:start');
  assert.ok(msxSettingsUrl('').startsWith('http://msx.benzac.de/?start=menu:json:'));
  assert.ok(msxSettingsUrl('https://otro.example/').startsWith('http://msx.benzac.de/?start='));
});

test('solo abierta desde MSX', () => {
  globalThis.location = { search: '?msx=1' };
  assert.equal(fromMsx(), true);
  globalThis.location = { search: '' };
  assert.equal(fromMsx(), false);
});

test('la app solo arranca abierta por Media Station X', () => {
  assert.equal(openedByMsx('?msx=1', 'http://msx.benzac.de/', 'Chrome', 'tv.example'), true);
  assert.equal(openedByMsx('?msx=1', '', 'Mozilla/5.0 (VIDAA 7) Hisense', 'tv.example'), true);
  assert.equal(openedByMsx('?msx=1', '', 'Mozilla/5.0 (Windows NT 10.0) Chrome', 'x.workers.dev'), false);
  assert.equal(openedByMsx('', 'http://msx.benzac.de/', 'Chrome', 'tv.example'), false);
  assert.equal(openedByMsx('?msx=1', 'https://google.com/', 'Hisense', 'tv.example'), false);
  assert.equal(openedByMsx('', '', 'Chrome', 'localhost'), true);
});
