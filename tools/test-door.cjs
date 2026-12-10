// Puerta del panel (panel() en src/api/panel.ts) y botón DNS (src/lib/securedns.ts): orden de puertas, tiempo corto,
// recordar la puerta en el equipo, pedidos a la vez y servidores DoH por IP. Sin Vega ni red. `npm run test:door`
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

const disk = new Map();
Module._load = function (request, parent, isMain) {
  if (request === '@react-native-async-storage/async-storage') return { __esModule: true, default: {
    getAllKeys: async () => [...disk.keys()], multiGet: async k => k.map(x => [x, disk.get(x) ?? null]),
    setItem: async (k, v) => void disk.set(k, v), removeItem: async k => void disk.delete(k),
  } };
  if (request === '../lib/aes') return { hasMasterKey: () => true, panelEncrypt: s => s, panelDecrypt: s => s };
  if (request === '../lib/crypto') return { decodePanelUrl: () => 'https://panel.test/api/', dnsDecode: s => s, mopeDecrypt: s => s, mopeEncrypt: s => s };
  if (request === './crypto') return { bytesToB64: b => Buffer.from(b).toString('base64'), utf8Encode: s => new Uint8Array(Buffer.from(s)) };
  if (request === '../lib/i18n' || request === './i18n') return { lang: () => 'es', t: k => k };
  if (request === '../lib/cacheclear') return { cacheSeen: () => 0, takeCacheOrder: () => false };
  if (request === '../lib/tenant') return { APP_ID: 'vega', parseConfig: () => null, reportTenantProblem() {}, scoped: k => k, TENANT_ERRORS: {}, TENANT_FATAL: [], tenantCode: () => '', tenantFields: () => ({}) };
  if (request === '../lib/util') return { normalizeBase: s => s, str: v => (v == null ? '' : String(v)) };
  if (request === '../lib/deviceid') return {};
  if (request === '../lib/http') return { http: (...x) => globalThis.__http(...x), json: r => { try { return JSON.parse(r.body); } catch { return null; } }, formBody: f => new URLSearchParams(f).toString() };
  return originalLoad.call(this, request, parent, isMain);
};
after(() => {
  Module._load = originalLoad;
  if (previousTs) require.extensions['.ts'] = previousTs; else delete require.extensions['.ts'];
});
// módulos nuevos (la puerta se guarda en memoria al leerla del equipo)
function fresh() {
  for (const k of Object.keys(require.cache)) if (k.includes('/src/')) delete require.cache[k];
  return { storage: require('../src/lib/storage.ts'), dns: require('../src/lib/securedns.ts'), panel: require('../src/api/panel.ts') };
}

const PUB = 'mpxplayer.work';
const ok = { code: 200, body: '{"ok":true}', ok: true };
const dead = { code: 0, body: '', ok: false };
const html = { code: 200, body: '<html>firewall</html>', ok: true };
function net(pass) {
  const calls = [];
  globalThis.__http = async (url, o) => {
    calls.push({ door: url.includes(PUB) ? 'pub' : 'dom', timeout: o.timeout, noDns: o.noDns });
    return pass(url);
  };
  return calls;
}

test('sin puerta recordada: dominio con 8 s; si da HTML, Cloudflare; se guarda y el próximo arranque va directo', async () => {
  disk.clear();
  let m = fresh();
  await m.storage.loadStorage();
  const calls = net(u => (u.includes(PUB) ? ok : html));
  assert.ok((await m.panel.panel('x.php')).ok);
  assert.deepEqual(calls.map(c => [c.door, c.timeout]), [['dom', 8000], ['pub', 15000]]);
  assert.ok(calls.every(c => c.noDns));
  m = fresh();
  await m.storage.loadStorage();
  assert.ok(m.panel.panelApiBase().includes(PUB));
  const again = net(() => ok);
  await m.panel.panel('y.php');
  assert.deepEqual(again.map(c => [c.door, c.timeout]), [['pub', 8000]]);
});

test('a las 6 h se prueba el dominio primero; los pedidos a la vez usan la puerta que encontró el primero', async () => {
  disk.clear();
  disk.set('latmpx:panel_door', JSON.stringify({ d: 'pub', m: 'https', at: Date.now() - 7 * 3600000 }));
  const m = fresh();
  await m.storage.loadStorage();
  const calls = net(u => new Promise(r => setTimeout(() => r(u.includes(PUB) ? ok : dead), 5)));
  const rs = await Promise.all([m.panel.panel('a.php'), m.panel.panel('b.php'), m.panel.panel('c.php')]);
  assert.ok(rs.every(r => r.ok));
  assert.deepEqual(calls.map(c => c.door), ['dom', 'pub', 'pub', 'pub']);
});

test('con un DNS elegido el panel va primero por la puerta de Cloudflare', async () => {
  disk.clear();
  const m = fresh();
  await m.storage.loadStorage();
  m.dns.setDnsChoice('google');
  const calls = net(() => ok);
  await m.panel.panel('x.php');
  assert.deepEqual(calls.map(c => [c.door, c.timeout]), [['pub', 8000]]);
});

test('DoH por IP; «Automático» prueba Cloudflare y luego Google y recuerda el que contestó', async () => {
  disk.clear();
  const m = fresh();
  await m.storage.loadStorage();
  for (const o of m.dns.DNS_OPTIONS.filter(o => o.endpoint && o.key !== 'nextdns')) assert.match(o.endpoint, /^https:\/\/[\d.]+\/dns-query$/);
  const asked = [];
  let down = ['1.1.1.1'];
  globalThis.fetch = async url => {
    asked.push(new URL(url).host);
    if (down.some(h => url.includes(h))) throw new Error('bloqueado');
    const q = [...Buffer.from(new URL(url).searchParams.get('dns').replace(/-/g, '+').replace(/_/g, '/'), 'base64')];
    const b = new Uint8Array([0, 0, 0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0, ...q.slice(12), 0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 1, 2, 3, 4]);
    return { status: 200, arrayBuffer: async () => b.buffer };
  };
  assert.equal(await m.dns.viaDns('https://a.net/x'), null);
  assert.equal(await m.dns.viaDns('http://b.net:8080/x'), 'http://1.2.3.4:8080/x');
  assert.deepEqual(asked, ['1.1.1.1', '8.8.8.8']);
  asked.length = 0;
  down = [];
  await m.dns.viaDns('http://c.net/x');
  assert.deepEqual(asked, ['8.8.8.8']);
});
