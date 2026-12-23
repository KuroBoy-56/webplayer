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
  assert.equal(menuOf(msxSettingsUrl('http://msx.benzac.de/?platform=webos', 'exit')).action, 'exit');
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
  // MSX de iPhone (WKWebView sin dirección de origen ni nombre de televisor)
  assert.equal(openedByMsx('?msx=1&k=1.a', '', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', 'tv.example'), true);
  assert.equal(openedByMsx('', 'http://msx.benzac.de/', 'Chrome', 'tv.example'), false);
  assert.equal(openedByMsx('', '', 'Chrome', 'localhost'), true);
});

test('marca del equipo para el panel (msx_<marca>) y el modelo de los reportes', () => {
  const p = esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/lib/platform.ts')], bundle: true, format: 'cjs', platform: 'node', write: false }).outputFiles[0].text;
  const pm = { exports: {} };
  new Function('module', 'exports', 'require', p)(pm, pm.exports, require);
  const ua = u => Object.defineProperty(globalThis, 'navigator', { value: { userAgent: u }, configurable: true });
  const cases = [
    ['Mozilla/5.0 (Linux; VIDAA 7) Hisense', 'hisense'],
    ['Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) SamsungBrowser/4.0', 'samsung'],
    ['Mozilla/5.0 (Web0S; Linux/SmartTV) Chrome/79', 'lg'],
    ['Mozilla/5.0 (Linux; Android 9; AFTKA) Chrome/120', 'fire'],
    ['Mozilla/5.0 (Linux; Android 11; BRAVIA 4K) Chrome/110', 'sony'],
    ['Mozilla/5.0 (Linux; Android 12; Chromecast) Chrome/115', 'android'],
    ['Mozilla/5.0 (Windows NT 10.0) Chrome/120', ''],
  ];
  for (const [u, b] of cases) {
    ua(u);
    assert.equal(pm.exports.tvBrand(), b, u);
  }
  ua('Mozilla/5.0 (Web0S; Linux/SmartTV)');
  assert.equal(pm.exports.tvModel(), 'MSX LG');
  ua('Mozilla/5.0 (Windows NT 10.0) Chrome/120');
  assert.equal(pm.exports.tvModel(), 'Media Station X');
  // id del equipo que manda el complemento de MSX (?did=)
  const d = pm.exports.msxDeviceId;
  assert.equal(d('?msx=1&k=1.a&did=webos_ABC123DEF'), 'webos_ABC123DEF');
  assert.equal(d('?msx=1&did=tizen_' + encodeURIComponent('A1:B2:C3:D4:E5:F6')), 'tizen_A1:B2:C3:D4:E5:F6');
  assert.equal(d('?msx=1&k=1.a'), '', 'sin id');
  assert.equal(d('?did=%3Cscript%3E'), '', 'caracteres raros: nada');
  assert.equal(d('?did=abc'), '', 'muy corto: nada');
});

test('onSmartTv: televisores sí, celulares y computadoras no', () => {
  const p = esbuild.buildSync({ entryPoints: [path.join(__dirname, '../src/lib/platform.ts')], bundle: true, format: 'cjs', platform: 'node', write: false }).outputFiles[0].text;
  const pm = { exports: {} };
  new Function('module', 'exports', 'require', p)(pm, pm.exports, require);
  const onSmartTv = pm.exports.onSmartTv;
  const tv = ua => { Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua }, configurable: true }); return onSmartTv(); };
  assert.equal(tv('Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/79.0 Safari/537.36 WebAppManager'), true);
  assert.equal(tv('Mozilla/5.0 (SMART-TV; LINUX; Tizen 5.5) AppleWebKit/537.36 SamsungBrowser/3.0 TV Safari/537.36'), true);
  assert.equal(tv('Mozilla/5.0 (Linux; TitanOS/2.0; Philips) AppleWebKit/537.36 Chrome/108 Safari/537.36'), true);
  assert.equal(tv('Mozilla/5.0 (Linux; Android 9; AFTKA Build/PS7633) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'), true);
  assert.equal(tv('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'), false);
  assert.equal(tv('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36'), false);
  assert.equal(tv('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36'), false);
});

test('«Salir»: en un Hisense cierra la ventana; en LG y Samsung vuelve a MSX con la acción exit', () => {
  const p = esbuild.buildSync({ entryPoints: [path.join(__dirname, '../web/back.ts')], bundle: true, format: 'cjs', platform: 'node', write: false }).outputFiles[0].text;
  const bm = { exports: {} };
  new Function('module', 'exports', 'require', p)(bm, bm.exports, require);
  const exitWith = userAgent => {
    let closed = 0;
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent }, configurable: true });
    globalThis.location = { search: '?msx=1', href: '' };
    globalThis.window = { close: () => closed++ };
    bm.exports.exitApp();
    return { closed, href: globalThis.location.href };
  };
  assert.deepEqual(exitWith('Mozilla/5.0 (Linux; VIDAA 7) Hisense'), { closed: 1, href: '' });
  for (const u of ['Mozilla/5.0 (Web0S; Linux/SmartTV) Chrome/79', 'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) SamsungBrowser/4.0']) {
    const r = exitWith(u);
    assert.equal(r.closed, 0);
    assert.equal(menuOf(r.href).action, 'exit');
  }
});
