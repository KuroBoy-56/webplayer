// Regresiones de guía, cierre de vistas previas y descargas canceladas.
// Ejecutar sin SDK Vega: npm run test:interface.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const ts = require('typescript');
const originalLoad = Module._load;
const previousTs = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }, fileName: filename,
}).outputText, filename);
let requests = 0;
let panelRequests = 0;
let respond;
const guidePanel = [];
let guideReply = null;
let configured;
const fixture = () => ({ epg_listings: [{ title: Buffer.from('Programa de prueba').toString('base64'), description: '', start_timestamp: Math.floor(Date.now() / 1000) - 60, stop_timestamp: Math.floor(Date.now() / 1000) + 3600 }] });
class TestShaka {
  addEventListener() {}
  removeEventListener() {}
  configure(config) { configured = config; }
  getNetworkingEngine() { return { registerRequestFilter() {} }; }
  async attach() {}
  async load() {}
  async destroy() {}
}
class TestMediaSource {
  static isTypeSupported() { return true; }
  constructor() { this.readyState = 'closed'; }
  addEventListener() {}
}
Module._load = function(request, parent, isMain) {
  if (request === '../lib/http') return { UA: 'fixture', json: body => typeof body === 'string' ? JSON.parse(body) : body, http: async () => { requests++; return respond ? respond() : fixture(); } };
  if (request === './panel') return { cloud: async () => { panelRequests++; return {}; } };
  // guía dentro del canal (src/data/liveGuide.ts): epg.php del panel por lotes
  if (request === '../api/panel') return { cloud: async (_f, _m, payload) => { guidePanel.push(payload); return guideReply ? guideReply(payload) : {}; } };
  if (request === '../lib/i18n' || request === './i18n') return { t: key => key };
  if (request === '@amazon-devices/react-native-w3cmedia') return { MediaSource: TestMediaSource, get WebCrypto() { return global.__webcrypto; } };
  if (request === 'react-native') return { AppState: { currentState: 'active' }, Platform: { get constants() { return global.__rnConstants || {}; } } };
  if (request === './shaka-env') return { installShakaEnvironment() {} };
  if (request === './vendor/shaka-player.compiled') return { Player: TestShaka, polyfill: { installAll() {} }, net: { NetworkingEngine: { unregisterScheme() {}, registerScheme() {}, PluginPriority: { APPLICATION: 1 } }, HttpFetchPlugin: { parse() {} } } };
  return originalLoad.call(this, request, parent, isMain);
};
after(() => {
  Module._load = originalLoad;
  if (previousTs) require.extensions['.ts'] = previousTs; else delete require.extensions['.ts'];
});
const { channelEpg } = require('../src/api/xtream.ts');
const previews = require('../src/player/preview-session.ts');
const session = { base: 'https://fixture.invalid', user: 'prueba', pass: 'prueba' };
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('vista previa y reproductor comparten la misma consulta EPG', async () => {
  const before = requests;
  const channel = { id: '1', epg: '1', name: 'Canal 1' };
  let finish;
  respond = () => new Promise(resolve => { finish = resolve; });
  const first = channelEpg(session, channel);
  const second = channelEpg(session, channel);
  assert.equal(first, second);
  finish(fixture());
  assert.equal((await first)[0].t, 'Programa de prueba');
  await second;
  await channelEpg(session, channel);
  assert.equal(requests - before, 1);
  assert.equal(panelRequests, 0);
  respond = null;
});
test('la guía no se mezcla entre dos cuentas', async () => {
  const before = requests;
  await channelEpg({ ...session, user: 'otra' }, { id: '1', epg: '1', name: 'Canal 1' });
  assert.equal(requests - before, 1);
});
test('la caché EPG vence y tiene un límite de canales', async () => {
  const realNow = Date.now;
  try {
    const at = realNow();
    Date.now = () => at + 61000;
    const before = requests;
    await channelEpg(session, { id: '1', epg: '1', name: 'Canal 1' });
    assert.equal(requests - before, 1);
    for (let i = 0; i < 65; i++) await channelEpg(session, { id: 'cache-' + i, epg: '', name: 'Canal' });
    const after = requests;
    await channelEpg(session, { id: 'cache-0', epg: '', name: 'Canal' });
    assert.equal(requests - after, 1, 'la entrada más antigua debe haberse expulsado');
  } finally { Date.now = realNow; }
});
test('un cierre pendiente de la vista previa bloquea el inicio siguiente', async () => {
  let finish;
  let closes = 0;
  let ready = false;
  const release = new Promise(resolve => { finish = resolve; });
  const unregister = previews.registerLivePreview(() => { closes++; return release; });
  const stop = previews.stopLivePreview();
  previews.waitForLivePreview().then(() => { ready = true; });
  await tick();
  assert.equal(ready, false);
  assert.equal(closes, 1);
  assert.equal(previews.stopLivePreview(), stop);
  finish();
  await stop;
  await tick();
  assert.equal(ready, true);
  unregister();
});
test('la miniatura y el reproductor siguiente esperan a que se cierre el de pantalla grande (un solo decodificador)', async () => {
  let finish;
  let ready = false;
  previews.playerClosing(new Promise(resolve => { finish = resolve; }));
  previews.waitForLivePreview().then(() => { ready = true; });
  await tick();
  assert.equal(ready, false);
  finish();
  await tick();
  await tick();
  assert.equal(ready, true);
});
test('limpiar una vista previa vieja no detiene la nueva', async () => {
  let old = 0;
  let fresh = 0;
  const oldCleanup = previews.registerLivePreview(async () => { old++; });
  const freshCleanup = previews.registerLivePreview(async () => { fresh++; });
  oldCleanup();
  assert.equal(fresh, 0);
  await previews.stopLivePreview();
  assert.equal(fresh, 1);
  assert.ok(old >= 1);
  freshCleanup();
});
test('salir del HLS anterior cancela las descargas de lista y segmentos', async () => {
  const { LiveHls } = require('../src/player/livehls.ts');
  const realFetch = global.fetch;
  let aborted = 0;
  global.fetch = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => { aborted++; reject(new Error('cancelado')); }, { once: true });
  });
  try {
    const reader = new LiveHls({ removeEventListener() {} }, 'https://fixture.invalid/live.m3u8');
    const list = reader.get('https://fixture.invalid/live.m3u8', 10000, 'list');
    const segment = reader.get('https://fixture.invalid/seg.ts', 10000, 'seg');
    reader.destroy();
    await Promise.all([list, segment]);
    assert.equal(aborted, 2);
    await reader.get('https://fixture.invalid/stale.ts', 10000, 'seg');
    assert.equal(aborted, 2);
  } finally { global.fetch = realFetch; }
});
test('canal: si el servidor no da la lista a la primera (página vacía al salir de la vista previa) se vuelve a pedir', async () => {
  const { LiveHls } = require('../src/player/livehls.ts');
  const realFetch = global.fetch;
  const bodies = ['', '#EXTM3U\n#EXT-X-TARGETDURATION:6\n'];
  let calls = 0;
  const reply = (text, type) => ({ status: 200, url: 'http://fixture.invalid/live.m3u8', headers: { get: k => (k === 'content-type' ? type : null) }, text: async () => text });
  global.fetch = async () => { const b = bodies[Math.min(calls, bodies.length - 1)]; calls++; return reply(b, b ? 'application/vnd.apple.mpegurl' : 'text/html; charset=UTF-8'); };
  try {
    const reader = new LiveHls({ removeEventListener() {}, addEventListener() {} }, 'http://fixture.invalid/live.m3u8');
    // la segunda vez llega la lista (aquí sin segmentos): ya no es «el servidor no devolvió una lista HLS»
    assert.equal(await reader.start(), 'lista sin segmentos');
    assert.equal(calls, 2);
    assert.match(reader.diag(), /reintentos=1/);
    reader.destroy();
    // un motivo claro de XUI (canal que no existe) no se reintenta
    calls = 0;
    global.fetch = async () => { calls++; return reply('<html><body>XUI.ONE INVALID_STREAM_ID Stream ID doesn\'t exist.</body></html>', 'text/html'); };
    const bad = new LiveHls({ removeEventListener() {}, addEventListener() {} }, 'http://fixture.invalid/live.m3u8');
    assert.match(await bad.start(), /INVALID_STREAM_ID/);
    assert.equal(calls, 1);
    bad.destroy();
  } finally { global.fetch = realFetch; }
});
test('Buscar: lo que empieza por lo buscado primero y los nombres normalizados una sola vez por catálogo', () => {
  // el catálogo llega al tema de colores (react-native): aquí basta uno vacío
  const load = Module._load;
  Module._load = function(request, parent, isMain) {
    if (/(^|\/)theme$/.test(request)) return { setPalette() {}, validPalette: () => null, C: {}, px: n => n };
    if (/\.(png|jpe?g)$/.test(request)) return 1;
    return load.call(this, request, parent, isMain);
  };
  let catalog;
  try { ({ catalog } = require('../src/data/catalog.ts')); } finally { Module._load = load; }
  catalog.unlocked = true;
  const items = [
    { stream_id: 1, name: 'La gran aventura', category_id: '1' },
    { stream_id: 2, name: 'Aventura en el mar', category_id: '1' },
    { stream_id: 3, name: 'Otra cosa', category_id: '1' },
  ];
  catalog.k = { vod: { items, cats: [{ id: '1', name: 'Películas' }] } };
  assert.deepEqual(catalog.search('aventura').map(it => it.name), ['Aventura en el mar', 'La gran aventura']);
  const names = catalog.folded.vod.names;
  catalog.search('mar');
  assert.equal(catalog.folded.vod.names, names);
  catalog.clear();
  catalog.unlocked = false;
});
test('HLS libera la URL MSE al cerrar', () => {
  const { LiveHls } = require('../src/player/livehls.ts');
  const realRevoke = URL.revokeObjectURL;
  const revoked = [];
  URL.revokeObjectURL = url => revoked.push(url);
  try {
    const reader = new LiveHls({ removeEventListener() {} }, 'fixture');
    reader.objectUrl = 'blob:fixture';
    reader.destroy(); reader.destroy();
    assert.deepEqual(revoked, ['blob:fixture']);
  } finally { URL.revokeObjectURL = realRevoke; }
});
test('Shaka arranca con 1 s bajado (canales, películas y series) y guarda más margen en VOD', async () => {
  const { ShakaPlayback } = require('../src/player/shaka.ts');
  const video = { play: async () => {} };
  for (const live of [true, false]) {
    const adapter = new ShakaPlayback(video);
    adapter.onTracks = () => {};
    await adapter.start('https://fixture.invalid/live.m3u8', 0, '', live);
    assert.equal(configured.streaming.rebufferingGoal, 1);
    assert.equal(configured.streaming.bufferingGoal, live ? 12 : 18);
    assert.equal(configured.abr.enabled, true);
    await adapter.destroy();
  }
});

