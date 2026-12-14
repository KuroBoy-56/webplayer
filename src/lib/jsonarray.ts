// 3.3.1: las listas del servidor IPTV (get_vod_streams, get_series, get_live_streams) son JSON de decenas de MB. Un solo
// JSON.parse traba el hilo de JavaScript varios segundos en un Fire TV Vega y el sistema cierra la app (reporte 3.2.9:
// murió en «¿Quién está viendo?» sin «hilo trabado» anotado: la traba nunca terminó). Aquí la lista se lee por trozos
// de ~512 KB cortados entre dos elementos («},{»), cediendo el turno cada ~30 ms. Un corte es bueno solo si el trozo es
// JSON válido: un «},{» dentro de un texto o de un objeto anidado deja el trozo inválido y se busca el siguiente.
const CHUNK = 512 * 1024;
const SLICE_MS = 30;
const MAX_MISSES = 20;

function whole(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const pause = () => new Promise<void>(r => setTimeout(r, 0));

/** igual que JSON.parse (null si no es JSON); null también si signal se cancela a mitad */
export async function parseJsonArray(text: string, signal?: AbortSignal, chunk = CHUNK): Promise<any> {
  const start = text.search(/\S/);
  if (start < 0) return null;
  if (text[start] !== '[' || text.length < chunk * 2) return whole(text);
  const out: any[] = [];
  const re = /\}\s*,\s*\{/g;
  let from = start + 1;
  let t0 = Date.now();
  for (;;) {
    if (signal?.aborted) return null;
    re.lastIndex = Math.min(from + chunk, text.length);
    let part: any[] | null = null;
    let next = -1;
    for (let misses = 0; ; misses++) {
      // shortcut: un elemento con muchos «},{» dentro (nunca visto en Xtream) se lee entero, como antes de 3.3.1
      if (misses > MAX_MISSES) return whole(text);
      const m = re.exec(text);
      if (!m) {
        // el final de la lista (trae su «]»)
        part = whole('[' + text.slice(from));
        break;
      }
      part = whole('[' + text.slice(from, m.index + 1) + ']');
      if (part) {
        next = m.index + m[0].length - 1; // el «{» del siguiente elemento
        break;
      }
    }
    if (!Array.isArray(part)) return whole(text);
    for (const x of part) out.push(x);
    if (next < 0) return out;
    from = next;
    if (Date.now() - t0 >= SLICE_MS) {
      await pause();
      t0 = Date.now();
    }
  }
}

// 3.3.3: solo el objeto `"info": {...}` de get_series_info, sin leer los episodios: el fondo de los destacados de Inicio
// pedía la serie entera (una novela de cientos de capítulos son MB) y su JSON.parse trababa el hilo (reporte 3.3.2:
// «hilo trabado 2.0s en main/home» después de la carga). check: que sea la cabecera de la serie y no la de un episodio;
// si no cuadra, la respuesta entera como antes.
export function jsonField(text: string, key: string, check: (o: any) => boolean, small = 262144): any {
  const whole = () => {
    try {
      const j = JSON.parse(text);
      return j && typeof j === 'object' ? j[key] : undefined;
    } catch {
      return undefined;
    }
  };
  if (text.length <= small) return whole();
  const m = new RegExp('"' + key + '"\\s*:\\s*\\{').exec(text);
  if (!m) return whole();
  const from = m.index + m[0].length - 1;
  let depth = 0;
  let inStr = false;
  // la cabecera son unos pocos KB: más de 1 MB sin cerrar no es ella
  for (let i = from; i < text.length && i - from < 1048576; i++) {
    const c = text.charCodeAt(i);
    if (inStr) {
      if (c === 92) i++; // \
      else if (c === 34) inStr = false; // "
    } else if (c === 34) inStr = true;
    else if (c === 123) depth++; // {
    else if (c === 125 && --depth === 0) {
      try {
        const o = JSON.parse(text.slice(from, i + 1));
        return check(o) ? o : whole();
      } catch {
        return whole();
      }
    }
  }
  return whole();
}
