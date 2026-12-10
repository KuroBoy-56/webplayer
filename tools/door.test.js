// Puerta del panel (panel() en src/api/panel.ts): orden, tiempo corto, recordarla en el equipo y pedidos a la vez. `npm test`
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
            contents: a.path === 'http' ? 'export const UA = "test"; export const http = (...x) => globalThis.__http(...x); export const json = r => { try { return JSON.parse(r.body); } catch { return null; } }; export const formBody = f => new URLSearchParams(f).toString(); export const pagePanelApi = () => globalThis.__page || "";' : STUBS[a.path],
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

const PUB = 'mpxplayer.work';
const ok = { code: 200, body: '{"ok":true}', ok: true };
const dead = { code: 0, body: '', ok: false };
const html = { code: 200, body: '<html>firewall</html>', ok: true };
// el panel contesta solo por las puertas que dejan pasar
function net(pass) {
  const calls = [];
  globalThis.__http = async (url, o) => {
    calls.push({ door: url.includes(PUB) ? 'pub' : 'dom', scheme: url.slice(0, url.indexOf(':')), timeout: o.timeout, noDns: o.noDns });
    return pass(url);
  };
  return calls;
}

let p;
before(async () => {
  p = await load();
});

test('sin puerta recordada: dominio primero con 8 s; si da HTML, la puerta de Cloudflare y se guarda en el equipo', async () => {
  const calls = net(u => (u.includes(PUB) ? ok : html));
  assert.ok((await p.panel('x.php')).ok);
  assert.deepStrictEqual(calls.map(c => [c.door, c.scheme, c.timeout]), [['dom', 'https', 8000], ['pub', 'https', 15000]]);
  assert.ok(calls.every(c => c.noDns));
  const saved = JSON.parse(p.read('panel_door'));
  assert.strictEqual(saved.d, 'pub');
  assert.strictEqual(saved.m, 'https');
  assert.ok(p.panelApiBase().includes(PUB));
  // siguiente pedido: directo por la recordada
  const again = net(() => ok);
  await p.panel('y.php');
  assert.deepStrictEqual(again.map(c => c.door), ['pub']);
});

test('pedidos a la vez: uno busca la puerta y los demás usan la que encontró', async () => {
  // puerta recordada hace 7 h; el módulo guarda la puerta en memoria: se recarga para leer la del equipo
  const q = await load();
  globalThis.__store.set('latmpx:panel_door', JSON.stringify({ d: 'pub', m: 'https', at: Date.now() - 7 * 3600000 }));
  await q.loadStorage();
  const calls = net(u => new Promise(r => setTimeout(() => r(u.includes(PUB) ? ok : dead), 5)));
  const rs = await Promise.all([q.panel('a.php'), q.panel('b.php'), q.panel('c.php')]);
  assert.ok(rs.every(r => r.ok));
  // a las 6 h se prueba el dominio primero (una sola vez) y después todos van por la puerta pública
  assert.deepStrictEqual(calls.map(c => c.door), ['dom', 'pub', 'pub', 'pub']);
  assert.ok(Date.now() - JSON.parse(q.read('panel_door')).at < 1000);
});

test('con un DNS elegido el panel va primero por la puerta de Cloudflare', async () => {
  const q = await load();
  globalThis.__store.clear();
  await q.loadStorage();
  q.setDnsChoice('google');
  const calls = net(() => ok);
  await q.panel('x.php');
  assert.deepStrictEqual(calls.map(c => [c.door, c.timeout]), [['pub', 8000]]);
});

test('VIDAA dentro de la carpeta vidaa/ del panel: nunca la puerta pública (la página ya viene del panel)', async () => {
  globalThis.__page = 'http://panel.example/api/';
  const q = await load();
  globalThis.__store.clear();
  await q.loadStorage();
  q.setDnsChoice('google');
  const calls = net(u => (u.startsWith('http://panel.example/') ? ok : dead));
  assert.ok((await q.panel('x.php')).ok);
  assert.deepStrictEqual(calls.map(c => [c.door, c.timeout]), [['dom', 8000]]);
  delete globalThis.__page;
});