test('canal en vivo: si el equipo lo pausa solo (al pasar de la miniatura a pantalla grande) sigue reproduciendo', () => {
  const { LiveHls } = require('../src/player/livehls.ts');
  let plays = 0;
  const v = { paused: true, currentTime: 5, addEventListener() {}, removeEventListener() {}, play() { plays++; this.paused = false; }, pause() { this.paused = true; } };
  const reader = new LiveHls(v, 'http://fixture.invalid/live.m3u8');
  Object.assign(reader, { started: true, lastAppend: Date.now(), sb: { buffered: { length: 1, start: () => 0, end: () => 30 } } });
  reader.tick();
  assert.equal(plays, 0); // un momento de gracia (salir del canal también pausa)
  reader.pausedAt = Date.now() - 2000;
  reader.tick();
  assert.equal(plays, 1);
  assert.equal(v.paused, false);
  reader.destroy();
});

test('canal en vivo: imagen congelada con video por delante (3 veces en 30 s) se avisa para volver a abrirlo', () => {
  const { LiveHls } = require('../src/player/livehls.ts');
  const v = { paused: false, currentTime: 8, addEventListener() {}, removeEventListener() {}, play() {}, pause() {} };
  const reader = new LiveHls(v, 'http://fixture.invalid/live.m3u8');
  const errors = [];
  reader.onError = why => errors.push(why);
  Object.assign(reader, { started: true, sb: { buffered: { length: 1, start: () => 0, end: () => 40 } } });
  for (let i = 0; i < 3; i++) {
    reader.lastT = v.currentTime;
    reader.lastMove = Date.now() - 4000;
    reader.unstick();
  }
  assert.equal(reader.frozen, true);
  assert.deepEqual(errors, ['la imagen se congeló']);
  reader.destroy();
});

test('canal en vivo: imagen trabada con video por delante salta al cuadro clave siguiente (no unas décimas)', () => {
  const { LiveHls } = require('../src/player/livehls.ts');
  const v = { paused: false, currentTime: 8, addEventListener() {}, removeEventListener() {}, play() {}, pause() {} };
  const reader = new LiveHls(v, 'http://fixture.invalid/live.m3u8');
  Object.assign(reader, { started: true, mode: 'mp4', mux: { keys: [0, 4, 12, 20], otherAudio: () => false }, sb: { buffered: { length: 1, start: () => 0, end: () => 40 } } });
  reader.lastT = 8;
  reader.lastMove = Date.now() - 4000;
  reader.unstick();
  assert.equal(v.currentTime, 12.15);
  reader.destroy();
});

test('canal: los cortes del video (NAL) se encuentran igual que recorriendo byte por byte', () => {
  const { splitNals } = require('../src/lib/tsdemux.ts');
  // la forma anterior (byte por byte), de referencia
  const slow = d => {
    const out = []; let start = -1; let i = 0;
    while (i + 2 < d.length) {
      const c = d[i + 2];
      if (c > 1) i += 3;
      else if (c === 1 && d[i + 1] === 0 && d[i] === 0) {
        if (start >= 0) { let e = i; while (e > start && d[e - 1] === 0) e--; if (e > start) out.push([start, e]); }
        i += 3; start = i;
      } else i++;
    }
    if (start >= 0 && start < d.length) out.push([start, d.length]);
    return out;
  };
  const spans = d => splitNals(d).map(n => [n.byteOffset - d.byteOffset, n.byteOffset - d.byteOffset + n.length]);
  const fixed = [[0, 0, 0, 1, 9, 0xf0, 0, 0, 1, 0x67, 1, 2, 0, 0, 0, 1, 0x65, 0, 0, 3, 1, 0, 0], [0, 0, 1], [1, 2, 3], [0, 0, 0, 0, 1, 5, 0, 0, 1]];
  for (const f of fixed) assert.deepEqual(spans(new Uint8Array(f)), slow(new Uint8Array(f)));
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
  for (let k = 0; k < 3000; k++) {
    const d = new Uint8Array(Math.floor(rnd() * 80));
    for (let i = 0; i < d.length; i++) { const x = rnd(); d[i] = x < 0.45 ? 0 : x < 0.65 ? 1 : x < 0.7 ? 3 : Math.floor(rnd() * 256); }
    assert.deepEqual(spans(d), slow(d));
  }
});

test('canal: el primer segmento se baja solo (sin repartir la red) y los dos siguientes empiezan apenas llega', async () => {
  const { LiveHls } = require('../src/player/livehls.ts');
  const realFetch = global.fetch;
  const asked = [];
  let first;
  global.fetch = (url, { signal }) => {
    asked.push(url);
    if (url.endsWith('/s10.ts')) return new Promise(res => { first = res; });
    return new Promise((_res, rej) => signal.addEventListener('abort', () => rej(new Error('cancelado')), { once: true }));
  };
  try {
    const reader = new LiveHls({ currentTime: 0, removeEventListener() {} }, 'http://fixture.invalid/live.m3u8');
    reader.segs = [10, 11, 12, 13].map(seq => ({ seq, url: 'http://fixture.invalid/s' + seq + '.ts', dur: 6 }));
    reader.next = 10;
    const errors = [];
    reader.onError = why => errors.push(why);
    const run = reader.pump();
    await tick();
    assert.deepEqual(asked, ['http://fixture.invalid/s10.ts']);
    // llega (aquí no es MPEG-TS: el lector se detiene), y ya se pidieron los dos siguientes
    first({ status: 200, url: 'http://fixture.invalid/s10.ts', headers: { get: k => (k === 'content-type' ? 'video/mp2t' : null) }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });
    await run;
    assert.deepEqual(asked.slice(1).sort(), ['http://fixture.invalid/s11.ts', 'http://fixture.invalid/s12.ts']);
    assert.deepEqual(errors, ['el canal no viene en MPEG-TS']);
    reader.destroy();
  } finally { global.fetch = realFetch; }
});

test('canal: el primer segmento se pide junto con la lista (mientras se inicia el reproductor) y se usa una sola vez', async () => {
  const { prefetchList, takeList, takeSeg, dropPrefetch } = require('../src/player/prefetch.ts');
  const { LiveHls } = require('../src/player/livehls.ts');
  const realFetch = global.fetch;
  const asked = [];
  let aborted = 0;
  const list = '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:20\n' + [20, 21, 22, 23, 24, 25, 26].map(n => '#EXTINF:6,\nseg' + n + '.ts\n').join('');
  const head = type => ({ get: k => (k === 'content-type' ? type : null) });
  global.fetch = (url, { signal }) => {
    asked.push(url);
    if (url.endsWith('.m3u8')) return Promise.resolve({ status: 200, url, headers: head('application/vnd.apple.mpegurl'), text: async () => list });
    if (url.includes('seg22')) return Promise.resolve({ status: 200, url, headers: head('video/mp2t'), arrayBuffer: async () => new Uint8Array([0x47]).buffer });
    return new Promise((_res, rej) => signal.addEventListener('abort', () => { aborted++; rej(new Error('cancelado')); }, { once: true }));
  };
  try {
    // 7 segmentos: el lector empieza 5 antes del final (seg22) y ese es el que se pide con la lista
    prefetchList('http://fixture.invalid/live.m3u8');
    const reader = new LiveHls({ currentTime: 0, removeEventListener() {} }, 'http://fixture.invalid/live.m3u8');
    assert.equal(await reader.refresh(), '');
    assert.equal(require('../src/lib/hlslist.ts').liveStartSeg(reader.segs).url, 'http://fixture.invalid/seg22.ts');
    const got = await reader.get('http://fixture.invalid/seg22.ts', 10000, 'seg');
    assert.equal(got.data.length, 1);
    assert.deepEqual(asked, ['http://fixture.invalid/live.m3u8', 'http://fixture.invalid/seg22.ts']);
    assert.equal(takeSeg('http://fixture.invalid/seg22.ts'), null);
    reader.destroy();
    // sin usar: la miniatura de otro canal no lo corta; el que lo pidió, sí
    const other = list.replace(/seg22/g, 'slow22');
    global.fetch = (url, { signal }) => {
      asked.push(url);
      if (url.endsWith('.m3u8')) return Promise.resolve({ status: 200, url, headers: head('application/vnd.apple.mpegurl'), text: async () => other });
      return new Promise((_res, rej) => signal.addEventListener('abort', () => { aborted++; rej(new Error('cancelado')); }, { once: true }));
    };
    prefetchList('http://fixture.invalid/b.m3u8');
    await takeList('http://fixture.invalid/b.m3u8');
    dropPrefetch('http://fixture.invalid/a.m3u8');
    await tick();
    assert.equal(aborted, 0);
    dropPrefetch('http://fixture.invalid/b.m3u8');
    await tick();
    assert.equal(aborted, 1);
    assert.equal(takeSeg('http://fixture.invalid/slow22.ts'), null);
  } finally { global.fetch = realFetch; }
});

test('canal: si el reproductor se cierra antes de que llegue la lista, no se pide el primer segmento', async () => {
  const { prefetchList, dropPrefetch, takeList } = require('../src/player/prefetch.ts');
  const realFetch = global.fetch;
  const asked = [];
  let give;
  const list = '#EXTM3U\n#EXT-X-TARGETDURATION:6\n' + [1, 2, 3].map(n => '#EXTINF:6,\nlate' + n + '.ts\n').join('');
  global.fetch = url => {
    asked.push(url);
    return new Promise(res => { give = () => res({ status: 200, url, headers: { get: () => 'application/vnd.apple.mpegurl' }, text: async () => list }); });
  };
  try {
    prefetchList('http://fixture.invalid/late.m3u8');
    await tick();
    dropPrefetch('http://fixture.invalid/late.m3u8');
    give();
    await takeList('http://fixture.invalid/late.m3u8');
    await tick();
    assert.deepEqual(asked, ['http://fixture.invalid/late.m3u8']);
  } finally { global.fetch = realFetch; }
});

