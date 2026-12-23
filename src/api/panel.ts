// Panel LatMpx: servidores (dns.php), equipo (auth.php) y nube con token
// (progress.php, epg.php, sports.php). Mismo contrato que la web, Android, Windows y Roku.
import { decodePanelUrl, dnsDecode, mopeDecrypt, mopeEncrypt } from '../lib/crypto';
import { hasMasterKey, panelDecrypt, panelEncrypt } from '../lib/aes';
import { formBody, http, HttpResult, json } from '../lib/http';
import { read, readJson, remove, storageLoaded, write, writeJson } from '../lib/storage';
import { cacheSeen, takeCacheOrder } from '../lib/cacheclear';
import { APP_ID, Brand, parseConfig, reportTenantProblem, scoped, TENANT_ERRORS, TENANT_FATAL, tenantCode, tenantFields } from '../lib/tenant';
import { lang, t } from '../lib/i18n';
import { normalizeBase, str } from '../lib/util';
import { currentId, deviceFresh, deviceId, hardId, hwKeys, syncDone, syncNeeded, vendorId } from '../lib/deviceid';

export type Session = {
  dns: string;
  base: string;
  user: string;
  pass: string;
  exp: number;
  created: number;
  active: string;
  max: string;
};

export type Server = { name: string; base: string };

// línea del panel; demo: el panel dice que es una DEMO ("demo": true en check_mac)
// demoExpires / demoDuration: fin (segundos Unix) y duración (segundos) de la demo según el panel
export type Line = Server & { user: string; pass: string; demo?: boolean; demoExpires?: number; demoDuration?: number };

const PANEL_HEX =
  '4979456d507a6876665741734e4341715053773850796f374e794d34657a3475507a67694e32553250534a6b4f444d38507a41675944733050436f6e656a4d2f496e6f6949796f734e7a30554e43496d5a53553650773d3d';

// esquema con el que respondió el dominio del panel, guardado en el equipo (d siempre ''; at = cuándo se encontró,
// a las 6 h se vuelve a probar). La «puerta pública» de versiones viejas (d = 'pub') se ignora: la app solo va al
// dominio del panel
type Door = { d: string; m: string; at: number };
const DOOR_KEY = 'panel_door';
const DOOR_TTL = 6 * 3600000;
let door: Door | null | undefined;
function knownDoor(): Door | null {
  if (door === undefined) {
    if (!storageLoaded()) return null; // aún sin leer lo guardado: se lee en el próximo pedido
    const j = readJson<Door>(DOOR_KEY);
    door = j && j.d === '' && (j.m === 'https' || j.m === 'http') && j.at > 0 ? j : null;
  }
  return door;
}

let apiBase = '';
function panelOriginBase(): string {
  if (apiBase) return apiBase;
  let u = decodePanelUrl(PANEL_HEX).trim();
  if (!u) return '';
  if (/\.php$/i.test(u)) u = u.slice(0, u.lastIndexOf('/') + 1);
  else if (!u.endsWith('/')) u += '/';
  apiBase = u;
  return u;
}
// base del panel (media, imágenes y avisos; el esquema que respondió lo da panelScheme())
export function panelApiBase(): string {
  return panelOriginBase();
}

