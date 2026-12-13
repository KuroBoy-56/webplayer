// Diagnóstico visual en el televisor (sin Web Inspector): un cuadro con lo que el equipo informa (pantalla, raíz,
// estilos de react-native-web, bloqueos de la política de seguridad y errores de JS). Sale solo cuando algo
// impide dibujar la app y con la tecla amarilla del control en cualquier momento; amarilla otra vez lo cierra.
// Solo usa element.style (lo que la política de seguridad nunca bloquea).
const YELLOW = 405;
const notes: string[] = [];

function note(s: string): void {
  if (notes.length < 12) notes.push(s.slice(0, 160));
}

export function diagInfo(): string[] {
  const w = window as any;
  const root = document.getElementById('root');
  const r = root ? root.getBoundingClientRect() : null;
  const st = document.getElementById('react-native-stylesheet') as HTMLStyleElement | null;
  let rules = 'sin hoja de estilos';
  try {
    if (st && st.sheet) rules = (st.sheet as CSSStyleSheet).cssRules.length + ' reglas';
  } catch {
    rules = 'sin acceso';
  }
  const vv = w.visualViewport;
  return [
    'MPX Player · diagnóstico (tecla amarilla cierra)',
    'Equipo: ' + navigator.userAgent,
    `Pantalla: ${innerWidth}x${innerHeight} · dpr ${devicePixelRatio} · screen ${screen.width}x${screen.height}` +
      (vv ? ` · visualViewport ${Math.round(vv.width)}x${Math.round(vv.height)}` : ' · sin visualViewport'),
    'Raíz: ' + (r ? `${Math.round(r.width)}x${Math.round(r.height)} en ${Math.round(r.left)},${Math.round(r.top)}` : 'no existe') +
      ` · ResizeObserver ${typeof w.ResizeObserver === 'function' ? 'sí' : 'no'} · AVPlay ${w.webapis?.avplay ? 'sí' : 'no'}`,
    'Estilos react-native-web: ' + rules,
    ...(notes.length ? notes : ['Sin bloqueos ni errores']),
  ];
}

// algo impide dibujar la app: la política bloqueó estilos o react-native-web no tiene reglas
function broken(): boolean {
  const st = document.getElementById('react-native-stylesheet') as HTMLStyleElement | null;
  let rules = 0;
  try {
    rules = st?.sheet ? (st.sheet as CSSStyleSheet).cssRules.length : 0;
  } catch {
    // sin acceso a la hoja
  }
  return rules === 0 || notes.some(n => n.indexOf('style-src') >= 0);
}

let box: HTMLDivElement | null = null;

function toggle(show: boolean): void {
  if (!show) {
    box?.parentNode?.removeChild(box);
    box = null;
    return;
  }
  if (!box) {
    box = document.createElement('div');
    const s = box.style;
    s.position = 'fixed';
    s.left = '40px';
    s.top = '40px';
    s.right = '40px';
    s.zIndex = '2147483647';
    s.background = 'rgba(0,0,0,0.92)';
    s.color = '#fff';
    s.font = '22px/1.4 sans-serif';
    s.padding = '24px';
    s.border = '3px solid #E50914';
    s.whiteSpace = 'pre-wrap';
    document.body.appendChild(box);
  }
  box.textContent = diagInfo().join('\n');
}

export function installDiag(): void {
  document.addEventListener('securitypolicyviolation', (e: any) => note(`Política bloqueó ${e.violatedDirective || e.effectiveDirective}: ${e.blockedURI || 'en línea'}`));
  window.addEventListener('error', e => note('Error JS: ' + (e.message || '') + (e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : '')));
  window.addEventListener('unhandledrejection', (e: any) => note('Promesa sin atrapar: ' + String(e.reason?.message || e.reason)));
  document.addEventListener('keydown', e => {
    if (e.keyCode === YELLOW) toggle(!box);
  }, true);
  setTimeout(() => {
    if (broken()) toggle(true);
  }, 6000);
}