test('canal: la pantalla grande arranca con la lista y los segmentos de la miniatura, sin pedir nada', async () => {
  const { LiveHls, hasHandoff } = require('../src/player/livehls.ts');
  const realFetch = global.fetch;
  let calls = 0;
  global.fetch = () => { calls++; return new Promise(() => {}); };
  try {
    const url = 'http://fixture.invalid/live/u/p/7.m3u8';
    const segs = [30, 31, 32, 33, 34, 35, 36, 37].map(seq => ({ seq, url: 'http://lb.invalid/hls/tok/' + seq + '.ts', dur: 6, key: { uri: 'http://lb.invalid/key', iv: '' } }));
    const mini = new LiveHls({ removeEventListener() {} }, url);
    mini.keep = true;
    Object.assign(mini, { segs, list: 'http://lb.invalid/hls/tok/index.m3u8', target: 6 });
    mini.keys.set('http://lb.invalid/key', new Uint8Array(16));
    // guarda solo los 6 más nuevos
    for (const seq of [30, 31, 32, 33, 34, 35, 36]) mini.remember(seq, new Uint8Array([0x47, seq]));
    assert.deepEqual([...mini.kept.keys()], [31, 32, 33, 34, 35, 36]);
    mini.handOff();
    assert.equal(mini.kept.size, 0);
    assert.equal(hasHandoff(url), true);
    assert.equal(hasHandoff('http://fixture.invalid/live/u/p/8.m3u8'), false);
    const big = new LiveHls({ removeEventListener() {} }, url);
    assert.equal(big.adopt(), true);
    assert.equal(big.list, 'http://lb.invalid/hls/tok/index.m3u8');
    assert.equal(big.keys.size, 1);
    // empieza donde siempre (5 antes del final: 33) con lo que ya tiene; el segmento sale sin red y ya descifrado
    assert.equal(big.handedStart(), 33);
    const got = await big.fetchSeg(segs[3]);
    assert.equal(got.plain, true);
    assert.deepEqual(Array.from(got.data), [0x47, 33]);
    big.prefetch(33);
    assert.equal(big.inflight.size, 0);
    assert.equal(calls, 0);
    assert.match(big.diag(), /miniatura=1/);
    // se usa una sola vez; otro canal no la toma
    assert.equal(hasHandoff(url), false);
    assert.equal(new LiveHls({ removeEventListener() {} }, url).adopt(), false);
    big.destroy();
  } finally { global.fetch = realFetch; }
});

test('canal: una miniatura sin segmentos entregados no deja nada para la pantalla grande', () => {
  const { LiveHls, hasHandoff } = require('../src/player/livehls.ts');
  const mini = new LiveHls({ removeEventListener() {} }, 'http://fixture.invalid/empty.m3u8');
  mini.keep = true;
  Object.assign(mini, { segs: [{ seq: 1, url: 'http://fixture.invalid/1.ts', dur: 6 }] });
  mini.handOff();
  assert.equal(hasHandoff('http://fixture.invalid/empty.m3u8'), false);
});

test('inicio: al bajar las filas de abajo ya están montadas (se montan quieto, nunca al apretar)', () => {
  const { onFocusWin, idleStep, AHEAD, BEHIND, MAX_ROWS } = require('../src/lib/rowwindow.ts');
  const n = 30;
  // Quieto en la fila 0: se montan tres filas por delante.
  let w = { lo: 0, hi: 3 };
  const settle = r => { for (let k = 0; k < 40; k++) { const x = idleStep(w, r, n); if (!x) return; w = x; } };
  settle(0);
  assert.deepEqual(w, { lo: 0, hi: AHEAD });
  // bajar fila por fila con pausas: la fila a la que se llega y la siguiente ya estaban montadas antes de apretar
  for (let r = 1; r < 20; r++) {
    assert.ok(w.hi >= r + 1, 'fila ' + (r + 1) + ' montada antes de llegar a ' + r);
    const after = onFocusWin(w, r, n);
    assert.equal(after, w, 'apretar no monta nada si hubo pausa');
    settle(r);
    // Quedan tres arriba y tres abajo, con una fila de margen mientras entre en el límite.
    assert.ok(w.lo <= Math.max(0, r - BEHIND));
    assert.ok(w.hi >= Math.min(n - 1, r + AHEAD));
    assert.ok(w.hi - w.lo + 1 <= MAX_ROWS);
  }
  // subir con pausas: las de arriba también están antes de llegar
  for (let r = 18; r > 0; r--) {
    assert.ok(w.lo <= r - 1, 'fila ' + (r - 1) + ' montada antes de subir');
    // con MAX_ROWS 6 la ventana quieta no cubre NEAR hacia arriba: subir monta una fila al apretar, nunca más de MAX_ROWS
    assert.ok(onFocusWin(w, r, n).hi - onFocusWin(w, r, n).lo + 1 <= MAX_ROWS);
    settle(r);
  }
  // recorriendo seguido sin pausas: las cercanas se montan al llegar y nunca más de MAX_ROWS a la vez
  w = { lo: 0, hi: AHEAD };
  for (let r = 1; r < n; r++) {
    w = onFocusWin(w, r, n);
    assert.ok(w.lo <= r - 2 || w.lo === 0);
    assert.ok(w.hi >= Math.min(n - 1, r + 2));
    assert.ok(w.hi - w.lo + 1 <= MAX_ROWS);
  }
  // al final de la lista no se pasa del último
  settle(n - 1);
  assert.equal(w.hi, n - 1);
});

test('catálogos grandes: las filas lejanas conservan su altura sin montar vistas y el foco queda en la ventana', () => {
  const { onFocusWin, idleStep, rowSpacers, MAX_ROWS } = require('../src/lib/rowwindow.ts');
  const count = 500;
  const offsets = [0];
  for (let i = 0; i < count; i++) offsets.push(offsets[i] + 219 + (i % 4) * 37);
  let w = { lo: 0, hi: 3 };
  for (const r of [0, 1, 8, 40, 300, 310, 499, 497, 315, 9, 0]) {
    w = onFocusWin(w, r, count);
    let settled = false;
    for (let i = 0; i <= MAX_ROWS; i++) {
      const { start, end, before, after } = rowSpacers(w, offsets);
      assert.ok(start <= r && r < end);
      assert.ok(end - start <= MAX_ROWS);
      assert.equal(before, offsets[start]);
      assert.equal(before + offsets[end] - offsets[start] + after, offsets[count]);
      const next = idleStep(w, r, count);
      if (!next) {
        settled = true;
        break;
      }
      w = next;
    }
    assert.ok(settled, 'la ventana se estabiliza en la fila ' + r);
  }
  w = onFocusWin({ lo: 495, hi: 499 }, 499, 4);
  assert.deepEqual(rowSpacers(w, offsets.slice(0, 5)), { start: 1, end: 4, before: offsets[1], after: 0 });
  assert.deepEqual(rowSpacers(onFocusWin(w, 499, 0), [0]), { start: 0, end: 0, before: 0, after: 0 });
});

test('carátulas: se recuerda la dirección que cargó y la que dio error (no la que solo tardó)', () => {
  const { firstSource, sourceLoaded, sourceFailed } = require('../src/lib/imagememory.ts');
  const a = ['https://panel/imgc/a.jpg', 'https://panel/img.php?a', 'http://iptv/a.jpg'];
  assert.equal(firstSource(a), 0);
  sourceLoaded(a, a[1]);
  assert.equal(firstSource(a), 1);
  const b = ['https://panel/imgc/b.jpg', 'https://panel/img.php?b', 'http://iptv/b.jpg'];
  sourceFailed(b[0]);
  assert.equal(firstSource(b), 1);
  sourceFailed(b[1]);
  sourceFailed(b[2]);
  // todas fallaron: la última (la original) igual se intenta
  assert.equal(firstSource(b), 2);
});

// lo que cubre cada fragmento de audio convertido (en muestras): [inicio, fin]
function audioCover(frags) {
  const u32 = (d, p) => ((d[p] << 24) >>> 0) + (d[p + 1] << 16) + (d[p + 2] << 8) + d[p + 3];
  const out = [];
  for (const d of frags) {
    // moof(8) mfhd(16) traf(8) tfhd(16) tfdt(20) trun
    const base = u32(d, 8 + 16 + 8 + 16 + 12) * 4294967296 + u32(d, 8 + 16 + 8 + 16 + 16);
    const trun = 8 + 16 + 8 + 16 + 20;
    const n = u32(d, trun + 12);
    let dur = 0;
    for (let i = 0; i < n; i++) dur += u32(d, trun + 20 + i * 16);
    out.push([base, base + dur]);
  }
  return out;
}

test('canal: el audio sigue de corrido aunque sus marcas salten distinto que las del video (sin huecos)', () => {
  const { TsMux } = require('../src/lib/tsmux.ts');
  const make = () => Object.assign(new TsMux(0), { audio: { config: new Uint8Array([0x11, 0x90]), channels: 2, rate: 48000 }, obj: 2, kind: 'aac', off: 0, ref: 0 });
  const step = 1920; // 1024 muestras a 48 kHz en 90 kHz
  const frames = (from, n, shift) => Array.from({ length: n }, (_, i) => ({ pts: (from + i) * step + shift, data: new Uint8Array([1, 2, 3]) }));
  const contiguous = cover => cover.every((c, i) => !i || c[0] === cover[i - 1][1]);
  // salto de 3 s hacia adelante (HBO MUNDI): se rellena con silencio, sin hueco
  let m = make();
  let cover = audioCover(m.audioFrags([...frames(0, 10, 0), ...frames(10, 10, 3 * 90000)]));
  assert.ok(contiguous(cover), JSON.stringify(cover));
  assert.ok(m.filled >= 140 && m.filled <= 141, 'silencio=' + m.filled);
  // salto de 4 s hacia atrás: se descarta lo que sobra, sin encimarse
  m = make();
  cover = audioCover(m.audioFrags([...frames(0, 200, 0), ...frames(200, 300, -4 * 90000)]));
  assert.ok(contiguous(cover), JSON.stringify(cover));
  // 4 s = 187,5 cuadros, menos el margen de 4 cuadros
  assert.ok(m.dropped >= 182 && m.dropped <= 188, 'descartados=' + m.dropped);
  // salto absurdo (1 hora): se cose, el audio sigue justo donde iba
  m = make();
  cover = audioCover(m.audioFrags([...frames(0, 10, 0), ...frames(10, 10, 3600 * 90000)]));
  assert.ok(contiguous(cover), JSON.stringify(cover));
  assert.equal(cover[cover.length - 1][1], 20 * 1024);
  assert.equal(m.joins, 1);
});

