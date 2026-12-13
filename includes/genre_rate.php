<?php
/**
 * Géneros de Explorar según TMDB (api/genres.php del panel, el mismo de las apps): cuando la categoría del servidor IPTV
 * no dice el género de un título (una película que solo está en «Netflix» o en «Estrenos»), Netflix + Terror o
 * Netflix + Anime la encuentran igual. El panel contesta las claves de wp_genres() ('aventura,fantasia'), '' (está en
 * TMDB sin uno de esos géneros), '?' (no está en TMDB o sin clave) o 'wait' (todavía no preguntó). Misma cola, clave de
 * título y token que la clasificación infantil (includes/kids.php); se guarda por distribuidor.
 */

const WP_GENRE_RATE_TTL = 30 * 86400;  // géneros (o ninguno)
const WP_GENRE_RATE_TTL_Q = 7 * 86400; // '?'

/** Lo que dijo el panel: [q => [géneros | '' | '?' | 'wait', hora]]. */
function wp_genre_rate_map()
{
    static $m = null;
    if ($m !== null) return $m;
    $d = wp_cache_get(wp_panel_ck('genre|rate'), 86400 * 60);
    return $m = is_array($d) ? $d : [];
}

/** Cambia cuando llegan géneros nuevos (los filtros de género guardados se vuelven a armar). */
function wp_genre_rate_rev()
{
    $r = wp_cache_get(wp_panel_ck('genre|raterev'), 86400 * 60);
    return is_scalar($r) ? (string)$r : '0';
}

/** Los géneros de TMDB del título ('accion,terror'; '' = ninguno o no está en TMDB), o null si todavía no se saben. */
function wp_genre_rate_get($q)
{
    $m = wp_genre_rate_map();
    if (!isset($m[$q]) || !is_array($m[$q])) return null;
    list($v, $at) = $m[$q] + ['', 0];
    if ($v === 'wait' || time() - (int)$at > ($v === '?' ? WP_GENRE_RATE_TTL_Q : WP_GENRE_RATE_TTL)) return null;
    return $v === '?' ? '' : (string)$v;
}

/** ¿TMDB le da al título el género $genre? true / false, o null si todavía no se sabe. */
function wp_genre_rate_has($q, $genre)
{
    $v = wp_genre_rate_get($q);
    return $v === null ? null : strpos(',' . $v . ',', ',' . $genre . ',') !== false;
}

function wp_genre_rate_schedule(array $need)
{
    wp_panel_rate_schedule('genres.php', 'genre', '/^(wait|\?|[a-z,]{0,200})$/', $need);
}

/** De lo que faltaba, lo que todavía no se sabe (se vuelve a pedir). */
function wp_genre_rate_unknown(array $need)
{
    $out = [];
    foreach ($need as $q => $x) {
        if (wp_genre_rate_get($q) === null) $out[$q] = $x;
    }
    return $out;
}
