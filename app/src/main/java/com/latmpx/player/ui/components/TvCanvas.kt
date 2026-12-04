package com.latmpx.player.ui.components

import android.content.res.Configuration
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import kotlin.math.roundToInt

/**
 * el lienzo de la TV en dp: 1280 × 720 (en 1080p, 1,5 píxeles por dp). Antes era 960 × 540 (2 píxeles por dp en 1080p):
 * todo salía un tercio más grande y en varias pantallas (inicio de sesión, distribuidor, Cuenta…) había que bajar para
 * verlo entero. Ahora los textos, botones y márgenes quedan al 75 % y todo entra en la pantalla
 */
private const val TV_W = 1280f
private const val TV_H = 720f

/**
 * letra de la TV: con el lienzo de 1280 × 720 los textos quedaban un cuarto más chicos que en Roku y webOS / Tizen / VIDAA /
 * Vega (el menú de arriba 24 px en 1080p contra 28, Cuenta 22 contra 30); los textos van 1,25 veces más grandes y las cajas,
 * pósteres y márgenes siguen igual. Fijo: la letra del sistema no lo cambia (en la TV desbordaba)
 */
const val TV_FONT = 1.25f

/** pantallas de menos de 600 de alto (480p, 576p): el lienzo de antes, si no las letras quedarían ilegibles. Un 720p con
 * la barra de estado (690 de alto, emuladores y algunos TV Box) usa el de 1280 × 720: antes caía aquí y todo salía un tercio más grande */
private const val SD_W = 960f
private const val SD_H = 540f

/** cuántos píxeles por dp usa la TV con esa pantalla: 480p ≈ 0,89, 720p = 1, 1080p = 1,5, 4K = 3 */
fun tvScale(widthPx: Int, heightPx: Int): Float = when {
    widthPx <= 0 || heightPx <= 0 -> 0f
    heightPx < 600 -> minOf(widthPx / SD_W, heightPx / SD_H)
    else -> minOf(widthPx / TV_W, heightPx / TV_H)
}

/**
 * TV: toda la interfaz se dibuja sobre el mismo lienzo de 1280 × 720 dp, cualquiera sea la resolución y la densidad que
 * informe el equipo: en 720p, 1080p y 4K se ve igual de ordenada, del mismo tamaño en la pantalla, y un 4K con todo el
 * detalle (cada dp son 3 píxeles: pósters y textos nítidos). Un televisor de 480p (o un TV Box con una densidad rara)
 * usa el de 960 × 540 para que las letras se lean. Los textos no se agrandan con la letra del sistema (en la TV
 * desbordaban). En el celular y la tablet no cambia nada.
 */
@Composable
fun TvCanvas(tv: Boolean, content: @Composable () -> Unit) {
    if (!tv) { content(); return }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val w = if (constraints.hasBoundedWidth) constraints.maxWidth else 0
        val h = if (constraints.hasBoundedHeight) constraints.maxHeight else 0
        val s = tvScale(w, h)
        if (s <= 0f) { content(); return@BoxWithConstraints }
        val cfg = LocalConfiguration.current
        val conf = remember(cfg, w, h, s) {
            Configuration(cfg).apply {
                screenWidthDp = (w / s).roundToInt()
                screenHeightDp = (h / s).roundToInt()
                smallestScreenWidthDp = minOf(screenWidthDp, screenHeightDp)
                densityDpi = (s * 160f).roundToInt()
            }
        }
        CompositionLocalProvider(LocalDensity provides Density(s, TV_FONT), LocalConfiguration provides conf) { content() }
    }
}

/** TV: contexto de la Activity con la densidad y la letra del lienzo, para que Dialog, AlertDialog y Popup (otras ventanas) salgan a la misma escala */
fun tvContext(base: android.content.Context): android.content.Context {
    if (!com.latmpx.player.Device.isTv(base)) return base
    val m = base.resources.displayMetrics
    val s = tvScale(maxOf(m.widthPixels, m.heightPixels), minOf(m.widthPixels, m.heightPixels))
    if (s <= 0f) return base
    return base.createConfigurationContext(Configuration(base.resources.configuration).apply { densityDpi = (s * 160f).roundToInt(); fontScale = TV_FONT })
}