test('canal cifrado: se descifra con el AES nativo de Vega y, si no da MPEG-TS, con el de JavaScript', async () => {
  const nodeCrypto = require('node:crypto');
  const { LiveHls } = require('../src/player/livehls.ts');
  const { nativeAesOn } = require('../src/lib/aesnative.ts');
  const { segIv } = require('../src/lib/hlslist.ts');
  let calls = 0;
  let broken = false;
  global.__webcrypto = { subtle: {
    importKey: async (_f, raw, alg) => ({ raw: Buffer.from(raw), algorithm: alg }),
    decrypt: async (alg, key, data) => {
      calls++;
      if (broken) return new Uint8Array(data.byteLength).buffer;
      const d = nodeCrypto.createDecipheriv('aes-128-cbc', key.raw, Buffer.from(alg.iv));
      return new Uint8Array(Buffer.concat([d.update(Buffer.from(data)), d.final()])).slice().buffer;
    },
  } };
  try {
    const plain = new Uint8Array(188 * 20);
    for (let i = 0; i < plain.length; i++) plain[i] = i % 188 === 0 ? 0x47 : (i * 7) & 255;
    const key = new Uint8Array(16).map((_, i) => i * 11);
    const seg = { seq: 77, url: 'http://fixture.invalid/77.ts', dur: 6, key: { uri: 'http://fixture.invalid/key', iv: '' } };
    const c = nodeCrypto.createCipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(segIv(seg)));
    const enc = new Uint8Array(Buffer.concat([c.update(Buffer.from(plain)), c.final()]));
    const reader = new LiveHls({ removeEventListener() {} }, 'http://fixture.invalid/c.m3u8');
    reader.keys.set(seg.key.uri, key);
    assert.deepEqual(await reader.decrypt(seg, enc), plain);
    assert.equal(calls, 1);
    assert.equal(nativeAesOn(), true);
    // el nativo devuelve otra cosa: vale el de JavaScript y el nativo no se vuelve a usar
    broken = true;
    assert.deepEqual(await reader.decrypt(seg, enc), plain);
    assert.equal(nativeAesOn(), false);
    broken = false;
    assert.deepEqual(await reader.decrypt(seg, enc), plain);
    assert.equal(calls, 2);
    reader.destroy();
  } finally { delete global.__webcrypto; }
});

test('3.3.0: canal cifrado de horas: la llave cambia (relleno inválido en el nativo) → se pide otra, sin apagar el nativo ni descifrar todo en JavaScript', async () => {
  const nodeCrypto = require('node:crypto');
  // lector y AES nativo nuevos (la prueba anterior apagó el nativo)
  for (const f of ['../src/player/livehls.ts', '../src/lib/aesnative.ts']) delete require.cache[require.resolve(f)];
  const { LiveHls } = require('../src/player/livehls.ts');
  const { nativeAesOn } = require('../src/lib/aesnative.ts');
  const aescbc = require('../src/lib/aescbc.ts');
  const { segIv } = require('../src/lib/hlslist.ts');
  const realJs = aescbc.cbcDecrypt;
  const jsLens = [];
  aescbc.cbcDecrypt = (k, iv, d, o) => { jsLens.push(d.length); return realJs(k, iv, d, o); };
  let broken = false;
  // como el WebCrypto real: con otra llave el relleno no calza y decrypt falla
  global.__webcrypto = { subtle: {
    importKey: async (_f, raw) => ({ raw: Buffer.from(raw) }),
    decrypt: async (alg, key, data) => {
      if (broken) throw new Error('OperationError');
      const d = nodeCrypto.createDecipheriv('aes-128-cbc', key.raw, Buffer.from(alg.iv));
      return new Uint8Array(Buffer.concat([d.update(Buffer.from(data)), d.final()])).slice().buffer;
    },
  } };
  try {
    const plain = new Uint8Array(188 * 400);
    for (let i = 0; i < plain.length; i++) plain[i] = i % 188 === 0 ? 0x47 : (i * 13) & 255;
    const oldKey = new Uint8Array(16).map((_, i) => i * 3);
    const newKey = new Uint8Array(16).map((_, i) => 200 - i);
    const seg = { seq: 5, url: 'http://fixture.invalid/5.ts', dur: 6, key: { uri: 'http://fixture.invalid/k', iv: '' } };
    const enc = k => { const c = nodeCrypto.createCipheriv('aes-128-cbc', Buffer.from(k), Buffer.from(segIv(seg))); return new Uint8Array(Buffer.concat([c.update(Buffer.from(plain)), c.final()])); };
    const reader = new LiveHls({ removeEventListener() {} }, 'http://fixture.invalid/c.m3u8');
    reader.keys.set(seg.key.uri, oldKey);
    assert.deepEqual(await reader.decrypt(seg, enc(oldKey)), plain);
    // el servidor cifra con otra llave en la misma dirección: se pide otra vez y sale con el nativo
    let asked = 0;
    reader.get = async url => { asked++; return { code: 200, url, data: newKey }; };
    assert.deepEqual(await reader.decrypt(seg, enc(newKey)), plain);
    assert.equal(asked, 1);
    assert.equal(reader.keyRenews, 1);
    assert.equal(nativeAesOn(), true, 'el nativo sigue');
    assert.ok(jsLens.every(n => n <= 8192), 'en JavaScript solo el principio: ' + jsLens.join(','));
    // el nativo se rompe de verdad (con la llave buena tampoco): el principio en JavaScript sí da MPEG-TS → todo en
    // JavaScript y el nativo se apaga
    broken = true;
    jsLens.length = 0;
    assert.deepEqual(await reader.decrypt(seg, enc(newKey)), plain);
    assert.equal(nativeAesOn(), false);
    assert.deepEqual(jsLens, [8192, enc(newKey).length]);
    reader.destroy();
  } finally {
    aescbc.cbcDecrypt = realJs;
    delete global.__webcrypto;
  }
});

test('3.3.0: pocas imágenes a la vez (Inicio pedía todas sus carátulas juntas): en orden, sueltas al cargar, al desmontarse o a los 2,5 s', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  delete require.cache[require.resolve('../src/lib/imagegate.ts')];
  const { takeImageSlot, imageSlots, MAX_IMAGES } = require('../src/lib/imagegate.ts');
  const started = [];
  const rel = Array.from({ length: 20 }, (_, i) => takeImageSlot(() => started.push(i)));
  assert.deepEqual(started, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(imageSlots(), { busy: MAX_IMAGES, waiting: 14 });
  rel[0]();
  rel[0]();
  assert.deepEqual(started, [0, 1, 2, 3, 4, 5, 6]);
  // la que se desmonta esperando sale de la fila sin ocupar lugar
  rel[7]();
  rel[1]();
  assert.deepEqual(started.slice(-1), [8]);
  // una que nunca avisa suelta su lugar sola
  t.mock.timers.tick(2500);
  assert.equal(imageSlots().busy, MAX_IMAGES);
  assert.ok(started.length >= 14);
  rel.forEach(r => r());
  assert.deepEqual(imageSlots(), { busy: 0, waiting: 0 });
});

test('3.3.0: Inicio recién cargado monta 2 filas y lo demás de a poco; el fondo de perfiles se suelta al entrar; Explorar y el aviso después', () => {
  const browse = fs.readFileSync(require.resolve('../src/screens/Browse.tsx'), 'utf8');
  assert.match(browse, /useState<Win>\(\{ lo: 0, hi: 1 \}\)/);
  assert.match(browse, /setTimeout\(run, settleLeft\(\) \? SETTLE_STEP : 120\)/);
  assert.match(browse, /const id = setTimeout\(\(\) => heroArtList\(/);
  const chain = fs.readFileSync(require.resolve('../src/components/ChainImage.tsx'), 'utf8');
  assert.match(chain, /takeImageSlot\(\(\) => \{\s*shown\.current = true;\s*setReady\(true\);/);
  // 3.3.6: una pantalla tapada (Inicio debajo de la ficha) no pide turno para imágenes nuevas: la que se ve va primero
  assert.match(chain, /if \(off \|\| !uri \|\| shown\.current \|\| behind\) return;/);
  assert.match(chain, /\}, \[uri, off, behind\]\);/);
  const prof = fs.readFileSync(require.resolve('../src/screens/Profiles.tsx'), 'utf8');
  assert.match(prof, /hls\.length && !entering \? <BackdropSlides/);
  assert.match(prof, /catalog\.exploreList\(\{ type: 'all', sort: 'recent',[^}]*\}, same\)\.catch\(\(\) => null\);\s*\}, 6000\)/);
  const app = fs.readFileSync(require.resolve('../src/App.tsx'), 'utf8');
  assert.match(app, /loadCloud\(60000\)/);
  assert.match(app, /<Behind\.Provider value=\{!active\}>/);
});

test('películas: el principio del archivo se pide en dos partes (cabecera y video) y cualquier lectura dentro sale de ahí', async () => {
  const { prefetchRange, takeRange, takeRangeFrom } = require('../src/player/prefetch.ts');
  const realFetch = global.fetch;
  const asked = [];
  const file = new Uint8Array(1000).map((_, i) => i & 255);
  const gates = [];
  global.fetch = (url, { headers }) => {
    const m = /bytes=(\d+)-(\d+)/.exec(headers.Range);
    const a = +m[1];
    const b = +m[2] + 1;
    asked.push(a + '-' + b);
    return new Promise(res => gates.push(() => res({ status: 206, headers: { get: k => (k === 'content-range' ? 'bytes ' + a + '-' + (b - 1) + '/1000' : k === 'content-length' ? String(b - a) : null) }, arrayBuffer: async () => file.slice(a, b).buffer })));
  };
  try {
    prefetchRange('http://fixture.invalid/m.mkv', 0, 100, 300);
    await tick();
    // de a un pedido: la segunda parte recién cuando llega la primera
    assert.deepEqual(asked, ['0-100']);
    const head = takeRange('http://fixture.invalid/m.mkv', 0, 100);
    gates.shift()();
    assert.deepEqual(Array.from((await head).data.slice(0, 3)), [0, 1, 2]);
    await tick();
    assert.deepEqual(asked, ['0-100', '100-400']);
    gates.shift()();
    // una lectura que cruza las dos partes, sin pedir nada más
    const mid = await takeRange('http://fixture.invalid/m.mkv', 50, 200);
    assert.equal(mid.data.length, 200);
    assert.equal(mid.data[0], 50);
    assert.equal(mid.size, 1000);
    // fuera de lo pedido: no
    assert.equal(takeRange('http://fixture.invalid/m.mkv', 350, 100), null);
    assert.equal(takeRange('http://fixture.invalid/otro.mkv', 0, 10), null);
    // el lector de MKV toma lo que haya desde un punto aunque no llegue al final que pidió
    const part = await takeRangeFrom('http://fixture.invalid/m.mkv', 380, 1000);
    assert.equal(part.data.length, 20);
    assert.equal(part.data[0], 380 & 255);
    assert.deepEqual(asked, ['0-100', '100-400']);
  } finally { global.fetch = realFetch; }
});

