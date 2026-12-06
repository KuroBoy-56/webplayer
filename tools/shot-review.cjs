// Capturas del tema de prueba para la tienda (NO va en el build): node tools/shot-review.cjs
// Arma una página con esbuild (mismos shims que build-webos.js) con datos falsos y saca 4 PNG a 1920x1080 con Playwright.
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = process.argv[2] || '/tmp/claude-0/-home-user/ab84546a-739c-51a5-b6e7-ec2a93e5d4d3/scratchpad/review-shots';
fs.mkdirSync(out, { recursive: true });
const entry = `
import './web/polyfills';
import { AppRegistry } from 'react-native-web';
import React from 'react';
import Review from './src/screens/Review';
const data = {
  movies: [1, 2, 3, 4].map(n => ({ name: 'Video de prueba ' + n, url: 'http://x/' + n + '.mp4' })),
  series: [1, 2, 3].map(n => ({ name: 'Episodio ' + n, url: 'http://x/e' + n + '.mp4' })),
};
AppRegistry.registerComponent('mpx', () => () => <Review data={data} />);
AppRegistry.runApplication('mpx', { rootTag: document.getElementById('root') });
`;
(async () => {
  const res = await esbuild.build({
    absWorkingDir: root,
    stdin: { contents: entry, resolveDir: root, loader: 'tsx' },
    outfile: path.join(out, 'shot.js'),
    bundle: true,
    format: 'iife',
    jsx: 'automatic',
    alias: {
      'react-native': './web/shims/react-native.tsx',
      '@amazon-devices/react-native-kepler': './web/shims/kepler.ts',
      '@amazon-devices/react-native-w3cmedia': './web/shims/w3cmedia.tsx',
      '@react-native-async-storage/async-storage': './web/shims/async-storage.ts',
    },
    loader: { '.png': 'file', '.jpg': 'file' },
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'window' },
    logLevel: 'warning',
  });
  fs.writeFileSync(path.join(out, 'index.html'), '<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex;flex-direction:column;width:100%;height:100%}:focus{outline:none}</style></head><body><div id="root"></div><script src="shot.js"></script></body></html>');
  const { chromium } = require('playwright');
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: 'es-ES' });
  p.on('pageerror', e => console.log('pageerror', e.message));
  await p.goto('file://' + path.join(out, 'index.html'));
  await p.waitForTimeout(800);
  const shot = async n => { await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, n) }); };
  const focusText = txt => p.evaluate(t => { const el = [...document.querySelectorAll('[tabindex]')].find(e => e.textContent.trim() === t || e.textContent.includes(t)); el.focus(); }, txt);
  await shot('1-inicio.png');
  await p.getByText('Películas', { exact: true }).click();
  await p.waitForTimeout(300);
  await focusText('Video de prueba 2');
  await shot('2-peliculas.png');
  await focusText('Series');
  await p.keyboard.press('Enter').catch(() => {});
  await p.getByText('Series', { exact: true }).first().click();
  await p.waitForTimeout(300);
  await focusText('Episodio 1');
  await shot('3-series.png');
  await p.getByText('Ajustes', { exact: true }).first().click();
  await shot('4-ajustes.png');
  await b.close();
  console.log('Listo:', out);
})().catch(e => { console.error(e); process.exit(1); });
