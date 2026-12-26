import assert from 'node:assert/strict';
import worker, { target, tvRequest, maskText, edgeTtl } from './whale-worker.mjs';

const O = 'https://panel.example.com/master/';
assert.equal(target(O, '/', ''), 'https://panel.example.com/master/whaletv/');
assert.equal(target(O, '/api/login.php', '?a=1'), 'https://panel.example.com/master/panel/api/login.php?a=1');
assert.equal(target(O, '/../panel/x', ''), null);
assert.equal(target('http://inseguro.com/master', '/', ''), null);
assert.equal(target(O, '/p/uploads/logo.png', ''), 'https://panel.example.com/master/panel/uploads/logo.png');
assert.equal(target(O, '/p/login.php', ''), null, '/p/ solo imágenes y fuentes del panel');

// el dominio original nunca sale: JSON con barras escapadas y sin escapar, texto suelto
const H = 'http://tv.example.com';
assert.equal(maskText('{"img":"https:\\/\\/panel.example.com\\/master\\/panel\\/api\\/imgc\\/a.jpg"}', O, H), '{"img":"http:\\/\\/tv.example.com\\/api\\/imgc\\/a.jpg"}');
assert.equal(maskText('https://panel.example.com/master/panel/uploads/l.png', O, H), 'http://tv.example.com/p/uploads/l.png');
assert.equal(maskText('https://panel.example.com/master/whaletv/x.js', O, H), 'http://tv.example.com/x.js');
assert.equal(maskText('error en panel.example.com', O, H), 'error en tv.example.com');

const S = 'a'.repeat(40);
const TV2 = 'Mozilla/5.0 (Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/77.0.3865.120 Safari/537.36 OPR/46.0.2207.0 Model/ X(Y;Z;SW_1;P) SignOn/2.0 WhaleTV/2.0 en';
assert.equal(tvRequest(TV2), true);
assert.equal(tvRequest('Mozilla/5.0 (Linux aarch64) AppleWebKit/537.36 Chrome/49.0 OPR/36.0 OMI/4.8 CE-HTML/1.0 NETTV/4.6.0.2 SignOn/2.0 SmartTvA/5.0.0 WH1.0 en'), true, 'Whale 1.x');
assert.equal(tvRequest('Mozilla/5.0 (X11; Linux x86_64) Chrome/84 Safari/537.36 WhaleTV/3.0'), true, 'el emulador de Whale TV en Linux');
assert.equal(tvRequest('Mozilla/5.0 (Linux; Android 11; MT9256) AppleWebKit/537.36 Chrome/90 Safari/537.36'), true, 'televisor que no dice su sistema');
for (const ua of ['', 'curl/8', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120', 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari/605', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'Mozilla/5.0 (Linux; Android 14; SM-S918B) Chrome/131 Mobile Safari/537.36'])
  assert.equal(tvRequest(ua), false, ua);

// recorrido completo con un hosting simulado
const env = { ORIGIN: O, ORIGIN_SECRET: S };
const up = [];
globalThis.fetch = async (u, init) => {
  up.push([u, init.headers.get('X-Origin-Secret')]);
  if (u.includes('/api/alerta.php')) return new Response('{"images":["https:\\/\\/panel.example.com\\/master\\/panel\\/api\\/alert\\/1.jpg"]}', { headers: { 'content-type': 'application/json', server: 'LiteSpeed', platform: 'hostinger', 'content-security-policy': 'upgrade-insecure-requests' } });
  if (u.includes('/api/go.php')) return new Response(null, { status: 302, headers: { location: 'https://panel.example.com/master/panel/api/x.php' } });
  if (u.includes('/no-hay')) return new Response('<html>Apache at panel.example.com</html>', { status: 404, headers: { 'content-type': 'text/html' } });
  if (u.includes('/caido')) throw new TypeError('connect failed');
  return new Response('<html><script src="app.js" onerror="x"></script></html>', { status: 200, headers: { 'content-type': 'text/html' } });
};
const req = (path, h = {}) => worker.fetch(new Request('http://tv.example.com' + path, { headers: h }), env);
const PC = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/120' };
const TV = { 'user-agent': TV2 };

for (const f of ['/', '/index.html', '/app.js', '/app-m.js', '/app-es5.js']) {
  assert.equal((await req(f, PC)).status, 403, 'navegador de computadora: 403 ' + f);
  assert.equal((await req(f, TV)).status, 200, 'televisor: entra ' + f);
}
// por https pasa una sola vez a http (el video IPTV es http)
const s1 = await worker.fetch(new Request('https://tv.example.com/', { headers: TV }), env);
assert.deepEqual([s1.status, s1.headers.get('location')], [302, 'http://tv.example.com/?h=1']);
assert.equal((await worker.fetch(new Request('https://tv.example.com/?h=1', { headers: TV }), env)).status, 200, 'dominio que obliga https: no da vueltas');
assert.equal((await req('/img/logo.png', PC)).status, 200, 'imágenes sin permiso');
assert.equal(up.at(-1)[1], S, 'al hosting con el secreto');
assert.equal((await req('/api/login.php', PC)).status, 200, 'la API del panel no pide permiso');
const al = await req('/api/alerta.php', PC);
const alText = await al.text();
assert.ok(!alText.includes('panel.example.com') && alText.includes('tv.example.com\\/api\\/alert'), alText);
assert.equal(al.headers.get('server'), null);
assert.equal(al.headers.get('platform'), null);
assert.equal(al.headers.get('content-security-policy'), null);
assert.equal((await req('/api/go.php', PC)).headers.get('location'), 'http://tv.example.com/api/x.php');
const nf = await req('/no-hay.js', TV);
assert.ok(!(await nf.text()).includes('panel.example.com'), 'página de error del hosting oculta');
const down = await req('/caido.js', TV);
assert.equal(down.status, 502);
assert.ok(!(await down.text()).includes('panel.example.com'));
// caché de Cloudflare: app.js e imágenes se piden al hosting una sola vez; la API siempre va al hosting
const mem = new Map();
globalThis.caches = { default: { match: async r => mem.get(r.url)?.clone(), put: async (r, res) => void mem.set(r.url, res) } };
const n0 = up.length;
for (let i = 0; i < 3; i++) assert.equal((await req('/app.js', TV)).status, 200);
for (let i = 0; i < 3; i++) assert.equal((await req('/img/logo.png', PC)).status, 200);
for (let i = 0; i < 2; i++) assert.equal((await req('/api/login.php', PC)).status, 200);
for (let i = 0; i < 2; i++) assert.equal((await req('/api/imgc/' + 'a'.repeat(40) + '.jpg', PC)).status, 200);
assert.equal(up.length - n0, 5, 'app.js 1 vez, imagen 1 vez, carátula del panel 1 vez, API 2 veces');
assert.equal(edgeTtl('/img/a-X1.png'), 2592000);
assert.equal(edgeTtl('/p/logo.png'), 3600);
assert.equal(edgeTtl('/app.js'), 300);
delete globalThis.caches;
const ck = await (await req('/check', PC)).text();
assert.ok(ck.includes('index.html: OK') && ck.includes('app.js: OK') && ck.includes('Todo listo') && !ck.includes('panel.example.com'), ck);
console.log('whale-worker: ok');
