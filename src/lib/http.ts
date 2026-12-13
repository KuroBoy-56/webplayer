// Peticiones HTTP con tiempo límite.
import { dnsChoice, viaDns } from './securedns';

export type HttpResult = { code: number; body: string; ok: boolean };

// Sin «Vega/» en la identificación: es la firma de un escáner de vulnerabilidades y el cortafuegos del hosting
// (Hostinger / LiteSpeed) responde 403 a todo pedido que la lleve (panel sin servidores, sin carátulas ni nada).
export const UA = 'LatMpxFireTV/1.0 (Fire TV; Vega OS)';

// noDns: el panel no usa el botón DNS (va solo por su dominio, https y luego http)
type HttpOpts = { method?: string; body?: string; type?: string; timeout?: number; signal?: AbortSignal; noDns?: boolean };

// sin conexión con el DNS de la red: se prueba la IP que da el DNS elegido (botón DNS). Con «Automático» solo si
// falló enseguida (nombre no encontrado o bloqueado), no tras agotar el tiempo: así un servidor caído no tarda el doble
export async function http(url: string, opts: HttpOpts = {}): Promise<HttpResult> {
  const t0 = Date.now();
  const r = await send(url, opts);
  if (r.code !== 0 || opts.signal?.aborted || opts.noDns) return r;
  if (!dnsChoice().endpoint && Date.now() - t0 >= (opts.timeout || 15000) - 100) return r;
  const alt = await viaDns(url);
  return alt ? send(alt, opts) : r;
}

async function send(url: string, opts: HttpOpts): Promise<HttpResult> {
  if (opts.signal?.aborted) return { code: 0, body: '', ok: false };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout || 15000);
  const onAbort = () => ctrl.abort();
  opts.signal?.addEventListener('abort', onAbort);
  try {
    const headers: Record<string, string> = { Accept: 'application/json, text/plain, */*', 'User-Agent': UA };
    if (opts.type) headers['Content-Type'] = opts.type;
    const r = await fetch(url, { method: opts.method || 'GET', body: opts.body, headers, signal: ctrl.signal });
    const body = await r.text();
    // 3.3.1: fetch (whatwg-fetch) baja la respuesta como Blob nativo y lo suelta recién cuando Hermes recoge el objeto,
    // que pesa poco en JavaScript: las listas del catálogo (decenas de MB cada una) se quedaban fuera del montón
    try {
      (r as any)._bodyBlob?.close?.();
    } catch {
      // sin Blob (web, Node): nada que soltar
    }
    return { code: r.status, body, ok: r.status >= 200 && r.status < 300 };
  } catch {
    return { code: 0, body: '', ok: false };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

export function json<T = any>(r: HttpResult): T | null {
  if (!r.body) return null;
  try {
    return JSON.parse(r.body) as T;
  } catch {
    return null;
  }
}

export function formBody(fields: Record<string, string>): string {
  return Object.keys(fields)
    .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(fields[k]))
    .join('&');
}
