// MPX Player · Worker de la app web de Whale OS (tienda de Whale TV).
// Variables (Settings › Variables and Secrets), nada de esto va escrito en el código:
//   ORIGIN        (Text)   https://<dominio del panel>/master   (la carpeta que tiene panel/ y whaletv/)
//   ORIGIN_SECRET (Secret) el mismo secreto que va en master/whaletv/.htaccess (solo letras y números, 32 o más)
// Rutas: /api/…  → <ORIGIN>/panel/api/… (la API del panel, como las apps)
//        todo lo demás → <ORIGIN>/whaletv/… (la app, con el secreto); la página y app.js, solo a un televisor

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
  return base + (/^\/api\//i.test(pathname) ? '/panel' : '/whaletv') + pathname + search;
}

// El dominio original nunca sale del Worker: lo que el panel o el hosting devuelven con su dirección (en JSON con
// las barras escapadas \/ o sin escapar) pasa a la dirección del Worker: …/master/panel/api/ → /api/,
// …/master/whaletv/ → /, …/master/panel/<archivo> → /p/<archivo>; y cualquier otra mención del host, al host del Worker.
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
      .replace(new RegExp(H + S + 'whaletv' + S, 'gi'), me + sep)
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
// Aviso a pantalla completa (sin el dominio ni el hosting)
export function notice(text, code) {
  return '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<title>MPX Player</title></head><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;' +
    'justify-content:center;background:#141414;color:#fff;font:24px system-ui,sans-serif;text-align:center"><p>' + text + '</p>' +
    '<p style="color:#aaa;font-size:18px">' + code + '</p></body></html>';
}
const DOWN_TEXT = 'Servicio no disponible por el momento. Intenta de nuevo en unos minutos.';

// segundos que Cloudflare guarda cada archivo de la app: index.html y app.js 5 min (una versión nueva llega en ≤5 min),
// imágenes y fuentes de la app 30 días (llevan su huella en el nombre o no cambian), logos y avisos del panel (/p/) 1 h
export function edgeTtl(path) {
  if (/^\/p\//i.test(path)) return 3600;
  return /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|ttf)$/i.test(path) ? 2592000 : 300;
}

// ¿es un televisor? La tienda abre siempre la misma dirección, así que no hay una llave por arranque como en Media Station X:
// se cierra a computadoras y celulares por su nombre (userAgent). No se exige el nombre «WhaleTV»: los modelos viejos (1.x)
// no lo traen y dejar fuera un televisor de verdad sería peor. Un userAgent se puede falsificar: esto evita que se abra en un
// navegador común, no es una protección de los datos (esa es el inicio de sesión del panel).
const WHALE_UA = /WhaleTV|WhaleOS|\bWH\d|NETTV|SmartTvA|SignOn\/|_TV_|Tbrowser|HbbTV|CE-HTML|\bOMI\//i;
const OTHER_UA = /Windows NT|Macintosh|X11|CrOS|iPhone|iPad|Android.*Mobile|curl|wget|python|bot|spider|headless/i;
export function tvRequest(ua) {
  return !!ua && (WHALE_UA.test(ua) || !OTHER_UA.test(ua));
}

const forbidden = () => new Response(notice('MPX Player para Whale OS solo funciona en el televisor.', 'W1'), { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

const WORKER_VERSION = '1.0.0';
// http://<dominio>/check en cualquier navegador: dice si el Worker es el nuevo y si el hosting entrega la app
// (sin mostrar el dominio del panel). Solo cuenta estados, nunca entrega archivos.
async function checkSetup(env) {
  const ask = async file => {
    try {
      const r = await fetch(env.ORIGIN.replace(/\/+$/, '') + '/whaletv/' + file, { headers: new Headers({ 'X-Origin-Secret': env.ORIGIN_SECRET }), redirect: 'manual' });
      return r.status;
    } catch {
      return 0;
    }
  };
  const say = (file, code) => file + ': ' + (code === 200 ? 'OK' : code === 403 ? 'NO (403: el secreto del .htaccess no es el ORIGIN_SECRET del Worker)'
    : code === 404 ? 'NO (404: no está en master/whaletv/ del hosting; la carpeta se llama whaletv)'
    : code === 0 ? 'NO (el hosting no contesta)' : 'NO (' + code + ')');
  const [idx, app] = await Promise.all([ask('index.html'), ask('app.js')]);
  const text = ['Whale OS web · Worker ' + WORKER_VERSION, say('index.html', idx), say('app.js', app),
    idx === 200 && app === 200 ? 'Todo listo.' : 'Corrige lo que dice NO y vuelve a abrir esta página.'].join('\n');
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
    if (url.pathname === '/check') return checkSetup(env);
    const page = /^\/(?:index\.html)?$/i.test(url.pathname);
    const code = page || /^\/app(?:-m|-es5)?\.js$/i.test(url.pathname);
    if (code && !tvRequest(request.headers.get('user-agent'))) return forbidden();
    // el video de casi todos los servidores IPTV es http y Whale TV no lo abre en una página https: la app va por http. Una
    // sola vez (h=1): si el dominio tiene «Always Use HTTPS» se queda en https en vez de dar vueltas
    if (page && url.protocol === 'https:' && !url.searchParams.has('h')) {
      return new Response(null, { status: 302, headers: { Location: 'http://' + url.host + '/?h=1', 'Cache-Control': 'no-store' } });
    }
    const headers = new Headers(request.headers);
    for (const h of ['host', 'cf-connecting-ip', 'cf-ipcountry', 'cf-ray', 'cf-visitor', 'x-forwarded-for', 'x-real-ip']) headers.delete(h);
    headers.set('X-Origin-Secret', env.ORIGIN_SECRET);
    const here = url.protocol + '//' + url.host;
    // archivos de la app (no la API): Cloudflare los guarda, así cada apertura no vuelve a bajar app.js del hosting
    // de la API solo /api/imgc/ (carátulas ya convertidas, archivos fijos): todo lo demás de la API va siempre al panel
    const ttl = request.method === 'GET' && (!/^\/api\//i.test(url.pathname) || /^\/api\/imgc\/[\w-]+\.jpg$/i.test(url.pathname)) ? edgeTtl(url.pathname) : 0;
    const store = ttl && typeof caches !== 'undefined' ? caches.default : null;
    const key = store && new Request(here + url.pathname + (code ? '' : url.search));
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
    if (code) out.headers.set('Cache-Control', 'no-cache'); // el equipo pregunta en cada apertura (la copia de Cloudflare responde)
    return out;
  },
};
