// Entrada de Whale OS web: la misma app de Vega OS (src/) con react-native-web.
// primero lo que les falta a los televisores viejos (antes de evaluar cualquier otro módulo)
import './polyfills';
import { AppRegistry } from 'react-native-web';
import App from '../src/App';
import { initTv } from '../src/lib/platform';
import { installRemote } from './remote';
import { installDiag } from './diag';
import { installTouch } from './touch';

installRemote();
installDiag();
installTouch();
// el id del televisor (Whale TV) tiene que estar antes del primer check_mac
initTv().finally(() => {
  AppRegistry.registerComponent('mpx', () => App);
  AppRegistry.runApplication('mpx', { rootTag: document.getElementById('root') });
});
