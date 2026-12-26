// Quién abre los canales y las películas en cada equipo (web/shims/w3cmedia.tsx, src/lib/platform.ts)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const code = esbuild.buildSync({
  stdin: { contents: "export { VideoPlayer, honestPlaying } from './web/shims/w3cmedia'; export { onSmartTv } from './src/lib/platform';", resolveDir: root, loader: 'ts' },
  bundle: true, format: 'cjs', platform: 'node', write: false, jsx: 'automatic', logLevel: 'error', external: ['react', 'react-native-web', 'react-dom'],
}).outputFiles[0].text;

// un <video> nuevo como lo crea la app en ese equipo
function on({ ua, touch, hls, mse = true, hisense = false }) {
  const video = () => ({
    style: {}, setAttribute() {}, removeAttribute() {}, addEventListener() {}, querySelectorAll: () => [],
    canPlayType: t => (hls && /mpegurl/i.test(t) ? 'maybe' : ''),
  });
  const g = { navigator: { userAgent: ua, maxTouchPoints: touch }, document: { createElement: video }, ...(mse ? { MediaSource: class {} } : {}), ...(hisense ? { Hisense_GetDeviceID: () => '' } : {}) };
  g.globalThis = g;
  const mod = { exports: {} };
  const React = new Proxy({}, { get: () => () => null });
  new Function('module', 'exports', 'require', 'globalThis', 'document', 'navigator', code)(mod, mod.exports, () => React, g, g.document, g.navigator);
  on.honestPlaying = mod.exports.honestPlaying;
  const v = new mod.exports.VideoPlayer();
  return { tv: mod.exports.onSmartTv(), live: v.nativeLive, files: v.nativeFiles, poster: !!v.poster };
}
const WV = model => 'Mozilla/5.0 (Linux; Android 11; ' + model + ' Build/RTT0; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/90.0.4430.210 Safari/537.36';

test('televisor Android que no dice que es un televisor (Whale OS): lo abre su reproductor', () => {
  assert.deepEqual(on({ ua: WV('MT9256'), touch: 0, hls: true }), { tv: true, live: true, files: true, poster: true });
});
test('celular Android: canales con su reproductor; películas como siempre', () => {
  assert.deepEqual(on({ ua: WV('SM-A125'), touch: 5, hls: true }), { tv: false, live: true, files: false, poster: true });
});
test('computadora sin HLS y iPhone (sin MSE): igual que antes', () => {
  assert.equal(on({ ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0', touch: 0, hls: false }).live, false);
  assert.equal(on({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', touch: 5, hls: true, mse: false }).live, false);
});
test('LG, Samsung y Hisense: igual que antes, sin imagen de espera', () => {
  const lg = on({ ua: 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/79.0 WebAppManager', touch: 0, hls: true });
  assert.deepEqual(lg, { tv: true, live: true, files: true, poster: false });
  assert.equal(on({ ua: 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 5.5) AppleWebKit/537.36', touch: 0, hls: true }).poster, false);
});

test('canal en Android: «playing» sin imagen no cuenta; sale cuando el tiempo avanza con imagen, una vez', () => {
  on({ ua: WV('MT9256'), touch: 0, hls: true });
  const make = src => Object.assign(new EventTarget(), { currentSrc: src, currentTime: 0, videoWidth: 0, paused: false });
  const v = make('http://iptv/live/u/p/1.m3u8');
  on.honestPlaying(v);
  let n = 0;
  v.addEventListener('playing', () => n++);
  const ev = t => v.dispatchEvent(new Event(t));
  ev('playing');
  ev('timeupdate');
  assert.equal(n, 0);
  v.currentTime = 1; // el tiempo corre sin imagen
  ev('timeupdate');
  assert.equal(n, 0);
  v.videoWidth = 1280;
  ev('timeupdate');
  ev('timeupdate');
  assert.equal(n, 1);
  ev('playing'); // tras una espera, el aviso pasa normal
  assert.equal(n, 2);
  ev('loadstart'); // otro canal
  v.videoWidth = 0;
  ev('playing');
  assert.equal(n, 2);
  // una película (no es HLS) avisa como siempre
  const f = make('http://iptv/movie/u/p/1.mp4');
  on.honestPlaying(f);
  let m = 0;
  f.addEventListener('playing', () => m++);
  f.dispatchEvent(new Event('playing'));
  assert.equal(m, 1);
});
