// MPX Player · Worker de MPX Station (Media Station X, en cualquier equipo: Hisense, Samsung, LG, Android TV…).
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

// /p/… = imágenes y fuentes del panel (logos, avisos) que el panel nombra con su propia dirección; nada más de él
const PANEL_FILE = /^\/p\/[\w./-]+\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|ttf)$/i;
export function target(origin, pathname, search) {
  const base = String(origin || '').replace(/\/+$/, '');
  if (!/^https:\/\/[^/]+/i.test(base) || pathname.includes('..')) return null;
  if (/^\/p\//i.test(pathname)) return PANEL_FILE.test(pathname) ? base + '/panel' + pathname.slice(2) + search : null;
  return base + (/^\/api\//i.test(pathname) ? '/panel' : '/mpxstation') + pathname + search;
}

// El dominio original nunca sale del Worker: lo que el panel o el hosting devuelven con su dirección (en JSON con
// las barras escapadas \/ o sin escapar) pasa a la dirección del Worker: …/master/panel/api/ → /api/,
// …/master/mpxstation/ → /, …/master/panel/<archivo> → /p/<archivo>; y cualquier otra mención del host, al host del Worker.
export function maskText(text, origin, here) {
  const o = new URL(origin);
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const segs = o.pathname.split('/').filter(Boolean);
  const h = new URL(here);
  for (const sep of ['\\/', '/']) {
    const S = esc(sep);
    const H = 'https?:' + S + S + esc(o.host) + segs.map(x => S + esc(x)).join('');
    const me = h.protocol + sep + sep + h.host;
    text = text
      .replace(new RegExp(H + S + 'panel' + S + 'api' + S, 'gi'), me + sep + 'api' + sep)
      .replace(new RegExp(H + S + 'mpxstation' + S, 'gi'), me + sep)
      .replace(new RegExp(H + S + 'panel' + S, 'gi'), me + sep + 'p' + sep)
      .replace(new RegExp(H, 'gi'), me);
  }
  return text.split(o.host).join(h.host);
}
// cabeceras que delatan el hosting
// content-security-policy: el hosting manda «upgrade-insecure-requests», que en la página http pasaba a https todo lo
// http (pósters, fondos y miniaturas del servidor IPTV, que no tiene https, y en el iPhone el login del panel)
const HIDE = ['content-security-policy', 'server', 'x-powered-by', 'platform', 'panel', 'x-litespeed-cache', 'x-litespeed-tag', 'x-turbo-charged-by', 'alt-svc', 'link', 'content-location'];
const TEXTUAL = /json|text\/|javascript|xml/i;
// Aviso a pantalla completa (sin el dominio ni el hosting): Atrás u OK vuelve a Media Station X con su panel Start
// Parameter abierto (como «Cerrar parámetro» de la app), así nunca queda atrapado en el aviso.
const BACK_TO_MSX = "var r=document.referrer,b=/^https?:\\/\\/msx\\.benzac\\.de\\//i.test(r)?r.split('#')[0]:'http://msx.benzac.de/';" +
  "b=b.replace(/([?&])start=[^&]*&?/,'$1').replace(/[?&]$/,'');var m=btoa(JSON.stringify({headline:'MPX Player',action:'settings:start'," +
  "menu:[{label:'MPX Player',data:{type:'list',items:[]}}]}));function go(){location.href=b+(b.indexOf('?')>=0?'&':'?')+'start=menu:json:'+m}" +
  "document.addEventListener('keydown',function(e){var k=e.keyCode;if(k===8||k===13||k===27||k===461||k===10009){e.preventDefault();go()}});";
export function notice(text, code) {
  return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<title>MPX Player</title></head><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;' +
    'justify-content:center;background:#141414;color:#fff;font:24px system-ui,sans-serif;text-align:center"><p>' + text + '</p>' +
    '<p style="color:#aaa;font-size:18px">Atrás u OK: volver a Media Station X · código ' + code + '</p><script>' + BACK_TO_MSX + '</script></body></html>';
}
const DOWN_TEXT = 'Servicio no disponible por el momento. Intenta de nuevo en unos minutos.';

// Llaves firmadas con ORIGIN_SECRET (HMAC-SHA256): MSX recibe una llave nueva cada vez que arranca (menu.json, 5 min) y
// con ella la app recibe un permiso de 24 h (cookie). Sin llave ni permiso, ni la página ni app.js se entregan.
const KEY_TTL = 300;
// segundos que Cloudflare guarda cada archivo de la app: index.html y app.js 5 min (una versión nueva llega en ≤5 min),
// imágenes y fuentes de la app 30 días (llevan su huella en el nombre o no cambian), logos y avisos del panel (/p/) 1 h
export function edgeTtl(path) {
  if (/^\/p\//i.test(path)) return 3600;
  return /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|ttf)$/i.test(path) ? 2592000 : 300;
}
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
// Al arrancar se abre primero /msx/id.html, un complemento de MSX sin pantalla: le pide a MSX el id real del equipo
// (MSX lo lee en LG webOS, Samsung Tizen, HbbTV, Windows…) y abre la app con ?did=…, así la MAC del panel no cambia
// aunque se borren los datos. El botón del menú abre la app directo (sin id) por si el complemento no arranca.
export function menuObject(host, proto, key) {
  const base = (proto === 'http:' ? 'http://' : 'https://') + host;
  const app = base + '/?msx=1&k=' + encodeURIComponent(key);
  const open = '[settings:validate_links:0|link:' + app + ']';
  return {
    headline: 'MPX Player',
    cache: false,
    reuse: false,
    restore: false,
    action: '[settings:validate_links:0|content:request:interaction:init@' + base + '/msx/id.html?k=' + encodeURIComponent(key) + ']',
    menu: [{
      icon: 'play-circle-outline',
      label: 'MPX Player',
      data: { type: 'pages', headline: 'MPX Player', pages: [{ items: [
        { type: 'button', layout: '0,0,12,6', icon: 'play-circle-outline', title: 'Abrir MPX Player', titleFooter: 'OK para entrar', action: open },
      ] }] },
    }],
  };
}

// el complemento: pide info:extended (lo mismo que usa requestDeviceId de MSX) y abre la app con el id del equipo
// (deviceId / serialNumber / macAddress, en ese orden: la MAC de red cambia entre Wi-Fi y cable); sin id o si MSX no
// contesta en 6 s, abre la app igual (la app usa su número guardado)
const ID_PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>MPX Player</title>
<script src="//msx.benzac.de/js/tvx-plugin.min.js"></script></head><body><script>
(function () {
  var q = /[?&]k=([^&#]+)/.exec(location.search);
  var app = location.protocol + '//' + location.host + '/?msx=1&k=' + (q ? q[1] : '');
  var done = false;
  function go(id) {
    if (done) return;
    done = true;
    TVXInteractionPlugin.executeAction('[settings:validate_links:0|link:' + app + (id ? '&did=' + encodeURIComponent(id) : '') + ']');
  }
  TVXInteractionPlugin.setupHandler({ ready: function () {
    TVXInteractionPlugin.requestData('info:extended', function (d) {
      var i = (d && d.info) || {}, s = i.system || {};
      var id = s.deviceId || s.serialNumber || s.macAddress || '';
      go(id ? (i.platform || 'msx') + '_' + id : '');
    });
    setTimeout(function () { go(''); }, 6000);
  } });
  TVXInteractionPlugin.init();
})();
</script></body></html>`;

const ONLY_MSX = notice('MPX Player solo funciona dentro de <b>Media Station X</b>.', 'M1');
const forbidden = () => new Response(ONLY_MSX, { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
const json = obj => new Response(JSON.stringify(obj), { headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const passOf = cookie => (/(?:^|;\s*)mpxs=([^;]+)/.exec(cookie || '') || [])[1] || '';

const WORKER_VERSION = '1.5.9';
// http://<dominio>/msx/check en cualquier navegador: dice si el Worker es el nuevo y si el hosting entrega la app
// (sin mostrar el dominio del panel). Solo cuenta estados, nunca entrega archivos.
async function checkSetup(env) {
  const ask = async file => {
    try {
      const r = await fetch(env.ORIGIN.replace(/\/+$/, '') + '/mpxstation/' + file, { headers: new Headers({ 'X-Origin-Secret': env.ORIGIN_SECRET }), redirect: 'manual' });
      return r.status;
    } catch {
      return 0;
    }
  };
  const say = (file, code) => file + ': ' + (code === 200 ? 'OK' : code === 403 ? 'NO (403: el secreto del .htaccess no es el ORIGIN_SECRET del Worker)'
    : code === 404 ? 'NO (404: no está en master/mpxstation/ del hosting; la carpeta se llama mpxstation)'
    : code === 0 ? 'NO (el hosting no contesta)' : 'NO (' + code + ')');
  const [idx, app] = await Promise.all([ask('index.html'), ask('app.js')]);
  const text = ['MPX Station · Worker ' + WORKER_VERSION, say('index.html', idx), say('app.js', app),
    idx === 200 && app === 200 ? 'Todo listo: abre Media Station X.' : 'Corrige lo que dice NO y vuelve a abrir esta página.'].join('\n');
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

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
    if (url.pathname === '/msx/check') return checkSetup(env);
    const fromMsxApp = msxRequest(request.headers.get('origin'), request.headers.get('user-agent'));
    // start.json solo dice dónde está menu.json (nada secreto): se entrega siempre, así el Setup de MSX nunca falla
    // por cómo el televisor manda sus cabeceras. menu.json trae la llave: MSX (Origin o televisor) o su pedido con
    // ?v=<versión de MSX>&t=… (el MSX de algunos televisores no manda Origin ni un nombre de televisor).
    if (url.pathname === '/msx/start.json') return json(startObject(url.host, url.protocol));
    if (url.pathname === '/msx/id.html') return new Response(ID_PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (url.pathname === '/msx/menu.json') {
      const msxQuery = /^\d+\.\d+\.\d+$/.test(url.searchParams.get('v') || '') && url.searchParams.has('t');
      return fromMsxApp || msxQuery ? json(menuObject(url.host, url.protocol, await makeToken(secret, 'k'))) : forbidden();
    }
    // la página y app.js: con la llave del arranque o el permiso de 24 h. El permiso va en la dirección de app.js
    // (app.js?p=…, la página lo escribe) y también en una cookie: el MSX de algunos televisores no devuelve cookies.
    // Imágenes, fuentes e iconos no llevan nada de la app y van sin permiso; la API del panel tampoco lo pide.
    let setPass = '';
    let pass = '';
    const page = /^\/(?:index\.html)?$/i.test(url.pathname);
    if (page || /^\/app(?:-m|-es5)?\.js$/i.test(url.pathname)) {
      const cookiePass = passOf(request.headers.get('cookie'));
      if (page && (await validToken(secret, 'k', url.searchParams.get('k'), KEY_TTL))) {
        pass = await makeToken(secret, 'c');
        setPass = 'mpxs=' + pass + '; Max-Age=' + PASS_TTL + '; Path=/; HttpOnly; SameSite=Lax';
      } else if (await validToken(secret, 'c', url.searchParams.get('p'), PASS_TTL)) {
        pass = url.searchParams.get('p');
      } else if (await validToken(secret, 'c', cookiePass, PASS_TTL)) {
        pass = cookiePass;
      } else {
        return forbidden();
      }
    }
    const headers = new Headers(request.headers);
    for (const h of ['host', 'cf-connecting-ip', 'cf-ipcountry', 'cf-ray', 'cf-visitor', 'x-forwarded-for', 'x-real-ip']) headers.delete(h);
    headers.set('X-Origin-Secret', env.ORIGIN_SECRET);
    const here = url.protocol + '//' + url.host;
    // archivos de la app (no la API): Cloudflare los guarda, así cada apertura no vuelve a bajar app.js del hosting
    // de la API solo /api/imgc/ (carátulas ya convertidas, archivos fijos): todo lo demás de la API va siempre al panel
    const ttl = request.method === 'GET' && (!/^\/api\//i.test(url.pathname) || /^\/api\/imgc\/[\w-]+\.jpg$/i.test(url.pathname)) ? edgeTtl(url.pathname) : 0;
    const store = ttl && typeof caches !== 'undefined' ? caches.default : null;
    const key = store && new Request(here + url.pathname + (page || /^\/app(?:-m|-es5)?\.js$/i.test(url.pathname) ? '' : url.search));
    let res = store ? await store.match(key) : null;
    try {
      if (!res) {
        res = await fetch(to, { method: request.method, headers, body: request.method === 'POST' ? request.body : undefined, redirect: 'manual' });
        if (store && res.status === 200 && !res.headers.has('set-cookie')) {
          const keep = new Response(res.clone().body, res);
          keep.headers.set('Cache-Control', 'public, max-age=' + ttl);
          await store.put(key, keep);
        }
      }
    } catch {
      // el hosting no contesta: un aviso genérico, nunca el error de Cloudflare con la dirección del panel
      return new Response(notice(DOWN_TEXT, 'H000'), { status: 502, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    const type = res.headers.get('content-type') || '';
    let body = res.body;
    if (res.status >= 400 && /html/i.test(type) && !/^\/api\//i.test(url.pathname)) {
      body = notice(DOWN_TEXT, 'H' + res.status); // página de error del hosting (dice el servidor y el dominio)
    } else if (TEXTUAL.test(type) && request.method !== 'HEAD' && !/\.js$|^\/api\/xtream_relay\.php$/i.test(url.pathname)) { // app.js (la compilación lo comprueba) y el catálogo IPTV del relevo no llevan el dominio
      body = maskText(await res.text(), env.ORIGIN, here);
      if (page && res.ok) body = body.replace(/src="app\.js"/, 'src="app.js?p=' + pass + '"');
    }
    const out = new Response(body, res);
    for (const h of HIDE) out.headers.delete(h);
    out.headers.delete('content-length');
    if (body !== res.body) out.headers.delete('content-encoding'); // el texto reescrito ya va sin comprimir
    const loc = res.headers.get('location');
    if (loc) out.headers.set('Location', maskText(loc, env.ORIGIN, here));
    const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (cookies.length) {
      out.headers.delete('set-cookie');
      for (const c of cookies) out.headers.append('Set-Cookie', maskText(c, env.ORIGIN, here).replace(/;\s*domain=[^;]*/i, ''));
    }
    for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
    if (page || /^\/app(?:-m|-es5)?\.js$/i.test(url.pathname)) out.headers.set('Cache-Control', 'no-cache'); // el equipo pregunta en cada apertura (la copia de Cloudflare responde)
    if (setPass) out.headers.append('Set-Cookie', setPass);
    return out;
  },
};
