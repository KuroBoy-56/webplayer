<?php
/**
 * Conexión con el panel (todo se administra desde el panel).
 * - Lista de DNS: api/login.php acción fetch_dns (cifrada con la llave maestra)
 * - Seguir viendo y favoritos: api/progress.php (token por usuario)
 * - Guía de respaldo: api/epg.php
 * - Agenda deportiva: api/sports.php
 *
 * La llave maestra se lee de includes/panel_secret.php (no se sube a GitHub).
 */
if (defined('WP_PANEL_LOADED')) {
    return;
}
define('WP_PANEL_LOADED', true);
require_once __DIR__ . '/core.php';
require_once __DIR__ . '/tenant.php';

// Dirección del panel codificada (XOR "KURO" -> base64 -> hex)
define('WP_PANEL_ENC', '4979456d507a6876665741734e4341715053773850796f374e794d34657a3475507a67694e32553250534a6b4f444d38507a41675944733050436f6e656a4d2f496e6f6949796f734e7a30554e43496d5a53553650773d3d');
define('WP_PANEL_DNS_TTL', 600);

/** Carpeta api/ del panel (termina en "/"). */
function wp_panel_base()
{
    static $base = null;
    if ($base !== null) return $base;
    // panel_secret.php puede traer 'panel_url' (pruebas o panel en otra dirección)
    $own = trim((string)(wp_panel_config()['panel_url'] ?? ''));
    if (preg_match('~^https?://[^\s]+/$~i', $own)) return $base = $own;
    $bin = base64_decode((string)@hex2bin(WP_PANEL_ENC), true);
    $key = 'KURO';
    $url = '';
    for ($i = 0, $n = strlen((string)$bin); $i < $n; $i++) {
        $url .= $bin[$i] ^ $key[$i % 4];
    }
    $base = preg_match('~^https?://~i', $url) ? substr($url, 0, strrpos($url, '/') + 1) : '';
    return $base;
}

function wp_panel_config()
{
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $cfg = [];
    $file = __DIR__ . '/panel_secret.php';
    if (is_file($file)) {
        $data = include $file;
        if (is_array($data)) $cfg = $data;
    }
    return $cfg;
}

/** Llave maestra en binario (32 bytes) o null si falta. */
function wp_panel_key()
{
    $hex = trim((string)(wp_panel_config()['master_key_hex'] ?? ''));
    return preg_match('/^[0-9a-fA-F]{64}$/', $hex) ? hex2bin($hex) : null;
}

function wp_panel_ready()
{
    return wp_panel_key() !== null && wp_panel_base() !== '' && function_exists('openssl_encrypt');
}

/* ------------------------------------------------------------------ */
/* Cifrado AES-256-GCM + HKDF (igual que el panel)                     */
/* ------------------------------------------------------------------ */

function wp_panel_hkdf($ikm, $salt, $len = 32)
{
    $prk = hash_hmac('sha256', $ikm, $salt, true);
    return substr(hash_hmac('sha256', "\x01", $prk, true), 0, $len);
}