// esquema con el que respondió el panel ('' si aún no se sabe)
export function panelScheme(): string {
  return knownDoor()?.m || '';
}
// POST por http que la redirección http→https del hosting reenvió sin cuerpo: el panel contesta 400
// «Missing parameters» (así salía en el login de un Fire TV Vega); no es la respuesta al pedido
function lostBody(r: HttpResult, scheme: string, method: string): boolean {
  return scheme === 'http' && method === 'POST' && r.code === 400 && json(r)?.error === 'Missing parameters';
}
// respuesta del propio panel, no una página del hosting o de un firewall ni el «HTTPS Required» de Cloudflare
function fromPanel(r: HttpResult): boolean {
  if (r.code <= 0 || r.body.trimStart().startsWith('<')) return false;
  if (r.ok) return true;
  try {
    JSON.parse(r.body);
    return true;
  } catch {
    return false;
  }
}
// Llama al panel solo por su dominio: https y, si no contesta el panel, http (el certificado del hosting puede
// fallar). Primero el esquema recordado con 8 s; si no contesta, el otro enseguida. El panel no usa el botón DNS.
// Mientras un pedido busca el esquema, los demás esperan y usan el que encontró. Siempre lleva ?lang= (idioma de la
// app): el panel traduce sus mensajes (progress, epg, sports, tmdb, alerta, media…); los códigos de error no cambian.
let confirmed = false;
let finding: Promise<HttpResult> | null = null;
export async function panel(file: string, method = 'GET', body = '', type = '', query = ''): Promise<HttpResult> {
  if (!panelOriginBase()) return { code: 0, body: '', ok: false };
  while (!confirmed && finding) await finding;
  const known = knownDoor();
  if (!known || Date.now() - known.at >= DOOR_TTL) confirmed = false;
  if (confirmed) return tryDoors(file, method, body, type, query);
  const p = tryDoors(file, method, body, type, query);
  finding = p;
  try {
    return await p;
  } finally {
    if (finding === p) finding = null;
  }
}
async function tryDoors(file: string, method: string, body: string, type: string, query: string): Promise<HttpResult> {
  const known = knownDoor();
  const fresh = known && Date.now() - known.at < DOOR_TTL ? known : null;
  const schemes = [...new Set([fresh?.m || 'https', 'https', 'http'])];
  let first: HttpResult | null = null;
  for (const [i, m] of schemes.entries()) {
    const url = panelOriginBase() + file + query + (query.includes('?') ? '&' : '?') + 'lang=' + lang();
    const u = m === 'http' ? url.replace(/^https:/i, 'http:') : url;
    const r = await http(u, { method, body: body || undefined, type: type || undefined, timeout: i === 0 ? 8000 : 15000, noDns: true });
    const lost = lostBody(r, m, method);
    if (!lost && fromPanel(r)) {
      if (!fresh || fresh.m !== m) {
        door = { d: '', m, at: Date.now() };
        writeJson(DOOR_KEY, door);
      }
      confirmed = true;
      return r;
    }
    if (i === 0) confirmed = false;
    if (!first && r.code > 0 && !lost) first = r;
  }
  return first || { code: 0, body: '', ok: false };
}

// "http://host:port/get.php?username=u&password=p&type=..." -> línea
export function lineFromUrl(name: string, url: string, user = '', pass = ''): (Server & { user: string; pass: string }) | null {
  if (!url) return null;
  const q = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
  const params: Record<string, string> = {};
  for (const part of q.split('&')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try {
        params[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1).replace(/\+/g, ' '));
      } catch {
        params[part.slice(0, i)] = part.slice(i + 1);
      }
    }
  }
  if (!user && params.username) user = params.username;
  if (!pass && params.password) pass = params.password;
  let base = url;
  if (url.includes('/get.php')) base = url.slice(0, url.indexOf('/get.php'));
  else if (url.includes('?')) base = url.slice(0, url.indexOf('?'));
  base = normalizeBase(base);
  if (!user || !pass || !base) return null;
  return { name, base, user, pass };
}

// Servidores (DNS) que el panel tiene configurados. Con distribuidor solo los suyos
// (login.php fetch_dns); dns.php es siempre la lista del dueño.
export async function panelDnsList(): Promise<Server[]> {
  const out: Server[] = [];
  const seen = new Set<string>();
  const r = tenantCode() ? { code: 0, body: '', ok: false } : await panel('dns.php');
  if (r.ok) {
    try {
      const j = JSON.parse(dnsDecode(r.body));
      for (const p of j?.portalsdns || []) {
        const u = str(p?.url);
        if (!u) continue;
        const b = normalizeBase(u);
        if (seen.has(b)) continue;
        seen.add(b);
        out.push({ name: str(p?.name), base: b });
      }
    } catch {
      // respuesta no válida: lista vacía
    }
  }
  for (const u of await panelFetchDns()) {
    const b = normalizeBase(u);
    if (!seen.has(b)) {
      seen.add(b);
      out.push({ name: '', base: b });
    }
  }
  out.forEach((s, i) => {
    if (!s.name) s.name = 'Servidor ' + (i + 1);
  });
  // la lista se guarda por si el panel no responde la próxima vez
  if (out.length) write(scoped('servers'), JSON.stringify(out));
  else {
    try {
      return JSON.parse(read(scoped('servers'), '[]'));
    } catch {
      return [];
    }
  }
  return out;
}

