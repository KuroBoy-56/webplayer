// BackHandler de React Native con el botón Atrás del control: el último que se registró contesta primero; si nadie lo
// usa, se sale de la app (como en Android TV).
type Handler = () => boolean | null | undefined;
const handlers: Handler[] = [];

// la salida que pide Whale TV (Back Behaviour): SmartTvA_API.exit() donde existe; si no, window.close()
export function exitApp(): void {
  try {
    const api = (globalThis as any).SmartTvA_API;
    if (api && typeof api.exit === 'function') return void api.exit();
  } catch {
    // sin SmartTvA_API
  }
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