/** base64(salt16 + iv12 + cifrado + tag16) */
function wp_panel_encrypt($plain)
{
    $key = wp_panel_key();
    if ($key === null) return null;
    // idioma de la app en todo cuerpo cifrado (JSON): el panel traduce sus mensajes
    $j = json_decode((string)$plain, true);
    if (is_array($j) && !isset($j[0]) && !isset($j['lang'])) $plain = json_encode($j + ['lang' => wp_lang()], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $salt = random_bytes(16);
    $iv = random_bytes(12);
    $tag = '';
    $cipher = openssl_encrypt((string)$plain, 'aes-256-gcm', wp_panel_hkdf($key, $salt), OPENSSL_RAW_DATA, $iv, $tag, '', 16);
    if ($cipher === false) return null;
    return base64_encode($salt . $iv . $cipher . $tag);
}

function wp_panel_decrypt($b64)
{
    $key = wp_panel_key();
    $bin = base64_decode(trim((string)$b64), true);
    if ($key === null || $bin === false || strlen($bin) < 16 + 12 + 16) return null;
    $salt = substr($bin, 0, 16);
    $iv = substr($bin, 16, 12);
    $tag = substr($bin, -16);
    $cipher = substr($bin, 28, -16);
    $plain = openssl_decrypt($cipher, 'aes-256-gcm', wp_panel_hkdf($key, $salt), OPENSSL_RAW_DATA, $iv, $tag);
    return $plain === false ? null : $plain;
}

/* ------------------------------------------------------------------ */
/* HTTP hacia el panel                                                 */
/* ------------------------------------------------------------------ */

/**
 * Petición al panel. $body: array (se envía como JSON), string (formulario ya armado) o null (GET).
 * Devuelve el cuerpo o null; $code recibe el código HTTP.
 */
function wp_panel_request($endpoint, $body = null, array $headers = [], $timeout = 8, &$code = null)
{
    $code = 0;
    $base = wp_panel_base();
    if ($base === '' || !function_exists('curl_init')) return null;
    // idioma de la app en cada llamada (?lang=, Accept-Language y en el JSON): el panel traduce sus mensajes
    $endpoint .= (strpos($endpoint, '?') === false ? '?' : '&') . 'lang=' . wp_lang();
    $headers[] = 'Accept-Language: ' . wp_lang();
    if (is_array($body)) {
        if (!isset($body['lang'])) $body['lang'] = wp_lang();
        $post = json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $headers[] = 'Content-Type: application/json';
    } elseif (is_string($body)) {
        $post = $body;
        $headers[] = 'Content-Type: application/x-www-form-urlencoded';
    } else {
        $post = null;
    }
    $headers[] = 'Accept: application/json';
    $headers[] = 'Cache-Control: no-cache';
    $headers[] = 'Pragma: no-cache';
    // código HTTP y Retry-After del último pedido (0 = sin respuesta): los usa wp_panel_shared() para esperar
    $GLOBALS['wp_panel_http'] = 0;
    $GLOBALS['wp_panel_retry_after'] = 0;
    // panel caído hace menos de 1 minuto: no se espera otra vez (las páginas no se ponen lentas)
    if (wp_cache_get('panel|down', 60)) return null;
    // 1) https normal  2) https sin revisar el certificado (SSL quitado o vencido)  3) http
    $tries = [[$base, true], [$base, false]];
    if (stripos($base, 'https://') === 0) $tries[] = ['http://' . substr($base, 8), false];
    $last = wp_cache_get('panel|mode', 3600);
    if (is_int($last) && isset($tries[$last])) $tries = array_merge([$tries[$last]], $tries);
    foreach ($tries as $i => $t) {
        $url = $t[0] . $endpoint;
        $ch = curl_init($url);
        wp_doh_apply($ch, $url);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => min(5, $timeout),
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_USERAGENT => WP_UA,
            CURLOPT_ENCODING => '',
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_SSL_VERIFYPEER => $t[1],
            CURLOPT_SSL_VERIFYHOST => $t[1] ? 2 : 0,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_HEADERFUNCTION => function ($ch, $h) {
                if (stripos($h, 'retry-after:') === 0) $GLOBALS['wp_panel_retry_after'] = (int)trim(substr($h, 12));
                return strlen($h);
            },
        ];
        if ($post !== null) {
            $opts[CURLOPT_POST] = true;
            $opts[CURLOPT_POSTFIELDS] = $post;
        }
        curl_setopt_array($ch, $opts);
        $res = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $GLOBALS['wp_panel_http'] = $code;
        $err = curl_errno($ch);
        $GLOBALS['wp_panel_last_error'] = $err ? $err . ' ' . curl_error($ch) : '';
        curl_close($ch);
        // http que redirige a https (o https que ya no responde): se prueba la siguiente forma
        if (!$err && $res !== false && $code > 0 && ($code < 300 || $code >= 400)) {
            $mode = array_search($t, [[$base, true], [$base, false], ['http://' . substr($base, 8), false]], true);
            if ($mode !== false && $mode !== $last) wp_cache_set('panel|mode', $mode);
            return (string)$res;
        }
    }
    $GLOBALS['wp_panel_http'] = 0;
    wp_cache_set('panel|down', 1);
    return null;
}

/* ------------------------------------------------------------------ */
/* DNS desde el panel (caché 10 min + última copia buena)               */
/* ------------------------------------------------------------------ */

