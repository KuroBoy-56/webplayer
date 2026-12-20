// MPX Player · Worker de MPX Station (Media Station X, en cualquier equipo: VIDAA, Samsung, LG, Android TV…).
// Variables (Settings › Variables and Secrets), nada de esto va escrito en el código:
//   ORIGIN        (Text)   https://<dominio del panel>/master   (la carpeta que tiene panel/ y mpxstation/)
//   ORIGIN_SECRET (Secret) el mismo secreto que va en master/mpxstation/.htaccess (solo letras y números, 32 o más);
//                          también firma las llaves de MSX
// Rutas: /msx/start.json y /msx/menu.json → los arma el Worker, solo para Media Station X (menu.json con la llave)
//        /api/…  → <ORIGIN>/panel/api/… (la API del panel, como las apps)
//        todo lo demás → <ORIGIN>/mpxstation/… (la app, con el secreto), solo con la llave o el permiso; si no, 403

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

export function target(origin, pathname, search) {
  const base = String(origin || '').replace(/\/+$/, '');
  if (!/^https:\/\/[^/]+/i.test(base) || pathname.includes('..')) return null;
  return base + (/^\/api\//i.test(pathname) ? '/panel' : '/mpxstation') + pathname + search;
}

// Llaves firmadas con ORIGIN_SECRET (HMAC-SHA256): MSX recibe una llave nueva cada vez que arranca (menu.json, 5 min) y
// con ella la app recibe un permiso de 24 h (cookie). Sin llave ni permiso, ni la página ni app.js se entregan.
const KEY_TTL = 300;
const PASS_TTL = 86400;
const enc = new TextEncoder();
async function sign(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
  return btoa(String.fromCharCode(...mac)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function makeToken(secret, kind, now = Math.floor(Date.now() / 1000)) {
  return now + '.' + (await sign(secret, kind + '.' + now));
}
export async function validToken(secret, kind, token, ttl, now = Math.floor(Date.now() / 1000)) {
  const m = /^(\d{9,11})\.([\w-]{43})$/.exec(String(token || ''));
  if (!m || now - Number(m[1]) > ttl || Number(m[1]) - now > 60) return false;
  const want = await sign(secret, kind + '.' + m[1]);
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ m[2].charCodeAt(i);
  return diff === 0;
}

// ¿la pide Media Station X? (start.json y menu.json los pide la página de MSX desde msx.benzac.de; el MSX empaquetado
// de algunos televisores manda Origin «null» o ninguno, ahí basta con que sea un televisor)
const TV_UA = /VIDAA|Hisense|SMART-?TV|SmartTV|Tizen|Web0S|webOS|NetCast|AFT[A-Z]|BRAVIA|Android TV|GoogleTV|CrKey|AppleTV|HbbTV|Roku|PhilipsTV|Opera TV/i;
export function msxRequest(origin, ua) {
  if (origin) return /^https?:\/\/msx\.benzac\.de$/i.test(origin) || origin === 'null';
  return TV_UA.test(ua || '');
}

// start.json (MSX lo pide una vez, al configurar el «Start Parameter» con solo este dominio): el inicio es menu.json,
// que MSX vuelve a pedir en cada arranque (así cada apertura trae una llave nueva).
export function startObject(host, proto = 'https:') {
  const base = (proto === 'http:' ? 'http://' : 'https://') + host;
  return {
    name: 'MPX Player',
    version: '1.0.0',
    parameter: 'menu:' + base + '/msx/menu.json',
    launcher: { icon: 'play-circle-outline', color: 'msx-black-soft' },
  };
}

// menu.json: abre sola la app en la misma ventana, con el mismo http/https con que MSX lo pidió (casi todo el video
// IPTV es http y una página https no lo abre), sin la confirmación «Link Validation» de MSX y con la llave del arranque.
// La app tiene Cuenta › «Cerrar parámetro» para volver al panel Start Parameter de MSX.
export function menuObject(host, proto, key) {
  const app = (proto === 'http:' ? 'http://' : 'https://') + host + '/?msx=1&k=' + encodeURIComponent(key);
  const open = '[settings:validate_links:0|link:' + app + ']';
  return {
    headline: 'MPX Player',
    cache: false,
    reuse: false,
    restore: false,
    action: open,
    menu: [{
      icon: 'play-circle-outline',
      label: 'MPX Player',
      data: { type: 'pages', headline: 'MPX Player', pages: [{ items: [
        { type: 'button', layout: '0,0,12,6', icon: 'play-circle-outline', title: 'Abrir MPX Player', titleFooter: 'OK para entrar', action: open },
      ] }] },
    }],
  };
}

const ONLY_MSX = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
  '<title>MPX Player</title></head><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;' +
  'background:#141414;color:#fff;font:20px system-ui,sans-serif;text-align:center"><p>MPX Player solo funciona dentro de ' +
  '<b>Media Station X</b>.<br><span style="color:#aaa;font-size:16px">This page only works in Media Station X.</span></p></body></html>';
const forbidden = () => new Response(ONLY_MSX, { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
const json = obj => new Response(JSON.stringify(obj), { headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const passOf = cookie => (/(?:^|;\s*)mpxs=([^;]+)/.exec(cookie || '') || [])[1] || '';

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (!['GET', 'HEAD', 'POST'].includes(request.method)) {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD, POST, OPTIONS' } });
    }
    const url = new URL(request.url);
    const to = target(env.ORIGIN, url.pathname, url.search);
    const secret = env.ORIGIN_SECRET;
    if (!to || typeof secret !== 'string' || secret.length < 32) {
      return new Response('Worker sin configurar (ORIGIN / ORIGIN_SECRET)', { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
    const fromMsxApp = msxRequest(request.headers.get('origin'), request.headers.get('user-agent'));
    if (url.pathname === '/msx/start.json') return fromMsxApp ? json(startObject(url.host, url.protocol)) : forbidden();
    if (url.pathname === '/msx/menu.json') {
      return fromMsxApp ? json(menuObject(url.host, url.protocol, await makeToken(secret, 'k'))) : forbidden();
    }
    // la app (página, app.js, imágenes, fuentes): con la llave del arranque o el permiso de 24 h; la API del panel no
    let setPass = '';
    if (!/^\/api\//i.test(url.pathname)) {
      const page = /^\/(?:index\.html)?$/i.test(url.pathname);
      if (page && (await validToken(secret, 'k', url.searchParams.get('k'), KEY_TTL))) {
        setPass = 'mpxs=' + (await makeToken(secret, 'c')) + '; Max-Age=' + PASS_TTL + '; Path=/; HttpOnly; SameSite=Lax';
      } else if (!(await validToken(secret, 'c', passOf(request.headers.get('cookie')), PASS_TTL))) {
        return forbidden();
      }
    }
    const headers = new Headers(request.headers);
    for (const h of ['host', 'cf-connecting-ip', 'cf-ipcountry', 'cf-ray', 'cf-visitor', 'x-forwarded-for', 'x-real-ip']) headers.delete(h);
    headers.set('X-Origin-Secret', env.ORIGIN_SECRET);
    const res = await fetch(to, {
      method: request.method,
      headers,
      body: request.method === 'POST' ? request.body : undefined,
      redirect: 'manual',
    });
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
    if (setPass) out.headers.append('Set-Cookie', setPass);
    return out;
  },
};
