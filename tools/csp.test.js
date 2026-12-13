// La política de seguridad de config.xml: sin 'unsafe-inline' en style-src el televisor bloquea los estilos de
// react-native-web y la app sale sin diseño (1.7.9). Id y paquete no cambian nunca.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const xml = fs.readFileSync(path.join(__dirname, '..', 'tizen', 'config.xml'), 'utf8');
const csp = (xml.match(/<tizen:content-security-policy>([^<]+)</) || [])[1] || '';
const dir = name => (csp.split(';').map(s => s.trim()).find(s => s.startsWith(name + ' ')) || '');

test('config.xml declara la política y deja los estilos en línea', () => {
  assert.ok(csp, 'falta tizen:content-security-policy');
  assert.match(dir('style-src'), /'unsafe-inline'/);
  assert.match(dir('script-src'), /'self'/);
  assert.match(dir('connect-src'), /\*/);
  assert.doesNotMatch(dir('object-src'), /'none'/, 'AVPlay va en un <object>');
});

test('id y paquete de Samsung se conservan', () => {
  assert.match(xml, /<tizen:application id="MPXplayer0\.MPXPlayer" package="MPXplayer0"/);
});