/** Última lista buena: dns_last.json con Omitir, dns_last_NNNNNN.json por distribuidor. */
function wp_panel_last_dns_file($code = null)
{
    $code = $code === null ? wp_panel_tenant() : (string)$code;
    return wp_cache_dir('panel') . '/dns_last' . ($code === '' ? '' : '_' . $code) . '.json';
}

/** Cuerpo cifrado de fetch_dns (igual que antes con Omitir; con número lleva tenant + app). */
function wp_panel_dns_payload($code = null)
{
    $f = wp_panel_tenant_fields($code);
    return $f ? $f + ['t' => time()] : ['app' => 'webplayer', 't' => time()];
}

/**
 * Pedido a login.php del panel: el JSON cifrado lleva "ts" (hora unix, el verificador antihack del panel,
 * como las apps). Si el reloj de este servidor está corrido, el panel responde 401 ts_* con su hora y se
 * reintenta una vez con la diferencia, que se recuerda un día.
 */
function wp_panel_login($action, array $fields, $timeout = 8, &$code = null)
{
    $code = 0;
    $body = null;
    $skew = (int)wp_cache_get('panel|skew', 86400);
    for ($i = 0; $i < 2; $i++) {
        $payload = wp_panel_encrypt(json_encode($fields + ['ts' => time() + $skew]));
        if (!$payload) return null;
        $body = wp_panel_request('login.php', http_build_query(['action' => $action, 'data' => $payload]), [], $timeout, $code);
        $j = ($i === 0 && $code === 401 && $body !== null) ? json_decode($body, true) : null;
        if (!is_array($j) || strpos((string)($j['code'] ?? ''), 'ts_') !== 0 || (int)($j['server_time'] ?? 0) <= 0) break;
        $skew = (int)$j['server_time'] - time();
        wp_cache_set('panel|skew', $skew);
    }
    return $body;
}

/** Lista de URLs de DNS tal como las entrega el panel. */
function wp_panel_dns_urls()
{
    static $memo = [];
    $tc = wp_panel_tenant();
    if (isset($memo[$tc])) return $memo[$tc];
    // la caché es por número de distribuidor: dos distribuidores nunca se mezclan
    $urls = wp_cache_get(wp_panel_ck('panel|dns', $tc), WP_PANEL_DNS_TTL, $stale);
    if (is_array($urls) && $urls) return $memo[$tc] = $urls;

    $fresh = null;
    if (wp_panel_ready()) {
        $body = wp_panel_login('fetch_dns', wp_panel_dns_payload($tc), 8, $code);
        $err = ($body !== null && $tc !== '' && $code >= 400) ? json_decode($body, true) : null;
        if (is_array($err) && wp_tenant_is_hard((string)($err['code'] ?? ''))) {
            // distribuidor vencido/suspendido: no se usa la copia vieja
            wp_tenant_mark_error($tc, (string)$err['code']);
            return $memo[$tc] = [];
        }
        if ($body !== null && $code === 200) {
            $plain = wp_panel_decrypt($body);
            $list = $plain !== null ? json_decode($plain, true) : null;
            if (is_array($list)) {
                $fresh = [];
                foreach ($list as $u) {
                    $u = rtrim(trim(is_array($u) ? (string)($u['url'] ?? '') : (string)$u), '/');
                    if ($u === '') continue;
                    if (!preg_match('~^https?://~i', $u)) $u = 'http://' . $u;
                    $fresh[] = $u;
                }
                $fresh = array_values(array_unique($fresh));
            }
        }
    }
    if ($fresh) {
        wp_cache_set(wp_panel_ck('panel|dns', $tc), $fresh);
        @file_put_contents(wp_panel_last_dns_file($tc), json_encode($fresh, JSON_UNESCAPED_SLASHES), LOCK_EX);
        return $memo[$tc] = $fresh;
    }
    // El panel no respondió: se usa la última lista buena
    if (is_array($stale) && $stale) return $memo[$tc] = $stale;
    $last = wp_json_file(wp_panel_last_dns_file($tc));
    return $memo[$tc] = (is_array($last) ? array_values($last) : []);
}

/* ------------------------------------------------------------------ */
/* Token por usuario (progress.php acción auth)                        */
/* ------------------------------------------------------------------ */

