// Diagnóstico en el televisor con la tecla amarilla (amarilla otra vez lo cierra): equipo, dirección de la app y lo
// último que falló (red, imágenes que no cargaron, títulos sin fondo). Sirve para saber por qué algo no se ve sin
// herramientas de programador. No muestra contraseñas ni tokens (src/lib/diag.ts los tapa).
import { diagNote, diagNotes } from '../src/lib/diag';
import { tvBrand } from '../src/lib/platform';
import { pagePanelApi } from '../src/lib/http';
import { APP_VERSION } from '../src/version';

const YELLOW = 405;
let box: HTMLDivElement | null = null;
let shown = 0;
let failed = 0;

function text(): string {
  return [
    'MPX Station ' + APP_VERSION + ' · diagnóstico (amarilla cierra)',
    'Equipo: ' + (tvBrand() || 'sin marca') + ' · ' + navigator.userAgent.slice(0, 120),
    `Pantalla: ${innerWidth}x${innerHeight} · página ${location.protocol}//${location.host}${location.pathname}`,
    'Panel: ' + (pagePanelApi() || 'sin dirección'),
    `Imágenes: ${shown} cargadas, ${failed} fallaron`,
    ...(diagNotes().length ? diagNotes() : ['Sin errores']),
  ].join('\n');
}

function toggle(): void {
  if (box) {
    box.remove();
    box = null;
    return;
  }
  box = document.createElement('div');
  const s = box.style;
  s.position = 'fixed';
  s.left = s.top = s.right = '30px';
  s.zIndex = '2147483647';
  s.background = 'rgba(0,0,0,0.92)';
  s.color = '#fff';
  s.font = '18px/1.35 sans-serif';
  s.padding = '20px';
  s.border = '3px solid #E50914';
  s.whiteSpace = 'pre-wrap';
  s.wordBreak = 'break-all';
  box.textContent = text();
  document.body.appendChild(box);
}

export function installDiag(): void {
  // las imágenes no avisan hacia arriba: se escuchan en la fase de captura
  window.addEventListener('load', e => {
    if ((e.target as HTMLElement)?.tagName === 'IMG') shown++;
  }, true);
  window.addEventListener('error', e => {
    const el = e.target as HTMLImageElement;
    if (el && el.tagName === 'IMG') {
      failed++;
      diagNote('Imagen no cargó: ' + String(el.currentSrc || el.src).slice(0, 110));
    } else if ((e as ErrorEvent).message) {
      diagNote('Error JS: ' + (e as ErrorEvent).message);
    }
  }, true);
  window.addEventListener('unhandledrejection', (e: any) => diagNote('Promesa: ' + String(e.reason?.message || e.reason).slice(0, 100)));
  document.addEventListener('keydown', e => {
    if (e.keyCode === YELLOW) {
      e.preventDefault();
      e.stopPropagation();
      toggle();
    }
  }, true);
}
