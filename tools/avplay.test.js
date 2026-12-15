// web/shims/w3cmedia.tsx con un AVPlay simulado: tvSelectTrack elige la pista n de su tipo (el orden del archivo que
// lee probe.ts) con su índice de AVPlay, y tvSubtitleOff apaga los subtítulos. Sin televisor ni red.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const file = path.join(__dirname, '..', 'web', 'shims', 'w3cmedia.tsx');
const calls = [];
globalThis.webapis = {
  avplay: {
    getTotalTrackInfo: () => [
      { type: 'VIDEO', index: 0 },
      { type: 'AUDIO', index: 1, extra_info: '{"language":"spa"}' },
      { type: 'AUDIO', index: 2, extra_info: '{"language":"eng"}' },
      { type: 'TEXT', index: 0, extra_info: '{"track_lang":"spa"}' },
      { type: 'TEXT', index: 1, extra_info: '{"track_lang":"eng"}' },
    ],
    setSelectTrack: (t, i) => calls.push(['select', t, i]),
    setSilentSubtitle: v => calls.push(['silent', v]),
  },
};

function load() {
  const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    fileName: file,
  }).outputText;
  const m = new Module(file, module);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  const orig = Module._load;
  Module._load = function (req, parent, isMain) {
    if (req === 'react-native-web') return { View: () => null };
    if (req === '../../src/lib/http') return { UA: 'prueba' };
    return orig.call(this, req, parent, isMain);
  };
  try {
    m._compile(src, file);
  } finally {
    Module._load = orig;
  }
  return m.exports;
}

test('AVPlay: anuncia que abre los archivos solo y sin MSE', () => {
  const { VideoPlayer } = load();
  const v = new VideoPlayer();
  assert.equal(v.nativeFiles, true);
  assert.equal(v.noMse, true);
  assert.equal(v.nativeHls, true);
});

test('AVPlay: el segundo audio del archivo es la pista 2 de AVPlay (también llamada suelta)', () => {
  const { VideoPlayer } = load();
  const v = new VideoPlayer();
  v.begin(); // el video ya avanza
  const sel = v.tvSelectTrack;
  calls.length = 0;
  assert.equal(sel('audio', 1), true);
  assert.deepEqual(calls, [['select', 'AUDIO', 2]]);
  assert.equal(sel('audio', 5), false);
});

test('AVPlay: subtítulo n y apagado', () => {
  const { VideoPlayer } = load();
  const v = new VideoPlayer();
  v.begin();
  calls.length = 0;
  assert.equal(v.tvSelectTrack('text', 1), true);
  assert.equal(v.tvSubtitleOff(), true);
  assert.deepEqual(calls, [['select', 'TEXT', 1], ['silent', false], ['silent', true]]);
});

test('AVPlay: el idioma elegido antes de que el video avance espera al arranque (no traba AVPlay)', () => {
  const { VideoPlayer } = load();
  const v = new VideoPlayer();
  let playing = 0;
  v.addEventListener('playing', () => playing++);
  calls.length = 0;
  assert.equal(v.tvSelectTrack('audio', 1), true);
  assert.deepEqual(calls, []);
  v.begin();
  assert.deepEqual(calls, [['select', 'AUDIO', 2]]);
  assert.equal(playing, 1);
});

test('AVPlay: en un canal en vivo el idioma se elige al momento (no en pleno play(), los canales no abrían)', () => {
  const { VideoPlayer } = load();
  const v = new VideoPlayer();
  v.liveHint = true;
  calls.length = 0;
  assert.equal(v.tvSelectTrack('audio', 1), true);
  assert.deepEqual(calls, [['select', 'AUDIO', 2]]);
  v.begin();
  assert.deepEqual(calls, [['select', 'AUDIO', 2]]);
});

test('AVPlay: un archivo que avisa 0 ms no cuenta como empezado; sin avanzar, salta un poco a los 4 s', async () => {
  const { VideoPlayer } = load();
  globalThis.window = globalThis.window || { innerWidth: 1920 };
  const seeks = [];
  let listener = null;
  const v = new VideoPlayer();
  v.av = {
    ...globalThis.webapis.avplay,
    open() {}, stop() {}, close() {}, setStreamingProperty() {}, setDisplayRect() {}, setDisplayMethod() {}, play() {},
    setListener: l => (listener = l),
    prepareAsync: ok => ok(),
    getDuration: () => 3000000,
    getCurrentStreamInfo: () => [],
    seekTo: ms => seeks.push(ms),
  };
  let playing = 0;
  v.addEventListener('playing', () => playing++);
  const realTimeout = globalThis.setTimeout;
  const timers = [];
  globalThis.setTimeout = (fn, ms) => (timers.push({ fn, ms }), 0);
  try {
    v.src = 'http://x/series/u/p/1.mp4';
    v.play();
  } finally {
    globalThis.setTimeout = realTimeout;
  }
  listener.oncurrentplaytime(0);
  listener.oncurrentplaytime(0);
  assert.equal(playing, 0);
  timers.find(t => t.ms === 4000).fn();
  assert.deepEqual(seeks, [1000]);
  listener.oncurrentplaytime(1200);
  assert.equal(playing, 1);
  timers.find(t => t.ms === 10000).fn();
  assert.deepEqual(seeks, [1000]);
});

test('Samsung: los canales en vivo van por el <video> del navegador; películas y series por AVPlay', () => {
  globalThis.document = globalThis.document || { createElement: () => ({ setAttribute() {}, style: {} }) };
  const { VideoPlayer } = load();
  assert.equal(new VideoPlayer(true).nativeLive, undefined);
  assert.equal(new VideoPlayer().nativeLive, true);
  assert.equal(new VideoPlayer(false).noMse, true);
});
