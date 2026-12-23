package com.latmpx.player.ui.screens

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.latmpx.player.data.Profiles
import com.latmpx.player.ui.theme.NfBg
import com.latmpx.player.ui.theme.NfRed
import kotlin.math.roundToInt
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.mutableIntStateOf

/** dónde está el avatar de cada perfil en «¿Quién está viendo?» (para salir desde ahí hacia el centro) */
internal val profileBounds = HashMap<String, Rect>()

/** dónde queda el avatar del perfil en Inicio (en la raíz): al terminar de cargar, el del centro va animado hasta ahí */
internal var profileHomeBounds: Rect? = null

/** lo que tarda el avatar en llegar al centro: recién entonces Inicio se arma detrás (el fondo ya es opaco) */
const val PROFILE_TRAVEL_MS = 520L

/** lo que tarda en irse a su lugar en la barra mientras el fondo se desvanece */
const val PROFILE_EXIT_MS = 560L

/**
 * Al elegir un perfil, como Netflix: el avatar va desde su lugar al centro de la pantalla y debajo gira el circulito
 * mientras en segundo plano se arma el catálogo (y en el perfil infantil se filtra). Inicio aparece detrás recién cuando
 * el avatar llegó al centro (el fondo ya tapa todo). Con todo listo (leaving) el avatar va animado a su lugar en la
 * barra de Inicio (profileHomeBounds) mientras el fondo se desvanece, y AppRoot quita esta capa.
 */
@Composable
fun ProfileEnterOverlay(p: Profiles.Profile, leaving: Boolean = false, done: Int = 3, loading: Boolean = false) {
    val t = remember { Animatable(0f) }
    val pct = rememberLoadPct(p.id, done, loading)
    val u = remember { Animatable(0f) }
    LaunchedEffect(p.id) { t.animateTo(1f, tween(480, easing = FastOutSlowInEasing)) }
    LaunchedEffect(leaving) { if (leaving) u.animateTo(1f, tween(PROFILE_EXIT_MS.toInt(), easing = FastOutSlowInEasing)) }
    val density = LocalDensity.current
    var origin by remember { mutableStateOf(Offset.Zero) }
    BoxWithConstraints(Modifier.fillMaxSize().onGloballyPositioned { origin = it.positionInRoot() }) {
        val w = constraints.maxWidth.toFloat()
        val h = constraints.maxHeight.toFloat()
        val side = with(density) { (if (maxWidth < 600.dp) 128.dp else 168.dp).toPx() }
        val end = Rect(Offset(w / 2 - side / 2, h / 2 - side * 0.8f), Size(side, side))
        // sin su lugar (TV o se abrió desde otra pantalla): aparece en el centro, creciendo un poco
        val start = profileBounds[p.id] ?: Rect(end.center - Offset(side * 0.35f, side * 0.35f), Size(side * 0.7f, side * 0.7f))
        // su lugar en Inicio; si todavía no se midió, arriba a la izquierda
        val home = profileHomeBounds?.translate(-origin) ?: with(density) { Rect(Offset(24.dp.toPx(), 18.dp.toPx()), Size(40.dp.toPx(), 40.dp.toPx())) }
        val r = lerp(lerp(start, end, t.value), home, u.value)
        val after = ((t.value - 0.55f) / 0.45f).coerceIn(0f, 1f) * (1f - (u.value * 3f).coerceAtMost(1f))
        Box(Modifier.fillMaxSize().background(NfBg.copy(alpha = t.value.coerceAtMost(1f) * (1f - u.value))))
        Box(Modifier.offset { IntOffset(r.left.roundToInt(), r.top.roundToInt()) }) {
            ProfileAvatar(p, with(density) { r.width.toDp() }, badge = null)
        }
        Column(
            Modifier.fillMaxWidth().offset { IntOffset(0, (end.bottom + with(density) { 18.dp.toPx() }).roundToInt()) }.alpha(after),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(p.name, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(22.dp))
            CircularProgressIndicator(color = NfRed, strokeWidth = 3.dp, modifier = Modifier.size(40.dp))
            Spacer(Modifier.height(12.dp))
            Text("$pct%", color = Color.White.copy(alpha = 0.7f), fontSize = 15.sp, fontWeight = FontWeight.Bold)
        }
    }
}

/**
 * Porcentaje de la carga: cada tipo del catálogo (películas, series, canales) es un tercio; el que se baja avanza solo
 * con el tiempo sin llegar a su parte, y nunca vuelve atrás.
 */
@Composable
private fun rememberLoadPct(key: String, done: Int, loading: Boolean): Int {
    val doneNow by rememberUpdatedState(done)
    val loadingNow by rememberUpdatedState(loading)
    var pct by remember { mutableIntStateOf(0) }
    LaunchedEffect(key) {
        var seen = -1
        var since = System.currentTimeMillis()
        while (true) {
            val d = doneNow.coerceIn(0, 3)
            if (d != seen) { seen = d; since = System.currentTimeMillis() }
            val sec = (System.currentTimeMillis() - since) / 1000f
            val target = if (!loadingNow) 100 else (((d + 0.9f * (1f - kotlin.math.exp(-sec / 12f))) / 3f) * 100).toInt().coerceAtMost(99)
            if (target > pct) pct = target
            kotlinx.coroutines.delay(250)
        }
    }
    return pct
}

/** se está cargando otra lista (multilistas, ListsScreen.kt): tapa todo hasta que está su catálogo */
@Composable
fun ListEnterOverlay(name: String, done: Int, loading: Boolean) {
    androidx.activity.compose.BackHandler { }
    val pct = rememberLoadPct(name, done, loading)
    Column(
        // los toques no pasan a lo que se arma detrás
        Modifier.fillMaxSize().background(NfBg).pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } } },
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
    ) {
        Text(name, color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(22.dp))
        CircularProgressIndicator(color = NfRed, strokeWidth = 3.dp, modifier = Modifier.size(40.dp))
        Spacer(Modifier.height(12.dp))
        Text("$pct%", color = Color.White.copy(alpha = 0.7f), fontSize = 15.sp, fontWeight = FontWeight.Bold)
    }
}
