// Caja negra del reproductor (src/lib/blackbox.ts) y errores de JavaScript que ya no cierran la app (src/api/report.ts).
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

let disk = new Map();
let accepted = true;
const sent = [];
Module._load = function (request, parent, isMain) {
  if (request === '@react-native-async-storage/async-storage') return { __esModule: true, default: {
    getAllKeys: async () => [...disk.keys()],
    multiGet: async ks => ks.map(k => [k, disk.get(k) ?? null]),
    setItem: async (k, v) => { disk.set(k, v); },
    removeItem: async k => { disk.delete(k); },
  } };
  if (request === 'react-native') return { Platform: { constants: {} } };
  if (request === '../lib/osversion') return { osVersion: () => '2.0' };
  if (request === '../lib/aes') return { hasMasterKey: () => true, panelEncrypt: s => s };
  if (request === '../lib/http') return { formBody: o => JSON.stringify(o) };
  if (request === '../lib/tenant') return { APP_ID: 'vega', tenantCode: () => '' };
  if (request === './panel') return { panel: async (path, m, body) => {
    sent.push(JSON.parse(JSON.parse(body).data));
    return { ok: accepted };
  } };
  return originalLoad.call(this, request, parent, isMain);
};
after(() => {
  Module._load = originalLoad;
  require.extensions['.ts'] = previousTs;
});
const tick = () => new Promise(r => setTimeout(r, 5));
const fresh = async () => {
  for (const f of ['../src/lib/storage.ts', '../src/lib/blackbox.ts', '../src/lib/runtrace.ts', '../src/api/report.ts']) delete require.cache[require.resolve(f)];
  const storage = require('../src/lib/storage.ts');
  await storage.loadStorage();
  return { bb: require('../src/lib/blackbox.ts'), run: require('../src/lib/runtrace.ts'), report: require('../src/api/report.ts') };
};

test('la app se cierra sola durante una película: en la apertura siguiente queda lo último que hacía', async () => {
  disk = new Map();
  let { bb } = await fresh();
  bb.bbOpen('kind=movie titulo=Dune ext=mp4');
  bb.bbStep('reproduciendo modo=lector mp4', true);
  bb.bbStep('pos=120/9000s', true);
  await tick();
  // cierre de golpe: nada más se guarda; la app vuelve a abrir
  ({ bb } = await fresh());
  const got = bb.bbPending();
  assert.match(got, /kind=movie titulo=Dune/);
  assert.match(got, /reproduciendo modo=lector mp4/);
  assert.match(got, /pos=120\/9000s/);
  await tick();
  ({ bb } = await fresh());
  assert.equal(bb.bbPending(), '', 'se manda una sola vez');
});

test('un reproductor nuevo para el mismo video sigue en la misma caja (los pasos de antes no se pierden)', async () => {
  disk = new Map();
  let { bb } = await fresh();
  bb.bbOpen('kind=movie titulo=A');
  bb.bbStep('reproduciendo modo=lector', true);
  bb.bbStep('se cierra el reproductor', true);
  bb.bbOpen('kind=movie titulo=A continuar=300');
  await tick();
  ({ bb } = await fresh());
  const got = bb.bbPending();
  assert.match(got, /reproduciendo modo=lector/);
  assert.match(got, /se cierra el reproductor/);
  assert.match(got, /abrir kind=movie titulo=A continuar=300/);
});

test('salir del reproductor o pasar a segundo plano no cuenta como cierre', async () => {
  disk = new Map();
  let { bb } = await fresh();
  bb.bbOpen('kind=episode');
  bb.bbClose();
  await tick();
  ({ bb } = await fresh());
  assert.equal(bb.bbPending(), '');
  bb.bbOpen('kind=movie');
  bb.bbPause();
  await tick();
  assert.equal(disk.has('latmpx:bb_play'), false, 'en segundo plano el sistema puede cerrar la app sin que sea un error');
  bb.bbResume();
  await tick();
  assert.equal(disk.has('latmpx:bb_play'), true);
});

test('2.6.11: Inicio del control durante una película (el reproductor se cierra en segundo plano) y el sistema cierra la app: no llega como cierre', async () => {
  disk = new Map();
  let { bb } = await fresh();
  bb.bbOpen('kind=movie titulo=Maléfica');
  bb.bbStep('pos=80/5848s', true);
  // Player.tsx: AppState «background» -> bbPause y, después, la limpieza del reproductor (foreground = false)
  bb.bbPause();
  bb.bbStep('se cierra el reproductor', true);
  await tick();
  assert.equal(disk.has('latmpx:bb_play'), false, 'nada guardado en segundo plano');
  // el Fire TV cierra la app en segundo plano (normal): en la apertura siguiente no hay nada que mandar
  ({ bb } = await fresh());
  assert.equal(bb.bbPending(), '');
});