test('películas: al cerrar el reproductor se corta lo que se estaba bajando del principio del archivo', async () => {
  const { prefetchRange, takeRange, dropPrefetch } = require('../src/player/prefetch.ts');
  const realFetch = global.fetch;
  let aborted = 0;
  global.fetch = (_url, { signal }) => new Promise((_res, rej) => signal.addEventListener('abort', () => { aborted++; rej(new Error('cancelado')); }, { once: true }));
  try {
    prefetchRange('http://fixture.invalid/p.mp4', 0, 100, 900);
    const p = takeRange('http://fixture.invalid/p.mp4', 0, 100);
    dropPrefetch('http://fixture.invalid/otra.mp4');
    await tick();
    assert.equal(aborted, 0);
    dropPrefetch('http://fixture.invalid/p.mp4');
    assert.equal(await p, null);
    assert.equal(aborted, 1);
    assert.equal(takeRange('http://fixture.invalid/p.mp4', 0, 100), null);
  } finally { global.fetch = realFetch; }
});

test('películas MKV: la cabecera y el principio del video salen de lo pedido al abrir (sin pedirlos otra vez)', async () => {
  const { prefetchRange } = require('../src/player/prefetch.ts');
  const { MkvMse } = require('../src/player/mkvmse.ts');
  const realFetch = global.fetch;
  const asked = [];
  const file = new Uint8Array(2000).map((_, i) => (i * 3) & 255);
  global.fetch = async (url, { headers }) => {
    const m = /bytes=(\d+)-(\d+)/.exec(headers.Range);
    const a = +m[1];
    const b = Math.min(file.length, +m[2] + 1);
    asked.push(a + '-' + b);
    return { status: 206, headers: { get: k => (k === 'content-range' ? 'bytes ' + a + '-' + (b - 1) + '/2000' : k === 'content-length' ? String(b - a) : null) }, arrayBuffer: async () => file.slice(a, b).buffer };
  };
  try {
    const url = 'http://fixture.invalid/serie.mkv';
    prefetchRange(url, 0, 256, 744);
    const r = new MkvMse({ removeEventListener() {} }, url);
    const head = await r.get(0, 256);
    assert.equal(head.length, 256);
    // el primer tramo de los Cluster: lo que haya hasta donde se pidió al abrir (el resto lo pide ensure)
    const first = await r.get(300, 4194304, true);
    assert.equal(first.length, 700);
    assert.equal(first[0], (300 * 3) & 255);
    assert.deepEqual(asked, ['0-256', '256-1000']);
    // lo que sigue, ya del servidor
    const more = await r.get(1000, 500, true);
    assert.equal(more.length, 500);
    assert.deepEqual(asked, ['0-256', '256-1000', '1000-1500']);
    r.destroy();
  } finally { global.fetch = realFetch; }
});

test('películas MP4 en H.265 (hev1 / hvc1): el lector de la app las abre (antes iban al modo directo y daban error 4)', () => {
  const { hevcCfg } = require('../src/player/mp4mse.ts');
  const { videoEntry } = require('../src/lib/mp4box.ts');
  // hvcC de un capítulo hev1 1280x720 Main 3.1 hecho con ffmpeg (solo la cabecera, sin VPS/SPS/PPS)
  const hvcc = Uint8Array.from(Buffer.from('0101600000009000000000005df000fcfdf8f800000f00', 'hex'));
  for (const type of ['hvc1', 'hev1']) {
    const entry = videoEntry('hvc1', hvcc, 1280, 720);
    entry.set(Buffer.from(type), 4);
    const r = hevcCfg({ entry });
    assert.equal(r.codec, 'hvc1.1.6.L93.90');
    assert.equal(r.cfg.width, 1280);
    assert.equal(r.cfg.height, 720);
    // al reproductor va como hvc1 con el mismo hvcC
    assert.equal(Buffer.from(r.entry.slice(4, 8)).toString(), 'hvc1');
  }
  assert.equal(hevcCfg({ entry: videoEntry('avc1', new Uint8Array(8), 1280, 720) }), null);
});

test('pantalla grande: se queda con el reproductor de la miniatura si ya suena (sin cerrarlo); si no, se cierra como siempre', async () => {
  const s = require('../src/player/preview-session.ts');
  let stops = 0;
  const player = { id: 'v' };
  const pb = { id: 'c' };
  s.registerLivePreview(async () => { stops++; }, () => { s.offerPreview({ url: 'http://fixture.invalid/live/u/p/5.m3u8', v: player, c: pb, at: Date.now() }); return true; });
  assert.equal(s.handPreview(), true);
  await tick();
  assert.equal(stops, 0);
  // otro canal no se la lleva; el mismo sí, una sola vez
  assert.equal(s.takePreview('http://fixture.invalid/live/u/p/6.m3u8'), null);
  s.offerPreview({ url: 'http://fixture.invalid/live/u/p/5.m3u8', v: player, c: pb, at: Date.now() });
  const got = s.takePreview('http://fixture.invalid/live/u/p/5.m3u8');
  assert.equal(got.v, player);
  assert.equal(got.c, pb);
  assert.equal(s.takePreview('http://fixture.invalid/live/u/p/5.m3u8'), null);
  // la miniatura todavía no suena: se cierra (la pantalla grande abre el canal)
  s.registerLivePreview(async () => { stops++; }, () => false);
  assert.equal(s.handPreview(), false);
  await tick();
  assert.equal(stops, 1);
  // una entrega vieja (más de 5 s) no vale
  s.offerPreview({ url: 'http://fixture.invalid/live/u/p/7.m3u8', v: player, c: pb, at: Date.now() - 6000 });
  assert.equal(s.takePreview('http://fixture.invalid/live/u/p/7.m3u8'), null);
});

test('películas: los pedidos siguientes van a la dirección final del balanceador y, si falla, a la original', async () => {
  const { rangeGet } = require('../src/player/rangeget.ts');
  const realFetch = global.fetch;
  const asked = [];
  let tokenOk = true;
  global.fetch = async (url, { headers }) => {
    asked.push(url);
    const m = /bytes=(\d+)-(\d+)/.exec(headers.Range);
    const a = +m[1];
    const b = +m[2] + 1;
    if (url.includes('token') && !tokenOk) return { status: 403, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) };
    return { status: 206, url: 'http://lb.invalid/m.mp4?token=1', headers: { get: k => (k === 'content-range' ? 'bytes ' + a + '-' + (b - 1) + '/1000' : k === 'content-length' ? String(b - a) : null) }, arrayBuffer: async () => new ArrayBuffer(b - a) };
  };
  try {
    const st = { close: false, unbounded: false, size: 0, why: '' };
    const u = 'http://fixture.invalid/redir.mp4';
    assert.equal((await rangeGet(u, 0, 10, st, new Set(), () => true)).length, 10);
    assert.equal((await rangeGet(u, 10, 10, st, new Set(), () => true)).length, 10);
    assert.deepEqual(asked, [u, 'http://lb.invalid/m.mp4?token=1']);
    // el token venció: el mismo pedido otra vez por la dirección original
    tokenOk = false;
    asked.length = 0;
    assert.equal((await rangeGet(u, 20, 10, st, new Set(), () => true)).length, 10);
    assert.deepEqual(asked, ['http://lb.invalid/m.mp4?token=1', u]);
    assert.equal(st.unbounded, false);
  } finally { global.fetch = realFetch; }
});

test('listas con el control: la app las mueve solo si la fila enfocada queda a menos de una fila del borde', () => {
  const { scrollFor } = require('../src/lib/listscroll.ts');
  // filas de 100 y 500 de alto a la vista (5 filas)
  assert.equal(scrollFor(0, 100, 0, 500), 0);
  assert.equal(scrollFor(3, 100, 0, 500), 0);
  // la quinta fila ya no deja una de margen abajo: baja una
  assert.equal(scrollFor(4, 100, 0, 500), 100);
  assert.equal(scrollFor(9, 100, 100, 500), 600);
  // subiendo: una fila de margen arriba
  assert.equal(scrollFor(6, 100, 600, 500), 500);
  assert.equal(scrollFor(1, 100, 600, 500), 0);
  // nunca más allá del final de la lista (12 filas: hasta 700)
  assert.equal(scrollFor(11, 100, 600, 500, 12), 700);
});

test('películas MP4 con el índice al final: el principio y el final del archivo a la vez; del índice solo falta lo que no llegó con el final, en partes iguales a la vez (2.0.15)', async () => {
  const { Mp4Mse } = require('../src/player/mp4mse.ts');
  const realFetch = global.fetch;
  const MB = 1048576;
  const size = 100 * MB;
  const moovSize = 5 * MB;
  const moovAt = size - moovSize;
  const box = (out, at, len, type) => {
    out[at] = (len >>> 24) & 255; out[at + 1] = (len >>> 16) & 255; out[at + 2] = (len >>> 8) & 255; out[at + 3] = len & 255;
    for (let i = 0; i < 4; i++) out[at + 4 + i] = type.charCodeAt(i);
  };
  const asked = [];
  global.fetch = async (url, { headers }) => {
    const sfx = /bytes=-(\d+)/.exec(headers.Range);
    const m = /bytes=(\d+)-(\d+)/.exec(headers.Range);
    const a = sfx ? size - +sfx[1] : +m[1];
    const b = sfx ? size : Math.min(size, +m[2] + 1);
    asked.push([a, b - a]);
    const out = new Uint8Array(b - a);
    // ftyp (24) + mdat (hasta el índice) + moov al final
    const put = (at, len, type) => { if (at >= a && at + 8 <= b) box(out, at - a, len, type); };
    put(0, 24, 'ftyp');
    put(24, moovAt - 24, 'mdat');
    put(moovAt, moovSize, 'moov');
    return { status: 206, url, headers: { get: k => (k === 'content-range' ? 'bytes ' + a + '-' + (b - 1) + '/' + size : k === 'content-length' ? String(b - a) : null) }, arrayBuffer: async () => out.buffer };
  };
  try {
    const r = new Mp4Mse({}, 'http://fixture.invalid/index-end.mp4');
    const moov = await r.readMoov();
    assert.equal(moov.length, moovSize - 8);
    // el final del archivo (3 MB) junto con el principio
    assert.ok(asked.some(([a, len]) => a === size - 3 * MB && len === 3 * MB), JSON.stringify(asked));
    // del índice solo lo que faltaba (2 MB), en hasta 3 partes, sin un pedido de 1 MB para leer primero su tamaño
    const mid = asked.filter(([a]) => a >= moovAt && a < size - 3 * MB);
    assert.ok(mid.length >= 1 && mid.length <= 3, JSON.stringify(mid));
    const got = mid.reduce((n, [, len]) => n + len, 0);
    assert.ok(got >= 2 * MB && got <= 2 * MB + 16, String(got));
    r.destroy();
  } finally { global.fetch = realFetch; }
});

