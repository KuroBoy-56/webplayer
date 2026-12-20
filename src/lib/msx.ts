// MPX Station: la app abierta desde Media Station X (el Worker la abre con ?msx=1).
const g: any = globalThis;

export function fromMsx(): boolean {
  return /[?&]msx=1(?:&|$)/.test(String(g.location?.search || ''));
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
