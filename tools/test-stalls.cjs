// Contador de trabas del hilo de JS (src/lib/stalls.ts) y variante <= 720p de las listas maestras (hlslist.ts).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }, fileName: filename,
}).outputText, filename);
const { MUX_SLOW_RUN, muxSlowRun, recordStall, recentStalls, resetStalls } = require('../src/lib/stalls.ts');
const { parseList } = require('../src/lib/hlslist.ts');

test('trabas dentro y fuera de la ventana', () => {
  resetStalls();
  recordStall(1000);
  recordStall(20000);
  assert.equal(recentStalls(30000, 25000), 2);
  assert.equal(recentStalls(30000, 40000), 1);
  assert.equal(recentStalls(30000, 60000), 0);
});

test('lista maestra: modo liviano elige <= 720p', () => {
  const m = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080\nhd.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720\nmid.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360\nlow.m3u8\n';
  assert.match(parseList(m, 'http://x/a.m3u8').master, /hd\.m3u8$/);
  assert.match(parseList(m, 'http://x/a.m3u8', 720).master, /mid\.m3u8$/);
  const only = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080\nhd.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1920x1080\nhd2.m3u8\n';
  assert.match(parseList(only, 'http://x/a.m3u8', 720).master, /hd2\.m3u8$/);
});

test('3.2.9: mux lento seguido (reportes 1,3-3,7 s por segmento): cuenta solo los seguidos', () => {
  let n = 0;
  for (const [ms, busy] of [[1649, 0], [1628, 0], [400, 900]]) n = muxSlowRun(n, ms, busy);
  assert.equal(n, MUX_SLOW_RUN);
  assert.equal(muxSlowRun(n, 600, 200), 0, 'uno normal corta la racha');
  n = 0;
  for (const ms of [1300, 500, 1300, 1300]) n = muxSlowRun(n, ms, 100);
  assert.equal(n, 2);
});

test('3.3.2: más de 1 s de cálculo cuenta doble y uno medio lento (0,5-0,8 s) no corta la racha', () => {
  let n = 0;
  // reporte 3.2.9 (México): 787 / 580 / 622 / 1372 ms; con uno más lento ya pasa al modo liviano (antes hacían falta 3 seguidos)
  for (const [ms, busy] of [[825, 787], [590, 580], [632, 622], [1696, 1372]]) n = muxSlowRun(n, ms, busy);
  assert.equal(n, 2);
  assert.ok(muxSlowRun(n, 900, 850) >= MUX_SLOW_RUN);
  // alternando muy lento y medio lento: al segundo muy lento
  n = 0;
  for (const busy of [1100, 600, 1100]) n = muxSlowRun(n, busy, busy);
  assert.ok(n >= MUX_SLOW_RUN);
  // dos de más de 1 s seguidos bastan
  assert.ok(muxSlowRun(muxSlowRun(0, 1100, 1050), 1100, 1050) >= MUX_SLOW_RUN);
  // medio lento solo no suma, y uno normal corta la racha
  assert.equal(muxSlowRun(0, 700, 700), 0);
  assert.equal(muxSlowRun(2, 400, 300), 0);
});
