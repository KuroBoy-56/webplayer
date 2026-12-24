// Panel (panel() en src/api/panel.ts): solo su dominio, https/http, tiempo corto, esquema recordado en el equipo,
// pedidos a la vez y el POST por http que llega sin cuerpo («Missing parameters»). `npm test`
const { test, before } = require('node:test');
const assert = require('node:assert');
const esbuild = require('esbuild');
const path = require('path');

const root = path.join(__dirname, '..');
const STUBS = {
  '@react-native-async-storage/async-storage': 'const m = globalThis.__store = new Map(); export default { getAllKeys: async () => [...m.keys()], multiGet: async k => k.map(x => [x, m.get(x) ?? null]), setItem: async (k, v) => void m.set(k, v), removeItem: async k => void m.delete(k) };',
  '@amazon-devices/react-native-kepler': 'export const I18nManager = {};',
  'react-native': 'export const Platform = { OS: "web" }; export const Dimensions = { get: () => ({ width: 1920, height: 1080 }), addEventListener() { return { remove() {} }; } }; export const PixelRatio = { get: () => 1 }; export const StyleSheet = { create: s => s }; export const AppState = { currentState: "active", addEventListener() { return { remove() {} }; } };',
  react: 'export const useSyncExternalStore = () => 0; export default {};',
};
async function load() {
  const code = (await esbuild.build({
    stdin: { contents: "export * from './src/api/panel'; export { loadStorage, write, read } from './src/lib/storage'; export { setDnsChoice } from './src/lib/securedns';", resolveDir: root, loader: 'ts' },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'stubs',
        setup(b) {
          b.onResolve({ filter: /.*/ }, a => (STUBS[a.path] !== undefined ? { path: a.path, namespace: 'stub' } : /lib\/http$/.test(a.path) ? { path: 'http', namespace: 'stub' } : undefined));
          b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({
            contents: a.path === 'http' ? 'export const UA = "test"; export const http = (...x) => globalThis.__http(...x); export const json = r => { try { return JSON.parse(r.body); } catch { return null; } }; export const formBody = f => new URLSearchParams(f).toString(); export const pagePanelApi = () => globalThis.__page || ""; export const netError = () => "";' : STUBS[a.path],
            loader: 'ts',
          }));
        },
      },
    ],
  })).outputFiles[0].text;
  const m = { exports: {} };
  new Function('module', 'exports', 'require', code)(m, m.exports, require);
  return m.exports;
}

const ok = { code: 200, body: '{"ok":true}', ok: true };
const dead = { code: 0, body: '', ok: false };
const html = { code: 200, body: '<html>firewall</html>', ok: true };
const missing = { code: 400, body: '{"error":"Missing parameters"}', ok: false };
let host = '';
// el panel contesta según el esquema; se anota a qué servidor fue cada pedido
function net(pass) {
  const calls = [];
  globalThis.__http = async (url, o) => {
    calls.push({ host: new URL(url).host, scheme: url.slice(0, url.indexOf(':')), timeout: o.timeout, noDns: o.noDns, method: o.method });
    return pass(url);
  };
  return calls;
}
async function fresh(stored) {
  const q = await load();
  globalThis.__store.clear();
  if (stored) globalThis.__store.set('latmpx:panel_door', JSON.stringify(stored));
  await q.loadStorage();
  return q;
}

let p;
before(async () => {
  p = await load();
  host = new URL(p.panelApiBase()).host;
  assert.ok(host);
});

test('solo el dominio del panel: https con 8 s; si da HTML, http y se guarda el esquema en el equipo', async () => {
  const calls = net(u => (u.startsWith('http:') ? ok : html));
  assert.ok((await p.panel('x.php')).ok);
  assert.deepStrictEqual(calls.map(c => [c.host, c.scheme, c.timeout]), [[host, 'https', 8000], [host, 'http', 15000]]);
  assert.ok(calls.every(c => c.noDns));
  const saved = JSON.parse(p.read('panel_door'));
  assert.deepStrictEqual([saved.d, saved.m], ['', 'http']);
  assert.strictEqual(new URL(p.panelApiBase()).host, host);
  assert.strictEqual(p.panelScheme(), 'http');
  // siguiente pedido: directo por el esquema recordado
  const again = net(() => ok);
  await p.panel('y.php');
  assert.deepStrictEqual(again.map(c => c.scheme), ['http']);
});

