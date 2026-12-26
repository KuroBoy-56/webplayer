// Datos del televisor con Whale OS: el id del equipo, la marca y la versión, con el script oficial de Whale TV (Device info
// API, developer.whaletv.com). Se pide una vez al abrir. En un navegador común (pruebas) todo vuelve vacío.
import { sha256 } from '@noble/hashes/sha256';

const g = globalThis as any;
const SDK = 'https://cache.zeasn.tv/webstatic/homepage_web/deviceinfo/zeasn_deviceInfo_sdk.js';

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
const TV_UA = /WhaleTV|WhaleOS|SignOn\/|SmartTvA|Tbrowser|CE-HTML|SmartTV|SMART-TV|Smart-TV|HbbTV|Titan ?OS|Tizen|Web0S|webOS|NetCast|NETTV|Philips|BRAVIA|Panasonic|Viera|\bTCL\b|Vewd|OPR\/.*TV|Opera TV|Foxxum|Zeasn|Whale|SmartHub|AFT[A-Z]|Fire ?TV|Android TV|GoogleTV|Google TV|\bTV\b|CrKey|AppleTV/i;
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

const known = (v: any): string => {
  const s = v === undefined || v === null ? '' : String(v).trim();
  return /^(unknown|undefined|null)$/i.test(s) ? '' : s;
};

// id que sirve para armar la MAC. «zeasn_…» no: el script lo inventa al azar cuando el televisor no da el suyo
export function whaleDeviceId(v: any): string {
  const s = known(v);
  return s.length >= 6 && s.length <= 200 && !/^zeasn_/i.test(s) && !/^(.)\1*$/.test(s.replace(/[^\w]/g, '')) ? s : '';
}

function take(d: any): void {
  const p = (d && d.Product) || {};
  const c = (d && d.Channel) || {};
  // si el televisor lo da tarde, el número al azar de esta apertura se cambia por el fijo (lib/deviceid.ts)
  udid = whaleDeviceId(p.deviceID) || whaleDeviceId(p.deviceId);
  model = [known(c.brand), known(p.platform)].filter(Boolean).join(' ');
  os = known(p.firmwareVersion);
}

// se llama una vez antes de mostrar la app (web/index.tsx): espera el id hasta 4 s y abre igual sin él
export function initTv(): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, 4000);
    try {
      const s = g.document.createElement('script');
      s.src = SDK;
      s.onerror = () => resolve();
      s.onload = () => {
        try {
          g.onDeviceInfoReady((d: any) => {
            try {
              take(d && d.Product ? d : g.DeviceInfo);
            } catch {}
            resolve();
          });
        } catch {
          resolve();
        }
      };
      g.document.head.appendChild(s);
    } catch {
      resolve();
    }
  });
}

// MAC para el panel (AA:BB:CC:DD:EE:FF) armada con el id del televisor: la misma aunque se borren los datos de la app
export function tvMac(): string {
  if (!udid) return '';
  const h = sha256(new TextEncoder().encode('whale:' + udid));
  // MAC "local" (bit 0x02) y no multicast: no choca con la de ningún fabricante
  h[0] = (h[0] & 0xfc) | 0x02;
  return Array.from(h.slice(0, 6), b => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
}

// el panel guarda la línea como whale_web («Whale OS (web)», includes/device_types.php); el APK queda como «Whale OS»
export const tvBrand = (): string => 'web';

export function tvModel(): string {
  return 'Whale OS web' + (model ? ' · ' + model : '');
}

export function tvOs(): string {
  return 'Whale OS web' + (os ? ' · ' + os : '');
}
