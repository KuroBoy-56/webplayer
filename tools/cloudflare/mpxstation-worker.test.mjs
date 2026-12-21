import assert from 'node:assert/strict';
import worker, { target, startObject, menuObject, makeToken, validToken, msxRequest, maskText, edgeTtl } from './mpxstation-worker.mjs';

const O = 'https://panel.example.com/master/';
assert.equal(target(O, '/', ''), 'https://panel.example.com/master/mpxstation/');
assert.equal(target(O, '/api/login.php', '?a=1'), 'https://panel.example.com/master/panel/api/login.php?a=1');
assert.equal(target(O, '/../panel/x', ''), null);
assert.equal(target('http://inseguro.com/master', '/', ''), null);
assert.equal(target(O, '/p/uploads/logo.png', ''), 'https://panel.example.com/master/panel/uploads/logo.png');
assert.equal(target(O, '/p/login.php', ''), null, '/p/ solo imágenes y fuentes del panel');

// el dominio original nunca sale: JSON con barras escapadas y sin escapar, texto suelto
const H = 'http://tv.example.com';
assert.equal(maskText('{"img":"https:\\/\\/panel.example.com\\/master\\/panel\\/api\\/imgc\\/a.jpg"}', O, H), '{"img":"http:\\/\\/tv.example.com\\/api\\/imgc\\/a.jpg"}');
assert.equal(maskText('https://panel.example.com/master/panel/uploads/l.png', O, H), 'http://tv.example.com/p/uploads/l.png');
assert.equal(maskText('https://panel.example.com/master/mpxstation/x.js', O, H), 'http://tv.example.com/x.js');
assert.equal(maskText('error en panel.example.com', O, H), 'error en tv.example.com');

// start.json: el inicio es menu.json del mismo dominio (MSX lo vuelve a pedir en cada arranque)
assert.equal(startObject('tv.example.com', 'http:').parameter, 'menu:http://tv.example.com/msx/menu.json');
const m = menuObject('tv.example.com', 'http:', '123.abc');
assert.equal(m.action, '[settings:validate_links:0|content:request:interaction:init@http://tv.example.com/msx/id.html?k=123.abc]');
assert.ok(JSON.stringify(m.menu).includes('link:http://tv.example.com/?msx=1&k=123.abc'), 'el botón abre la app directo');
assert.equal(m.cache, false);

// llaves firmadas: vencen, no sirven con otro secreto ni de otro tipo
const S = 'a'.repeat(40);
const k = await makeToken(S, 'k', 1000000000);
assert.equal(await validToken(S, 'k', k, 300, 1000000100), true);
assert.equal(await validToken(S, 'k', k, 300, 1000000400), false);
assert.equal(await validToken('b'.repeat(40), 'k', k, 300, 1000000100), false);
assert.equal(await validToken(S, 'c', k, 300, 1000000100), false);
assert.equal(await validToken(S, 'k', 'basura', 300), false);