test('películas: un «.mp4» que es MKV (cabecera EBML) se reconoce con el primer pedido, sin buscar un índice MP4', async () => {
  const { Mp4Mse, NOT_MP4_MKV } = require('../src/player/mp4mse.ts');
  const realFetch = global.fetch;
  const asked = [];
  global.fetch = async (url, { headers }) => {
    const sfx = /bytes=-(\d+)/.exec(headers.Range);
    const m = /bytes=(\d+)-(\d+)/.exec(headers.Range);
    const total = 10 * 1073741824;
    const a = sfx ? total - +sfx[1] : +m[1];
    const b = sfx ? total : +m[2] + 1;
    asked.push(sfx ? 'final' : a);
    const out = new Uint8Array(Math.min(b - a, 4 * 1048576));
    if (a === 0) out.set([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00]);
    return { status: 206, url, headers: { get: k => (k === 'content-range' ? 'bytes ' + a + '-' + (b - 1) + '/' + 10 * 1073741824 : k === 'content-length' ? String(b - a) : null) }, arrayBuffer: async () => out.buffer };
  };
  try {
    const r = new Mp4Mse({}, 'http://fixture.invalid/remux.mp4');
    assert.equal(await r.readMoov(), null);
    assert.equal(r.why, NOT_MP4_MKV);
    // solo el principio del archivo (cabecera y principio del video) y su final: ningún pedido buscando un índice MP4
    assert.ok(asked.every(a => a === 0 || a === 'final'), JSON.stringify(asked));
    r.destroy();
  } finally { global.fetch = realFetch; }
});

test('películas: con video bajado y la imagen sin avanzar nunca en 8 s se da por no decodificable (Vega no avisa el error)', () => {
  const { StartWatch } = require('../src/player/startwatch.ts');
  let w = new StartWatch();
  // abre en 0, con 5 s por delante y quieto
  assert.equal(w.stuck(0, 5, false, 1000), false);
  assert.equal(w.stuck(0, 5, false, 8000), false);
  assert.equal(w.stuck(0, 5, false, 9100), true);
  assert.equal(w.stuck(0, 5, false, 20000), false); // una sola vez
  // sin video por delante (bajando) o en pausa no cuenta
  w = new StartWatch();
  assert.equal(w.stuck(0, 1, false, 1000), false);
  assert.equal(w.stuck(0, 1, false, 30000), false);
  assert.equal(w.stuck(0, 5, true, 40000), false);
  // un salto de la app no es «avanzar»; avanzar de verdad lo deja tranquilo
  w = new StartWatch();
  assert.equal(w.stuck(0, 5, false, 1000), false);
  w.moved(1.2);
  assert.equal(w.stuck(1.2, 5, false, 2000), false);
  assert.equal(w.stuck(2, 5, false, 3000), false);
  assert.equal(w.started, true);
  assert.equal(w.stuck(2, 5, false, 60000), false);
});

test('versión de Vega OS: se lee de keplerOSVersion (texto u objeto) y se sabe si es anterior a 2.0', () => {
  const { osVersion, osBefore2 } = require('../src/lib/osversion.ts');
  global.__rnConstants = { isTesting: false, uiMode: 'tv', keplerOSVersion: '1.2.0' };
  assert.equal(osVersion(), '1.2.0');
  assert.equal(osBefore2(), true);
  global.__rnConstants = { keplerOSVersion: { major: 2, minor: 0, patch: 5 } };
  assert.equal(osVersion(), '2.0.5');
  assert.equal(osBefore2(), false);
  global.__rnConstants = {};
  assert.equal(osVersion(), '');
  assert.equal(osBefore2(), false);
});

test('películas MP4: la segunda vez que se abre (Continuar viendo) el índice se pide a la vez que el principio', async () => {
  const { Mp4Mse } = require('../src/player/mp4mse.ts');
  const realFetch = global.fetch;
  const MB = 1048576;
  const size = 100 * MB;
  const moovSize = 5 * MB;
  const moovAt = size - moovSize;
  const box = (out, at, len, type) => {
    out[at] = (len >>> 24) & 255; out[at + 1] = (len >>> 16) & 255; out[at + 2] = (len >>> 8) & 255; out[at + 3] = len & 255;
    for (let i = 0; i < 4; i++) out[at + 4 + i] = type.charCodeAt(i);
  };
  let asked = [];
  let gate = null;
  global.fetch = async (url, { headers }) => {
    const m = /bytes=(\d+)-(\d+)/.exec(headers.Range);
    const a = +m[1];
    const b = Math.min(size, +m[2] + 1);
    asked.push(a);
    // el principio tarda (como el servidor IPTV): con el índice recordado, sus partes ya se pidieron
    if (a === 0 && gate) await gate;
    const out = new Uint8Array(b - a);
    const put = (at, len, type) => { if (at >= a && at + 8 <= b) box(out, at - a, len, type); };
    put(0, 24, 'ftyp');
    put(24, moovAt - 24, 'mdat');
    put(moovAt, moovSize, 'moov');
    return { status: 206, url, headers: { get: k => (k === 'content-range' ? 'bytes ' + a + '-' + (b - 1) + '/' + size : k === 'content-length' ? String(b - a) : null) }, arrayBuffer: async () => out.buffer };
  };
  try {
    const u = 'http://fixture.invalid/again.mp4';
    const first = new Mp4Mse({}, u);
    assert.equal((await first.readMoov()).length, moovSize - 8);
    assert.match(first.diag(), /indice_recordado=false/);
    first.destroy();
    asked = [];
    let open;
    gate = new Promise(r => (open = r));
    const again = new Mp4Mse({}, u);
    const p = again.readMoov();
    await new Promise(r => setTimeout(r, 0));
    // antes de que conteste el principio, el índice ya se está pidiendo
    assert.ok(asked.some(a => a >= moovAt), JSON.stringify(asked));
    open();
    assert.equal((await p).length, moovSize - 8);
    assert.match(again.diag(), /indice_recordado=true/);
    again.destroy();
  } finally { global.fetch = realFetch; }
});

test('pantalla grande: cambiar rápido con ▲▼ espera todos los cierres pendientes, no solo el último (sin pantalla negra)', async () => {
  let slowDone;
  let ready = false;
  // el canal anterior todavía se cierra; el de paso (no llegó a iniciarse) se cierra al instante
  previews.playerClosing(new Promise(resolve => { slowDone = resolve; }));
  previews.playerClosing(Promise.resolve());
  previews.waitForLivePreview().then(() => { ready = true; });
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(ready, false);
  slowDone();
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(ready, true);
});

test('2.6.11: películas y series: el reproductor nuevo espera el cierre real del anterior (más de 5 s), hasta 15 s', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  let slowDone;
  // el reproductor de Amazon tarda 8 s en soltar el archivo (servidor lento)
  previews.playerClosing(new Promise(resolve => { slowDone = resolve; }));
  let capped = false;
  let full = null;
  previews.waitForLivePreview().then(() => { capped = true; });
  previews.waitPlayersClosed(15000).then(ok => { full = ok; });
  t.mock.timers.tick(5100);
  await flush();
  assert.equal(capped, true, 'los canales siguen esperando como mucho 5 s');
  assert.equal(full, null, 'películas y series todavía esperan');
  t.mock.timers.tick(2900);
  slowDone();
  await flush();
  assert.equal(full, true, 'se inicia apenas se cerró el anterior');
  // un cierre que nunca termina: se sigue a los 15 s (como mucho), avisando que no se cerró
  previews.playerClosing(new Promise(() => {}));
  let stuck = null;
  previews.waitPlayersClosed(15000).then(ok => { stuck = ok; });
  t.mock.timers.tick(14900);
  await flush();
  assert.equal(stuck, null);
  t.mock.timers.tick(200);
  await flush();
  assert.equal(stuck, false);
  // sin nada pendiente (el cierre trabado ya venció su tope): al instante
  let now = null;
  previews.waitPlayersClosed(15000).then(ok => { now = ok; });
  await flush();
  assert.equal(now, true);
  t.mock.timers.reset();
});
test('3.2.9: tras un segundo plano largo el reproductor nuevo espera el cierre real del anterior (aunque venció su tope) y 3 s más', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  let none = 'x';
  previews.afterLongBackground(15000).then(v => { none = v; });
  await flush();
  assert.equal(none, null, 'sin segundo plano largo: nada que esperar');
  let done;
  // el reproductor se cerró al pasar a segundo plano y su cierre no terminó mientras la app dormía (venció el tope de 15 s)
  previews.playerClosing(new Promise(resolve => { done = resolve; }));
  t.mock.timers.tick(16000);
  await flush();
  previews.markLongBackground();
  let got = null;
  previews.afterLongBackground(15000).then(v => { got = v; });
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(got, null, 'todavía espera el cierre');
  done();
  await flush();
  t.mock.timers.tick(2900);
  await flush();
  assert.equal(got, null, 'y 3 s para el sistema');
  // (un cierre de una prueba anterior que nunca termina: como mucho 15 s desde que se empezó a esperar)
  t.mock.timers.tick(7200);
  await flush();
  t.mock.timers.tick(3100);
  await flush();
  assert.equal(typeof got, 'boolean', 'nunca espera para siempre');
  let again = 'x';
  previews.afterLongBackground(15000).then(v => { again = v; });
  await flush();
  assert.equal(again, null, 'una sola vez');
  t.mock.timers.reset();
});
test('canal: empieza en el primer IDR del segmento (no en un cuadro I cualquiera: imagen verde o quieta al abrir)', () => {
  const { startIndex } = require('../src/lib/tsmux.ts');
  const au = (type, key, pts = 100) => ({ pts, dts: pts, key, nals: [new Uint8Array([type, 0x88])] });
  // cuadro I sin IDR, dos P y después el IDR: se empieza en el IDR
  assert.equal(startIndex([au(0x01, true), au(0x01, false), au(0x01, false), au(0x65, true)]), 3);
  // canal que nunca manda IDR: en el primer cuadro I, como antes
  assert.equal(startIndex([au(0x01, false), au(0x01, true), au(0x01, false)]), 1);
  assert.equal(startIndex([au(0x01, false)]), -1);
});

