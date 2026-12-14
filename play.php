<?php
/*
 * Reproductor directo por http (ver includes/handoff.php).
 * Se abre solo cuando la página es https y el servidor IPTV entrega el video por http:
 * así el navegador lee el video directo del servidor IPTV y nada pasa por el hosting.
 */
define('WP_HANDOFF', true);
require_once __DIR__ . '/includes/core.php';
require_once __DIR__ . '/includes/progress_save.php';
wp_security_headers();
header('Cache-Control: no-store');

$d = wp_handoff_open((string)($_GET['d'] ?? ''));
if (!$d || empty($d['srv']) || empty($d['usr'])) {
    http_response_code(403);
    echo '<!DOCTYPE html><html lang="' . wp_lang() . '"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#000;color:#fff;font-family:sans-serif;text-align:center;padding:60px 20px">'
        . '<h2>' . e(t('Este enlace caducó')) . '</h2><p>' . e(t('Vuelve a abrir el contenido desde la web.')) . '</p></body>';
    exit;
}
// Safari (iPhone) y Chrome cambian solos http por https cuando la web tiene SSL. Se devuelve a http
// una sola vez: el navegador ve el ciclo y se queda en http, así el video va directo del servidor IPTV.
if (wp_is_https() && $_SERVER['REQUEST_METHOD'] === 'GET' && empty($_GET['h'])) {
    $ru = (string)($_SERVER['REQUEST_URI'] ?? '/play.php');
    header('Location: http://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . $ru . (strpos($ru, '?') === false ? '?' : '&') . 'h=1', true, 302);
    exit;
}
$get_dns = rtrim((string)$d['srv'], '/');
$username = (string)$d['usr'];
$password = (string)($d['pwd'] ?? '');
// número de distribuidor de la sesión que abrió el enlace (el token del panel es de ese número)
wp_panel_set_tenant((string)($d['dt'] ?? ''));
$_SESSION = ['server' => $get_dns, 'username' => $username, 'password' => $password, 'dist' => wp_panel_tenant(), wp_panel_token_key() => (string)($d['pt'] ?? ''),
    'is_demo' => !empty($d['dm'])];
// el perfil de la página que abrió el enlace (sin preguntar al panel: play.php no tiene pantalla de perfiles)
if (!empty($d['pf']) && is_string($d['pf'])) {
    $_SESSION['wp_prof'] = ['on' => true, 'max' => 2, 'at' => time(), 'id' => $d['pf']] + wp_prof_empty();
}
$demo = wp_is_demo();

/* ---------- Guardar progreso (misma lógica que save_progress.php) ---------- */
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json');
    echo json_encode(wp_progress_save($_POST, $username));
    exit;
}

$kind = in_array($d['kind'] ?? '', ['movie', 'series', 'live'], true) ? $d['kind'] : 'movie';
$id = preg_replace('/[^0-9]/', '', (string)($d['id'] ?? ''));
$exts = array_values(array_filter(array_map(function ($x) { return preg_replace('/[^a-z0-9]/', '', strtolower((string)$x)); }, (array)($d['exts'] ?? ['mp4']))));
$ext = $exts[0] ?? 'mp4';
$live = $kind === 'live';

