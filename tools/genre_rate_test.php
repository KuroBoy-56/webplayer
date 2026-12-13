<?php
// Explorar con los géneros de TMDB del panel (includes/genre_rate.php) y el login que ya no adivina https en una IP
// (includes/xt_client.php). Datos falsos en la caché, con un distribuidor y un servidor inventados (se borran al final).
// Uso: php tools/genre_rate_test.php
if (PHP_SAPI !== 'cli') exit;
require __DIR__ . '/../includes/core.php';
$fails = 0;
$ok = function ($c, $m) use (&$fails) { echo ($c ? '  ok    ' : '  FALLA ') . $m . "\n"; if (!$c) $fails++; };

$get_dns = 'http://genre-test.invalid:8080';
$username = 'u_genre_test';
$password = 'p';
wp_panel_set_tenant('999998');
$keys = [];
$seed = function ($k, $v) use (&$keys) { $keys[] = $k; wp_cache_set($k, $v); };
$seed(xt_cache_key('get_vod_categories', []), [
    ['category_id' => '1', 'category_name' => 'NETFLIX'],
    ['category_id' => '2', 'category_name' => 'Terror'],
    ['category_id' => '3', 'category_name' => 'Estrenos'],
]);
$it = function ($id, $name, array $cats, $tm = '', $year = '') {
    return ['id' => $id, 'name' => $name, 'icon' => '', 'cat' => $cats[0], 'cats' => $cats, 'added' => (int)$id, 'rating' => 0.0, 'ext' => 'mp4', 'genre' => '', 'year' => $year, 'tm' => $tm];
};
$seed('slim2|movie|' . xt_cache_key('', []), [
    $it('1', 'Solo en Netflix, de terror', ['1'], '101'),
    $it('2', 'Comedia de Netflix', ['1'], '', '2020'),
    $it('3', 'Netflix sin respuesta de TMDB', ['1'], '103'),
    $it('4', 'Terror fuera de Netflix', ['2']),
    $it('5', 'Netflix y carpeta Terror', ['1', '2']),
    $it('6', 'Netflix, TMDB todavía buscando', ['1'], '106'),
    $it('7', 'Estreno de terror', ['3'], '107'),
]);
$now = time();
$seed(wp_panel_ck('genre|rate'), [
    'm:101' => ['terror,suspenso', $now],
    wp_kids_rate_q(['name' => 'Comedia de Netflix', 'year' => '2020'], 'movie') => ['comedia', $now],
    'm:106' => ['wait', $now],
    'm:107' => ['terror', $now - 40 * 86400], // vencido: se vuelve a pedir
]);

$ids = function (array $l) { return implode(',', array_map(function ($x) { return $x['id']; }, $l)); };

$r = wp_filter('movie', 'netflix', 'terror', '', '', 'az');
$ok($ids($r) === '5,1', 'Netflix + Terror: por carpeta y por TMDB, sin la comedia (' . $ids($r) . ')');
$need = $GLOBALS['wp_genre_need'];
$ok(isset($need['m:103'], $need['m:106']) && !isset($need['m:101']) && count($need) === 2, 'se piden solo los de Netflix que TMDB no contestó (' . implode(',', array_keys($need)) . ')');
$ok(($need['m:103'] ?? null) === ['t' => 'm', 'id' => '103'], 'el pedido lleva el id de TMDB');

$r = wp_filter('movie', '', 'terror', '', '', 'az');
$ok($ids($r) === '5,1,4', 'Terror solo: carpeta + TMDB (' . $ids($r) . ')');
$ok(isset($GLOBALS['wp_genre_need']['m:107']), 'un género vencido se vuelve a pedir');

$r = wp_filter('movie', 'netflix', 'comedia', '', '', 'az');
$ok($ids($r) === '2', 'Netflix + Comedia por el nombre y el año (sin id de TMDB) (' . $ids($r) . ')');

$r = wp_filter('movie', 'netflix', '', '', '', 'az');
$ok(count($r) === 5 && empty($GLOBALS['wp_genre_need']), 'sin género no se pide nada a TMDB');

$ok(wp_genre_rate_has('m:101', 'suspenso') === true && wp_genre_rate_has('m:101', 'drama') === false && wp_genre_rate_has('m:106', 'terror') === null, 'wp_genre_rate_has: sí, no y todavía no se sabe');

$f = wp_filter_cached('movie', 'netflix', 'terror', '', 'az', 60);
$ok((int)$f['n'] === 2 && $f['w'] === 2, 'guardado: el total y lo que falta (gwait en Explorar)');
$keys[] = 'cd|flt|movie|netflix|terror||az|60|' . wp_genre_rate_rev() . '|' . xt_cache_key('', []);

// login con la web en https: una IP sin https en la lista no se prueba en https (solo hacía esperar y reportar)
$_SERVER['HTTPS'] = 'on';
$c = wp_xt_login_cands([['url' => 'http://193.135.174.111:8080'], ['url' => 'http://tv.example.com']], [], '', '999998');
$ok($c[0]['u'] === [] && $c[1]['u'] === ['https://tv.example.com'], 'https adivinado solo con nombre: IP ' . json_encode($c[0]['u']) . ', nombre ' . json_encode($c[1]['u']));
$c = wp_xt_login_cands([['url' => 'http://193.135.174.111:8080']], [['url' => 'https://193.135.174.111']], '', '999998');
$ok($c[0]['u'] === ['https://193.135.174.111'], 'una IP con https en la lista del panel sí se prueba');
unset($_SERVER['HTTPS']);
$c = wp_xt_login_cands([['url' => 'http://193.135.174.111:8080']], [], '', '999998');
$ok($c[0]['u'] === ['http://193.135.174.111:8080'], 'con la web en http, la IP se prueba en http');

// el login que entra por el hosting ya no manda el aviso al panel
$login = file_get_contents(__DIR__ . '/../login.php');
$ok(strpos($login, 'no pudo probar el usuario directo') === false, 'login.php ya no reporta cuando el hosting entró');

foreach ($keys as $k) @unlink(wp_cache_dir('data') . '/' . md5($k) . '.json');
echo $fails ? "\n$fails falla(s)\n" : "\ntodo ok\n";
exit($fails ? 1 : 0);