test('2.6.11: al volver del segundo plano se guarda otra vez, con los pasos de mientras tanto (un cierre ahí sí es un error)', async () => {
  disk = new Map();
  let { bb } = await fresh();
  bb.bbOpen('kind=episode titulo=El Señor de los Cielos');
  bb.bbStep('pos=2367/2582s', true);
  bb.bbPause();
  bb.bbStep('se cierra el reproductor', true);
  bb.bbResume();
  bb.bbOpen('kind=episode titulo=El Señor de los Cielos continuar=2367');
  await tick();
  ({ bb } = await fresh());
  const got = bb.bbPending();
  assert.match(got, /segundo plano/);
  assert.match(got, /se cierra el reproductor/);
  assert.match(got, /vuelve del segundo plano/);
  assert.match(got, /abrir kind=episode/);
  assert.ok(got.indexOf('segundo plano') < got.indexOf('se cierra el reproductor'), 'en el orden en que pasaron');
});

test('2.6.11: segundo plano y salir del reproductor: la caja queda lista para la próxima película', async () => {
  disk = new Map();
  let { bb } = await fresh();
  bb.bbOpen('kind=movie titulo=A');
  bb.bbPause();
  bb.bbClose();
  bb.bbOpen('kind=movie titulo=B');
  bb.bbStep('reproduciendo', true);
  await tick();
  ({ bb } = await fresh());
  assert.match(bb.bbPending(), /titulo=B/, 'después de cerrar, la caja guarda de nuevo');
});

test('error de JavaScript: va al panel y la app vuelve atrás en lugar de cerrarse; muchos seguidos, se cierra como antes', async () => {
  disk = new Map();
  sent.length = 0;
  const { report } = await fresh();
  let closed = 0;
  globalThis.ErrorUtils = { handler: null, getGlobalHandler() { return () => { closed++; }; }, setGlobalHandler(h) { this.handler = h; } };
  report.installCrashReporter();
  const recovered = [];
  report.setRecover(msg => recovered.push(msg));
  globalThis.ErrorUtils.handler(new Error('fallo A'), true);
  await tick();
  assert.deepEqual(recovered, ['fallo A']);
  assert.equal(closed, 0, 'la app no se cierra');
  assert.equal(sent[0].kind, 'crash');
  assert.equal(sent[0].message, 'fallo A');
  globalThis.ErrorUtils.handler(new Error('fallo B'), true);
  globalThis.ErrorUtils.handler(new Error('fallo C'), true);
  globalThis.ErrorUtils.handler(new Error('fallo D'), true);
  assert.equal(recovered.length, 3);
  assert.equal(closed, 1, 'el cuarto en 30 s: la app no puede seguir');
  // un error que no es fatal no hace nada más que avisar
  globalThis.ErrorUtils.handler(new Error('aviso'), false);
  assert.equal(closed, 1);
  delete globalThis.ErrorUtils;
});

test('el rastro de navegación agrupa escrituras, acota los pasos y persiste el aviso de memoria', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 3000 });
  disk = new Map();
  let { run } = await fresh();
  run.startRunTrace(true);
  run.traceRoute('main', 1);
  const first = disk.get('latmpx:bb_run');
  for (let n = 2; n < 10; n++) run.traceRoute('detail', n);
  assert.equal(disk.get('latmpx:bb_run'), first);
  t.mock.timers.tick(2000);
  assert.match(disk.get('latmpx:bb_run'), /profundidad=9/);
  run.traceMemoryWarning();
  const { steps } = JSON.parse(disk.get('latmpx:bb_run'));
  assert.equal(steps.length, 6);
  assert.match(steps.at(-1), /memoria baja/);

  ({ run } = await fresh());
  run.startRunTrace(true);
  assert.match(run.pendingRunReport('navigation').detail, /pantalla=detail profundidad=9/);
  assert.match(run.pendingRunReport('navigation').detail, /memoria baja/);
});

test('3.3.1: el avance de la carga del catálogo es una línea que se reescribe y queda en el equipo al momento', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 3000 });
  disk = new Map();
  let { run } = await fresh();
  run.startRunTrace(true);
  run.traceRoute('profiles', 1);
  run.traceProgress('carga películas bajando');
  run.traceProgress('carga películas leyendo 38MB');
  // cierre de golpe a mitad de la lectura: sin esperar los 2 s de escritura agrupada
  let steps = JSON.parse(disk.get('latmpx:bb_run')).steps;
  assert.equal(steps.length, 2);
  assert.match(steps[0], /pantalla=profiles/);
  assert.match(steps[1], /carga películas leyendo 38MB/);
  // otro paso en medio: la siguiente línea de avance ya no borra ese paso
  run.traceMemoryWarning();
  run.traceProgress('carga películas 31200 (14s)');
  steps = JSON.parse(disk.get('latmpx:bb_run')).steps;
  assert.equal(steps.length, 4);
  assert.match(steps[2], /memoria baja/);
  ({ run } = await fresh());
  run.startRunTrace(true);
  assert.match(run.pendingRunReport('navigation').detail, /carga películas 31200/);
});

