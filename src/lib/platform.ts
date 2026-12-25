// Datos del televisor en Media Station X: en un Hisense, id del equipo, modelo y versión, con las funciones Hisense_* que su navegador
// pone en la página (Hisense_GetDeviceID, Hisense_GetModelName, Hisense_GetFirmWareVersion,
// Hisense_GetOSVersion). Se piden una vez al abrir. En un navegador común (pruebas) no existen y todo vuelve vacío.
import { sha256 } from '@noble/hashes/sha256';

const g = globalThis as any;

let udid = '';
let model = '';
let os = '';

// ¿la app corre en el navegador de un televisor? (las funciones Hisense_* o el navegador de un Hisense)
export function onTvBrowser(): boolean {
  if (typeof g.Hisense_GetOSVersion === 'function' || typeof g.Hisense_GetDeviceID === 'function') return true;
  try {
    return /VIDAA|Hisense/i.test(String(g.navigator?.userAgent || ''));
  } catch {
    return false;
  }
}

// ¿el navegador es el de un televisor o un aparato de TV (no un celular ni una computadora)? Por su nombre (userAgent):
// LG webOS, Samsung Tizen, Titan OS (Philips, JVC…), Sony, Panasonic, TCL, Vewd / HbbTV, Fire TV, Android TV, Google TV…
const TV_UA = /SmartTV|SMART-TV|Smart-TV|HbbTV|Titan ?OS|Tizen|Web0S|webOS|NetCast|NETTV|Philips|BRAVIA|Panasonic|Viera|\bTCL\b|Vewd|OPR\/.*TV|Opera TV|Foxxum|Zeasn|Whale|SmartHub|AFT[A-Z]|Fire ?TV|Android TV|GoogleTV|Google TV|\bTV\b|CrKey|AppleTV/i;
export function onSmartTv(): boolean {
  if (onTvBrowser()) return true;
  try {
    const ua = String(g.navigator?.userAgent || '');
    // un Android sin pantalla táctil es un televisor o un aparato de TV, aunque su nombre no lo diga (Whale OS y otras
    // marcas dan solo «Android» y el modelo): se trataba como celular y los canales no abrían
    return TV_UA.test(ua) || (/Android/i.test(ua) && g.navigator.maxTouchPoints === 0);
  } catch {
    return false;
  }
}

// una función Hisense_*: su texto ('' si no existe, falla o no contesta en 3 s). Algunas versiones devuelven una promesa
function hisense(name: string): Promise<string> {
  return new Promise(resolve => {
    let done = false;
    const end = (v: any) => {
      if (!done) {
        done = true;
        resolve(v === undefined || v === null ? '' : String(v).trim());
      }
    };
    try {
      const fn = g[name];
      if (typeof fn !== 'function') return end('');
      const r = fn.call(g);
      if (r && typeof r.then === 'function') r.then(end, () => end(''));
      else end(r);
      setTimeout(() => end(''), 3000);
    } catch {
      end('');
    }
  });
}

// se llama una vez antes de mostrar la app (web/index.tsx)
export async function initTv(): Promise<void> {
  const [id, name, fw, ver] = await Promise.all([
    hisense('Hisense_GetDeviceID'),
    hisense('Hisense_GetModelName'),
    hisense('Hisense_GetFirmWareVersion'),
    hisense('Hisense_GetOSVersion'),
  ]);
  // Hisense da su id; los demás equipos, el que MSX leyó del sistema (?did=, el complemento /msx/id.html del Worker)
  udid = id || msxDeviceId(String(g.location?.search || ''));
  model = name;
  os = ver || fw;
  // el televisor no dio su id esta vez: se le pide otra vez sin demorar la app (3 intentos más, cada 4 s). Con él, el
  // número al azar de esta apertura se cambia por el fijo (lib/deviceid.ts)
  if (!udid && typeof g.Hisense_GetDeviceID === 'function') retryUdid(3);
}

// id del equipo que manda el complemento de MSX: plataforma_id (letras, números y . : - _), si no, ''
export function msxDeviceId(search: string): string {
  const m = /[?&]did=([^&#]+)/.exec(search);
  let v = '';
  try {
    v = m ? decodeURIComponent(m[1]) : '';
  } catch {}
  return /^[\w.:-]{6,160}$/.test(v) ? v : '';
}

function retryUdid(left: number): void {
  setTimeout(async () => {
    if (udid) return;
    udid = await hisense('Hisense_GetDeviceID');
    if (!udid && left > 1) retryUdid(left - 1);
  }, 4000);
}

// MAC para el panel (AA:BB:CC:DD:EE:FF) armada con el id del televisor: la misma aunque se borren los datos de la app
export function tvMac(): string {
  if (!udid) return '';
  const h = sha256(new TextEncoder().encode('msx:' + udid));
  // MAC "local" (bit 0x02) y no multicast: no choca con la de ningún fabricante
  h[0] = (h[0] & 0xfc) | 0x02;
  return Array.from(h.slice(0, 6), b => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
}

// marca del equipo donde corre Media Station X (por su navegador): el panel guarda la línea como msx_<marca>
// («MSX Hisense», «MSX LG»…, includes/device_types.php). '' = no se reconoce: el panel la deja como Media Station X
const BRANDS: [RegExp, string, string][] = [
  [/VIDAA|Hisense/i, 'hisense', 'Hisense'],
  [/Tizen|SMART-TV.*Samsung|SamsungBrowser/i, 'samsung', 'Samsung'],
  [/Web0S|webOS|NetCast|LGE|\bLG\b/i, 'lg', 'LG'],
  [/BRAVIA|Sony/i, 'sony', 'Sony'],
  [/Philips|NETTV/i, 'philips', 'Philips'],
  [/Panasonic|Viera/i, 'panasonic', 'Panasonic'],
  [/\bTCL\b/i, 'tcl', 'TCL'],
  [/AFT[A-Z]|Fire ?TV|Silk/i, 'fire', 'Fire TV'],
  [/AppleTV|tvOS/i, 'apple', 'Apple TV'],
  [/Android/i, 'android', 'Android TV'],
];

function brand(): [string, string] {
  if (onTvBrowser()) return ['hisense', 'Hisense'];
  const ua = String(g.navigator?.userAgent || '');
  for (const [re, id, name] of BRANDS) if (re.test(ua)) return [id, name];
  return ['', ''];
}

export const tvBrand = (): string => brand()[0];

// lo que ve el panel en los reportes: MSX y la marca; el modelo del equipo solo si el equipo lo da
const label = (): string => (brand()[1] ? 'MSX ' + brand()[1] : 'Media Station X');

export function tvModel(): string {
  return label() + (model ? ' · ' + model : '');
}

export function tvOs(): string {
  return label() + (os ? ' · ' + os : '');
}