test('pedidos a la vez: uno busca el esquema y los demás usan el que encontró', async () => {
  // esquema recordado hace 7 h: se prueba https primero (una sola vez) y después todos van por http
  const q = await fresh({ d: '', m: 'http', at: Date.now() - 7 * 3600000 });
  const calls = net(u => new Promise(r => setTimeout(() => r(u.startsWith('http:') ? ok : dead), 5)));
  const rs = await Promise.all([q.panel('a.php'), q.panel('b.php'), q.panel('c.php')]);
  assert.ok(rs.every(r => r.ok));
  assert.deepStrictEqual(calls.map(c => c.scheme), ['https', 'http', 'http', 'http']);
  assert.ok(calls.every(c => c.host === host));
  assert.ok(Date.now() - JSON.parse(q.read('panel_door')).at < 1000);
});

test('una puerta guardada que no es el dominio (la pública de antes) se ignora', async () => {
  const q = await fresh({ d: 'pub', m: 'https', at: Date.now() });
  assert.strictEqual(q.panelScheme(), '');
  const calls = net(() => ok);
  await q.panel('x.php');
  assert.deepStrictEqual(calls.map(c => [c.host, c.scheme, c.timeout]), [[host, 'https', 8000]]);
  assert.strictEqual(JSON.parse(q.read('panel_door')).d, '');
});

test('con un DNS elegido el panel sigue yendo solo por su dominio', async () => {
  const q = await fresh();
  q.setDnsChoice('google');
  const calls = net(() => ok);
  await q.panel('x.php');
  assert.deepStrictEqual(calls.map(c => [c.host, c.scheme, c.timeout]), [[host, 'https', 8000]]);
});

test('POST por http que llega sin cuerpo («Missing parameters»): no es el panel, sigue con https y no se recuerda http', async () => {
  const q = await fresh({ d: '', m: 'http', at: Date.now() });
  const calls = net(u => (u.startsWith('http:') ? missing : ok));
  const r = await q.panel('login.php', 'POST', '{"a":1}', 'application/json');
  assert.ok(r.ok);
  assert.deepStrictEqual(calls.map(c => c.scheme), ['http', 'https']);
  assert.strictEqual(JSON.parse(q.read('panel_door')).m, 'https');
});

test('«Missing parameters» por http con https caído: no se da como respuesta del panel ni se guarda', async () => {
  const q = await fresh();
  net(u => (u.startsWith('http:') ? missing : dead));
  const r = await q.panel('login.php', 'POST', '{"a":1}', 'application/json');
  assert.strictEqual(r.code, 0);
  assert.strictEqual(q.read('panel_door', ''), '');
});

test('MPX Station: el panel solo por /api/ del mismo dominio que la página (http), una vez aunque falle', async () => {
  globalThis.__page = 'http://panel.example/api/';
  try {
    const q = await fresh();
    q.setDnsChoice('google');
    const calls = net(u => (u.startsWith('http://panel.example/api/') ? ok : dead));
    assert.ok((await q.panel('x.php')).ok);
    assert.deepStrictEqual(calls.map(c => [c.host, c.scheme, c.timeout]), [['panel.example', 'http', 8000]]);
    assert.strictEqual(JSON.parse(q.read('panel_door')).m, 'http');
    const q2 = await fresh();
    const down = net(() => dead);
    assert.strictEqual((await q2.panel('x.php')).code, 0);
    assert.strictEqual(down.length, 1);
  } finally {
    delete globalThis.__page;
  }
});

test('línea que el panel no reconoce (sin token): se avisa una vez con el motivo, y nada si solo falló la red', async () => {
  const q = await fresh();
  const ses = { dns: 'http://iptv.test', base: 'http://iptv.test', user: 'u', pass: 'p' };
  q.bindSession(() => ses);
  const seen = [];
  q.onCloudDenied(d => seen.push(d));
  net(() => dead);
  assert.strictEqual((await q.cloud('progress.php', 'POST', { action: 'save' })).code, 0);
  assert.deepStrictEqual(seen, []);
  net(() => ({ code: 401, body: '{"success":false,"error":"No autorizado"}', ok: false }));
  await q.cloud('progress.php', 'POST', { action: 'save' });
  await q.cloud('progress.php', 'POST', { action: 'fav_add' });
  assert.deepStrictEqual(seen, ['http=401 No autorizado']);
});