/** Cuerpo de progress.php acción auth (con número: + tenant + app; el token los lleva). */
function wp_panel_auth_body($user, $pass, $dns = '', $code = null)
{
    // platform + client_ip: el panel cuenta la web en el mapa y las estadísticas del Dashboard
    $b = ['action' => 'auth', 'user' => (string)$user, 'pass' => (string)$pass, 'dns' => (string)$dns,
        'platform' => WP_APP_ID, 'client_ip' => wp_client_ip()] + wp_panel_tenant_fields($code);
    // la web ya comprobó la línea (al entrar, desde el navegador o el puente del Worker). Muchos servidores IPTV
    // bloquean la IP del hosting y del panel: entonces el panel no puede preguntarle y no daba el token (sin carátulas
    // del panel, TMDB, Continuar viendo ni Mi lista). Con esta firma (llave maestra) el panel la acepta, solo si no
    // pudo preguntarle al servidor; si el servidor le dice que no, sigue siendo no (panel 2026-11: client_web_vouch)
    $mk = wp_panel_key();
    if ($mk !== null && $dns !== '') {
        $ts = time();
        $ca = (string)(int)($_SESSION['line_ca'] ?? 0);
        $msg = implode('|', ['wv1', (string)($b['tenant'] ?? ''), (string)$user, hash('sha256', (string)$pass),
            strtolower(trim((string)$dns)), $ca, $ts]);
        $b['wts'] = $ts;
        $b['wca'] = $ca;
        $b['wv'] = hash_hmac('sha256', $msg, hash_hmac('sha256', 'web-vouch-v1', $mk, true));
    }
    return $b;
}

/**
 * Pide un token al panel con el usuario, la contraseña y el DNS de la línea:
 * el panel guarda el progreso y Mi lista por usuario + servidor.
 */
function wp_panel_auth($user, $pass, $dns = '')
{
    if (!wp_panel_ready() || $user === '' || $pass === '') return '';
    $body = wp_panel_request('progress.php', wp_panel_auth_body($user, $pass, $dns), [], 8, $code);
    $j = $body !== null ? json_decode($body, true) : null;
    if ($code === 403 && is_array($j)) wp_tenant_mark_error(wp_panel_tenant(), (string)($j['code'] ?? ''));
    $ok = is_array($j) && !empty($j['token']) && is_string($j['token']);
    // la clave TMDB guardada en el panel llega ya con el token: carátulas y fichas desde la primera página
    if ($ok) wp_panel_remember_tmdb($j);
    // línea DEMO: el panel responde "demo": true (sin el campo = línea normal)
    $GLOBALS['wp_panel_auth_demo'] = $ok && !empty($j['demo']);
    return $ok ? $j['token'] : '';
}

/** Clave del token en la sesión: una por número de distribuidor (nunca se reutiliza el de otro). */
function wp_panel_token_key($code = null)
{
    $code = $code === null ? wp_panel_tenant() : (string)$code;
    return $code === '' ? 'panel_token2' : 'panel_token2_' . $code;
}

function wp_panel_token()
{
    return (string)($_SESSION[wp_panel_token_key()] ?? '');
}

/** Guarda un token nuevo en la sesión (si todavía se puede escribir). */
function wp_panel_store_token($token)
{
    wp_panel_session_set(wp_panel_token_key(), $token);
}

/** Escribe un valor en la sesión ya cerrada por session.php (si todavía se puede escribir). */
function wp_panel_session_set($key, $value)
{
    $_SESSION[$key] = $value;
    // play.php (reproductor http) no tiene sesión que guardar
    if (defined('WP_HANDOFF') || session_status() === PHP_SESSION_ACTIVE) return;
    if (headers_sent()) return;
    $mem = $_SESSION;
    wp_session_start();
    if (session_status() === PHP_SESSION_ACTIVE) {
        if (($_SESSION['username'] ?? '') === ($mem['username'] ?? '')) $_SESSION[$key] = $value;
        $all = $_SESSION;
        session_write_close();
        $_SESSION = $all;
    } else {
        $_SESSION = $mem;
    }
}

/* ------------------------------------------------------------------ */
/* Cuenta DEMO (el panel la marca con "demo": true)                    */
/* ------------------------------------------------------------------ */

/** ¿La sesión es de una línea DEMO? (sin usuario/contraseña visibles, sin progreso ni Mi lista) */
function wp_is_demo()
{
    return !empty($_SESSION['is_demo']);
}

