// Compila la app de Tizen en dist/: app.js (src/ de Vega + react-native-web + piezas del televisor),
// imágenes, index.html, config.xml e icono. Después `tizen package -t wgt` la empaqueta (ver README).
require('./prepare-key.js');
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });

esbuild
  .build({
    absWorkingDir: root,
    entryPoints: ['web/index.tsx'],
    outfile: 'dist/app.js',
    bundle: true,
    minify: true,
    format: 'iife',
    // Tizen 4.0 (televisores 2018) trae Chromium 56
    target: ['chrome56'],
    jsx: 'automatic',
    alias: {
      'react-native': './web/shims/react-native.tsx',
      '@amazon-devices/react-native-kepler': './web/shims/kepler.ts',
      '@amazon-devices/react-native-w3cmedia': './web/shims/w3cmedia.tsx',
      '@react-native-async-storage/async-storage': './web/shims/async-storage.ts',
    },
    loader: { '.png': 'file', '.jpg': 'file' },
    // Shaka (motor de Vega para HLS / DASH) no va en Samsung: AVPlay abre HLS / DASH solo. src/player/shaka.ts se
    // cambia por web/shims/shaka.ts (sin Shaka ni sus dependencias en app.js)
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
    for (const f of ['index.html', 'config.xml', 'icon.png']) fs.copyFileSync(path.join(root, 'tizen', f), path.join(dist, f));
    // fuentes para todas las escrituras (index.html las declara; solo se cargan si hacen falta)
    fs.cpSync(path.join(root, 'tizen', 'fonts'), path.join(dist, 'fonts'), { recursive: true });
    console.log('Listo: dist/ (abre dist/index.html en un navegador para probar)');
  })
  .catch(() => process.exit(1));