// auth.php: listas que el panel tiene asignadas a este equipo (sin llave). Solo responde con
// datos del dueño: con distribuidor se usa check_mac (login.php).
export async function panelPlaylists(deviceId: string): Promise<{ lines: Line[]; error: string }> {
  if (tenantCode()) return { lines: [], error: '' };
  const r = await panel('auth.php', 'POST', JSON.stringify({ data: mopeEncrypt(JSON.stringify({ mac_address: currentId(deviceId) })) }), 'application/json');
  if (r.code === 0) return { lines: [], error: t('No se pudo conectar con el panel. Revisa tu conexión a internet.') };
  const outer = json(r);
  if (!outer) return { lines: [], error: t('Respuesta no válida del panel') };
  let resp: any = null;
  if (str(outer.data)) {
    try {
      resp = JSON.parse(mopeDecrypt(outer.data));
    } catch {
      resp = null;
    }
  }
  if (!resp) resp = outer.plain;
  if (!resp) return { lines: [], error: '' };
  const tmdb = str(resp.tmdbKey);
  if (tmdb && tmdb !== 'missing_tmdb_key') write(scoped('tmdb_key'), tmdb);
  if (/^\d{4}$/.test(str(resp.parent_control))) write(scoped('panel_pin'), str(resp.parent_control));
  const lines: Line[] = [];
  const seen = new Set<string>();
  for (const o of resp.urls || []) {
    const ln = lineFromUrl(str(o?.name) || t('Servidor'), str(o?.url));
    if (ln && !seen.has(ln.base + '|' + ln.user)) {
      seen.add(ln.base + '|' + ln.user);
      lines.push(ln);
    }
  }
  return { lines, error: '' };
}

// ---------- token del panel (progress.php / epg.php / sports.php) ----------

let sessionRef: () => Session | null = () => null;
export function bindSession(fn: () => Session | null): void {
  sessionRef = fn;
}

// perfil elegido (api/profiles.ts): va como «profile» en cada llamada a progress.php; '' o 'main' = el principal
let profileRef: () => string = () => '';
let profileGone: () => void = () => {};
export function bindProfile(id: () => string, gone: () => void): void {
  profileRef = id;
  profileGone = gone;
}

// progress.php responde "demo": true (auth y GET ?v=2) cuando la línea es una DEMO
let demoHook: () => void = () => {};
export function onPanelDemo(fn: () => void): void {
  demoHook = fn;
}

// línea en uso (distribuidor + usuario@servidor): lo que se guarda por línea (estado del motor)
export function lineKey(): string {
  const s = sessionRef();
  return s ? tenantCode() + '|' + s.user + '@' + s.base : '';
}

// el token es de cada distribuidor (con Omitir, la clave de siempre)
export async function cloudToken(forceNew = false): Promise<string> {
  const s = sessionRef();
  if (!s) return '';
  const key = scoped('cloud_token2');
  // el token es de esta cuenta (usuario@servidor); si entra otra, no se reutiliza y se pide uno nuevo
  const scopeKey = scoped('cloud_token2_scope');
  const scope = s.user + '@' + s.base;
  if (read(scopeKey) !== scope) { remove(key); write(scopeKey, scope); }
  if (!forceNew) {
    const t = read(key);
    if (t) return t;
  }
  const r = await panel('progress.php', 'POST', JSON.stringify({ action: 'auth', user: s.user, pass: s.pass, dns: s.base, ...tenantFields(), platform: APP_ID, device: deviceId() }), 'application/json');
  tenantProblem(r);
  const j = json(r);
  if (j && j.demo === true && sessionRef() === s) demoHook();
  if (!j || !str(j.token)) return '';
  // vacía: el distribuidor no tiene clave (el panel nunca le da la del dueño): se olvida la guardada
  if ('tmdbKey' in j) {
    const tmdb = str(j.tmdbKey);
    if (tmdb && tmdb !== 'missing_tmdb_key') write(scoped('tmdb_key'), tmdb);
    else remove(scoped('tmdb_key'));
  }
  write(key, j.token);
  return j.token;
}

// error del distribuidor (vencido, suspendido…) en progress/epg/sports: lo revisa el guardián
function tenantProblem(r: HttpResult): void {
  if (!tenantCode() || r.code < 400 || r.code >= 500) return;
  const code = str(json(r)?.code);
  if (TENANT_FATAL.includes(code)) reportTenantProblem(code);
}

