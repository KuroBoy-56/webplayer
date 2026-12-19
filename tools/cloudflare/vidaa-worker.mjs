// MPX Player · Worker del dominio de VIDAA (Media Station X).
// Variables (Settings › Variables and Secrets), nada de esto va escrito en el código:
//   ORIGIN        (Text)   https://<dominio del panel>/master   (la carpeta que tiene panel/ y vidaa/)
//   ORIGIN_SECRET (Secret) el mismo secreto que va en master/vidaa/.htaccess (solo letras y números, 32 o más)
// Rutas: /api/…  → <ORIGIN>/panel/api/… (la API del panel, como las apps)
//        todo lo demás → <ORIGIN>/vidaa/… (la app, con el secreto; sin él el hosting responde 403)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

export function target(origin, pathname, search) {
  const base = String(origin || '').replace(/\/+$/, '');
  if (!/^https:\/\/[^/]+/i.test(base) || pathname.includes('..')) return null;
  return base + (/^\/api\//i.test(pathname) ? '/panel' : '/vidaa') + pathname + search;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (!['GET', 'HEAD', 'POST'].includes(request.method)) {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD, POST, OPTIONS' } });
    }
    const url = new URL(request.url);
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
