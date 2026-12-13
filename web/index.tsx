// Entrada de la app de Tizen: la misma app de Vega OS (src/) con react-native-web.
// primero lo que les falta a los televisores viejos (antes de evaluar cualquier otro módulo)
import './polyfills';
import { installDiag } from './diag';
import { AppRegistry } from 'react-native-web';
import App from '../src/App';
import { installRemote } from './remote';

installDiag();
installRemote();
AppRegistry.registerComponent('mpx', () => App);
AppRegistry.runApplication('mpx', { rootTag: document.getElementById('root') });
