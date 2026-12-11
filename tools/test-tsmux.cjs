// Salida del TsMux (src/lib/tsmux.ts) byte a byte: segmentos HLS MPEG-TS hechos con ffmpeg y el sha256 de lo entregado
// por el código anterior a 3.1.9 (tools/test-tsmux.golden.json). Si cambia un byte, falla. `--update` regenera los golden.
// push() y pushAsync() deben dar lo mismo. Se salta si no hay ffmpeg.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }, fileName: filename,
}).outputText, filename);
const { TsMux } = require('../src/lib/tsmux.ts');

const GOLDEN = path.join(__dirname, 'test-tsmux.golden.json');
const update = process.argv.includes('--update');
const have = spawnSync('ffmpeg', ['-version']).status === 0;
const src = (s) => ['-f', 'lavfi', '-i', s];
const CASES = {
  'h264-720p-bframes-aac-stereo': [...src('testsrc2=size=1280x720:rate=25:duration=12'), ...src('sine=frequency=440:sample_rate=48000:duration=12'),
    '-c:v', 'libx264', '-bf', '3', '-g', '75', '-c:a', 'aac', '-ac', '2'],
  'h264-1080p-nobframes-aac-5.1': [...src('testsrc2=size=1920x1080:rate=25:duration=12'), ...src('sine=frequency=330:sample_rate=48000:duration=12'),
    '-c:v', 'libx264', '-bf', '0', '-g', '75', '-c:a', 'aac', '-ac', '6'],
  'h264-1080p-nobframes-aac-mono': [...src('testsrc2=size=1920x1080:rate=30:duration=12'), ...src('sine=frequency=550:sample_rate=44100:duration=12'),
    '-c:v', 'libx264', '-bf', '0', '-g', '90', '-c:a', 'aac', '-ac', '1'],
  'h264-mp2': [...src('testsrc2=size=854x480:rate=25:duration=12'), ...src('sine=frequency=660:sample_rate=48000:duration=12'),
    '-c:v', 'libx264', '-bf', '2', '-g', '75', '-c:a', 'mp2', '-ac', '2'],
  'h264-solo-video': [...src('testsrc2=size=1280x720:rate=25:duration=12'), '-c:v', 'libx264', '-bf', '3', '-g', '75', '-an'],
};

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const segmentsOf = (dir) => fs.readdirSync(dir).filter(f => f.endsWith('.ts')).sort().map(f => new Uint8Array(fs.readFileSync(path.join(dir, f))));
const sig = (r) => (r.ok ? { ok: true, mime: r.mime, sha: r.data ? sha(r.data) : null, len: r.data ? r.data.length : 0 } : { ok: false, why: r.why });

test('TsMux: salida idéntica a la de referencia', { skip: !have && 'sin ffmpeg: prueba omitida' }, async () => {
  const golden = fs.existsSync(GOLDEN) && !update ? JSON.parse(fs.readFileSync(GOLDEN, 'utf8')) : {};
  const out = {};
  let tSync = 0;
  let tAsync = 0;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tsmux-'));
  for (const [name, args] of Object.entries(CASES)) {
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    const r = spawnSync('ffmpeg', ['-v', 'error', ...args, '-pix_fmt', 'yuv420p', '-f', 'hls', '-hls_time', '3', '-hls_playlist_type', 'vod',
      '-hls_segment_type', 'mpegts', '-hls_segment_filename', path.join(dir, 's%d.ts'), path.join(dir, 'p.m3u8')]);
    assert.equal(r.status, 0, name + ': ' + r.stderr);
    const segs = segmentsOf(dir);
    assert.ok(segs.length >= 3, name + ': pocos segmentos');
    const mux = new TsMux(name.includes('solo-video') ? -1 : 0, false, 3);
    const got = [];
    const t0 = process.hrtime.bigint();
    for (const s of segs) got.push(sig(mux.push(s)));
    tSync += Number(process.hrtime.bigint() - t0) / 1e6;
    out[name] = got;
    if (typeof TsMux.prototype.pushAsync === 'function') {
      const m2 = new TsMux(name.includes('solo-video') ? -1 : 0, false, 3);
      const t1 = process.hrtime.bigint();
      const got2 = [];
      let yields = 0;
      for (const s of segs) got2.push(sig(await m2.pushAsync(s, async () => { yields++; await new Promise(r => setImmediate(r)); })));
      tAsync += Number(process.hrtime.bigint() - t1) / 1e6;
      assert.deepEqual(got2, got, name + ': pushAsync distinto de push');
      assert.ok(yields > 0);
    }
    if (!update) assert.deepEqual(got, golden[name], name + ': la salida cambió');
  }
  fs.rmSync(root, { recursive: true, force: true });
  if (update) fs.writeFileSync(GOLDEN, JSON.stringify(out, null, 1) + '\n');
  console.log('tiempo push: ' + tSync.toFixed(0) + ' ms' + (tAsync ? ', pushAsync: ' + tAsync.toFixed(0) + ' ms' : ''));
});

// 3.2.9: en el Fire TV un segmento de canal tardaba 1,3-3,7 s y Vega cerraba la app. pushAsync cede el turno en cada etapa
// (también al leer y copiar los cuadros): ningún tramo de corrido se lleva una buena parte del segmento (antes, la copia
// del video y la unión final eran ~la mitad)
test('3.2.9: pushAsync sin tramos largos de corrido (segmento de 10 s en 1080p)', { skip: !have && 'sin ffmpeg: prueba omitida' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsmux-hd-'));
  const r = spawnSync('ffmpeg', ['-v', 'error', ...src('testsrc2=size=1920x1080:rate=25:duration=20,noise=alls=12:allf=t'), ...src('sine=frequency=440:sample_rate=48000:duration=20'),
    '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '6M', '-bf', '2', '-g', '50', '-c:a', 'aac', '-ac', '2', '-pix_fmt', 'yuv420p', '-f', 'hls', '-hls_time', '10',
    '-hls_playlist_type', 'vod', '-hls_segment_type', 'mpegts', '-hls_segment_filename', path.join(dir, 's%d.ts'), path.join(dir, 'p.m3u8')]);
  assert.equal(r.status, 0, String(r.stderr));
  const segs = segmentsOf(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  let total = 0;
  let maxBlock = 0;
  for (let loop = 0; loop < 3; loop++) {
    const m = new TsMux(0, false, 3);
    for (const s of segs) {
      const t0 = performance.now();
      let last = t0;
      const got = await m.pushAsync(s, async () => {
        if (loop) maxBlock = Math.max(maxBlock, performance.now() - last);
        await new Promise(res => setImmediate(res));
        last = performance.now();
      });
      assert.ok(got.ok);
      if (loop) {
        maxBlock = Math.max(maxBlock, performance.now() - last);
        total += performance.now() - t0;
      }
    }
  }
  const per = total / (2 * segs.length);
  console.log('segmento: ' + per.toFixed(1) + ' ms, tramo más largo: ' + maxBlock.toFixed(1) + ' ms');
  assert.ok(maxBlock < per / 3, 'tramo de ' + maxBlock.toFixed(1) + ' ms en un segmento de ' + per.toFixed(1) + ' ms');
});