assert.equal(msxRequest('http://msx.benzac.de', 'Chrome'), true);
assert.equal(msxRequest('null', 'x'), true);
assert.equal(msxRequest('', 'Mozilla/5.0 (VIDAA 7) Hisense'), true);
assert.equal(msxRequest('', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120'), false);
assert.equal(msxRequest('https://evil.example', 'Hisense'), false);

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
const MSX = { origin: 'http://msx.benzac.de', 'user-agent': 'Chrome' };

assert.equal((await req('/', PC)).status, 403, 'navegador sin llave: 403');
assert.equal((await req('/app.js', PC)).status, 403, 'app.js sin permiso: 403');
assert.equal((await req('/msx/start.json', PC)).status, 200, 'start.json siempre (no tiene llave)');
assert.equal((await req('/msx/menu.json', PC)).status, 403, 'menu.json desde un navegador: 403');
assert.equal((await req('/msx/menu.json?v=0.1.169&t=1', PC)).status, 200, 'menu.json con la consulta de MSX: 200');
assert.equal((await req('/?msx=1&k=123.falsa', PC)).status, 403, 'llave falsa: 403');
assert.equal((await req('/msx/start.json', MSX)).status, 200);
const menu = await (await req('/msx/menu.json', MSX)).json();
const idUrl = menu.action.match(/interaction:init@(\S+)\]$/)[1];
const idPage = await req(new URL(idUrl).pathname + new URL(idUrl).search, PC);
assert.equal(idPage.status, 200, 'el complemento del id se entrega');
assert.ok((await idPage.text()).includes("requestData('info:extended'"), 'pide el id a MSX');
const link = JSON.stringify(menu.menu).match(/link:([^\]"]+)\]/)[1];
const page = await req(new URL(link).pathname + new URL(link).search, { referer: 'http://msx.benzac.de/' });
assert.equal(page.status, 200, 'con la llave del arranque entra');
const cookie = page.headers.get('set-cookie').split(';')[0];
const appSrc = (await page.text()).match(/src="(app\.js\?p=[^"]+)"/)[1];
assert.equal((await req('/' + appSrc, {})).status, 200, 'app.js con el permiso en la dirección (televisor sin cookies)');
assert.equal((await req('/app.js?p=123.falso', PC)).status, 403, 'permiso falso: 403');
assert.equal((await req('/app-m.js', PC)).status, 403, 'app-m.js sin permiso: 403');
assert.equal((await req('/app-es5.js', PC)).status, 403, 'app-es5.js sin permiso: 403');
assert.equal((await req('/' + appSrc.replace('app.js', 'app-es5.js'), {})).status, 200, 'app-es5.js con el permiso');
assert.equal((await req('/img/logo.png', PC)).status, 200, 'imágenes sin permiso');
assert.match(page.headers.get('set-cookie'), /HttpOnly/);
assert.equal((await req('/app.js', { cookie })).status, 200, 'app.js con el permiso');
assert.equal((await req('/', { cookie })).status, 200, 'volver a cargar con el permiso');
assert.equal(up.at(-1)[1], S, 'al hosting con el secreto');
assert.equal((await req('/api/login.php', PC)).status, 200, 'la API del panel no pide permiso');
const al = await req('/api/alerta.php', PC);
const alText = await al.text();
assert.ok(!alText.includes('panel.example.com') && alText.includes('tv.example.com\\/api\\/alert'), alText);
assert.equal(al.headers.get('server'), null);
assert.equal(al.headers.get('platform'), null);
assert.equal(al.headers.get('content-security-policy'), null);
assert.equal((await req('/api/go.php', PC)).headers.get('location'), 'http://tv.example.com/api/x.php');
const nf = await req('/no-hay.js', { cookie });
assert.ok(!(await nf.text()).includes('panel.example.com'), 'página de error del hosting oculta');
const down = await req('/caido.js', { cookie });
assert.equal(down.status, 502);
assert.ok(!(await down.text()).includes('panel.example.com'));
// caché de Cloudflare: app.js e imágenes se piden al hosting una sola vez; la API siempre va al hosting
const mem = new Map();
globalThis.caches = { default: { match: async r => mem.get(r.url)?.clone(), put: async (r, res) => void mem.set(r.url, res) } };
const n0 = up.length;
for (let i = 0; i < 3; i++) assert.equal((await req('/' + appSrc, {})).status, 200);
for (let i = 0; i < 3; i++) assert.equal((await req('/img/logo.png', PC)).status, 200);
for (let i = 0; i < 2; i++) assert.equal((await req('/api/login.php', PC)).status, 200);
for (let i = 0; i < 2; i++) assert.equal((await req('/api/imgc/' + 'a'.repeat(40) + '.jpg', PC)).status, 200);
assert.equal(up.length - n0, 5, 'app.js 1 vez, imagen 1 vez, carátula del panel 1 vez, API 2 veces');
const again = await req(new URL(link).pathname + new URL(link).search, {});
assert.ok((await again.text()).includes('app.js?p='), 'la página guardada lleva el permiso de cada equipo');
assert.equal(again.headers.get('cache-control'), 'no-cache');
assert.equal(edgeTtl('/img/a-X1.png'), 2592000);
assert.equal(edgeTtl('/p/logo.png'), 3600);
assert.equal(edgeTtl('/app.js'), 300);
delete globalThis.caches;
const ck = await (await req('/msx/check')).text();
assert.ok(ck.includes('index.html: OK') && ck.includes('app.js: OK') && ck.includes('Todo listo') && !ck.includes('panel.example.com'), ck);
console.log('mpxstation-worker: ok');

// el complemento con un id del sistema (como en un LG): abre la app con &did=<plataforma>_<id>
{
  const html = await (await worker.fetch(new Request('http://tv.example.com/msx/id.html?k=9.zz'), { ORIGIN: 'https://panel.example.com/master', ORIGIN_SECRET: 'x'.repeat(40) })).text();
  const script = html.match(/<body><script>([\s\S]+)<\/script>/)[1];
  const run = system => {
    const acts = [];
    let h;
    const TVXInteractionPlugin = { setupHandler: x => (h = x), init: () => h.ready(), executeAction: a => acts.push(a), requestData: (_id, cb) => cb({ info: { platform: 'webos', system } }) };
    new Function('TVXInteractionPlugin', 'location', 'setTimeout', script)(TVXInteractionPlugin, { protocol: 'http:', host: 'tv.example.com', search: '?k=9.zz' }, () => {});
    return acts;
  };
  assert.deepEqual(run({ deviceId: 'ABC-123', macAddress: 'aa:bb' }), ['[settings:validate_links:0|link:http://tv.example.com/?msx=1&k=9.zz&did=webos_ABC-123]']);
  assert.deepEqual(run({ macAddress: 'aa:bb:cc' }), ['[settings:validate_links:0|link:http://tv.example.com/?msx=1&k=9.zz&did=webos_aa%3Abb%3Acc]']);
  assert.deepEqual(run({}), ['[settings:validate_links:0|link:http://tv.example.com/?msx=1&k=9.zz]'], 'sin id: abre igual');
  console.log('mpxstation-worker id: ok');
}