/** Marca o quita la DEMO en la sesión (solo escribe si cambió). */
function wp_panel_set_demo($demo)
{
    $demo = (bool)$demo;
    if (isset($_SESSION['is_demo']) && (bool)$_SESSION['is_demo'] === $demo) return;
    wp_panel_session_set('is_demo', $demo);
}

/** En una DEMO cambia el usuario y la contraseña de la línea por "DEMO" en un texto que se va a mostrar. */
function wp_demo_mask($text)
{
    $text = (string)$text;
    if (!wp_is_demo() || $text === '') return $text;
    $u = wp_user();
    foreach ([$u['username'], $u['password']] as $s) {
        // muy cortos se confundirían con palabras del texto
        if (strlen($s) < 3) continue;
        $text = str_ireplace([$s, rawurlencode($s), urlencode($s)], 'DEMO', $text);
    }
    return $text;
}

/**
 * Llamada autenticada (token Bearer). Si el token caducó, se renueva con la
 * línea de la sesión y se repite una vez. Devuelve el JSON decodificado o null.
 */
function wp_panel_call($endpoint, $body = null, $timeout = 8)
{
    if (!wp_panel_ready()) return null;
    $token = wp_panel_token();
    for ($try = 0; $try < 2; $try++) {
        if ($token === '') {
            $u = wp_user();
            $token = wp_panel_auth($u['username'], $u['password'], $u['server']);
            if ($token === '') return null;
            wp_panel_store_token($token);
            wp_panel_set_demo(!empty($GLOBALS['wp_panel_auth_demo']));
        }
        $res = wp_panel_request($endpoint, $body, ['Authorization: Bearer ' . $token], $timeout, $code);
        $GLOBALS['wp_panel_code'] = $code;
        if ($code === 401 && $try === 0) {
            $token = '';
            continue;
        }
        if ($code === 403 && $res !== null) {
            // distribuidor vencido/suspendido: el guardián vuelve a pedir el número
            $e = json_decode($res, true);
            if (is_array($e)) wp_tenant_mark_error(wp_panel_tenant(), (string)($e['code'] ?? ''));
        }
        if ($res === null || $code < 200 || $code >= 300) return null;
        $j = json_decode($res, true);
        return is_array($j) ? $j : null;
    }
    return null;
}

/**
 * Pedido al panel que se repite mucho (todos los visitantes de este hosting salen por la misma IP y el hosting del panel
 * puede bloquearla): caché en archivo de $ttl s, un solo pedido a la vez por $key (flock sin esperar: si otro ya lo
 * está pidiendo se usa lo guardado; si no hay nada guardado, se espera a ese) y, tras un error de red, 429 o 5xx,
 * espera creciente de 60, 120, 300, 600 y 900 s (o lo que diga Retry-After) con lo guardado. $fetch() devuelve lo que
 * se guarda o null.
 */
function wp_panel_shared($key, $ttl, callable $fetch)
{
    $d = wp_cache_get($key, $ttl, $stale);
    if ($d !== null) return $d;
    $bk = $key . '|wait';
    $bo = wp_cache_get($bk, 86400);
    if (is_array($bo) && time() < (int)($bo['until'] ?? 0)) return $stale;
    $lock = @fopen(wp_cache_dir('lock') . '/' . md5($key) . '.lock', 'c');
    if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) {
        if ($stale !== null) {
            fclose($lock);
            return $stale;
        }
        flock($lock, LOCK_EX);
    }
    $d = wp_cache_get($key, $ttl, $stale); // el que tenía el turno ya lo trajo
    if ($d === null) {
        $GLOBALS['wp_panel_http'] = -1;
        $GLOBALS['wp_panel_retry_after'] = 0;
        $d = $fetch();
        $http = (int)$GLOBALS['wp_panel_http'];
        if ($d !== null) {
            wp_cache_set($key, $d);
            if ($bo) wp_cache_set($bk, null);
        } elseif ($http === 0 || $http === 429 || $http >= 500) {
            $n = min(5, (int)($bo['n'] ?? 0) + 1);
            $wait = max([60, 120, 300, 600, 900][$n - 1], min(3600, (int)$GLOBALS['wp_panel_retry_after']));
            wp_cache_set($bk, ['n' => $n, 'until' => time() + $wait + mt_rand(0, 15)]);
        }
    }
    if ($lock) {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
    return $d !== null ? $d : $stale;
}