// petición con token; si venció (401) pide otro una vez
export async function cloud(file: string, method: 'GET' | 'POST', payload: Record<string, any> | null): Promise<HttpResult> {
  const ses = sessionRef();
  let tok = await cloudToken();
  if (!tok) return { code: 0, body: '', ok: false };
  const pid = file === 'progress.php' ? profileRef() : '';
  if (pid && pid !== 'main') payload = { ...(payload || {}), profile: pid };
  // avisos: la app va siempre (el panel decide por app si hay perfiles y avisos; un token viejo sin ella daba «enabled: false»)
  if (file === 'alerts.php') payload = { ...(payload || {}), platform: APP_ID };
  let r: HttpResult = { code: 0, body: '', ok: false };
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (method === 'GET') {
      let q = '?token=' + encodeURIComponent(tok);
      for (const k of Object.keys(payload || {})) q += '&' + k + '=' + encodeURIComponent(str(payload![k]));
      r = await panel(file, 'GET', '', '', q);
    } else {
      r = await panel(file, 'POST', JSON.stringify({ ...(payload || {}), token: tok }), 'application/json');
    }
    if (r.code !== 401 || attempt === 2) break;
    remove(scoped('cloud_token2'));
    tok = await cloudToken(true);
    if (!tok) break;
  }
  tenantProblem(r);
  const j = json(r);
  if (j && typeof j === 'object' && str(j.token)) write(scoped('cloud_token2'), j.token);
  if (file === 'progress.php' && j && typeof j === 'object' && j.demo === true && sessionRef() === ses) demoHook();
  // el perfil ya no existe (eliminado en otro equipo o la línea bajó de conexiones): vuelve a «¿Quién está viendo?»
  if (pid && r.code === 410 && str(j?.code) === 'profile_gone' && sessionRef() === ses && profileRef() === pid) profileGone();
  return r;
}

export function forgetCloud(): void {
  remove(scoped('cloud_token2'));
  remove(scoped('cloud_token2_scope'));
}

// ---------- login.php (con la llave maestra) ----------

// POST a login.php con el JSON cifrado (con distribuidor lleva "tenant" y "app")
// diferencia entre la hora del panel y la del equipo (segundos), para el "ts" de cada pedido
let clockSkew = 0;

// Número del equipo (panel: api/login.php «device_id», includes/device_alias.php). 2.5.0: en cada inicio de la app, con
// las claves fijas del equipo ("fixed"), el panel dice cuál es el número de este equipo. 2.6.0: con la MAC real
// ("hard") el número es siempre la MAC (el panel le pasa la línea de un número anterior); sin ella, el de Amazon. Una vez por inicio y distribuidor, antes del primer pedido con el
// número; como mucho 5 s de espera. Un panel viejo: sin la función contesta «Invalid action» y se vuelve a intentar
// en 6 h; el del 14 de noviembre no entiende "fixed" pero sí "fresh" (sin número guardado le devuelve el de antes).
let syncing: Promise<void> | null = null;
let syncOff = 0;
export async function deviceSync(): Promise<void> {
  const tenant = tenantCode();
  if (!hasMasterKey() || Date.now() < syncOff || !syncNeeded(tenant)) return;
  if (!syncing) {
    syncing = (async () => {
      try {
        const sent = deviceId();
        const r = await panelLogin('device_id', {
          mac_address: sent,
          hw: hwKeys(),
          base: vendorId(),
          fixed: 1,
          // 2.6.0: el número es la MAC real del equipo (el panel pasa a ella la línea de un número anterior)
          ...(hardId() ? { hard: 1 } : {}),
          ...(deviceFresh() ? { fresh: 1 } : {}),
        });
        const j = r.code === 200 ? json<any>(r) : null;
        const id = j && typeof j === 'object' ? str(j.device_id).toUpperCase() : '';
        if (/^[0-9A-F]{2}(:[0-9A-F]{2}){5,7}$/.test(id)) syncDone(tenant, sent, id);
        // panel sin la función (400) o sin respuesta: se vuelve a intentar más tarde, no en cada pedido
        else syncOff = Date.now() + (r.code === 400 ? 6 * 3600000 : 60000);
      } catch {
        syncOff = Date.now() + 60000;
      } finally {
        syncing = null;
      }
    })();
  }
  await Promise.race([syncing, new Promise<void>(res => setTimeout(res, 5000))]);
}

