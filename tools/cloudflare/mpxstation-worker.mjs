// MPX Player · Worker de MPX Station (Media Station X, en cualquier equipo: VIDAA, Samsung, LG, Android TV…).
// Variables (Settings › Variables and Secrets), nada de esto va escrito en el código:
//   ORIGIN        (Text)   https://<dominio del panel>/master   (la carpeta que tiene panel/ y mpxstation/)
//   ORIGIN_SECRET (Secret) el mismo secreto que va en master/mpxstation/.htaccess (solo letras y números, 32 o más)
// Rutas: /msx/start.json → lo arma el Worker: MSX abre al instante la app MPX Player de https://<este dominio>/
//        /api/…  → <ORIGIN>/panel/api/… (la API del panel, como las apps)
//        todo lo demás → <ORIGIN>/mpxstation/… (la app, con el secreto; sin él el hosting responde 403)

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

// Lo que pide MSX al configurar el «Start Parameter» (solo se escribe este dominio): al iniciar MSX abre sola la app en
// la misma ventana (Ajustes › «Cerrar parámetro» de la app lleva al panel Start Parameter de MSX para quitarla). Apaga
// la confirmación de enlaces de MSX (si no, pregunta «Link Validation» cada vez) y usa el mismo http/https con que MSX
// pidió este archivo: casi todo el video IPTV es http y una página https no lo abre.
export function startObject(host, proto = 'https:') {
  const app = (proto === 'http:' ? 'http://' : 'https://') + host + '/?msx=1';
  const open = '[settings:validate_links:0|link:' + app + ']';
  const menu = {
    headline: 'MPX Player',
    action: open,
    menu: [{
      icon: 'play-circle-outline',
      label: 'MPX Player',
      data: { type: 'pages', headline: 'MPX Player', pages: [{ items: [
        { type: 'button', layout: '0,0,12,6', icon: 'play-circle-outline', title: 'Abrir MPX Player', titleFooter: 'OK para entrar', action: open },
      ] }] },
    }],
  };
  return {
    name: 'MPX Player',
    version: '1.0.0',
    parameter: 'menu:json:' + btoa(JSON.stringify(menu)),
    launcher: { icon: 'play-circle-outline', color: 'msx-black-soft' },
  };
}

// La página de la app solo se entrega a Media Station X: la abre con ?msx=1 desde msx.benzac.de (Referer). Si el
// equipo no manda Referer (MSX empaquetado en algunos televisores) basta con que sea un televisor. Un navegador que
// escribe la dirección recibe el aviso. shortcut: se puede imitar a mano (no es seguridad, la línea y el panel siguen
// pidiendo usuario y contraseña); si hiciera falta más, un token firmado en start.json.
const TV_UA = /VIDAA|Hisense|SMART-?TV|SmartTV|Tizen|Web0S|webOS|NetCast|AFT[A-Z]|BRAVIA|Android TV|GoogleTV|CrKey|AppleTV|HbbTV|Roku|PhilipsTV|Opera TV/i;
export function fromMsx(url, referer, ua) {
  if (!/[?&]msx=1(?:&|$)/.test(url.search)) return false;
  if (referer) return /^https?:\/\/msx\.benzac\.de\//i.test(referer);
  return TV_UA.test(ua || '');
}
const ONLY_MSX = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
  '<title>MPX Player</title></head><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;' +
  'background:#141414;color:#fff;font:20px system-ui,sans-serif;text-align:center"><p>MPX Player solo funciona dentro de ' +
  '<b>Media Station X</b>.<br><span style="color:#aaa;font-size:16px">This page only works in Media Station X.</span></p></body></html>';

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (!['GET', 'HEAD', 'POST'].includes(request.method)) {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD, POST, OPTIONS' } });
    }
    const url = new URL(request.url);
    if (url.pathname === '/msx/start.json') {
      return new Response(JSON.stringify(startObject(url.host, url.protocol)), {
        headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
    if (/^\/(?:index\.html)?$/i.test(url.pathname) && !fromMsx(url, request.headers.get('referer'), request.headers.get('user-agent'))) {
      return new Response(ONLY_MSX, { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    const to = target(env.ORIGIN, url.pathname, url.search);
    if (!to || typeof env.ORIGIN_SECRET !== 'string' || env.ORIGIN_SECRET.length < 32) {
      return new Response('Worker sin configurar (ORIGIN / ORIGIN_SECRET)', { status: 500, headers: { 'Cache-Control': 'no-store' } });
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
    return out;
  },
};
