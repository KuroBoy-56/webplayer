// Whale OS web: id del televisor con el script oficial de Whale TV, salida y teclas VK_*
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

function load(file) {
  const code = esbuild.buildSync({ entryPoints: [path.join(__dirname, file)], bundle: true, format: 'cjs', platform: 'node', write: false }).outputFiles[0].text;
  const m = { exports: {} };
  new Function('module', 'exports', 'require', code)(m, m.exports, require);
  return m.exports;
}
// el script de Whale TV contesta con estos datos (null = no carga)
function sdk(info) {
  globalThis.document = {
    createElement: () => ({}),
    head: { appendChild: s => setImmediate(() => {
      if (!info) return s.onerror();
      globalThis.onDeviceInfoReady = cb => cb(info);
      s.onload();
    }) },
  };
}

test('id del televisor: la misma MAC en cada apertura, y nunca una armada con un id inventado', async () => {
  const mac = async id => {
    const p = load('../src/lib/platform.ts');
    sdk(id === null ? null : { Product: { deviceID: id, platform: 'V8NT671', firmwareVersion: '107.0' }, Channel: { brand: 'KONKA' } });
    await p.initTv();
    return [p.tvMac(), p.tvModel(), p.tvOs()];
  };
  const a = await mac('AB12CD34EF56');
  assert.match(a[0], /^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/);
  assert.deepEqual(await mac('AB12CD34EF56'), a);
  assert.deepEqual(a.slice(1), ['Whale OS web · KONKA V8NT671', 'Whale OS web · 107.0']);
  assert.notEqual((await mac('AB12CD34EF57'))[0], a[0]);
  for (const bad of ['unknown', 'undefined', 'zeasn_4f1c-22', '', '000000000000', null]) assert.equal((await mac(bad))[0], '', String(bad));
});

test('«Salir»: SmartTvA_API.exit() si el televisor la tiene; si no, window.close()', () => {
  const { exitApp } = load('../web/back.ts');
  let api = 0;
  let closed = 0;
  globalThis.window = { close: () => closed++ };
  exitApp();
  assert.deepEqual([api, closed], [0, 1]);
  globalThis.SmartTvA_API = { exit: () => api++ };
  exitApp();
  delete globalThis.SmartTvA_API;
  assert.deepEqual([api, closed], [1, 1]);
});

test('los televisores Whale de cualquier versión se reconocen como televisor', () => {
  const { onSmartTv } = load('../src/lib/platform.ts');
  for (const ua of [
    'Mozilla/5.0 (Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/77.0.3865.120 Safari/537.36 OPR/46.0.2207.0 Model/ X(Y;Z;SW_1;P) SignOn/2.0 WhaleTV/2.0 en',
    'Mozilla/5.0 (Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/49.0.2623.112 Safari/537.36 OPR/36.0.2128.0 OMI/4.8 CE-HTML/1.0 NETTV/4.6.0.2 SignOn/2.0 SmartTvA/5.0.0 WH1.0 en',
    'Mozilla/5.0 (Linux; Android 13; TV) AppleWebKit/537.36 Chrome/110 Safari/537.36 WhaleOSA/10',
  ]) {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua }, configurable: true });
    assert.equal(onSmartTv(), true, ua);
  }
});

// requisito ZN-FUN-1901 de Whale TV: ninguna otra marca de televisor en los textos de la app
test('los textos no nombran otras marcas de televisor ni Media Station X', () => {
  const root = path.join(__dirname, '../src');
  const bad = /\b(Samsung|Tizen|LG|webOS|Hisense|VIDAA|Sony|Roku|Fire TV|Panasonic|Media Station X|MSX)\b/;
  for (const dir of ['screens', 'components', 'i18n']) for (const f of fs.readdirSync(path.join(root, dir))) {
    // sin comentarios: solo cuenta lo que se ve
    const js = esbuild.transformSync(fs.readFileSync(path.join(root, dir, f), 'utf8'), { loader: f.endsWith('x') ? 'tsx' : 'ts', minify: true, charset: 'utf8' }).code;
    assert.equal((js.match(bad) || [''])[0], '', dir + '/' + f);
  }
});