$sources = [];
foreach ($exts as $x) {
    $sources[] = ['url' => wp_stream_url($kind, $id, $x), 'engine' => $x === 'm3u8' ? 'hls' : ($x === 'ts' ? 'mpegts' : 'native'), 'ext' => $x];
}
// el navegador volvió a forzar https (Safari en iPhone lo hace cuando la web tiene SSL): un video http
// se bloquearía, así que se usan las mismas fuentes https que la página normal (https directo o relay de Cloudflare)
if (wp_is_https()) $sources = wp_play_sources($kind, $id, $exts);
$raw_url = wp_stream_url($kind, $id, (string)($d['vlcExt'] ?? $ext));
$title = (string)($d['title'] ?? '');
// conversión con el motor del panel (VPS / VDS de la línea), como en la página normal
require_once __DIR__ . '/includes/media_admin.php';
$media_off = '';
$media_cfg = $live ? null : wp_media_cfg($kind, $id, $exts, (string)($d['vlcExt'] ?? $ext), (int)($d['dur'] ?? 0), !empty($d['multi']), $media_off);
?>
<!DOCTYPE html>
<html lang="<?php echo wp_lang(); ?>">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <meta name="theme-color" content="#000000">
    <meta name="referrer" content="no-referrer">
    <title><?php echo e($title ?: t('Reproductor')); ?></title>
    <link rel="icon" href="assets/img/Favicon.ico">
    <link rel="stylesheet" href="assets/nf/app.css?v=18">
    <link rel="stylesheet" href="assets/nf/player.css?v=9">
    <?php echo wp_i18n_script(); ?>
    <style>
        html, body { height: 100%; overflow: hidden; background: #000; }
        #player-container { position: fixed; inset: 0; }
    </style>
</head>
<body>
    <div id="player-container"></div>
    <script src="assets/vendor/hls.min.js" defer></script>
    <script src="assets/vendor/mpegts.min.js" defer></script>
    <script src="assets/nf/mp4mse.js?v=2" defer></script>
    <script src="assets/nf/player.js?v=35" defer></script>
    <script>
    document.addEventListener('DOMContentLoaded', function () {
        var cfg = <?php echo json_encode([
            'live' => $live,
            'title' => $title,
            'subtitle' => (string)($d['sub'] ?? ''),
            'sources' => $sources,
            'resume' => isset($_GET['t']) ? max(0, (int)$_GET['t']) : (int)($d['resume'] ?? 0),
            'backUrl' => (string)($d['back'] ?? ''),
            'nextUrl' => (string)($d['next'] ?? ''),
            // DEMO: sin VLC (el enlace lleva el usuario y la contraseña de la línea)
            'vlcUrl' => $demo ? '' : 'vlc://' . $raw_url,
            'streamUrl' => $demo ? '' : $raw_url,
            'demo' => $demo,
            'media' => $media_cfg,
            'mediaOff' => $media_cfg ? '' : $media_off,
            // idiomas y subtítulos aún desconocidos: el reproductor los pide en segundo plano (tracks.php, por la VPS / VDS)
            'tracks' => ($live || !empty($d['multi']) || !$media_cfg || !empty($media_cfg['info'])) ? '' : (string)$media_cfg['probe'],
            'vidx' => $live ? '' : wp_vidx_url($kind, $id, (string)($d['vlcExt'] ?? $ext)),
            'play' => $live ? null : (is_array($d['play'] ?? null) ? wp_play_clean($d['play']) : null),
            'tkey' => $live ? '' : ($kind === 'series' ? 'series' : 'movie') . '_' . $id,
            'ext' => $ext,
            'extraMenu' => [],
            'id' => $id,
            'slug' => (string)($d['slug'] ?? $kind),
            'seriesId' => (string)($d['sid'] ?? '0'),
            'diagUrl' => 'diag.php?id=' . $id . '&slug=' . ($kind === 'series' ? 'series' : $kind) . '&ext=' . rawurlencode((string)($d['vlcExt'] ?? $ext)) . (!empty($d['sid']) ? '&series_id=' . rawurlencode((string)$d['sid']) : ''),
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP); ?>;

        // DEMO: no se guarda "Continuar viendo"
        if (!cfg.live && !cfg.demo) {
            var openedAt = Date.now(), resumeAt = cfg.resume || 0, lastSave = 0, lastSent = -1, here = location.href;
            var save = function (v, beacon) {
                var cur = Math.floor(v.currentTime || 0), tot = Math.floor(isFinite(v.duration) ? v.duration : 0);
                if (cur < 10 || cur === lastSent) return;
                // al abrir, el video arranca en 0 unos instantes antes de saltar al punto guardado (y al cambiar de motor se pausa):
                // esos segundos iniciales no deben borrar el progreso que ya había
                if (resumeAt > 60 && cur < resumeAt - 60 && Date.now() - openedAt < 120000) return;
                lastSent = cur;
                var fd = new FormData();
                fd.append('id', cfg.id);
                fd.append('slug', cfg.slug);
                fd.append('series_id', cfg.seriesId);
                fd.append('current_time', cur);
                fd.append('total_time', tot > 0 ? tot : 0);
                var ph = player && player.playHint ? player.playHint() : null;
                if (ph) { fd.append('play_a', ph.a); if (ph.ai != null && ph.ai >= 0) fd.append('play_ai', ph.ai); }
                if (beacon && navigator.sendBeacon) { navigator.sendBeacon(here, fd); return; }
                fetch(here, { method: 'POST', body: fd, keepalive: true })
                    .then(function (r) { return r.json(); }).then(function (j) { if (!j || !j.ok) lastSent = -1; })
                    .catch(function () { lastSent = -1; }); // se reintenta en el siguiente aviso (60 s), no enseguida
            };
            // como mucho un aviso por minuto mientras se reproduce (pausa, salida, fin y episodio siguiente: siempre)
            cfg.onTime = function (v) { var now = Date.now(); if (now - lastSave > 60000) { lastSave = now; save(v); } };
            cfg.onPause = function (v) { save(v); };
            cfg.onEnded = function (v) { save(v); };
            cfg.onBeforeNext = function (v) { save(v, true); };
        }
        var player = new NFPlayer(document.getElementById('player-container'), cfg);
        if (cfg.onTime) {
            window.addEventListener('pagehide', function () { cfg.onBeforeNext(player.timeInfo()); });
        }
    });
    </script>
</body>
</html>
