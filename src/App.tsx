// La pila conserva el historial. Se montan la raíz y las dos pantallas recientes, más el reproductor cuando se abre.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Image, LayoutChangeEvent, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useTVEventHandler } from '@amazon-devices/react-native-kepler';
import { noteKey } from './lib/keyidle';
import { fetchAlert, PanelAlert } from './api/alerts';
import AlertDialog from './components/AlertDialog';
import { ProfileEnterLayer } from './components/ProfileEnter';
import { Logo } from './components/ui';
import { clearStoredCache, whenNotPlaying } from './lib/cacheclear';
import { onLangChange, t } from './lib/i18n';
import { clearDnsCache } from './lib/securedns';
import { loadStorage } from './lib/storage';
import { prepareDeviceId } from './lib/deviceid';
import { applyBrand, distChoice, features, onTenantProblem, tenantCode } from './lib/tenant';
import { Nav, NavContext, Route } from './nav';
import Actor from './screens/Actor';
import Detail from './screens/Detail';
import Distributor, { TenantRetry } from './screens/Distributor';
import Grid from './screens/Grid';
import Explore from './screens/Explore';
import Lists from './screens/Lists';
import Login from './screens/Login';
import Main from './screens/Main';
import Player from './screens/Player';
import PlayerLive from './screens/PlayerLive';
import Profiles from './screens/Profiles';
import Review from './screens/Review';
import { clearSportsCache } from './screens/Sports';
import { clearTmdbCache } from './api/tmdb';
import { resetEngine } from './api/media';
import { onLoginUnreachable, setStreamFlip } from './api/xtream';
import { bindReportContext, installCrashReporter, reportError, reportPreviousRun, setRecover } from './api/report';
import ScreenGuard from './components/ScreenGuard';
import { bbClose, bbStep } from './lib/blackbox';
import { startRunTrace, setRunTraceActive, traceRoute, traceMemoryWarning, traceAway, noteAwayExit } from './lib/runtrace';
import { awayAction, AWAY_MS } from './lib/away';
import { dropReturn, stopLivePreview, waitPlayersClosed } from './player/preview-session';
import { Behind, ImagesOff } from './components/ChainImage';
import { clearImageMemory } from './lib/imagememory';
import { clearImageSources } from './lib/images';
import { catalog } from './data/catalog';
import { notePressure } from './player/membudget';
import { freeMp4Memory } from './player/mp4mse';
import { checkTenant, deviceId, getState, Guard, loadCatalog, loadCloud, logout, pauseCatalogLoad, restartClean, restoreSession, resumeCatalog, showNotice, tenantCheckDue, useAppSelector, setAlertOpen } from './state';
import { deviceBlocked, deviceSync, onCacheClear, panelAnswered, panelCheckMac, panelLineGone, registerPending, sessionVerdict } from './api/panel';

// errores al panel (Errores de las apps): cierres de JavaScript y fallos de reproducción
installCrashReporter();
// inicio de sesión: ninguna DNS contestó (docs/LOGIN-SERVIDORES.md del panel)
onLoginUnreachable(d => reportError('network', 'Login: ningún servidor contestó', d, 'login'));
bindReportContext(() => {
  const s = getState().session;
  return { device: deviceId(), user: s?.user || '', server: s?.base || '' };
});
import { alpha, C, onScaleChange, px, setLayoutSize, themed } from './theme';

const Screen = React.memo(function Screen({ route, active }: { route: Route; active: boolean }) {
  switch (route.name) {
    case 'distributor':
      return <Distributor message={route.message} />;
    case 'tenant_retry':
      return <TenantRetry message={route.message} />;
    case 'login':
      return <Login />;
    case 'main':
      return <Main active={active} />;
    case 'profiles':
      return <Profiles from={route.from} manage={!!route.manage} active={active} />;
    case 'lists':
      return <Lists active={active} />;
    case 'detail':
      return <Detail item={route.item} active={active} />;
    case 'actor':
      return <Actor personId={route.personId} name={route.actorName} active={active} />;
    case 'grid':
      return <Grid title={route.title} mode={route.mode} keyName={route.key} kind={route.kind} active={active} />;
    case 'explore':
      return <Explore active={active} init={route.init} />;
    case 'player':
      // canales en vivo: la pantalla grande de la 2.0.17 (PlayerLive); películas y series: Player
      return route.params.kind === 'live' ? <PlayerLive params={route.params} /> : <Player params={route.params} />;
    case 'review':
      return <Review data={route.data} />;
  }
});

