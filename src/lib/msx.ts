// MPX Station: la app abierta desde Media Station X (el Worker la abre con ?msx=1).
const g: any = globalThis;

export function fromMsx(): boolean {
  return /[?&]msx=1(?:&|$)/.test(String(g.location?.search || ''));
}

// La app solo arranca abierta por Media Station X (igual que el Worker): ?msx=1 y venida de msx.benzac.de, o un
// televisor cuyo MSX no manda la dirección de origen. En la computadora de pruebas (localhost) arranca siempre.
const TV_UA = /VIDAA|Hisense|SMART-?TV|SmartTV|Tizen|Web0S|webOS|NetCast|AFT[A-Z]|BRAVIA|Android TV|GoogleTV|CrKey|AppleTV|HbbTV|Roku|PhilipsTV|Opera TV/i;
export function openedByMsx(search: string, referrer: string, ua: string, host = ''): boolean {
  if (/^(localhost|127\.0\.0\.1)$/i.test(host)) return true;
  if (!/[?&]msx=1(?:&|$)/.test(search)) return false;
  if (referrer) return /^https?:\/\/msx\.benzac\.de\//i.test(referrer);
  return TV_UA.test(ua);
}

// «Cerrar parámetro»: vuelve a MSX (la misma dirección desde la que abrió la app, con sus datos del equipo) y le abre
// su panel Settings › Start Parameter, donde «Reset» quita MPX Player del inicio de MSX.
export function msxSettingsUrl(referrer: string): string {
  const base = /^https?:\/\/msx\.benzac\.de\//i.test(referrer) ? referrer.split('#')[0] : 'http://msx.benzac.de/';
  const menu = { headline: 'MPX Player', action: 'settings:start', menu: [{ label: 'MPX Player', data: { type: 'list', items: [] } }] };
  const clean = base.replace(/([?&])start=[^&]*&?/, '$1').replace(/[?&]$/, '');
  return clean + (clean.includes('?') ? '&' : '?') + 'start=menu:json:' + btoa(JSON.stringify(menu));
}

export function closeMsxParam(): void {
  g.location.href = msxSettingsUrl(String(g.document?.referrer || ''));
}
