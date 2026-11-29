<?php
// Avisos de partidos y programas en la nube del panel (api/alerts.php, por línea y perfil): los mismos que marcan la TV,
// el celular y la computadora. La campanita (assets/nf/bell.js) y «Avisarme sobre este evento» de Deportes los usan.
// GET  -> {ok, enabled, events:{id:{t,s(ms),h,a}}, teams:[nombre], agenda:[partidos de hoy de los equipos o marcados]}
// POST {id, on, event:{t, s(ms), h, a}} -> {ok, enabled, events}; 409 del panel = empieza en 5 min o menos (too_late)
include "session.php";
include "config.php";
require_once __DIR__ . '/includes/sports_live.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$prof = (string)(wp_prof_state()['id'] ?? '');
if (!wp_sports_live_allowed() || $prof === '') {
    echo json_encode(['ok' => true, 'enabled' => false]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $in = json_decode((string)file_get_contents('php://input'), true);
    $in = is_array($in) ? $in : [];
    $id = preg_replace('/[^A-Za-z0-9_.:-]/', '', substr((string)($in['id'] ?? ''), 0, 64));
    $ev = is_array($in['event'] ?? null) ? $in['event'] : [];
    if ($id === '') {
        http_response_code(400);
        echo json_encode(['ok' => false, 'code' => 'bad']);
        exit;
    }
    $j = wp_panel_call('alerts.php', [
        'action' => 'event', 'id' => $id, 'on' => !empty($in['on']), 'profile' => $prof,
        'event' => ['t' => substr((string)($ev['t'] ?? ''), 0, 160), 's' => (int)($ev['s'] ?? 0), 'h' => (string)($ev['h'] ?? ''), 'a' => (string)($ev['a'] ?? '')],
    ], 12);
    if (!is_array($j)) {
        $code = (int)($GLOBALS['wp_panel_code'] ?? 0);
        http_response_code($code === 409 ? 409 : 502);
        echo json_encode(['ok' => false, 'code' => $code === 409 ? 'too_late' : 'fail']);
        exit;
    }
    echo json_encode(['ok' => true, 'enabled' => !empty($j['enabled']), 'events' => (object)($j['events'] ?? [])], JSON_UNESCAPED_UNICODE);
    exit;
}

$j = wp_panel_call('alerts.php?profile=' . rawurlencode($prof), null, 12);
if (!is_array($j) || empty($j['enabled'])) {
    echo json_encode(['ok' => true, 'enabled' => false]);
    exit;
}
$events = is_array($j['events'] ?? null) ? $j['events'] : [];
$teams = [];
foreach ((array)($j['teams'] ?? []) as $t) {
    $n = is_array($t) ? (string)($t['n'] ?? '') : (string)$t;
    if ($n !== '') $teams[] = $n;
}
// partidos de la agenda (de 6 h atrás a 18 h adelante) de los equipos favoritos o marcados, para la campanita
$fold = function ($s) {
    $s = strtolower(trim((string)$s));
    $s = strtr($s, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ñ' => 'n', 'ü' => 'u']);
    return preg_replace('/[^a-z0-9]+/', ' ', $s);
};
$names = [];
foreach ($teams as $n) $names[$fold($n)] = 1;
$agenda = [];
$now = time();
$sp = wp_panel_sports();
$meta = is_array($sp['sports'] ?? null) ? $sp['sports'] : [];
foreach ((array)($sp['events'] ?? []) as $e) {
    if (!is_array($e)) continue;
    $s = (int)($e['s'] ?? 0);
    if ($s <= 0 || $s < $now - 6 * 3600 || $s > $now + 18 * 3600) continue;
    $id = (string)($e['id'] ?? '');
    if (!isset($events[$id]) && !isset($names[$fold($e['h'] ?? '')]) && !isset($names[$fold($e['a'] ?? '')])) continue;
    $min = (int)($meta[(string)($e['sp'] ?? '')]['minutes'] ?? 0);
    $agenda[] = ['id' => $id, 's' => $s, 'h' => (string)($e['hn'] ?? ($e['h'] ?? '')), 'a' => (string)($e['an'] ?? ($e['a'] ?? '')),
        'ev' => (string)($e['ev'] ?? ''), 'lg' => (string)($e['lg'] ?? ''), 'st' => (string)($e['st'] ?? ''),
        'hs' => (string)($e['hs'] ?? ''), 'as' => (string)($e['as'] ?? ''), 'min' => $min > 0 ? $min : 120];
}
echo json_encode(['ok' => true, 'enabled' => true, 'events' => (object)$events, 'teams' => $teams, 'agenda' => $agenda], JSON_UNESCAPED_UNICODE);