/* ------------------------------------------------------------------ */
/* Seguir viendo y favoritos (en el panel, nada local)                  */
/* ------------------------------------------------------------------ */

/**
 * Clave TMDB guardada en el panel (la del distribuidor, o la del dueño con Omitir / sin número), que llega con el token
 * y con Continuar viendo. Vacía: el distribuidor no tiene clave (el panel nunca le da la del dueño) y se olvida la
 * guardada.
 */
function wp_panel_remember_tmdb($j)
{
    if (!is_array($j) || !array_key_exists('tmdbKey', $j)) return;
    $k = is_string($j['tmdbKey']) ? trim($j['tmdbKey']) : '';
    if (!preg_match('/^[0-9a-f]{32}$/i', $k)) $k = '';
    if (wp_cache_get(wp_panel_ck('panel|tmdbkey'), 86400) !== $k) wp_cache_set(wp_panel_ck('panel|tmdbkey'), $k);
}

/** {progress: {...}, favorites: [...]} del usuario (una vez por petición). */
function wp_panel_userdata($refresh = false)
{
    static $memo = null;
    if ($memo !== null && !$refresh) return $memo;
    // parámetro único: ninguna caché HTTP del hosting puede devolver un progreso viejo; «profile» = el perfil elegido
    // (includes/profiles.php; sin él, el principal)
    $pid = wp_prof_id();
    // 20 s por línea y perfil (varias páginas o precargas seguidas = un pedido); lo que guarda este navegador lo borra
    // (wp_panel_post) y la próxima página lo vuelve a pedir
    $ck = wp_panel_ud_key();
    if ($refresh) wp_cache_set($ck, null);
    $j = wp_panel_shared($ck, 20, function () use ($pid) {
        // &play=1: cada avance trae «play», el idioma de audio elegido para el título en cualquier equipo (Roku, Vega…;
        // docs/AVANCE-COMPARTIDO.md del panel)
        $j = wp_panel_call('progress.php?v=2&play=1' . ($pid !== '' ? '&profile=' . rawurlencode($pid) : '') . '&_=' . str_replace('.', '', (string)microtime(true)), null, 6);
        // el perfil se eliminó en otro equipo: la próxima página vuelve a «¿Quién está viendo?» (sin su copia vieja)
        if ($j === null && $pid !== '' && (int)($GLOBALS['wp_panel_code'] ?? 0) === 410) {
            wp_prof_gone();
            return [];
        }
        return $j;
    });
    wp_panel_remember_tmdb($j);
    // línea DEMO (el panel la marca también aquí): se recuerda en la sesión
    if (is_array($j) && !empty($j['demo'])) wp_panel_set_demo(true);
    // caché de imágenes del panel encendida o apagada por el dueño (carátulas y fondos, includes/panel_img.php)
    if (function_exists('wp_panel_img_remember')) wp_panel_img_remember($j);
    // DEMO: sin "Continuar viendo" ni "Mi lista"
    $demo = wp_is_demo();
    $memo = [
        'progress' => (!$demo && is_array($j) && is_array($j['progress'] ?? null)) ? $j['progress'] : [],
        'favorites' => (!$demo && is_array($j) && is_array($j['favorites'] ?? null)) ? $j['favorites'] : [],
    ];
    return $memo;
}

/** Clave de la caché de Continuar viendo y Mi lista (wp_panel_userdata): por línea y perfil. */
function wp_panel_ud_key()
{
    $u = wp_user();
    return wp_panel_ck('ud|' . md5(strtolower($u['username']) . '@' . strtolower($u['server']) . '|' . wp_prof_id()));
}

