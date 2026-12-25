// Entrada de MPX Station (Media Station X): la misma app de Vega OS (src/) con react-native-web.
// primero lo que les falta a los televisores viejos (antes de evaluar cualquier otro módulo)
import './polyfills';
import { AppRegistry } from 'react-native-web';
import App from '../src/App';
import { initTv } from '../src/lib/platform';
import { installRemote } from './remote';
import { installDiag } from './diag';
import { installTouch } from './touch';
import { openedByMsx } from '../src/lib/msx';

if (!openedByMsx(location.search, document.referrer, navigator.userAgent, location.hostname)) {
  // abierta fuera de Media Station X (un navegador, otra dirección): no arranca nada
  document.body.innerHTML =
    '<p style="position:fixed;inset:0;margin:0;display:flex;align-items:center;justify-content:center;background:#141414;color:#fff;font:28px sans-serif;text-align:center">' +
    'MPX Player solo funciona dentro de Media Station X.</p>';
} else {
  installRemote();
  installDiag();
  installTouch();
  // el id del televisor (Hisense_GetDeviceID) tiene que estar antes del primer check_mac
  initTv().finally(() => {
    AppRegistry.registerComponent('mpx', () => App);
    AppRegistry.runApplication('mpx', { rootTag: document.getElementById('root') });
  });
}
