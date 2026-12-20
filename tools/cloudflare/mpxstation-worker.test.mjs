import assert from 'node:assert/strict';
import worker, { target, startObject, menuObject, makeToken, validToken, msxRequest } from './mpxstation-worker.mjs';

const O = 'https://panel.example.com/master/';
assert.equal(target(O, '/', ''), 'https://panel.example.com/master/mpxstation/');
assert.equal(target(O, '/api/login.php', '?a=1'), 'https://panel.example.com/master/panel/api/login.php?a=1');
assert.equal(target(O, '/../panel/x', ''), null);
assert.equal(target('http://inseguro.com/master', '/', ''), null);

// start.json: el inicio es menu.json del mismo dominio (MSX lo vuelve a pedir en cada arranque)
assert.equal(startObject('tv.example.com', 'http:').parameter, 'menu:http://tv.example.com/msx/menu.json');
const m = menuObject('tv.example.com', 'http:', '123.abc');
assert.equal(m.action, '[settings:validate_links:0|link:http://tv.example.com/?msx=1&k=123.abc]');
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
globalThis.fetch = async (u, init) => { up.push([u, init.headers.get('X-Origin-Secret')]); return new Response('<html>app</html>', { status: 200 }); };
const req = (path, h = {}) => worker.fetch(new Request('http://tv.example.com' + path, { headers: h }), env);
const PC = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/120' };
const MSX = { origin: 'http://msx.benzac.de', 'user-agent': 'Chrome' };

assert.equal((await req('/', PC)).status, 403, 'navegador sin llave: 403');
assert.equal((await req('/app.js', PC)).status, 403, 'app.js sin permiso: 403');
assert.equal((await req('/msx/start.json', PC)).status, 403, 'start.json desde un navegador: 403');
assert.equal((await req('/?msx=1&k=123.falsa', PC)).status, 403, 'llave falsa: 403');
assert.equal((await req('/msx/start.json', MSX)).status, 200);
const menu = await (await req('/msx/menu.json', MSX)).json();
const link = menu.action.match(/link:(\S+)\]$/)[1];
const page = await req(new URL(link).pathname + new URL(link).search, { referer: 'http://msx.benzac.de/' });
assert.equal(page.status, 200, 'con la llave del arranque entra');
const cookie = page.headers.get('set-cookie').split(';')[0];
assert.match(page.headers.get('set-cookie'), /HttpOnly/);
assert.equal((await req('/app.js', { cookie })).status, 200, 'app.js con el permiso');
assert.equal((await req('/', { cookie })).status, 200, 'volver a cargar con el permiso');
assert.equal(up.at(-1)[1], S, 'al hosting con el secreto');
assert.equal((await req('/api/login.php', PC)).status, 200, 'la API del panel no pide permiso');
console.log('mpxstation-worker: ok');