async function panelLogin(action: string, payload: Record<string, any>): Promise<HttpResult & { error?: string }> {
  if (action !== 'device_id' && typeof payload.mac_address === 'string') {
    await deviceSync();
    payload = { ...payload, mac_address: currentId(payload.mac_address) };
  }
  // verificador antihack del panel: hora del pedido ("ts"); si el reloj del equipo está mal, el panel
  // responde 401 ts_expired con su hora y se reintenta una vez con el reloj corregido
  let r: HttpResult = { code: 0, body: '', ok: false };
  for (let attempt = 0; attempt < 2; attempt++) {
    const ts = Math.floor(Date.now() / 1000) + clockSkew;
    // platform: en qué equipo está esta MAC (Clientes MAC › Dispositivo) y la pantalla falsa de esta app
    const data = panelEncrypt(JSON.stringify({ ...payload, ...tenantFields(), platform: APP_ID, ts, lang: lang() }));
    if (!data) return { code: -1, body: '', ok: false, error: t('Esta versión no tiene la llave del panel.') };
    r = await panel('login.php', 'POST', formBody({ action, data }), 'application/x-www-form-urlencoded');
    const j = r.code === 401 ? json<any>(r) : null;
    if (attempt === 0 && j && /^ts_/.test(str(j.code)) && Number(j.server_time) > 0) {
      clockSkew = Number(j.server_time) - Math.floor(Date.now() / 1000);
      continue;
    }
    // el pedido llegó dos veces (se reenvió tras un tiempo agotado) y el panel lo toma por repetido
    if (attempt === 0 && j && str(j.code) === 'replay') continue;
    break;
  }
  return r.code === 0 ? { ...r, error: t('No se pudo conectar con el panel.') } : r;
}

// respuesta de login.php que se pidió con "enc": 1: el éxito (200) llega cifrado igual que
// fetch_dns (usuario y contraseña de la línea nunca en claro); un panel antiguo responde JSON
// normal y los errores siempre son JSON normal
function loginReply(r: HttpResult): any {
  const body = r.body.trim();
  if (!r.ok || !body || body.startsWith('{')) return json(r);
  const plain = panelDecrypt(body);
  if (!plain) return null;
  try {
    return JSON.parse(plain);
  } catch {
    return null;
  }
}

function panelError(r: HttpResult & { error?: string }, fallback: string): string {
  if (r.error) return r.error;
  const j = json(r);
  const code = j && typeof j === 'object' ? str(j.code) : '';
  if (tenantCode() && TENANT_ERRORS[code]) {
    if (TENANT_FATAL.includes(code)) reportTenantProblem(code);
    return t(TENANT_ERRORS[code]);
  }
  const msg = j && typeof j === 'object' ? str(j.error) || str(j.message) : '';
  if (msg === 'Server not configured') return t('El panel no está configurado');
  if (msg === 'Decryption failed') return t('La llave de la app no coincide con la del panel');
  return msg || fallback;
}

// pantalla falsa del panel (Pantalla Falsa, solo el dueño) para equipos nuevos de esta app
export type FakeScreen = { type: 'calculator' | 'carrusel' | 'image' | 'video' | 'web'; url: string; images: string[]; interval: number; unlock: string };
let fakeScreen: FakeScreen | null = null;
export function lastFakeScreen(): FakeScreen | null {
  return fakeScreen;
}
function parseFake(j: any): FakeScreen | null {
  const f = j && typeof j === 'object' ? j.fake_screen : null;
  if (!f || f.show !== true) return null;
  const types = ['calculator', 'carrusel', 'image', 'video', 'web'];
  const http = (u: any) => /^https?:\/\//i.test(str(u));
  return {
    type: (types.includes(str(f.type)) ? str(f.type) : 'calculator') as FakeScreen['type'],
    url: http(f.url) ? str(f.url) : '',
    images: Array.isArray(f.images) ? f.images.filter(http).map(str) : [],
    interval: Math.min(120, Math.max(1, Number(f.interval) || 5)),
    unlock: str(f.unlock).replace(/\D/g, ''),
  };
}

// Lista negra del panel (blacklist.php): el distribuidor (o el dueño con Omitir) bloqueó este equipo. login.php
// responde 403 {"code": "device_blocked"} a check_mac, submit_url, auto_demo y set_pin: la app muestra el aviso,
// cierra la sesión y no usa ninguna línea guardada. '' = no está bloqueado (según la última respuesta del panel).
let blockedMsg = '';
function noteBlocked(r: HttpResult): void {
  const j = r.code === 403 ? json<any>(r) : null;
  if (j && typeof j === 'object' && str(j.code) === 'device_blocked') blockedMsg = str(j.error) || t('Este equipo está bloqueado. Contacta a tu proveedor.');
  else if (r.code === 200) blockedMsg = '';
}
export function deviceBlocked(): string {
  return blockedMsg;
}

