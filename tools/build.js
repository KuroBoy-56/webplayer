// Compila MPX Station (Media Station X) en dist/: app.js (src/ de Vega + react-native-web + piezas del televisor),
// imágenes, index.html, .htaccess e iconos. dist/ se sube tal cual a master/mpxstation/ del hosting, ver README.
require('./prepare-key.js');
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });

// Televisores viejos (Samsung Tizen 3, LG webOS 3 / 4: Chromium 38–53): no entienden parte del JavaScript moderno
// («Unexpected token {» con una desestructuración) y les faltan funciones. Para ellos va también app-es5.js: la app pasada
// a ES5 con Babel (modo exacto: el modo suelto convertía mal [...set]), con solo los polyfills de core-js que usa, y
// vuelta a empaquetar y achicar con esbuild. Los demás siguen con app-m.js, la de siempre.
async function old(app, es5) {
  const babel = require('@babel/core');
  const out = await babel.transformAsync(fs.readFileSync(app, 'utf8'), {
    babelrc: false,
    configFile: false,
    compact: true,
    sourceType: 'unambiguous',
    presets: [['@babel/preset-env', { targets: { chrome: '38' }, useBuiltIns: 'usage', corejs: '3.52', modules: false, loose: false, exclude: ['transform-typeof-symbol'] }]],
  });
  const tmp = path.join(dist, 'app.es5.js');
  fs.writeFileSync(tmp, out.code);
  await esbuild.build({ absWorkingDir: root, entryPoints: [tmp], outfile: es5, bundle: true, minify: true, format: 'iife', target: ['es5'], legalComments: 'none', supported: { arrow: false, 'const-and-let': false, destructuring: false, 'template-literal': false, generator: false, class: false, 'object-extensions': false, 'for-of': false, 'default-argument': false, 'rest-argument': false, 'array-spread': false } });
  fs.rmSync(tmp);
  // app.js elige: app-m.js (la de siempre) donde el navegador entiende async y la desestructuración (Chromium 55+);
  // si no, app-es5.js. La página la pide con el permiso del Worker (app.js?p=…) y app.js lo pasa al archivo que carga.
  fs.writeFileSync(path.join(dist, 'app.js'), LOADER);
}
const LOADER = "(function(){var s=document.currentScript||document.scripts[document.scripts.length-1];var q=s&&s.src.indexOf('?')>=0?s.src.slice(s.src.indexOf('?')):'';var m=true;try{new Function('const {a}={a:1};let [b]=[a];async function f(){await b}')}catch(e){m=false}var t=document.createElement('script');t.src=(m?'app-m.js':'app-es5.js')+q;t.onerror=function(){window.onerror('No se pudo cargar la app. Vuelve a abrir Media Station X.','',0)};document.body.appendChild(t)})();";

esbuild
  .build({
    absWorkingDir: root,
    entryPoints: ['web/index.tsx'],
    outfile: path.join(dist, 'app-m.js'),
    bundle: true,
    minify: true,
    format: 'iife',
    // los televisores más viejos traen un Chromium antiguo; lo que les falta está en web/polyfills.ts
    target: ['chrome53'],
    jsx: 'automatic',
    alias: {
      'react-native': './web/shims/react-native.tsx',
      '@amazon-devices/react-native-kepler': './web/shims/kepler.ts',
      '@amazon-devices/react-native-w3cmedia': './web/shims/w3cmedia.tsx',
      '@react-native-async-storage/async-storage': './web/shims/async-storage.ts',
    },
    loader: { '.png': 'file', '.jpg': 'file' },
    // Shaka (motor de Vega para HLS / DASH) no va en MPX Station: el <video> del televisor abre HLS solo.
    // src/player/shaka.ts se cambia por web/shims/shaka.ts (sin Shaka ni sus dependencias en app.js)
    plugins: [
      {
        name: 'sin-shaka',
        setup(b) {
          b.onResolve({ filter: /^\.\/shaka$/ }, a => (/src[\\/]player$/.test(a.resolveDir) ? { path: path.join(root, 'web', 'shims', 'shaka.ts') } : undefined));
        },
      },
    ],
    assetNames: 'img/[name]-[hash]',
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'window' },
    legalComments: 'none',
    logLevel: 'info',
  })
  .then(() => {
    // MPX Station: la app siempre pide el panel al Worker (/api/ de su misma dirección); el dominio original (cifrado
    // en src/api/panel.ts) no va en app.js
    const hex = (fs.readFileSync(path.join(root, 'src/api/panel.ts'), 'utf8').match(/const PANEL_HEX =\s*'([0-9a-f]+)'/) || [])[1];
    const app = path.join(dist, 'app-m.js');
    if (!hex) throw new Error('PANEL_HEX no encontrado en src/api/panel.ts');
    fs.writeFileSync(app, fs.readFileSync(app, 'utf8').split(hex).join(''));
    if (fs.readFileSync(app, 'utf8').includes(hex.slice(0, 40))) throw new Error('el dominio del panel sigue en app.js');
    return old(app, path.join(dist, 'app-es5.js'));
  })
  .then(() => {
    for (const f of ['index.html', 'icon.png', 'icon_big.png', '.htaccess']) fs.copyFileSync(path.join(root, 'msx', f), path.join(dist, f));
    // fuentes para todas las escrituras (index.html las declara; solo se cargan si hacen falta)
    fs.cpSync(path.join(root, 'msx', 'fonts'), path.join(dist, 'fonts'), { recursive: true });
    console.log('Listo: dist/ (súbela a master/mpxstation/ del hosting; abre dist/index.html en un navegador para probar)');
  })
  .catch(() => process.exit(1));
