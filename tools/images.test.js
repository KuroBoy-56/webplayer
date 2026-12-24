// Tamaño de las imágenes (src/lib/images.ts) y tipo del video en los televisores (web/shims/w3cmedia.tsx). `npm test`
const { test } = require('node:test');
const assert = require('node:assert');
const esbuild = require('esbuild');
const path = require('path');

const root = path.join(__dirname, '..');
const code = esbuild.buildSync({
  stdin: { contents: "export { posterSources, backdropSources, tmdbAt, noteSize, isHuge } from './src/lib/images'; export { tvType } from './web/shims/w3cmedia';", resolveDir: root, loader: 'ts' },
  bundle: true,
  format: 'cjs',
  platform: 'node',
  write: false,
  logLevel: 'silent',
  alias: {
    'react-native': path.join(root, 'web/shims/react-native.tsx'),
    '@amazon-devices/react-native-w3cmedia': path.join(root, 'web/shims/w3cmedia.tsx'),
    '@react-native-async-storage/async-storage': path.join(root, 'web/shims/async-storage.ts'),
    '@amazon-devices/react-native-kepler': path.join(root, 'web/shims/kepler.ts'),
  },
}).outputFiles[0].text;
function load(ua) {
  const nav = { userAgent: ua, language: 'es' };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: nav });
  globalThis.window = globalThis;
  const m = { exports: {} };
  new Function('module', 'exports', 'require', code)(m, m.exports, require);
  return m.exports;
}
const LG = 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/79.0.3945.79 Safari/537.36 WebAppManager';
const HISENSE = 'Mozilla/5.0 (Linux; Android 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/88.0 Safari/537.36 VIDAA/6.0 (Hisense;SmartTV)';
const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

test('carátulas y fondos de TMDB: al tamaño en que se dibujan; las del servidor IPTV quedan igual', () => {
  const i = load(LG);
  assert.equal(i.posterSources('vod', 'https://image.tmdb.org/t/p/original/a.jpg', 'A', '2020')[0], 'https://image.tmdb.org/t/p/w342/a.jpg');
  assert.equal(i.posterSources('series', 'http://image.tmdb.org/t/p/w600_and_h900_bestv2/a.jpg', 'A', '', '', 'w500')[0], 'http://image.tmdb.org/t/p/w500/a.jpg');
  assert.equal(i.posterSources('vod', 'http://iptv.test/original/a.jpg', 'A', '2020')[0], 'http://iptv.test/original/a.jpg');
  assert.equal(i.backdropSources('https://image.tmdb.org/t/p/original/b.jpg')[0], 'https://image.tmdb.org/t/p/w1280/b.jpg');
  assert.deepEqual(i.backdropSources('http://iptv.test/b.jpg'), ['http://iptv.test/b.jpg']);
  i.noteSize('http://iptv.test/a.jpg', 2000);
  i.noteSize('http://iptv.test/c.jpg', 600);
  assert.deepEqual([i.isHuge('http://iptv.test/a.jpg'), i.isHuge('http://iptv.test/c.jpg')], [true, false]);
});

test('tipo del video: la lista HLS de la VPS / VDS y los archivos en LG; canales, Hisense y navegadores como siempre', () => {
  const hls = 'https://vps.test/api/media_worker.php?do=hls&u=x&sig=y';
  const lg = load(LG);
  assert.deepEqual(lg.tvType(hls), { type: 'application/vnd.apple.mpegurl', hls: true });
  assert.equal(lg.tvType('http://iptv.test/movie/u/p/1.mkv').type, 'video/x-matroska');
  assert.equal(lg.tvType('http://iptv.test/live/u/p/1.m3u8').type, '');
  assert.equal(lg.tvType('blob:http://x/1').type, '');
  assert.ok(lg && load(HISENSE) && load(PC));
});