// línea activada para este equipo en el panel
// poll: la app ya abierta vuelve a preguntar (cada 10 min): el panel no lo cuenta como otra apertura
export async function panelCheckMac(deviceId: string, poll = false): Promise<Line | null> {
  if (!hasMasterKey()) return null;
  // cc: última orden de borrar la caché que esta app ya aplicó
  const r = await panelLogin('check_mac', { mac_address: deviceId, enc: 1, cc: cacheSeen(), ...(poll ? { poll: 1 } : {}) });
  noteBlocked(r);
  const j = loginReply(r);
  // el panel contestó (aunque sea "no hay línea" o «equipo bloqueado»): sirve para cerrar la sesión al volver a la app
  lastCheckAnswered = (r.code === 200 && !!j) || !!blockedMsg;
  // orden del panel de borrar la caché (viene con o sin línea; un panel viejo no la manda)
  if (lastCheckAnswered && takeCacheOrder(j.cache_clear, j.cache_clear_at, Math.floor(Date.now() / 1000) + clockSkew)) cacheHook();
  fakeScreen = parseFake(j);
  const ln = j && j.exists === true ? lineFromUrl(t('Servidor'), str(j.url), str(j.username), str(j.password)) : null;
  lineGone = lineLost(lastCheckAnswered, !!ln, lineSeen, !!blockedMsg);
  if (lastCheckAnswered) lineSeen = !!ln;
  if (!ln) return null;
  // PIN parental del panel: es el que usa la app
  if (/^\d{4}$/.test(str(j.pin))) write(scoped('panel_pin'), str(j.pin));
  return { ...ln, demo: j.demo === true, demoExpires: Number(j.demo_expires) || 0, demoDuration: Number(j.demo_duration) || 0 };
}

let lastCheckAnswered = false;

// La sesión abierta se cierra cuando el panel deja de dar la línea de este equipo: el dueño la quitó, la demo venció o
// bloquearon el equipo. «Deja de dar» = antes la dio (seen). Si el panel nunca la dio para este equipo (se entró
// escribiendo usuario y contraseña y el panel los aceptó), una respuesta «sin línea» no saca al cliente de la app a
// los 10 minutos: eso pasaba con los clientes que su distribuidor había quitado de la lista y volvían a entrar.
export function lineLost(answered: boolean, line: boolean, seen: boolean, blocked: boolean): boolean {
  return answered && !line && (seen || blocked);
}
let lineSeen = false;
let lineGone = false;
export function panelLineGone(): boolean {
  return lineGone;
}
// el último check_mac tuvo respuesta del panel (con o sin línea); false = no contestó
export function panelAnswered(): boolean {
  return lastCheckAnswered;
}

// Qué hacer con la sesión abierta después del chequeo de cada 10 min (2.1.3). Una sola respuesta «sin línea» no la
// cierra (el panel puede dar por vencida un momento una línea que el servidor IPTV no le contestó bien): 'confirm' =
// preguntar otra vez a los 2 min; pending = esta sesión ya tuvo una. El equipo bloqueado sale al momento.
export function sessionVerdict(line: boolean, answered: boolean, gone: boolean, blocked: boolean, pending: boolean): 'keep' | 'confirm' | 'logout' {
  if (line || !answered) return 'keep';
  if (blocked || pending) return 'logout';
  return gone ? 'confirm' : 'keep';
}

// Usuario y contraseña escritos que el panel no pudo registrar para este equipo (503: el panel no llegó al servidor IPTV,
// que la app sí validó). Sin registro el próximo inicio no entra solo y vuelve a pedirlos: se registra otra vez con el
// chequeo de cada 10 min hasta que el panel conteste (2.1.3)
let unregistered: { user: string; pass: string; base: string } | null = null;
export function registerLater(line: { user: string; pass: string; base: string } | null): void {
  unregistered = line;
}
export async function registerPending(deviceId: string, user: string): Promise<void> {
  const p = unregistered;
  if (!p || p.user !== user) return;
  const r = await panelSubmit(deviceId, p.user, p.pass, p.base, true).catch(() => ({ ok: false, code: 0 }));
  // registrada, o el panel la rechazó (eso lo decide el chequeo de la línea, no esto): no se insiste
  if (unregistered === p && r.code !== 503 && r.code !== 0 && r.code < 500) unregistered = null;
}

// borrar la caché y reiniciar (lo hace App)
let cacheHook: () => void = () => {};
export function onCacheClear(fn: () => void): void {
  cacheHook = fn;
}

// funciones que el panel tiene para esta app (login.php features, respuesta sin cifrar). demo: hay
// una línea en «Configurar Demo» del distribuidor (o del dueño con Omitir). null = sin respuesta o
// panel viejo ("Invalid action")
// review: el panel ofrece el tema de prueba (Pantalla Falsa; solo con Omitir)
export async function panelFeatures(): Promise<{ demo: boolean; review: boolean } | null> {
  if (!hasMasterKey()) return null;
  const j = json<any>(await panelLogin('features', {}));
  const f = j && str(j.status) === 'ok' && j.features && typeof j.features === 'object' ? j.features : null;
  if (f) maxLists = Math.max(0, Number(f.lists) || 0);
  return f && typeof f.demo === 'boolean' ? { demo: f.demo, review: f.review === true && !tenantCode() } : null;
}

