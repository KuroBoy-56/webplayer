package com.latmpx.player.ui.screens

import android.app.Activity
import android.content.pm.ActivityInfo
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.latmpx.player.data.Panel
import com.latmpx.player.ui.components.LocalIsTv

internal enum class ReviewPage { HOME, MOVIES, SERIES, SETTINGS, ABOUT }

internal val RvPurple = Color(0xFF1B1530)
internal val RvLight = Color(0xFFEEF1F5)
internal val RvInk = Color(0xFF1D2433)
internal val RvOrange = Color(0xFFFF6B3D)

/**
 * Tema de prueba, solo con Omitir y si el panel lo ofrece (Pantalla Falsa): Inicio = tablero de bloques de colores
 * (ReviewHome.kt) y el resto en tema claro con pestañas (ReviewSections.kt). Reproduce los videos de la carpeta player
 * del panel. No guarda sesión, progreso ni caché; siempre en horizontal (también en el celular).
 */
@Composable
fun ReviewScreen(review: Panel.Review, onLogout: () -> Unit) {
    val ctx = LocalContext.current
    val tv = LocalIsTv.current
    var page by remember { mutableStateOf(ReviewPage.HOME) }
    var from by remember { mutableStateOf(ReviewPage.HOME) } // bloque del tablero al que vuelve el foco
    DisposableEffect(Unit) {
        val act = ctx as? Activity
        val before = act?.requestedOrientation
        act?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        onDispose { if (act != null && before != null) act.requestedOrientation = before }
    }
    fun goHome() { from = page; page = ReviewPage.HOME }
    BackHandler { if (page == ReviewPage.HOME) (ctx as? Activity)?.finish() else goHome() }
    val demo = review.movies.firstOrNull() ?: review.series.firstOrNull()
    Box(Modifier.fillMaxSize().background(if (page == ReviewPage.HOME) RvPurple else RvLight)) {
        Box(Modifier.fillMaxSize().systemBarsPadding().padding(horizontal = if (tv) 48.dp else 20.dp, vertical = if (tv) 28.dp else 12.dp)) {
            when (page) {
                ReviewPage.HOME -> ReviewHome(tv, review, demo, from) { page = it }
                else -> ReviewSection(tv, page, review, onSelect = { if (it == ReviewPage.HOME) goHome() else page = it }, onLogout)
            }
        }
    }
}
