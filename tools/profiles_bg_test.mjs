// Prueba del fondo de «¿Quién está viendo?» (assets/nf/profiles.js): nunca se queda quieto en el primer título.
// Uso: node tools/profiles_bg_test.mjs   (necesita Node y Playwright con Chromium; no se sube al hosting)
// Imágenes falsas: /ok/ contesta, /bad/ da 404, /hang/ no contesta nunca (la caché del panel colgada).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// PNG de 4x4 de un color
function png(r, g, b) {
    const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (t, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(t), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(4, 0); ihdr.writeUInt32BE(4, 4); ihdr[8] = 8; ihdr[9] = 2;
    const raw = Buffer.concat(Array.from({ length: 4 }, () => Buffer.from([0, r, g, b, r, g, b, r, g, b, r, g, b])));
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const imgs = [png(200, 30, 30), png(30, 200, 30), png(30, 30, 200), png(200, 200, 30)];

const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const m = u.pathname.match(/^\/(ok|bad|hang)\/(\d)/);
    if (m) {
        if (m[1] === 'bad') { res.writeHead(404); return res.end(); }
        if (m[1] === 'hang') return;
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        return res.end(imgs[Number(m[2]) % 4]);
    }
    if (u.pathname === '/profiles.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(fs.readFileSync(path.join(web, 'assets/nf/profiles.js'))); }
    if (u.pathname === '/page') {
        const first = u.searchParams.get('first'), rest = u.searchParams.get('rest');
        const items = [0, 1, 2, 3].map((i) => {
            const k = i === 0 ? first : rest;
            const pk = k === 'panelhang' ? 'hang' : k, tk = k === 'panelhang' ? 'ok' : k;
            return { fhd: `/${pk}/${i}?fhd`, hd: `/${tk}/${i}?hd`, orig: `/${tk}/${i}?orig`, w: 1920, t: 'Titulo ' + i, r: 7, y: '2026', k: 'movie', p: `/${tk}/${i}?p`, lg: '' };
        });
        const b = items[0];
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end(`<!doctype html><html><head><style>.pf-bg{position:fixed;inset:0;opacity:0}.pf-bg.ok{opacity:1}.pf-bg.up{z-index:1}</style>
<script>window.PF=${JSON.stringify({ state: null, bg: items, kinds: { movie: 'Película' } })};</script><script src="/profiles.js" defer></script></head>
<body><picture><source media="(orientation: portrait) and (max-width: 899px)" srcset="${b.p}"><img class="pf-bg" id="pfBg" alt="" src="${b.fhd}" srcset="${b.fhd} 1920w, ${b.orig} 3840w" sizes="100vw"></picture>
<aside id="pfHl"><b class="pf-hl-t">${b.t}</b></aside></body></html>`);
    }
    res.writeHead(404); res.end();
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();

// lo que se ve: la imagen de arriba que cargó y el nombre de abajo a la derecha
async function watch(first, rest, secs) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await p.goto(`${base}/page?first=${first}&rest=${rest}`, { waitUntil: 'domcontentloaded' });
    const seen = new Set();
    for (const end = Date.now() + secs * 1000; Date.now() < end; await p.waitForTimeout(250)) {
        seen.add(await p.evaluate(() => {
            const ok = [...document.querySelectorAll('img.pf-bg.ok')].filter((i) => i.naturalWidth > 0);
            const top = ok.find((i) => i.classList.contains('up')) || ok[0];
            return (top ? top.currentSrc.replace(/^.*\/(\w+)\/(\d)\?(\w+)$/, '$2:$3') : '-') + '|' + document.querySelector('.pf-hl-t').textContent;
        }));
    }
    await p.close();
    return [...seen];
}

let fails = 0;
function check(name, cond, seen) {
    console.log((cond ? 'ok    ' : 'FALLA ') + name + '  ' + seen.join(' → '));
    if (!cond) fails++;
}
const [normal, panelHang, firstHang, firstBad] = await Promise.all([
    watch('ok', 'ok', 12), watch('panelhang', 'panelhang', 18), watch('hang', 'ok', 24), watch('bad', 'ok', 13),
]);
check('normal: el primero al momento y a los 10 s el segundo', normal[0] === '0:fhd|Titulo 0' && normal.includes('1:fhd|Titulo 1'), normal);
check('la caché del panel no contesta: TMDB a los 6 s y sigue', panelHang.includes('0:hd|Titulo 0') && panelHang.some((s) => s.endsWith('|Titulo 1')), panelHang);
check('el primero no carga por ningún lado: pasa al segundo', firstHang.some((s) => s.startsWith('1:') && s.endsWith('|Titulo 1')), firstHang);
check('el primero da error: pasa al segundo', firstBad.some((s) => s.startsWith('1:') && s.endsWith('|Titulo 1')), firstBad);
await browser.close();
server.close();
console.log(fails ? `${fails} falla(s)` : 'todo bien');
process.exit(fails ? 1 : 0);