// Multilistas (panel: includes/multilists.php): cuántas listas puede tener este equipo; 0 = apagadas para esta app o sin
// permiso del distribuidor (no se ve el botón de Ajustes)
let maxLists = 0;
export function listsMax(): number {
  return maxLists;
}

export type PanelLine = Server & { id: number; user: string; pass: string; expires: number };

// las listas de este equipo. use: la que se carga ahora (la que entra sola la próxima vez); del: eliminarla
export async function panelLists(deviceId: string, act: { use?: number; del?: number } = {}): Promise<{ ok: true; max: number; lists: PanelLine[] } | { ok: false; error: string }> {
  const r = await panelLogin('lists', { mac_address: deviceId, ...act });
  noteBlocked(r);
  const j = loginReply(r);
  if (!r.ok || !j || str(j.status) !== 'ok' || !Array.isArray(j.lists)) return { ok: false, error: panelError(r, t('No se pudo conectar con el panel.')) };
  const lists: PanelLine[] = j.lists.map((l: any) => ({
    id: Number(l?.id) || 0, name: str(l?.name) || t('Servidor'), base: normalizeBase(str(l?.url)), user: str(l?.username), pass: str(l?.password), expires: Number(l?.expires) || 0,
  }));
  return { ok: true, max: Number(j.max) || 0, lists: lists.filter(l => l.id && l.base && l.user) };
}

export type ReviewVideo = { name: string; url: string };
export type Review = { movies: ReviewVideo[]; series: ReviewVideo[] };

// Tema de prueba (login.php review_login): Auto-Demo (demo) o una cuenta del tema. No registra nada ni vence.
// code 401 = no es una cuenta del tema (sigue el inicio de sesión de siempre)
export async function panelReview(user: string, pass: string, demo: boolean): Promise<{ ok: true; review: Review } | { ok: false; error: string; code: number }> {
  const r = await panelLogin('review_login', demo ? { demo: 1 } : { username: user, password: pass });
  const j = json<any>(r);
  if (!r.ok || !j || str(j.status) !== 'ok') return { ok: false, error: panelError(r, t('No se pudo conectar con el panel.')), code: r.code };
  const list = (a: any): ReviewVideo[] =>
    (Array.isArray(a) ? a : []).map((v: any) => ({ name: str(v?.name), url: str(v?.url) })).filter((v: ReviewVideo) => !!v.url);
  return { ok: true, review: { movies: list(j.movies), series: list(j.series) } };
}

// cambia el PIN parental en el panel (pide el actual); si el panel no lo acepta, no cambia
export async function panelSetPin(deviceId: string, oldPin: string, pin: string): Promise<{ ok: boolean; error?: string }> {
  const r = await panelLogin('set_pin', { mac_address: deviceId, old_pin: oldPin, pin });
  noteBlocked(r);
  const j = loginReply(r);
  if (r.ok && j && j.ok === true) {
    write(scoped('panel_pin'), pin);
    return { ok: true };
  }
  return { ok: false, error: panelError(r, t('El panel no guardó el PIN ({code})', { code: r.code })) };
}

// registra el equipo (código MAC) con la cuenta en el panel
// code: respuesta HTTP del panel (0 = sin conexión)
// replace: el cliente escribió usuario y contraseña; el panel deja el equipo solo con esta línea (quita la anterior)
// multi: con multilistas encendidas en el panel, el equipo conserva las listas de otros servidores (apagadas, no cambia
// nada). extra: list = desde la pantalla de listas; edit = la lista que se cambia; moved = la misma línea en otro servidor
export async function panelSubmit(deviceId: string, user: string, pass: string, dns: string, replace = false, extra: { list?: 1; edit?: number; moved?: 1 } = {}): Promise<{ ok: boolean; error?: string; code: number }> {
  const r = await panelLogin('submit_url', { mac_address: deviceId, username: user, password: pass, url: dns, multi: 1, ...(replace ? { replace: 1 } : {}), ...extra });
  noteBlocked(r);
  const j = json(r);
  if (r.ok && j && str(j.status) === 'ok') return { ok: true, code: r.code };
  return { ok: false, error: panelError(r, t('No se pudo registrar el equipo')), code: r.code };
}