// aviso corto encima de todas las pantallas (p. ej. "No disponible en la DEMO")
function Notice() {
  const notice = useAppSelector(x => x.notice);
  if (!notice) return null;
  return (
    <View style={s.notice} pointerEvents="none">
      <Text style={s.noticeText}>{notice}</Text>
    </View>
  );
}

// La raíz se vuelve a montar tras el borrado de caché que pide el panel (Vega no puede relanzar la app)
export default function Root() {
  const [boot, setBoot] = useState(0);
  useEffect(() => {
    onCacheClear(() => whenNotPlaying(() => {
      showNotice(t('Tu proveedor actualizó la aplicación. Se borrará la caché y se reiniciará.'));
      setTimeout(() => {
        clearStoredCache();
        // Tizen / webOS (react-native-web): arranque en frío
        const loc = (globalThis as any).location;
        if (typeof loc?.reload === 'function') {
          loc.reload();
          return;
        }
        // Vega: se vacía lo que queda en memoria y la app arranca otra vez (entra sola como siempre)
        logout();
        clearTmdbCache();
        clearImageMemory();
        clearImageSources();
        clearSportsCache();
        resetEngine();
        clearDnsCache();
        setStreamFlip(false);
        setBoot(b => b + 1);
      }, 3000);
    }));
  }, []);
  // 3.2.9: 15 min o más fuera = la app muerta (lib/away.ts). En segundo plano se suelta lo que trabaja y a los 15 min se
  // cierra el proceso; si ese temporizador no corrió, al volver se desmonta todo, se espera a que los reproductores se
  // suelten y se monta otra vez desde el principio (como al abrirla), con las listas IPTV ya bajadas
  const [down, setDown] = useState(false);
  useEffect(() => {
    let since = 0;
    let exitTimer: ReturnType<typeof setTimeout> | undefined;
    const sub = AppState.addEventListener('change', st => {
      if (st === 'background') {
        if (since) return;
        since = Date.now();
        pauseCatalogLoad();
        dropReturn();
        void stopLivePreview();
        exitTimer = setTimeout(() => {
          noteAwayExit(Math.round((Date.now() - since) / 60000));
          BackHandler.exitApp();
        }, AWAY_MS);
      } else if (st === 'active' && since) {
        const ms = Date.now() - since;
        since = 0;
        if (exitTimer) clearTimeout(exitTimer);
        if (awayAction(ms) === 'keep') {
          resumeCatalog();
          return;
        }
        traceAway('arranque limpio tras ' + Math.round(ms / 60000) + ' min fuera');
        bbClose();
        restartClean();
        setDown(true);
      }
    });
    return () => {
      sub.remove();
      if (exitTimer) clearTimeout(exitTimer);
    };
  }, []);
  // ya desmontado todo (los reproductores registraron su cierre): se espera a que terminen y se arranca de cero
  useEffect(() => {
    if (!down) return;
    let alive = true;
    stopLivePreview()
      .then(() => waitPlayersClosed(15000))
      .then(() => {
        if (!alive) return;
        setBoot(b => b + 1);
        setDown(false);
      });
    return () => {
      alive = false;
    };
  }, [down]);
  return down ? <View style={{ flex: 1, backgroundColor: '#000' }} /> : <App key={boot} />;
}