test('canal: al abrir, video quieto con el audio sonando (cuadros sin sumar y reloj avanzando) se detecta en segundos', () => {
  const { LiveHls } = require('../src/player/livehls.ts');
  let frames = 10;
  const v = { currentTime: 0, paused: false, removeEventListener() {}, getVideoPlaybackQuality: () => ({ totalVideoFrames: frames }) };
  const r = new LiveHls(v, 'http://fixture.invalid/live.m3u8');
  r.mode = 'mp4';
  r.mux = { hasVideo: () => true };
  r.startedAt = Date.now();
  assert.equal(r.videoStuck(), false);
  // 4 s sin cuadros nuevos y el reloj avanzó 3,5 s: quieto
  r.vFramesAt = Date.now() - 4000;
  v.currentTime = 3.5;
  assert.equal(r.videoStuck(), true);
  // sumando cuadros, bien
  frames = 40;
  assert.equal(r.videoStuck(), false);
  // canal de solo audio, o pasados los primeros 20 s: no se mira
  r.vFramesAt = Date.now() - 4000;
  v.currentTime = 9;
  r.mux = { hasVideo: () => false };
  assert.equal(r.videoStuck(), false);
  r.mux = { hasVideo: () => true };
  r.startedAt = Date.now() - 25000;
  assert.equal(r.videoStuck(), false);
  r.destroy();
});

test('sesión: el panel «sin línea» solo cierra la sesión si antes dio la línea de este equipo (o lo bloqueó)', () => {
  const src = fs.readFileSync(require.resolve('../src/api/panel.ts'), 'utf8');
  const fn = /export function lineLost\([^)]*\): boolean \{\n([^}]*)\}/.exec(src);
  assert.ok(fn, 'lineLost en src/api/panel.ts');
  const lineLost = new Function('answered', 'line', 'seen', 'blocked', fn[1]);
  // se entró escribiendo usuario y contraseña y el panel nunca dio la línea de este equipo: no se saca al cliente
  assert.equal(lineLost(true, false, false, false), false);
  // el panel la daba y la quitó (o la demo venció): sí
  assert.equal(lineLost(true, false, true, false), true);
  // equipo bloqueado: siempre
  assert.equal(lineLost(true, false, false, true), true);
  // el panel no contestó, o sigue dando la línea: no
  assert.equal(lineLost(false, false, true, false), false);
  assert.equal(lineLost(true, true, true, false), false);
});

test('2.1.3: una sola respuesta «sin línea» no saca al cliente: se confirma a los 2 minutos; el bloqueo, al momento', () => {
  const src = fs.readFileSync(require.resolve('../src/api/panel.ts'), 'utf8');
  const fn = /export function sessionVerdict\([^)]*\): [^{]+\{\n([^}]*)\}/.exec(src);
  assert.ok(fn, 'sessionVerdict en src/api/panel.ts');
  const v = new Function('line', 'answered', 'gone', 'blocked', 'pending', fn[1]);
  // el panel dejó de dar la línea: primero se confirma
  assert.equal(v(false, true, true, false, false), 'confirm');
  // a los 2 minutos sigue sin darla: se cierra
  assert.equal(v(false, true, false, false, true), 'logout');
  // la volvió a dar, o no contestó: sigue abierta
  assert.equal(v(true, true, false, false, true), 'keep');
  assert.equal(v(false, false, false, false, true), 'keep');
  // línea escrita que el panel nunca dio: sigue abierta
  assert.equal(v(false, true, false, false, false), 'keep');
  // equipo bloqueado: al momento
  assert.equal(v(false, true, true, true, false), 'logout');
});