function wp_panel_post($action, array $data)
{
    // DEMO: nunca se guarda progreso ni Mi lista en el panel
    if (wp_is_demo() && in_array($action, ['save', 'delete', 'fav_add', 'fav_remove'], true)) {
        $GLOBALS['wp_panel_last_error'] = 'cuenta DEMO (no se guarda)';
        return false;
    }
    $pid = wp_prof_id();
    $j = wp_panel_call('progress.php', ['action' => $action, 'platform' => WP_APP_ID, 'client_ip' => wp_client_ip()] + ($pid !== '' ? ['profile' => $pid] : []) + $data, 8);
    if ($j === null && $pid !== '' && (int)($GLOBALS['wp_panel_code'] ?? 0) === 410) {
        wp_prof_gone();
        $GLOBALS['wp_panel_last_error'] = 'el perfil ya no existe';
    }
    if (is_array($j) && empty($j['success'])) $GLOBALS['wp_panel_last_error'] = 'respuesta: ' . substr(json_encode($j, JSON_UNESCAPED_UNICODE), 0, 120);
    elseif ($j === null && empty($GLOBALS['wp_panel_last_error'])) $GLOBALS['wp_panel_last_error'] = 'sin respuesta o token rechazado';
    // cambió Continuar viendo o Mi lista: la próxima página lo pide al panel
    if (is_array($j) && !empty($j['success'])) wp_cache_set(wp_panel_ud_key(), null);
    return is_array($j) && !empty($j['success']);
}

/** Solo URLs http(s), como las acepta el panel. */
function wp_panel_url($u)
{
    $u = trim((string)$u);
    return preg_match('~^https?://~i', $u) ? $u : '';
}

/**
 * Progreso del usuario con el formato que usan las páginas:
 * ['movie_ID' | 'series_EPISODIO' => [stream_id, series_id, type, title, poster_url, current_time, total_time, last_watched]]
 */
function wp_user_progress($username = '')
{
    $out = [];
    foreach (wp_panel_userdata()['progress'] as $title => $p) {
        if (!is_array($p)) continue;
        $type = (string)($p['type'] ?? 'movie');
        $id = preg_replace('/[^0-9]/', '', (string)($p['id'] ?? ''));
        if ($id === '' || $type === 'live') continue;
        $isSeries = in_array($type, ['episode', 'series'], true);
        $seriesId = preg_replace('/[^0-9]/', '', (string)($p['seriesId'] ?? ''));
        if ($isSeries && $seriesId === '') continue;
        $key = ($isSeries ? 'series_' : 'movie_') . $id;
        // el mismo contenido puede estar guardado varias veces con otro título (otra app, otra DNS):
        // gana el guardado más reciente, si no la web reanudaba en una posición vieja
        $when = isset($p['ts']) ? (float)$p['ts'] / (((float)$p['ts']) > 1e11 ? 1e6 : 1) : (float)@strtotime((string)($p['updatedAt'] ?? ''));
        if (isset($out[$key]) && $out[$key]['_when'] >= $when) continue;
        $out[$key] = [
            '_when' => $when,
            'stream_id' => $id,
            'series_id' => $isSeries ? $seriesId : '0',
            'type' => $isSeries ? 'series' : 'movie',
            'title' => (string)$title,
            'poster_url' => (string)($p['poster'] ?? ''),
            'current_time' => (int)($p['position'] ?? 0),
            'total_time' => (int)($p['duration'] ?? 0),
            'last_watched' => (int)@strtotime((string)($p['updatedAt'] ?? '')),
            'play' => wp_play_clean($p['play'] ?? null),
        ];
    }
    return $out;
}

/** El idioma de «play» ({a, ai}) limpio, como lo guarda el panel (play_field), o null. */
function wp_play_clean($v)
{
    if (!is_array($v)) return null;
    $a = substr(preg_replace('/[^A-Za-z0-9_.-]/', '', (string)(is_scalar($v['a'] ?? null) ? $v['a'] : '')), 0, 12);
    if ($a === '') return null;
    $o = ['a' => $a];
    if (isset($v['ai']) && is_numeric($v['ai'])) $o['ai'] = max(-1, min(31, (int)$v['ai']));
    return $o;
}

/**
 * El idioma con el que se venía viendo este título en cualquier equipo de la línea (Continuar viendo, como Roku y Vega):
 * el de la película o el de la serie; en una serie el idioma vale para sus otros capítulos y el número de pista (ai)
 * solo para el mismo capítulo. null si nadie eligió un idioma.
 */
function wp_play_hint($slug, $id, $seriesId)
{
    $best = null;
    foreach (wp_user_progress() as $p) {
        if (empty($p['play'])) continue;
        $same = $slug === 'series' ? ($p['type'] === 'series' && $p['series_id'] === (string)$seriesId) : ($p['type'] === 'movie' && $p['stream_id'] === (string)$id);
        if ($same && (!$best || $p['_when'] > $best['_when'])) $best = $p;
    }
    if (!$best) return null;
    $out = ['a' => $best['play']['a']];
    if (isset($best['play']['ai']) && ($slug !== 'series' || $best['stream_id'] === (string)$id)) $out['ai'] = $best['play']['ai'];
    return $out;
}