// código de demo de un revendedor: 6 letras y números con al menos una letra (solo números sería
// un número de distribuidor)
export function resellerCode(text: string): string {
  const t = text.trim();
  return /^(?=.*[A-Za-z])[A-Za-z0-9]{6}$/.test(t) ? t.toUpperCase() : '';
}

// demo automática (su duración la decide el panel: demo_duration), una por equipo. reseller: código del revendedor escrito en Contraseña (la demo
// queda a su nombre en el panel); cualquier otra cosa no se envía.
// url: el servidor de la demo (vacío en paneles viejos)
export async function panelDemo(
  deviceId: string,
  reseller = '',
): Promise<{ ok: boolean; user?: string; pass?: string; url?: string; expires?: number; duration?: number; error?: string; code: number }> {
  const code = resellerCode(reseller);
  const r = await panelLogin('auto_demo', code ? { mac_address: deviceId, reseller: code, enc: 1 } : { mac_address: deviceId, enc: 1 });
  noteBlocked(r);
  const j = loginReply(r);
  // la demo recién creada es una línea que el panel le dio a este equipo
  if (r.ok && j && str(j.status) === 'ok' && str(j.username)) lineSeen = true;
  if (r.ok && j && str(j.status) === 'ok' && str(j.username)) return {
      ok: true,
      user: str(j.username),
      pass: str(j.password),
      url: str(j.url),
      expires: Number(j.demo_expires) || 0,
      duration: Number(j.demo_duration) || 0,
      code: r.code,
    };
  let fb = t('No se pudo crear la demo');
  if (r.code === 403) fb = t('Demo ya utilizada en este dispositivo o dispositivo ya registrado.');
  if (r.code === 429) fb = t('Demasiadas demos desde esta conexión. Inténtalo mañana.');
  if (r.code === 503) fb = t('La demo no está disponible en este momento. Inténtalo más tarde.');
  if (r.code === 404 && code) fb = t('El código de revendedor no existe o no está activo.');
  return { ok: false, error: panelError(r, fb), code: r.code };
}

// DNS extra que solo da login.php
export async function panelFetchDns(): Promise<string[]> {
  if (!hasMasterKey()) return [];
  const r = await panelLogin('fetch_dns', {});
  if (!r.ok) return [];
  const plain = panelDecrypt(r.body);
  try {
    const arr = plain ? JSON.parse(plain) : [];
    return Array.isArray(arr) ? arr.map(str).filter(Boolean) : [];
  } catch {
    return [];
  }
}

// ---------- distribuidor (login.php tenant_config) ----------

export type TenantResult =
  | { ok: true; brand: Brand }
  // network: sin conexión o error del servidor (5xx); code: error del panel (tenant_invalid…)
  | { ok: false; network: boolean; code: string; message: string; cause?: string };

export async function panelTenantConfig(code: string, device: string, now: number): Promise<TenantResult> {
  if (!hasMasterKey()) return { ok: false, network: false, code: 'no_key', message: t('Esta versión de la app no tiene la llave del panel') };
  const data = panelEncrypt(JSON.stringify({ code, app: APP_ID, device, lang: lang() }));
  const r = await panel('login.php', 'POST', formBody({ action: 'tenant_config', data }), 'application/x-www-form-urlencoded');
  if (r.code === 0 || r.code >= 500) {
    const cause = r.code === 0 ? 'sin respuesta' : 'HTTP ' + r.code;
    return { ok: false, network: true, code: '', cause, message: t('No se pudo conectar con el panel. Revisa tu conexión a internet.') + ' (' + cause + ')' };
  }
  if (!r.ok) {
    const j = json(r);
    const c = j && typeof j === 'object' ? str(j.code) : '';
    if (TENANT_ERRORS[c]) return { ok: false, network: false, code: c, message: t(TENANT_ERRORS[c]) };
    const msg = j && typeof j === 'object' ? str(j.error) : '';
    if (msg === 'Decryption failed') return { ok: false, network: false, code: 'key', message: t('La llave de la app no coincide con la del panel') };
    return { ok: false, network: true, code: '', message: msg || t('Respuesta no válida del panel ({code})', { code: r.code }) };
  }
  const plain = panelDecrypt(r.body);
  let j: any = null;
  try {
    j = plain ? JSON.parse(plain) : null;
  } catch {
    j = null;
  }
  const brand = parseConfig(j, now);
  if (!brand || brand.code !== code) return { ok: false, network: true, code: '', message: t('Respuesta no válida del panel') };
  return { ok: true, brand };
}