test('2.1.3: inicio de sesión: si el panel no contesta se le pregunta otra vez antes de pedir usuario y contraseña; una cuenta escrita que el panel no pudo registrar se registra más tarde', () => {
  const login = fs.readFileSync(require.resolve('../src/screens/Login.tsx'), 'utf8');
  assert.match(login, /!ln && !panelAnswered\(\) && !deviceBlocked\(\)/);
  assert.match(login, /registerLater\(reg\.ok \? null :/);
  const app = fs.readFileSync(require.resolve('../src/App.tsx'), 'utf8');
  assert.match(app, /registerPending\(deviceId\(\), ses\.user\)/);
});

test('2.6.0: número del equipo solo del equipo (identificador de Vega, sin MAC en esta prueba): el mismo siempre; el ya guardado se respeta; nunca uno al azar', async () => {
  const disk = new Map();
  // como lo da Vega de verdad: un objeto Uuid con 16 bytes
  let vendor = async () => ({ bytes: [0x6f,0x1c,0x2a,0x3b,0x4d,0x5e,0x4f,0x60,0x8a,0x7b,0x9c,0x0d,0x1e,0x2f,0x3a,0x4b] });
  let storageFail = false;
  const prev = Module._load;
  Module._load = function(request, parent, isMain) {
    if (request === '@react-native-async-storage/async-storage') return { __esModule: true, default: {
      getAllKeys: async () => { if (storageFail) throw new Error('storage'); return [...disk.keys()]; },
      multiGet: async ks => ks.map(k => [k, disk.get(k)]),
      setItem: async (k, v) => { disk.set(k, v); },
      removeItem: async k => { disk.delete(k); },
    } };
    if (request === '@amazon-devices/kepler-identifiers') return { KeplerIdentifiers: { getVendorTrackingId: () => vendor() } };
    if (request === '@amazon-devices/keplerscript-netmgr-lib') throw new Error('sin el módulo');
    return prev.call(this, request, parent, isMain);
  };
  const start = async () => {
    for (const f of ['../src/lib/storage.ts', '../src/lib/deviceid.ts']) delete require.cache[require.resolve(f)];
    const storage = require('../src/lib/storage.ts');
    const dev = require('../src/lib/deviceid.ts');
    await storage.loadStorage();
    await dev.prepareDeviceId();
    await new Promise(r => setTimeout(r, 0));
    return dev;
  };
  try {
    let dev = await start();
    const id = dev.deviceId();
    assert.equal(id, dev.idFromUuid('6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b'));
    assert.ok(!id.startsWith('00'));
    // desinstalar y volver a instalar (nada guardado): el mismo número
    disk.clear();
    dev = await start();
    assert.equal(dev.deviceId(), id);
    // lo guardado no se puede leer (cierre de golpe): el mismo número, nada escrito encima
    disk.set('latmpx:device_id', id);
    storageFail = true;
    dev = await start();
    assert.equal(dev.deviceId(), id);
    storageFail = false;
    // el número que ya estaba guardado (instalación de antes) se respeta mientras el panel no diga otro
    disk.clear();
    disk.set('latmpx:device_id', 'AB:CD:EF:01:23:45:67:89');
    dev = await start();
    assert.equal(dev.deviceId(), 'AB:CD:EF:01:23:45:67:89');
    assert.equal(dev.vendorId(), id);
    assert.deepEqual(dev.hwKeys(), ['v' + id.replace(/:/g, '')]);
    // sin la función (o UUID en ceros) y nada guardado: NO hay número inventado ni se guarda nada
    for (const v of [async () => { throw new Error('sin módulo'); }, async () => ({ bytes: new Array(16).fill(0) })]) {
      vendor = v;
      disk.clear();
      dev = await start();
      assert.equal(dev.deviceId(), '');
      assert.equal(disk.has('latmpx:device_id'), false);
    }
    // Vega tarda en contestar la primera vez (error pasajero): se le pregunta otra vez y sale el del equipo
    let calls = 0;
    vendor = async () => { if (++calls === 1) throw new Error('ocupado'); return { bytes: [0x6f,0x1c,0x2a,0x3b,0x4d,0x5e,0x4f,0x60,0x8a,0x7b,0x9c,0x0d,0x1e,0x2f,0x3a,0x4b] }; };
    disk.clear();
    dev = await start();
    assert.equal(dev.deviceId(), id);
    // (2 o más: los reintentos en segundo plano de los inicios sin número de arriba también preguntan)
    assert.ok(calls >= 2);
    assert.equal(dev.idFromUuid(''), '');
    assert.notEqual(dev.idFromUuid('11111111-2222-4333-8444-555555555555'), dev.idFromUuid('11111111-2222-4333-8444-555555555556'));
  } finally {
    Module._load = prev;
    for (const f of ['../src/lib/storage.ts', '../src/lib/deviceid.ts']) delete require.cache[require.resolve(f)];
  }
});
test('2.0.14: al salir de la pantalla grande el reproductor vuelve a la miniatura del mismo canal; si nadie lo toma, se cierra', async () => {
  const player = () => { const p = { paused: 0, closed: 0, destroyed: 0 }; return { p, v: { pause() { p.paused++; }, deinitialize: async () => { p.closed++; } }, c: { destroy: async () => { p.destroyed++; } } }; };
  // la miniatura del mismo canal lo toma: no se cierra nada
  const a = player();
  previews.offerReturn('101', a.v, a.c);
  assert.equal(previews.takeReturn('999'), null, 'otro canal no se lo lleva');
  const got = previews.takeReturn('101');
  assert.ok(got && got.v === a.v && got.c === a.c);
  assert.equal(previews.takeReturn('101'), null, 'una sola vez');
  await tick();
  assert.deepEqual(a.p, { paused: 0, closed: 0, destroyed: 0 });
  // se eligió otro canal: el que volvía se cierra (pausa, lector y reproductor) y el siguiente espera ese cierre
  const b = player();
  previews.offerReturn('102', b.v, b.c);
  previews.dropReturn();
  await previews.waitForLivePreview();
  assert.deepEqual(b.p, { paused: 1, closed: 1, destroyed: 1 });
  // un segundo ofrecido reemplaza al primero (que se cierra)
  const c1 = player();
  const c2 = player();
  previews.offerReturn('103', c1.v, c1.c);
  previews.offerReturn('104', c2.v, c2.c);
  await previews.waitForLivePreview();
  assert.equal(c1.p.closed, 1);
  assert.ok(previews.takeReturn('104'));
  // la marca «abierto desde TV en vivo» se usa una vez
  assert.equal(previews.takeLiveOrigin(), false);
  previews.markLiveOrigin();
  assert.equal(previews.takeLiveOrigin(), true);
  assert.equal(previews.takeLiveOrigin(), false);
  // la miniatura entregó su reproductor pero la pantalla grande abre otro canal: se cierra (antes quedaba abierto)
  const d = player();
  previews.offerPreview({ url: 'http://x/1.m3u8', v: d.v, c: d.c, at: Date.now() });
  assert.equal(previews.takePreview('http://x/2.m3u8'), null);
  await previews.waitForLivePreview();
  assert.equal(d.p.closed, 1);
});

test('índice compartido (VPS / VDS): el panel firma, la máquina lo tiene o lo recibe por partes; sin máquina nada', async () => {
  const calls = [];
  let has = null;
  let machine = true;
  const prev = Module._load;
  Module._load = function(request, parent, isMain) {
    if (request === '../api/panel') return { cloud: async (file, method, p) => {
      calls.push('panel');
      return { ok: true, code: 200, body: JSON.stringify(machine ? { ok: true, head: 'https://vps.invalid/w?do=vidx&head=1', url: 'https://vps.invalid/w?do=vidx' } : { ok: false }) };
    } };
    if (request === '../lib/http') return { http: async (url, o = {}) => {
      if (o.method === 'POST') {
        const p = JSON.parse(o.body);
        calls.push('part' + p.i + '/' + p.n);
        return { ok: true, code: 200, body: JSON.stringify({ ok: true, saved: p.i === p.n - 1 }) };
      }
      if (url.includes('head=1')) { calls.push('head'); return { ok: true, code: 200, body: JSON.stringify(has ? { ok: true, kind: 'm', size: has.size, len: has.text.length } : { ok: false }) }; }
      calls.push('body');
      return { ok: true, code: 200, body: 'VIDX1 m ' + has.size + ' ' + has.text.length + '\n' + has.text };
    } };
    return prev.call(this, request, parent, isMain);
  };
  try {
    delete require.cache[require.resolve('../src/player/sharedindex.ts')];
    const s = require('../src/player/sharedindex.ts');
    const u = 'http://fixture.invalid/movie/u/p/77.mp4';
    // la máquina no lo tiene: null, y el equipo que lo lee lo sube directo a la máquina (3,2 MB → 3 partes)
    assert.equal(await s.sharedIndex(u, 'm'), null);
    s.shareIndex(u, 'm', 900, () => 'A'.repeat(3200000));
    s.shareIndex(u, 'm', 900, () => 'B');
    await new Promise(r => setTimeout(r, 1200));
    assert.deepEqual(calls, ['panel', 'head', 'part0/3', 'part1/3', 'part2/3']);
    // otro archivo que la máquina sí tiene: llega entero y no se vuelve a subir
    calls.length = 0;
    has = { size: 1234, text: 'QUJD' };
    const u2 = 'http://fixture.invalid/movie/u/p/78.mp4';
    assert.deepEqual(await s.sharedIndex(u2, 'm'), { kind: 'm', size: 1234, text: 'QUJD' });
    assert.equal(s.sharedKnown(u2), true);
    s.shareIndex(u2, 'm', 1234, () => 'X');
    await new Promise(r => setTimeout(r, 50));
    assert.deepEqual(calls, ['panel', 'head', 'body']);
    // el archivo cambió en el servidor: lo de la máquina no se usa más y el índice que se lea lo reemplaza
    s.sharedStale(u2);
    assert.equal(s.sharedKnown(u2), false);
    s.shareIndex(u2, 'm', 1300, () => 'Y');
    await new Promise(r => setTimeout(r, 50));
    assert.equal(calls[calls.length - 1], 'part0/1');
    // sin VPS / VDS (o distribuidor sin VDS propia): el panel dice que no; ni se pregunta a una máquina ni se sube nada
    calls.length = 0;
    machine = false;
    const u3 = 'http://fixture.invalid/movie/u/p/79.mp4';
    assert.equal(await s.sharedIndex(u3, 'm'), null);
    s.shareIndex(u3, 'm', 900, () => 'Z');
    await new Promise(r => setTimeout(r, 50));
    assert.deepEqual(calls, ['panel']);
    // canales u otras direcciones: nunca se le pregunta al panel
    assert.equal(await s.sharedIndex('http://fixture.invalid/live/u/p/1.ts', 'm'), null);
    assert.equal(s.parseShared('VIDX1 m 10 5\nABCD'), null);
  } finally {
    Module._load = prev;
  }
});

test('control parental como Roku: adultos visibles u ocultos, bloquear categorías y contenido protegido en esta sesión; mostrar adultos ya no desbloquea todo', () => {
  const acc = fs.readFileSync(require.resolve('../src/screens/Account.tsx'), 'utf8');
  for (const k of ['Canales y categorías para adultos', 'Bloquear categorías', 'Contenido protegido en esta sesión']) assert.ok(acc.includes("t('" + k + "')"), k);
  // el PIN de «adultos» solo cambia hide_adult; desbloquear la sesión es la otra opción
  assert.match(acc, /if \(p === 'adult'\) \{\s*setPref\('hide_adult', '0'\);\s*refreshCatalog\(\);\s*\}/);
  assert.match(acc, /p === 'unlock'\) \{\s*catalog\.unlocked = true;/);
  const pin = fs.readFileSync(require.resolve('../src/components/PinDialog.tsx'), 'utf8');
  assert.ok(!pin.includes('catalog.unlocked'), 'el diálogo no desbloquea por su cuenta');
  const lock = fs.readFileSync(require.resolve('../src/components/CategoryLock.tsx'), 'utf8');
  assert.ok(lock.includes("writeJson('blocked_cats'"), 'las bloqueadas se guardan donde las lee el catálogo');
  const cat = fs.readFileSync(require.resolve('../src/data/catalog.ts'), 'utf8');
  assert.ok(cat.includes("readJson<string[]>('blocked_cats')"));
});

test('guía dentro del canal: lo de ahora de toda la carpeta en un solo pedido al panel, sin repetir los ya pedidos', async () => {
  const g = require('../src/data/liveGuide.ts');
  const now = Math.floor(Date.now() / 1000);
  guidePanel.length = 0;
  guideReply = payload => ({ epg: Object.fromEntries(payload.channels.map(c => [c.id, [{ t: 'Ahora ' + c.id, d: '', s: now - 60, e: now + 600 }]])) });
  const chans = Array.from({ length: 30 }, (_, i) => ({ id: 'g' + i, epg: 'e' + i, name: 'Canal ' + i }));
  await g.panelBatch(chans);
  assert.equal(guidePanel.length, 1);
  assert.equal(guidePanel[0].channels.length, 30);
  assert.equal(g.nowOf(g.panelCached('g7')).t, 'Ahora g7');
  await g.panelBatch(chans.slice(5, 20));
  assert.equal(guidePanel.length, 1, 'los ya pedidos no se vuelven a pedir');
  guideReply = null;
});

test('guía dentro del canal: la completa sale del servidor y queda guardada; sin nada por venir usa la del panel', async () => {
  const g = require('../src/data/liveGuide.ts');
  const now = Math.floor(Date.now() / 1000);
  const b64 = x => Buffer.from(x).toString('base64');
  respond = () => ({ epg_listings: [
    { title: b64('Antes'), description: '', start_timestamp: now - 7200, stop_timestamp: now - 60 },
    { title: b64('Ahora'), description: b64('Sinopsis'), start_timestamp: now - 60, stop_timestamp: now + 3600 },
    { title: b64('Mañana'), description: '', start_timestamp: now + 86400, stop_timestamp: now + 90000 },
  ] });
  const before = requests;
  const full = await g.fullGuide(session, { id: 'full1', epg: '', name: 'Uno' }, []);
  assert.equal(requests - before, 1, 'una sola consulta (get_simple_data_table)');
  assert.deepEqual(full.map(e => e.t), ['Antes', 'Ahora', 'Mañana']);
  assert.equal(g.nowOf(full, now).d, 'Sinopsis');
  await g.fullGuide(session, { id: 'full1', epg: '', name: 'Uno' }, []);
  assert.equal(requests - before, 1, 'la segunda vez sale de la memoria');
  // el servidor no tiene nada por venir: get_short_epg y después el panel
  respond = () => ({ epg_listings: [] });
  guidePanel.length = 0;
  guideReply = () => ({ epg: { full2: [{ t: 'Del panel', d: '', s: now - 30, e: now + 900 }] } });
  const viaPanel = await g.fullGuide(session, { id: 'full2', epg: 'x', name: 'Dos' }, []);
  assert.equal(viaPanel[0].t, 'Del panel');
  assert.equal(guidePanel.length, 1);
  respond = null;
  guideReply = null;
});

test('guía dentro del canal: ventana de ayer a pasado mañana y días a las 00:00 del equipo', () => {
  const g = require('../src/data/liveGuide.ts');
  const now = Math.floor(new Date(2026, 10, 25, 20, 30).getTime() / 1000);
  const [from, to] = g.guideWindow(now);
  assert.equal(from, Math.floor(new Date(2026, 10, 24).getTime() / 1000));
  assert.equal(to, Math.floor(new Date(2026, 10, 28).getTime() / 1000));
  assert.equal(g.dayStart(now), Math.floor(new Date(2026, 10, 25).getTime() / 1000));
});

test('guía sin solapes: un programa con fin equivocado ya no queda «en vivo» cuando empezó el siguiente', () => {
  const { cleanGuide } = require('../src/api/xtream.ts');
  const h = 3600;
  const g = cleanGuide([
    { t: 'Noticias', d: '', s: 23 * h, e: 23 * h + 8 * h },
    { t: 'Película', d: '', s: 24 * h, e: 26 * h },
    { t: 'Película', d: '', s: 24 * h, e: 26 * h },
    { t: 'Vacío', d: '', s: 30 * h, e: 30 * h },
  ]);
  assert.deepEqual(g.map(e => [e.t, e.s, e.e]), [['Noticias', 23 * h, 24 * h], ['Película', 24 * h, 26 * h]]);
  const now = 25 * h;
  assert.equal(g.find(e => e.s <= now && now < e.e).t, 'Película');
});

test('3.2.7: con el video sonando no se rehace el índice (slimMoov trababa 2-3 s) y el equipo solo sube índices de hasta 3 MB; Inicio no se arma debajo del reproductor', () => {
  const mp4 = fs.readFileSync(require.resolve('../src/player/mp4mse.ts'), 'utf8');
  assert.ok(!/slimMoov\(|saveIndex\(/.test(mp4), 'sin índice adelgazado ni guardado en el equipo');
  assert.match(mp4, /const SHARE_MAX = 3 \* 1048576;/);
  assert.match(mp4, /if \(moov\.length > SHARE_MAX\) return;\s*setTimeout/);
  const browse = fs.readFileSync(require.resolve('../src/screens/Browse.tsx'), 'utf8');
  assert.match(browse, /if \(active\) shownRev\.current = catalogRev;/);
  assert.match(browse, /\}, \[ready, section, rev, platforms, brandRev\]\);/);
  const player = fs.readFileSync(require.resolve('../src/screens/Player.tsx'), 'utf8');
  assert.match(player, /if \(!live && first\) bbStep\('reproduciendo/);
});