/** Favoritos del usuario: [ [stream_id, type, title, poster_url, category_id, added_at], ... ] más nuevos primero. */
function wp_user_favorites($type = null)
{
    $out = [];
    foreach (wp_panel_userdata()['favorites'] as $f) {
        if (!is_array($f)) continue;
        $t = (string)($f['type'] ?? '');
        $id = (string)($f['id'] ?? '');
        if ($id === '' || ($type !== null && $t !== $type)) continue;
        $out[] = [
            'stream_id' => $id,
            'type' => $t,
            'title' => (string)($f['title'] ?? ''),
            'poster_url' => (string)($f['poster'] ?? ''),
            'category_id' => (string)($f['categoryId'] ?? ''),
            'added_at' => (int)@strtotime((string)($f['addedAt'] ?? '')),
        ];
    }
    usort($out, function ($a, $b) { return $b['added_at'] - $a['added_at']; });
    return $out;
}

function wp_is_favorite($type, $id)
{
    foreach (wp_user_favorites($type) as $f) {
        if ((string)$f['stream_id'] === (string)$id) return true;
    }
    return false;
}

/* ------------------------------------------------------------------ */
/* Guía de respaldo (api/epg.php)                                      */
/* ------------------------------------------------------------------ */

/**
 * $channels = [ ['id' => .., 'epg' => .., 'name' => ..], ... ]
 * Devuelve [id => [ ['s','e','t','d'], ... ]]. Caché corta por canal.
 */
function wp_panel_epg(array $channels, $ttl = 900)
{
    $out = [];
    $missing = [];
    foreach ($channels as $c) {
        $id = (string)($c['id'] ?? '');
        if ($id === '') continue;
        $ch = ['id' => $id, 'epg' => (string)($c['epg'] ?? ''), 'name' => (string)($c['name'] ?? '')];
        $ck = 'pepg|' . md5($ch['id'] . '|' . $ch['epg'] . '|' . $ch['name']);
        $hit = wp_cache_get($ck, $ttl, $stale);
        if (is_array($hit)) {
            $out[$id] = $hit;
        } else {
            $missing[$id] = $ch;
            $out[$id] = is_array($stale) ? $stale : [];
        }
    }
    if ($missing) {
        $j = wp_panel_call('epg.php', ['channels' => array_values(array_slice($missing, 0, 400, true))], 10);
        if (is_array($j)) {
            $map = is_array($j['epg'] ?? null) ? $j['epg'] : [];
            foreach ($missing as $id => $ch) {
                $list = [];
                foreach ((is_array($map[$id] ?? null) ? $map[$id] : []) as $p) {
                    if (!is_array($p)) continue;
                    $list[] = ['s' => (int)($p['s'] ?? 0), 'e' => (int)($p['e'] ?? 0), 't' => (string)($p['t'] ?? ''), 'd' => (string)($p['d'] ?? '')];
                }
                wp_cache_set('pepg|' . md5($ch['id'] . '|' . $ch['epg'] . '|' . $ch['name']), $list);
                $out[$id] = $list;
            }
            wp_cache_set('pepg|status', ['t' => time(), 'updated' => (int)($j['updated'] ?? 0)]);
        }
    }
    $now = time();
    foreach ($out as $id => $list) {
        $out[$id] = array_values(array_filter($list, function ($p) use ($now) { return $p['e'] > $now - 1800; }));
    }
    return $out;
}

/* ------------------------------------------------------------------ */
/* Agenda deportiva (api/sports.php)                                   */
/* ------------------------------------------------------------------ */

/** {events: [...], sports: {...}, match: {...}} con caché de 10 min y última copia buena. */
function wp_panel_sports()
{
    // cada distribuidor elige sus deportes: caché por número
    $j = wp_panel_shared(wp_panel_ck('panel|sports|' . wp_lang()), 600, function () {
        $j = wp_panel_call('sports.php', null, 12);
        return is_array($j) && is_array($j['events'] ?? null) ? $j : null;
    });
    return is_array($j) ? $j : ['events' => []];
}
