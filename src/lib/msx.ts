// MPX Station: la app abierta desde Media Station X (el Worker la abre con ?msx=1).
const g: any = globalThis;

export function fromMsx(): boolean {
  return /[?&]msx=1(?:&|$)/.test(String(g.location?.search || ''));
}

// La app solo arranca abierta por Media Station X: ?msx=1, que pone el menú de MSX. La seguridad fuerte está en el
// Worker (la página y app.js solo se entregan con la llave firmada del arranque o el permiso de 24 h): la app de MSX
// en iPhone, Android o un televisor manda distintas cabeceras y dirección de origen, así que aquí no se miran.
// En la computadora de pruebas (localhost) arranca siempre.
export function openedByMsx(search: string, _referrer: string, _ua: string, host = ''): boolean {
  if (/^(localhost|127\.0\.0\.1)$/i.test(host)) return true;
  return /[?&]msx=1(?:&|$)/.test(search);
}

// «Cerrar parámetro»: vuelve a MSX (la misma dirección desde la que abrió la app, con sus datos del equipo) y le abre
// su panel Settings › Start Parameter, donde «Reset» quita MPX Player del inicio de MSX.
export function msxSettingsUrl(referrer: string, action = 'settings:start'): string {
  const base = /^https?:\/\/msx\.benzac\.de\//i.test(referrer) ? referrer.split('#')[0] : 'http://msx.benzac.de/';
  const menu = { headline: 'MPX Player', action, menu: [{ label: 'MPX Player', data: { type: 'list', items: [] } }] };
  const clean = base.replace(/([?&])start=[^&]*&?/, '$1').replace(/[?&]$/, '');
  return clean + (clean.includes('?') ? '&' : '?') + 'start=menu:json:' + btoa(JSON.stringify(menu));
}

// «Salir»: vuelve a MSX con su acción «exit», que cierra Media Station X (LG, Samsung… no cierran la página con
// window.close). Volver atrás a MSX no sirve: su menú abre MPX Player solo otra vez.
export function exitMsx(): void {
  g.location.href = msxSettingsUrl(String(g.document?.referrer || ''), 'exit');
}

export function closeMsxParam(): void {
  g.location.href = msxSettingsUrl(String(g.document?.referrer || ''));
}
