// Teclas del control (web/remote.ts): cada pulsación cuenta una sola vez, la mande como la mande el televisor.
const { test } = require('node:test');
const assert = require('node:assert');
const esbuild = require('esbuild');

const code = esbuild.buildSync({
  stdin: { contents: "export * from './remote'; export { BackHandler } from './back';", resolveDir: __dirname + '/../web', loader: 'ts' },
  bundle: true, format: 'cjs', platform: 'node', write: false,
}).outputFiles[0].text;

// la app recién abierta, con un documento mínimo; t = la hora de los eventos (epoch: navegador viejo)
function tv(epoch = 0) {
  const on = {};
  const listen = (type, l) => (on[type] = on[type] || []).push(l);
  const body = { tagName: 'BODY' };
  const document = { addEventListener: listen, activeElement: body, body, querySelectorAll: () => [], querySelector: () => null };
  const window = { addEventListener: listen, history: { pushState() {} } };
  const mod = { exports: {} };
  new Function('module', 'exports', 'document', 'window', 'requestAnimationFrame', 'setInterval', code)(mod, mod.exports, document, window, () => 0, () => 0);
  const seen = { keys: [], back: 0, pressed: 0 };
  mod.exports.onRemote(e => seen.keys.push(e.eventType));
  mod.exports.BackHandler.addEventListener('hardwareBackPress', () => (seen.back++, true));
  mod.exports.installRemote();
  const fire = (type, t, props = {}) => {
    const e = { type, timeStamp: epoch + t, repeat: false, stopped: false, prevented: false, target: body, ...props };
    e.preventDefault = () => (e.prevented = true);
    e.stopImmediatePropagation = () => (e.stopped = true);
    for (const l of on[type] || []) if (!e.stopped) l(e);
    // como react-native-web: OK pulsa al soltarse si la tecla llegó, y un clic también pulsa
    if (type === 'keydown' && e.keyCode === 13 && !e.stopped) seen.down = true;
    if (type === 'keyup' && e.keyCode === 13 && seen.down) (seen.down = false), seen.pressed++;
    if (type === 'click' && !e.stopped) seen.pressed++;
    return e;
  };
  return { seen, fire, down: (c, t, repeat) => fire('keydown', t, { keyCode: c, repeat: !!repeat }), up: (c, t) => fire('keyup', t, { keyCode: c }) };
}

const KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'select', 415: 'play', 19: 'pause', 413: 'pause', 179: 'playpause', 10252: 'playpause',
  412: 'rewind', 227: 'rewind', 417: 'fastforward', 228: 'fastforward', 33: 'channel_up', 427: 'channel_up', 34: 'channel_down', 428: 'channel_down', 457: 'info', 403: 'menu', 404: 'menu' };

test('todas las teclas: una vez, aunque el televisor las mande dos', () => {
  for (const [k, name] of Object.entries(KEYS)) {
    const c = +k;
    const a = tv();
    a.down(c, 1000), a.up(c, 1090);
    assert.deepEqual(a.seen.keys, [name], name + ' normal');
    const b = tv();
    b.down(c, 1000), b.down(c, 1004), b.up(c, 1090), b.up(c, 1093);
    assert.deepEqual(b.seen.keys, [name], name + ' dos veces antes de soltar');
    const d = tv();
    d.down(c, 1000), d.up(c, 1010), d.down(c, 1012), d.up(c, 1020);
    assert.deepEqual(d.seen.keys, [name], name + ' pulsación entera repetida');
    const f = tv();
    f.down(c, 1000), f.up(c, 1080), f.down(c, 1140), f.up(c, 1200);
    assert.deepEqual(f.seen.keys, [name, name], name + ' dos toques rápidos de verdad son dos');
  }
});

test('OK con el clic del navegador Android: antes o después de soltar, una sola pulsación', () => {
  for (const order of [['down', 'click', 'up'], ['down', 'up', 'click'], ['click', 'down', 'up']]) {
    const a = tv();
    for (let n = 0; n < 3; n++) order.forEach((what, i) => (what === 'click' ? a.fire('click', 1000 + n * 900 + i * 40) : a[what](13, 1000 + n * 900 + i * 40)));
    assert.equal(a.seen.pressed, 3, order.join(' '));
  }
});

test('el mouse y el dedo siguen haciendo clic', () => {
  const a = tv();
  a.fire('click', 1000), a.fire('click', 1200);
  a.down(13, 3000), a.up(13, 3080), a.fire('click', 3600);
  assert.equal(a.seen.pressed, 4);
});

test('sostener: OK y pausa una vez; las flechas y adelantar se repiten', () => {
  const hold = (c, flag) => {
    const a = tv();
    a.down(c, 1000);
    for (let t = 1500; t < 2000; t += 100) a.down(c, t, flag);
    a.up(c, 2000);
    return a.seen.keys.length;
  };
  for (const c of [13, 179, 403]) assert.equal(hold(c, true), 1);
  for (const c of [39, 228, 33]) assert.equal(hold(c, true), 6), assert.equal(hold(c, false), 6);
});

test('Atrás: una vez con la tecla, el historial del navegador o los dos en cualquier orden', () => {
  for (const c of [8, 27, 461, 10009]) {
    for (const order of [['k'], ['h'], ['k', 'h'], ['h', 'k'], ['k', 'k', 'h']]) {
      const a = tv();
      order.forEach((w, i) => (w === 'k' ? a.down(c, 1000 + i * 5) : a.fire('popstate', 1000 + i * 5)));
      assert.equal(a.seen.back, 1, c + ' ' + order);
    }
  }
});

test('navegador viejo trabado: dos toques atendidos juntos siguen siendo dos', () => {
  const a = tv(1.7e12);
  a.down(39, 1000), a.up(39, 1001), a.down(39, 1002), a.up(39, 1003);
  assert.equal(a.seen.keys.length, 2);
  const b = tv(1.7e12);
  b.down(39, 1000), b.down(39, 1002), b.up(39, 1003);
  assert.equal(b.seen.keys.length, 1);
});

test('el teclado del sistema (229) no pierde letras', () => {
  const a = tv();
  assert.equal(a.down(229, 1000).stopped || a.down(229, 1010).stopped, false);
});

test('Whale TV: las teclas que el televisor publica en VK_*', () => {
  const vk = { VK_BACK: 608, VK_BACK_SPACE: 8, VK_PLAY: 700, VK_FAST_FWD: 701, VK_SUBTITLE: 702, VK_LEFT: 37, VK_INFO: 65 };
  Object.assign(globalThis, vk);
  try {
    const a = tv();
    let t = 1000;
    for (const c of [608, 700, 701, 702, 37, 65]) a.down(c, (t += 1000)), a.up(c, t + 80);
    assert.deepEqual(a.seen.keys, ['play', 'fastforward', 'menu', 'left'], 'las letras (65) siguen siendo letras');
    assert.equal(a.seen.back, 1);
  } finally {
    for (const k of Object.keys(vk)) delete globalThis[k];
  }
});