function App() {
  const [stack, setStack] = useState<Route[] | null>(null);
  // pantalla de inicio: fondo y logo del distribuidor (o los de la app con Omitir). null = aún no se
  // sabe el distribuidor: solo el fondo. Sin distribuidor elegido no hay pantalla de inicio: lo primero
  // es el número de distribuidor (como Roku)
  const [splash, setSplash] = useState<boolean | null>(null);
  // cambia cuando cambian los colores o el idioma: se vuelven a montar las pantallas con los nuevos
  // estilos y textos
  const [skin, setSkin] = useState(0);
  useEffect(() => onLangChange(() => setSkin(k => k + 1)), []);
  useEffect(() => onScaleChange(() => setSkin(k => k + 1)), []);
  // nada se dibuja hasta medir la pantalla (la escala sale de ese tamaño)
  const [sized, setSized] = useState(false);
  const onRootLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setLayoutSize(width, height);
    if (width > 0) setSized(true);
  }, []);

  useEffect(() => {
    const started = Date.now();
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // (2.1.6: el identificador del equipo que no cambia al reinstalar, antes de la primera pantalla; 2.5.0: y el número
    // que el panel tiene registrado para este equipo, para que la primera pantalla ya muestre el definitivo)
    loadStorage().then(prepareDeviceId).then(() => deviceSync().catch(() => {})).then(() => {
      if (!alive) return;
      // marca guardada del distribuidor antes de la primera pantalla
      applyBrand();
      const logged = restoreSession();
      const appState = AppState.currentState;
      startRunTrace(appState !== 'inactive' && appState !== 'background');
      reportPreviousRun();
      if (!distChoice()) setStack([{ name: 'distributor' }]);
      else setStack([logged ? { name: 'main' } : { name: 'login' }]);
      if (!distChoice()) {
        setSplash(false);
        return;
      }
      setSplash(true);
      // el logo se ve al menos un momento (la primera pantalla ya se arma debajo)
      timer = setTimeout(() => setSplash(false), Math.max(0, 1500 - (Date.now() - started)));
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      setRunTraceActive(state === 'active');
      if (state === 'active') reportPreviousRun();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (stack?.length) traceRoute(stack[stack.length - 1].name, stack.length);
  }, [stack]);

  // al entrar: catálogo y nube (progreso y Mi lista)
  const top = stack ? stack[0].name : '';
  // aviso del panel: una vez por arranque de la app y otra vez tras iniciar sesión
  const [alert, setAlert] = useState<PanelAlert | null>(null);
  const alertDone = useRef(false);
  // la campanita no baja su cartel encima del aviso del panel
  useEffect(() => setAlertOpen(!!alert), [alert]);
  useEffect(() => {
    const ses = getState().session;
    // en «¿Quién está viendo?» el catálogo ya se va cargando; Continuar viendo y Mi lista, con el perfil elegido
    if (top === 'profiles' && ses) loadCatalog();
    if (top === 'main' && ses) {
      loadCatalog();
      // 3.3.0: recién leído al elegir el perfil: no otra vez al entrar a Inicio
      loadCloud(60000);
      if (!alertDone.current) {
        alertDone.current = true;
        // el distribuidor puede tener los avisos apagados. 3.3.0: el aviso (con sus imágenes) unos segundos después de
        // que Inicio se dibuja, no junto con sus primeras carátulas
        if (features().alerts) setTimeout(() => {
          if (getState().session !== ses) return;
          fetchAlert(ses).then(a => {
            if (!a || getState().session !== ses) return;
            // la campanita se esconde en el mismo momento (no un render después, cuando ya tomó el foco)
            setAlertOpen(true);
            setAlert(a);
          }).catch(() => {});
        }, 4000);
      }
    } else if (top === 'login' || top === 'distributor') {
      alertDone.current = false;
      setAlert(null);
    }
  }, [top]);

  // el perfil elegido ya no existe (eliminado en otro equipo): otra vez «¿Quién está viendo?»
  const profileGone = useAppSelector(st => st.profileGone);
  useEffect(() => {
    if (profileGone && getState().session) setStack([{ name: 'profiles', from: 'start' }]);
  }, [profileGone]);

  // al volver a la app: Continuar viendo y Mi lista otra vez desde el panel (pudo verse en otra app)
  useEffect(() => {
    let last = Date.now();
    let lastPanel = Date.now();
    // si el dueño quitó la línea de este equipo, la demo venció o lo bloquearon, vuelve al inicio de sesión (solo
    // cuando el panel deja de dar una línea que antes dio: ver lineLost en api/panel.ts)
    // 2.1.3: una respuesta «sin línea» suelta se confirma a los 2 min (sessionVerdict). goneFor: la sesión que ya tuvo una
    let goneFor: unknown = null;
    const recheck = () => {
      lastPanel = Date.now();
      const ses = getState().session;
      panelCheckMac(deviceId(), true).then(ln => {
        if (!ses || getState().session !== ses) return;
        const v = sessionVerdict(!!ln, panelAnswered(), panelLineGone(), !!deviceBlocked(), goneFor === ses);
        if (v === 'keep') {
          if (ln) goneFor = null;
          else registerPending(deviceId(), ses.user);
        } else if (v === 'confirm') {
          goneFor = ses;
          lastPanel = Date.now() - 8 * 60000;
        } else {
          goneFor = null;
          logout();
          setStack([{ name: 'login' }]);
        }
      });
    };
    const sub = AppState.addEventListener('change', st => {
      if (st !== 'active' || !getState().session || Date.now() - last < 60000) return;
      last = Date.now();
      loadCloud();
      if (Date.now() - lastPanel >= 15 * 60000) recheck();
    });
    // la tele suele quedar encendida: la demo se corta a su hora y el panel se consulta cada 10 min
    const tick = setInterval(() => {
      const st = getState();
      // 3.2.9: en segundo plano no se sondea nada (al volver, el listener de arriba pregunta si hace falta)
      if (!st.session || AppState.currentState === 'background') return;
      if (st.demo && st.demoExpires > 0 && Date.now() / 1000 >= st.demoExpires) {
        logout();
        setStack([{ name: 'login' }]);
      } else if (Date.now() - lastPanel >= 10 * 60000) recheck();
    }, 30000);
    return () => {
      sub.remove();
      clearInterval(tick);
    };
  }, []);

  // 2.8.0: el sistema avisa que queda poca memoria (antes de cerrar la app por pasar de 420 MB): queda en la caja negra,
  // los lectores entregan la mitad por adelantado durante 3 minutos (membudget.ts) y se sueltan los índices guardados en
  // memoria que no se están usando
  useEffect(() => {
    const sub = AppState.addEventListener('memoryWarning', () => {
      traceMemoryWarning();
      notePressure();
      bbStep('aviso del sistema: memoria baja', true);
      freeMp4Memory();
      // 3.1.3: ya no se borran las carátulas en cada aviso (son cadenas diminutas; borrarlas devolvía todo a la copia lenta)
      clearTmdbCache();
      catalog.trimDerived();
      // suelta las imágenes decodificadas de RN (lo más pesado en memoria nativa)
      try { (Image as any).clearMemoryCache?.(); } catch {}
    });
    return () => sub.remove();
  }, []);

  // 2.6.4: un error de JavaScript o al dibujar una pantalla ya no cierra la app: aviso, se vuelve a la pantalla
  // anterior (el reproductor se cierra) y el error queda al panel (api/report.ts)
  const failScreen = useCallback((msg: string, at?: number) => {
    bbClose();
    showNotice(t('Ocurrió un error y se volvió atrás: {x}', { x: msg.slice(0, 90) }));
    setStack(st => {
      if (!st) return st;
      const i = at === undefined ? st.length - 1 : at;
      if (i > 0) return st.slice(0, i);
      // la primera pantalla: se vuelve a armar
      setSkin(k => k + 1);
      return st;
    });
  }, []);
  useEffect(() => {
    setRecover(msg => failScreen(msg));
  }, [failScreen]);

  const nav: Nav = useMemo(
    () => ({
      push: r => setStack(s => [...(s || []), r]),
      pop: () => setStack(s => (s && s.length > 1 ? s.slice(0, -1) : s)),
      reset: r => setStack([r]),
      rebrand: r => {
        if (applyBrand()) setSkin(k => k + 1);
        setStack([r]);
      },
    }),
    [],
  );

  // guardián del distribuidor: al abrir, al volver a la app, cada recheck_after segundos y
  // cuando el panel rechaza el número en progreso, EPG o deportes
  const stackRef = useRef<Route[] | null>(null);
  stackRef.current = stack;
  const ready = !!stack;
  useEffect(() => {
    if (!ready) return;
    const handle = (g: Guard) => {
      if (g.kind === 'wiped') nav.rebrand({ name: 'distributor', message: g.message });
      else if (g.kind === 'retry') nav.rebrand({ name: 'tenant_retry', message: g.message });
      else if (g.kind === 'ok' && g.changed) {
        // colores nuevos solo si no interrumpe (nada abierto encima); si no, al próximo inicio
        const st = stackRef.current;
        if (st && st.length === 1) {
          if (applyBrand()) setSkin(k => k + 1);
        }
      }
    };
    const run = () => {
      if (tenantCode()) checkTenant().then(handle).catch(() => {});
    };
    run();
    onTenantProblem(run);
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active' && tenantCheckDue()) run();
    });
    const timer = setInterval(() => AppState.currentState !== 'background' && tenantCheckDue() && run(), 15 * 60000);
    return () => {
      sub.remove();
      clearInterval(timer);
      onTenantProblem(() => {});
    };
  }, [ready, nav]);

  // cada tecla del control: lo que trabaja en segundo plano espera a que no se navegue (keyidle.ts)
  useTVEventHandler(() => noteKey());

  const onBack = useCallback(() => {
    if (stack && stack.length > 1 && stack[stack.length - 1].name !== 'player') {
      nav.pop();
      return true;
    }
    return false;
  }, [stack, nav]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
    return () => sub.remove();
  }, [onBack]);

  const playerOnTop = stack?.[stack.length - 1]?.name === 'player';
  const recent = playerOnTop ? 3 : 2;
  // mientras se lee lo guardado o se mide la pantalla: solo el fondo (aún no se sabe si hay un distribuidor)
  return (
    <View style={s.app} onLayout={onRootLayout}>
      {stack && sized ? (
        <NavContext.Provider value={nav}>
          <StatusBar hidden />
          <View key={skin} style={s.app}>
            {stack.map((r, i) => {
              // Volver un nivel conserva el foco y el estado del padre. El historial profundo
              // guarda solo los parámetros para reconstruir fichas antiguas al regresar.
              if (i > 0 && i < stack.length - recent) return null;
              const active = i === stack.length - 1;
              // 2.8.0: con el reproductor encima, lo de abajo sin carátulas ni fondos (memoria para el video)
              const underPlayer = !active && playerOnTop;
              // el reproductor tapa todo; lo de abajo se oculta para que el foco no se escape
              return (
                <View key={i + r.name} style={[StyleSheet.absoluteFill, !active && s.hidden]}>
                  <ImagesOff.Provider value={underPlayer}>
                  <Behind.Provider value={!active}>
                  <ScreenGuard
                    onError={(e, where) => {
                      const msg = String((e as any)?.message || e || 'Error');
                      reportError('crash', msg, String((e as any)?.stack || '') + '\n' + where, 'Pantalla ' + r.name);
                      failScreen(msg, i);
                    }}
                  >
                    <Screen route={r} active={active} />
                  </ScreenGuard>
                  </Behind.Provider>
                  </ImagesOff.Provider>
                </View>
              );
            })}
          </View>
          {splash !== false ? (
            <View style={[StyleSheet.absoluteFill, s.root]}>{splash ? <Logo size={300} /> : null}</View>
          ) : (
            <AlertDialog alert={alert} onClose={() => setAlert(null)} />
          )}
          {/* carga del perfil elegido: encima de las pantallas (al entrar, el avatar va a la barra de Inicio) */}
          <ProfileEnterLayer />
          <Notice />
        </NavContext.Provider>
      ) : null}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
    app: { flex: 1, backgroundColor: C.bg },
    hidden: { display: 'none' },
    notice: { position: 'absolute', bottom: px(120), alignSelf: 'center', maxWidth: px(1300), backgroundColor: alpha(C.bg2, 0.95), borderRadius: px(12), borderLeftWidth: px(6), borderLeftColor: C.red, paddingHorizontal: px(30), paddingVertical: px(16) },
    noticeText: { color: C.text, fontSize: px(28) },
  }),
);