test('nuevo montaje y segundo plano no crean un falso cierre; al volver se registra otra vez', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 3000 });
  disk = new Map();
  let { run, bb } = await fresh();
  run.startRunTrace(true);
  run.traceMainSection('movies');
  run.traceRoute('main', 1);
  assert.match(disk.get('latmpx:bb_run'), /pantalla=main\/movies/);
  run.traceMainSection('live');
  bb.bbOpen('kind=movie');
  run.startRunTrace(true);
  assert.equal(run.pendingRunReport('playback'), null);
  assert.equal(run.pendingRunReport('navigation'), null);
  assert.ok(disk.has('latmpx:bb_play'));
  t.mock.timers.tick(2000);
  assert.match(disk.get('latmpx:bb_run'), /pantalla=main\/live/);
  bb.bbClose();
  run.traceRoute('grid', 2);
  run.setRunTraceActive(false);
  t.mock.timers.tick(5000);
  run.traceMemoryWarning();
  assert.equal(disk.has('latmpx:bb_run'), false);
  run.setRunTraceActive(true);
  assert.match(disk.get('latmpx:bb_run'), /primer plano: pantalla=grid profundidad=2/);
  run.setRunTraceActive(false);

  ({ run } = await fresh());
  run.startRunTrace(true);
  assert.equal(run.pendingRunReport('navigation'), null);
});

test('un cierre de navegación se envía como aviso y un fallo de red deja el reporte para reintentar', async () => {
  disk = new Map();
  sent.length = 0;
  let { run, report } = await fresh();
  run.startRunTrace(true);
  run.traceRoute('grid', 2);
  ({ run, report } = await fresh());
  run.startRunTrace(true);
  accepted = false;
  report.reportPreviousRun();
  await tick();
  assert.equal(sent[0].kind, 'warning');
  assert.match(sent[0].detail, /pantalla=grid profundidad=2/);
  assert.ok(disk.has('latmpx:bb_due_run'));

  ({ run, report } = await fresh());
  run.startRunTrace(true);
  accepted = true;
  report.reportPreviousRun();
  await tick();
  assert.equal(sent.length, 2);
  assert.equal(sent[0].detail, sent[1].detail);
  assert.equal(disk.has('latmpx:bb_due_run'), false);
});

test('el cierre durante reproducción conserva ambos rastros en un reporte que vence en siete días', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 3000 });
  disk = new Map();
  let { run, bb } = await fresh();
  run.startRunTrace(true);
  run.traceRoute('player', 2);
  bb.bbOpen('kind=movie');
  ({ run } = await fresh());
  run.startRunTrace(true);
  const { detail } = run.pendingRunReport('playback');
  assert.match(detail, /kind=movie/);
  assert.match(detail, /pantalla=player profundidad=2/);
  assert.equal(run.pendingRunReport('navigation'), null);
  t.mock.timers.tick(7 * 24 * 60 * 60 * 1000 + 1);
  assert.equal(run.pendingRunReport('playback'), null);
  assert.equal(disk.has('latmpx:bb_due_play'), false);
});

test('3.2.9: 15 min o más fuera = arranque limpio; menos, como antes', () => {
  const { awayAction, AWAY_MS } = require('../src/lib/away.ts');
  assert.equal(AWAY_MS, 15 * 60000);
  assert.equal(awayAction(0), 'keep');
  assert.equal(awayAction(5 * 60000), 'keep', '5-15 min: el reproductor vuelve a la ficha como en 3.2.4');
  assert.equal(awayAction(15 * 60000 - 1), 'keep');
  assert.equal(awayAction(15 * 60000), 'cold');
  assert.equal(awayAction(74 * 60000), 'cold');
});

test('3.2.9: la salida por 15 min fuera no llega al panel como «sesión abierta» y queda anotada en la sesión siguiente', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 3000 });
  disk = new Map();
  let { run } = await fresh();
  run.startRunTrace(true);
  run.traceRoute('main', 1);
  run.setRunTraceActive(false);
  run.noteAwayExit(15);
  ({ run } = await fresh());
  run.startRunTrace(true);
  assert.equal(run.pendingRunReport('navigation'), null);
  assert.equal(run.pendingRunReport('playback'), null);
  run.traceRoute('login', 1);
  assert.match(disk.get('latmpx:bb_run'), /salida por 15 min fuera/);
  assert.equal(disk.has('latmpx:bb_bye'), false);
  // vuelta tras 20 min sin que corriera la salida: arranque limpio anotado
  run.traceAway('arranque limpio tras 20 min fuera');
  assert.match(disk.get('latmpx:bb_run'), /arranque limpio tras 20 min fuera/);
  run.setRunTraceActive(false);
});
