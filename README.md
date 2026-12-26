# MPX Player · Whale OS web (tienda de Whale TV)

App web (HTML5) para los televisores con Whale OS. Sale de MPX Station 1.7.5 (rama `mpxstation`): la app de Vega OS con
react-native-web, sin nada de Media Station X. El APK para Whale OS 10 está en la rama `whaleOS`.

| Televisor | App |
|---|---|
| Whale OS 10 (Android 13) | APK (`whaleOS`); también abre la web |
| Whale TV 1.x, 2.x y 3.x (Linux: Philips, AOC, TCL…) | solo esta |

## Qué cambia frente a MPX Station

- **Id en el panel `whale`**, la misma casilla «Whale OS» del distribuidor que el APK. En Clientes MAC sale como «Whale OS (web)»
  (`brand: web` → `whale_web`).
- **MAC del equipo:** del id real del televisor, con el script oficial de Whale TV (Device info API, `src/lib/platform.ts`). Si el
  televisor no lo da, queda el número guardado en la app; un id inventado por el script (`zeasn_…`) no se usa.
- **Teclas:** además de la tabla de siempre, las constantes `VK_*` que publica cada televisor (`web/remote.ts`).
- **Salir:** `SmartTvA_API.exit()` si existe; si no, `window.close()` (`web/back.ts`).
- **Audio y subtítulos:** `api/media_whale.php` del panel. Primero el televisor; lo que no puede, la VPS / VDS. A las máquinas ya
  instaladas no hay que subirles nada.
- **Ninguna otra marca de televisor en los textos** (requisito ZN-FUN-1901 de Whale TV; lo revisa `tools/whale.test.js`).

## Instalar

1. **Hosting:** descomprime `MPXWhaleWeb.zip` (Releases › `whale-web-latest`) en `master/whaletv/`, al lado de `panel/`, y pon tu
   secreto en su `.htaccess` (32 letras y números o más).
2. **Worker nuevo** en Cloudflare con `tools/cloudflare/whale-worker.mjs`. Variables: `ORIGIN` (Text) =
   `https://<dominio del panel>/master`; `ORIGIN_SECRET` (Secret) = el mismo secreto. Con su propio dominio y sin «Always Use HTTPS».
   El dominio no puede nombrar una marca de televisor.
3. **Revisión:** `http://<dominio>/check` en cualquier navegador dice si todo está en su lugar.
4. **Panel:** los archivos de «Whale OS web» en `ACTUALIZACION.md` del panel, y «Whale OS» encendido en cada distribuidor.
5. **Portal de Whale TV:** app HTML5 con la dirección `http://<dominio>/`. Va por **http**: su navegador no abre video http (casi
   todo el IPTV) dentro de una página https. Por https el Worker pasa a http una vez.

El Worker entrega la página y `app.js` solo a televisores (por el userAgent); computadoras y celulares reciben 403. Un userAgent se
puede falsificar: es para que no se abra en un navegador común.

## Probar

El emulador de Whale TV (portal › Emulator, VirtualBox) abre la dirección como un televisor, con control remoto. Su documentación
dice que no reproduce HLS: ahí se prueban menús, login y teclas; los canales, en un televisor.

```bash
npm ci
npm run typecheck && npm test && node tools/cloudflare/whale-worker.test.mjs
npm run build      # dist/
```

GitHub Actions compila cada cambio de la rama (`.github/workflows/whaleos-web.yml`). La llave del panel es el secreto
`PANEL_KEY` / `PANEL_MASTER_KEY` del repositorio; nunca va en el código (`config/README.md`).

Para traer cambios de MPX Station: `git cherry-pick` del commit de `mpxstation`.
