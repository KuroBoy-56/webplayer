// Botón DNS (src/lib/securedns.ts): pregunta y respuesta DNS sobre HTTPS. `npm test`
const { test } = require('node:test');
const assert = require('node:assert');
const esbuild = require('esbuild');
const path = require('path');

const code = esbuild.buildSync({
  entryPoints: [path.join(__dirname, '../src/lib/securedns.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  write: false,
  alias: { '@react-native-async-storage/async-storage': path.join(__dirname, '../web/shims/async-storage.ts') },
}).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', 'exports', 'require', code)(mod, mod.exports, require);
const { dnsQuery, firstA, viaDns, setDnsChoice, DNS_OPTIONS } = mod.exports;

test('pregunta tipo A con el nombre en etiquetas', () => {
  const q = dnsQuery('latammx.net');
  assert.deepStrictEqual(Array.from(q.slice(12, 25)), [7, 108, 97, 116, 97, 109, 109, 120, 3, 110, 101, 116, 0]);
  assert.deepStrictEqual(Array.from(q.slice(-4)), [0, 1, 0, 1]);
});

test('primera respuesta A (con CNAME antes y nombre comprimido)', () => {
  const q = Array.from(dnsQuery('a.io'));
  const head = [0, 0, 0x81, 0x80, 0, 1, 0, 2, 0, 0, 0, 0];
  const cname = [0xc0, 12, 0, 5, 0, 1, 0, 0, 0, 60, 0, 4, 1, 98, 0xc0, 14];
  const a = [0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 159, 198, 67, 192];
  const msg = new Uint8Array([...head, ...q.slice(12), ...cname, ...a]);
  assert.strictEqual(firstA(msg), '159.198.67.192');
  assert.strictEqual(firstA(new Uint8Array([1, 2, 3])), null);
});

// respuesta DoH con la IP 1.2.3.4 para la pregunta recibida
function answer(url) {
  const b64 = new URL(url).searchParams.get('dns').replace(/-/g, '+').replace(/_/g, '/');
  const q = Array.from(Buffer.from(b64, 'base64'));
  const a = [0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 1, 2, 3, 4];
  return new Uint8Array([0, 0, 0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0, ...q.slice(12), ...a]);
}
function doh(down) {
  const asked = [];
  globalThis.fetch = async url => {
    asked.push(new URL(url).host);
    if (down.some(h => url.includes(h))) throw new Error('bloqueado');
    const b = answer(url);
    return { status: 200, arrayBuffer: async () => b.buffer };
  };
  return asked;
}

test('servidores DoH por IP (NextDNS por nombre)', () => {
  for (const o of DNS_OPTIONS.filter(o => o.endpoint && o.key !== 'nextdns')) assert.match(o.endpoint, /^https:\/\/[\d.]+\/dns-query$/);
});

test('https nunca cambia; http con el DNS elegido va a la IP', async () => {
  doh([]);
  assert.strictEqual(await viaDns('https://latammx.net/movie/u/p/1.mp4'), null);
  setDnsChoice('quad9');
  assert.strictEqual(await viaDns('http://a.net:8080/live/u/p/1.ts'), 'http://1.2.3.4:8080/live/u/p/1.ts');
});

test('Automático: Cloudflare y si no contesta Google; se recuerda el que funcionó', async () => {
  setDnsChoice('auto');
  let asked = doh(['1.1.1.1']);
  assert.strictEqual(await viaDns('http://b.net/x'), 'http://1.2.3.4/x');
  assert.deepStrictEqual(asked, ['1.1.1.1', '8.8.8.8']);
  asked = doh([]);
  assert.strictEqual(await viaDns('http://c.net/x'), 'http://1.2.3.4/x');
  assert.deepStrictEqual(asked, ['8.8.8.8']);
});
