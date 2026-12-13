// AES-128-CBC de los canales cifrados en JavaScript (src/lib/aescbc.ts, 3.3.0): mismo resultado que NIST, que node:crypto
// y que el descifrado de antes (@noble por partes de 64 KB), cediendo el hilo por trozos. `node --test tools/test-aes.cjs`
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }, fileName: filename,
}).outputText, filename);
const { cbc } = require('@noble/ciphers/aes');
const { cbcDecrypt } = require('../src/lib/aescbc.ts');

const hex = h => new Uint8Array(Buffer.from(h, 'hex'));
const pause = () => new Promise(r => setImmediate(r));
const run = (key, iv, data, padding = true, extra = {}) => cbcDecrypt(key, iv, data, { padding, pause, ...extra });

// lo que hacía livehls.ts hasta 3.2.9
function before(key, iv, data) {
  const out = new Uint8Array(data.length);
  let o = 0;
  for (let i = 0; i < data.length; i += 65536) {
    const end = Math.min(data.length, i + 65536);
    const last = end === data.length;
    const dec = cbc(key, iv, { disablePadding: !last }).decrypt(data.subarray(i, end));
    out.set(dec, o);
    o += dec.length;
    if (last) break;
    iv = data.slice(end - 16, end);
  }
  return out.subarray(0, o);
}

const encrypt = (key, iv, plain, pad = true) => {
  const c = crypto.createCipheriv('aes-128-cbc', key, iv);
  c.setAutoPadding(pad);
  return new Uint8Array(Buffer.concat([c.update(plain), c.final()]));
};

test('vectores de NIST SP 800-38A (F.2.2, CBC-AES128.Decrypt)', async () => {
  const key = hex('2b7e151628aed2a6abf7158809cf4f3c');
  const iv = hex('000102030405060708090a0b0c0d0e0f');
  const ct = hex('7649abac8119b246cee98e9b12e9197d5086cb9b507219ee95db113a917678b273bed6b8e3c1743b7116e69e222295163ff1caa1681fac09120eca307586e1a7');
  const pt = '6bc1bee22e409f96e93d7e117393172aae2d8a571e03ac9c9eb76fac45af8e5130c81c46a35ce411e5fbc1191a0a52eff69f2445df4f9b17ad2b417be66c3710';
  const r = await run(key, iv, ct, false);
  assert.equal(Buffer.from(r.out).toString('hex'), pt);
});

test('igual que antes (@noble por partes) y que node:crypto, con relleno PKCS#7, en varios largos y llaves', async () => {
  for (const len of [0, 1, 15, 16, 17, 188 * 7, 65535, 65536, 65537, 131072, 300001]) {
    const key = crypto.randomBytes(16);
    const iv = crypto.randomBytes(16);
    const plain = crypto.randomBytes(len);
    const ct = encrypt(key, iv, plain);
    const r = await run(new Uint8Array(key), new Uint8Array(iv), ct);
    assert.deepEqual(Buffer.from(r.out), plain, 'largo ' + len);
    assert.deepEqual(r.out, before(new Uint8Array(key), new Uint8Array(iv), ct), 'como antes, largo ' + len);
  }
});

test('relleno inválido y largos que no son de AES fallan como antes', async () => {
  const key = new Uint8Array(16).fill(7);
  const iv = new Uint8Array(16);
  const ct = encrypt(Buffer.from(key), Buffer.from(iv), crypto.randomBytes(4000));
  const wrong = new Uint8Array(16).fill(8);
  // la llave equivocada casi nunca deja un relleno válido; si lo deja, los dos dan lo mismo
  let a = null;
  let b = null;
  try { a = (await run(wrong, iv, ct)).out; } catch (e) { a = e.message; }
  try { b = before(wrong, iv, ct); } catch (e) { b = e.message; }
  assert.deepEqual(a, b);
  await assert.rejects(run(key, iv, ct.subarray(0, 100)), /largo 100/);
  await assert.rejects(run(key, iv, new Uint8Array(0)), /empty/);
});

test('entrada que no empieza alineada a 4 bytes y el principio solo (sin relleno)', async () => {
  const key = crypto.randomBytes(16);
  const iv = crypto.randomBytes(16);
  const plain = crypto.randomBytes(20000);
  const ct = encrypt(key, iv, plain);
  const buf = new Uint8Array(ct.length + 3);
  buf.set(ct, 3);
  const r = await run(new Uint8Array(key), new Uint8Array(iv), buf.subarray(3));
  assert.deepEqual(Buffer.from(r.out), plain);
  const head = await run(new Uint8Array(key), new Uint8Array(iv), ct.subarray(0, 8192), false);
  assert.deepEqual(Buffer.from(head.out), plain.subarray(0, 8192));
});

test('un segmento de 3 MB cede el hilo seguido (ningún tramo largo) y se corta si el canal se cierra', async () => {
  const key = crypto.randomBytes(16);
  const iv = crypto.randomBytes(16);
  const plain = crypto.randomBytes(3 * 1048576);
  const ct = encrypt(key, iv, plain);
  let pauses = 0;
  let longest = 0;
  let last = Date.now();
  const t0 = Date.now();
  const r = await cbcDecrypt(new Uint8Array(key), new Uint8Array(iv), ct, {
    pause: () => {
      pauses++;
      longest = Math.max(longest, Date.now() - last);
      return new Promise(res => setImmediate(() => { last = Date.now(); res(); }));
    },
  });
  const total = Date.now() - t0;
  longest = Math.max(longest, Date.now() - last);
  assert.deepEqual(Buffer.from(r.out), plain);
  assert.ok(longest < 100, 'tramo sin ceder ' + longest + ' ms');
  assert.ok(r.busy <= total + 1);
  const t1 = Date.now();
  before(new Uint8Array(key), new Uint8Array(iv), ct);
  const old = Date.now() - t1;
  console.log('  3 MB: ahora ' + total + ' ms (' + r.busy + ' ms de cálculo, ' + pauses + ' cesiones, tramo más largo ' + longest + ' ms); antes (@noble) ' + old + ' ms de cálculo');
  let n = 0;
  const cut = await cbcDecrypt(new Uint8Array(key), new Uint8Array(iv), ct, { pause, alive: () => ++n < 2 });
  assert.equal(cut, null);
});
