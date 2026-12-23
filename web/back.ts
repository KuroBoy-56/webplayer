// BackHandler de React Native con el botón Atrás del control de Hisense: el último que se registró
// contesta primero; si nadie lo usa, se sale de la app (como en Android TV).
import { exitMsx, fromMsx } from '../src/lib/msx';
import { onTvBrowser } from '../src/lib/platform';

type Handler = () => boolean | null | undefined;
const handlers: Handler[] = [];

export function exitApp(): void {
  // Hisense: Hisense_Exit cierra la app y vuelve al inicio del televisor, si el navegador del
  // televisor la da a la página
  try {
    const exit = (globalThis as any).Hisense_Exit;
    if (typeof exit === 'function') return void exit();
  } catch {
    // sin Hisense_Exit
  }
  // en un Hisense window.close sí cierra Media Station X; su acción exit ahí dejaba al cliente en los ajustes de MSX
  if (fromMsx() && !onTvBrowser()) return exitMsx();
  window.close();
}

export const BackHandler = {
  addEventListener(_event: 'hardwareBackPress', h: Handler) {
    handlers.push(h);
    return {
      remove() {
        const i = handlers.lastIndexOf(h);
        if (i >= 0) handlers.splice(i, 1);
      },
    };
  },
  exitApp,
};

export function pressBack(): void {
  for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i]()) return;
  exitApp();
}
