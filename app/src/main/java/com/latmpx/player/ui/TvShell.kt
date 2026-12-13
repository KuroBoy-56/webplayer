package com.latmpx.player.ui

import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.ui.res.stringResource
import com.latmpx.player.tr
import com.latmpx.player.R

import android.app.Activity
import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.foundation.focusGroup
import androidx.compose.ui.layout.layout
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.launch
import com.latmpx.player.ui.components.FocusBox
import com.latmpx.player.ui.components.LogoHeader
import com.latmpx.player.ui.theme.NfBg
import com.latmpx.player.ui.screens.sportsStadium
import com.latmpx.player.ui.theme.NfGray2
import com.latmpx.player.ui.theme.NfRed
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInRoot

/** false dentro de una pantalla tapada por una ficha: no debe pedir el foco (se lo robaría a la de arriba) */
val LocalLayerOnTop = androidx.compose.runtime.compositionLocalOf { true }

/** Secciones del menú superior de TV, en el mismo orden que el reproductor web. */
private val tvTabs = listOf(Tab.HOME, Tab.SERIES, Tab.MOVIES, Tab.LIVE, Tab.SPORTS, Tab.MYLIST)
private val overlayTabs = setOf(Tab.HOME, Tab.SERIES, Tab.MOVIES)

/**
 * Estructura de la app de TV: menú arriba como el reproductor web y el contenido debajo.
 * Atrás: cierra la ficha abierta; en una sección sube al menú; en el menú pregunta si salir.
 */
@Composable
fun TvShell(state: AppState, base: @Composable () -> Unit, route: @Composable (Route) -> Unit) {
    val ctx = LocalContext.current
    val tabFocus = remember { Tab.entries.associateWith { FocusRequester() } }
    var menuFocused by remember { mutableStateOf(false) }
    var contentFocused by remember { mutableStateOf(false) }
    var askExit by remember { mutableStateOf(false) }
    val top = state.stack.lastOrNull()
    // TV en vivo ya abierta una vez: en Android 9 o anterior queda compuesta (ver abajo)
    val liveSeen = remember { booleanArrayOf(false) }
    if (state.tab == Tab.LIVE) liveSeen[0] = true
    val keepLive = OLD_VIDEO_VIEWS && liveSeen[0]
    androidx.compose.runtime.SideEffect {
        com.latmpx.player.data.ErrorReport.screen = state.tab.name + when (top) {
            null -> ""
            is Route.Detail -> " › Detalle"
            is Route.Browse -> " › Lista"
            is Route.PlatformPage -> " › Plataforma"
            is Route.ActorPage -> " › Actor"
            is Route.Saved -> " › Guardados"
            is Route.ExploreAt -> " › Explorar"
            Route.Downloads -> " › Descargas"
        }
    }

    // al cambiar de sección el foco nunca queda perdido: si nada lo tomó, va al menú
    // (con una ficha encima, de eso se encarga su capa: ver TvLayer)
    LaunchedEffect(top, state.tab) {
        if (top != null) return@LaunchedEffect
        kotlinx.coroutines.delay(350)
        if (state.stack.isEmpty() && !menuFocused && !contentFocused) runCatching { tabFocus.getValue(state.tab).requestFocus() }
    }

    val scope = androidx.compose.runtime.rememberCoroutineScope()
    BackHandler {
        when {
            state.stack.isNotEmpty() -> state.pop()
            !menuFocused -> {
                // el menú está oculto mientras se recorren las filas: primero se vuelve arriba
                if (state.tvHeaderHidden) { state.tvScrollTop++; state.tvHeaderHidden = false }
                scope.launch {
                    kotlinx.coroutines.delay(120)
                    runCatching { tabFocus.getValue(state.tab).requestFocus() }
                }
            }
            else -> askExit = true
        }
    }

    Box(Modifier.fillMaxSize().background(NfBg)) {
        // sección (con su menú): sigue viva debajo de las fichas abiertas
        TvLayer(visible = top == null) {
            // Inicio, Series y Películas: el menú va encima del destacado (transparente y sólido al bajar), como .nf-header de la web
            val overlay = state.tab in overlayTabs
            // Deportes con el estadio: la imagen va al fondo de todo, detrás del menú (antes empezaba debajo del menú
            // y se veía «montada» en él); el menú queda transparente encima, como en Inicio
            val stadium = state.tab == Tab.SPORTS && com.latmpx.player.ui.screens.sportsStadiumOn()
            // una sola estructura para todas las secciones: TV en vivo guardada (abajo) no se quita al cambiar de sección
            Box(Modifier.fillMaxSize()) {
                Column(Modifier.fillMaxSize().then(if (stadium) Modifier.background(NfBg).sportsStadium() else Modifier)) {
                    if (!overlay) TvTopBar(state, tabFocus, Modifier.onFocusChanged { menuFocused = it.hasFocus }, solid = !stadium)
                    Box(Modifier.weight(1f).fillMaxWidth().onFocusChanged { contentFocused = it.hasFocus }) {
                        // Android 9 o anterior: TV en vivo queda compuesta (sin colocar) en las otras secciones. Al salir de
                        // ella se quitaba de Compose la miniatura de video (AndroidView con PlayerView) y la app se cerraba
                        // al dibujar (NullPointerException … mViewFlags en ViewGroup.dispatchGetDisplayList, Fire TV,
                        // «SPORTS · hilo main»); oculta suelta su reproductor y no pide el foco (LocalLayerOnTop). Antes de quitar el
                        // menú principal con TV en vivo en pantalla también la suelta (AppState.leaveLive)
                        if (keepLive) {
                            val here = state.tab == Tab.LIVE
                            val onTop = LocalLayerOnTop.current
                            Box(Modifier.fillMaxSize().then(if (here) Modifier else Modifier.layout { m, c -> val p = m.measure(c); layout(p.width, p.height) {} })) {
                                androidx.compose.runtime.CompositionLocalProvider(LocalLayerOnTop provides (here && onTop && !state.liveHold)) { com.latmpx.player.ui.screens.LiveScreen(state) }
                            }
                        }
                        if (!keepLive || state.tab != Tab.LIVE) base()
                    }
                }
                if (overlay) {
                    androidx.compose.animation.AnimatedVisibility(
                        visible = !state.tvHeaderHidden,
                        enter = androidx.compose.animation.fadeIn() + androidx.compose.animation.slideInVertically { -it },
                        exit = androidx.compose.animation.fadeOut() + androidx.compose.animation.slideOutVertically { -it },
                    ) {
                        TvTopBar(state, tabFocus, Modifier.onFocusChanged { menuFocused = it.hasFocus }, solid = false)
                    }
                }
            }
        }
        // fichas apiladas (película, actor, "Ver todo"…): a pantalla completa, sin menú; solo la de arriba se ve
        state.stack.forEachIndexed { i, r ->
            androidx.compose.runtime.key(i, r) {
                TvLayer(visible = i == state.stack.lastIndex) { Box(Modifier.fillMaxSize().background(NfBg)) { route(r) } }
            }
        }
    }

    if (askExit) ExitDialog(onStay = { askExit = false }, onExit = { (ctx as? Activity)?.finishAffinity() })
}

/**
 * Capa de la pila de pantallas de la TV. Las capas tapadas siguen compuestas (conservan scroll y estado)
 * pero no se colocan, así no se dibujan ni el control puede llegar a ellas. Cuando una capa queda arriba
 * y nada suyo tiene el foco, lo recupera: vuelve al elemento que lo tenía antes (focusRestorer) o al primero.
 */
@Composable
private fun TvLayer(visible: Boolean, content: @Composable () -> Unit) {
    val req = remember { FocusRequester() }
    var hasFocus by remember { mutableStateOf(false) }
    Box(
        Modifier.fillMaxSize()
            .then(if (visible) Modifier else Modifier.layout { m, c -> val p = m.measure(c); layout(p.width, p.height) {} })
            .focusRequester(req)
            .onFocusChanged { hasFocus = it.hasFocus }
            .focusRestorer(FocusRequester.Default)
            .focusGroup(),
    ) { androidx.compose.runtime.CompositionLocalProvider(LocalLayerOnTop provides visible) { content() } }
    LaunchedEffect(visible) {
        if (!visible) return@LaunchedEffect
        // primero se deja que la pantalla pida su propio foco (botón Reproducir, primer canal…)
        kotlinx.coroutines.delay(90)
        if (!hasFocus) runCatching { req.requestFocus() }
        kotlinx.coroutines.delay(260)
        if (!hasFocus) runCatching { req.requestFocus() }
    }
}

@Composable
private fun TvTopBar(state: AppState, tabFocus: Map<Tab, FocusRequester>, modifier: Modifier, solid: Boolean) {
    val bg by animateColorAsState(if (solid) NfBg else Color.Transparent, animationSpec = androidx.compose.animation.core.tween(350), label = "menu")
    val barModifier = modifier
        .fillMaxWidth()
        .background(bg)
        .background(Brush.verticalGradient(listOf(Color(0xCC000000), Color(0x59000000), Color.Transparent)))
        .padding(horizontal = (LocalConfiguration.current.screenWidthDp * 0.04f).dp, vertical = 12.dp)
    // perfiles (docs/PERFILES.md del panel): el avatar del perfil a la izquierda, las secciones, la lupa y la campanita al
    // centro de la pantalla (como Roku, el web player y la computadora) y el reloj y el logo a la derecha; sin perfiles,
    // el logo a la izquierda y todo seguido, como siempre
    val prof = com.latmpx.player.data.Profiles.current
    var profMenu by remember { mutableStateOf(false) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    if (profMenu && prof != null) TvProfileMenu(prof.name, onDismiss = { profMenu = false }) { k ->
        profMenu = false
        when (k) {
            0 -> state.leaveLive(scope) { state.openProfiles(false) }
            1 -> state.leaveLive(scope) { state.openProfiles(true) }
            else -> { state.billboardFocusedTab = null; state.tab = Tab.ACCOUNT }
        }
    }
    if (prof != null) {
        androidx.compose.foundation.layout.BoxWithConstraints(barModifier) {
            if (maxWidth >= 1100.dp) {
                Row(Modifier.align(Alignment.CenterStart), verticalAlignment = Alignment.CenterVertically) {
                    FocusBox(
                        onClick = { profMenu = true }, modifier = Modifier.focusRequester(tabFocus.getValue(Tab.ACCOUNT)),
                        shape = RoundedCornerShape(8.dp), focusScale = 1.12f,
                    ) { _ -> Box(Modifier.onGloballyPositioned { com.latmpx.player.ui.screens.profileHomeBounds = it.boundsInRoot() }) { com.latmpx.player.ui.screens.ProfileAvatar(prof, 40.dp) } }
                }
                Row(Modifier.align(Alignment.Center), verticalAlignment = Alignment.CenterVertically) {
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                        // sports=false del distribuidor: sin Deportes; el perfil infantil nunca tiene Deportes, y sin canales de niños
                        // tampoco TV en vivo
                        tvTabs.filter { (it != Tab.SPORTS || (com.latmpx.player.data.Tenant.sportsEnabled && !com.latmpx.player.data.Profiles.kids)) && (it != Tab.LIVE || !state.hideLive) }
                            .forEach { t -> TopTab(t.label, state.tab == t, Modifier.focusRequester(tabFocus.getValue(t))) { state.billboardFocusedTab = null; state.tab = t } }
                    }
                    Spacer(Modifier.width(14.dp))
                    FocusBox(
                        onClick = { state.tab = Tab.SEARCH }, modifier = Modifier.focusRequester(tabFocus.getValue(Tab.SEARCH)),
                        shape = CircleShape, focusScale = 1.12f,
                    ) { f ->
                        Box(Modifier.size(40.dp).background(if (f) Color.White else if (state.tab == Tab.SEARCH) Color(0x33FFFFFF) else Color.Transparent, CircleShape), contentAlignment = Alignment.Center) {
                            Icon(Icons.Filled.Search, stringResource(R.string.search), tint = if (f) Color.Black else Color.White, modifier = Modifier.size(24.dp))
                        }
                    }
                    // con perfiles: la campanita con los partidos de hoy de los equipos favoritos y los marcados
                    if (com.latmpx.player.data.MatchCloud.on) {
                        Spacer(Modifier.width(10.dp))
                        com.latmpx.player.ui.screens.TvBellButton(state)
                    }
                }
                Row(Modifier.align(Alignment.CenterEnd), verticalAlignment = Alignment.CenterVertically) {
                    Clock()
                    Spacer(Modifier.width(18.dp))
                    LogoHeader(height = 30.dp)
                }
            } else {
                // pantalla angosta (480p): no entra todo centrado sin tocar el reloj; todo seguido
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    FocusBox(
                        onClick = { profMenu = true }, modifier = Modifier.focusRequester(tabFocus.getValue(Tab.ACCOUNT)),
                        shape = RoundedCornerShape(8.dp), focusScale = 1.12f,
                    ) { _ -> Box(Modifier.onGloballyPositioned { com.latmpx.player.ui.screens.profileHomeBounds = it.boundsInRoot() }) { com.latmpx.player.ui.screens.ProfileAvatar(prof, 40.dp) } }
                    Spacer(Modifier.width(20.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                        // sports=false del distribuidor: sin Deportes; el perfil infantil nunca tiene Deportes, y sin canales de niños
                        // tampoco TV en vivo
                        tvTabs.filter { (it != Tab.SPORTS || (com.latmpx.player.data.Tenant.sportsEnabled && !com.latmpx.player.data.Profiles.kids)) && (it != Tab.LIVE || !state.hideLive) }
                            .forEach { t -> TopTab(t.label, state.tab == t, Modifier.focusRequester(tabFocus.getValue(t))) { state.billboardFocusedTab = null; state.tab = t } }
                    }
                    Spacer(Modifier.width(14.dp))
                    FocusBox(
                        onClick = { state.tab = Tab.SEARCH }, modifier = Modifier.focusRequester(tabFocus.getValue(Tab.SEARCH)),
                        shape = CircleShape, focusScale = 1.12f,
                    ) { f ->
                        Box(Modifier.size(40.dp).background(if (f) Color.White else if (state.tab == Tab.SEARCH) Color(0x33FFFFFF) else Color.Transparent, CircleShape), contentAlignment = Alignment.Center) {
                            Icon(Icons.Filled.Search, stringResource(R.string.search), tint = if (f) Color.Black else Color.White, modifier = Modifier.size(24.dp))
                        }
                    }
                    // con perfiles: la campanita con los partidos de hoy de los equipos favoritos y los marcados
                    if (com.latmpx.player.data.MatchCloud.on) {
                        Spacer(Modifier.width(10.dp))
                        com.latmpx.player.ui.screens.TvBellButton(state)
                    }
                    Spacer(Modifier.weight(1f))
                    Clock()
                    Spacer(Modifier.width(18.dp))
                    LogoHeader(height = 30.dp)
                }
            }
        }
        return
    }
    Row(barModifier, verticalAlignment = Alignment.CenterVertically) {
        LogoHeader(height = 34.dp)
        Spacer(Modifier.width(24.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
            // sports=false del distribuidor: sin Deportes; el perfil infantil nunca tiene Deportes, y sin canales de niños
            // tampoco TV en vivo
            tvTabs.filter { (it != Tab.SPORTS || (com.latmpx.player.data.Tenant.sportsEnabled && !com.latmpx.player.data.Profiles.kids)) && (it != Tab.LIVE || !state.hideLive) }
                .forEach { t -> TopTab(t.label, state.tab == t, Modifier.focusRequester(tabFocus.getValue(t))) { state.billboardFocusedTab = null; state.tab = t } }
        }
        Spacer(Modifier.weight(1f))
        Clock()
        Spacer(Modifier.width(18.dp))
        FocusBox(
            onClick = { state.tab = Tab.SEARCH }, modifier = Modifier.focusRequester(tabFocus.getValue(Tab.SEARCH)),
            shape = CircleShape, focusScale = 1.12f,
        ) { f ->
            Box(Modifier.size(40.dp).background(if (f) Color.White else if (state.tab == Tab.SEARCH) Color(0x33FFFFFF) else Color.Transparent, CircleShape), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Search, stringResource(R.string.search), tint = if (f) Color.Black else Color.White, modifier = Modifier.size(24.dp))
            }
        }
        // con perfiles: la campanita con los partidos de hoy de los equipos favoritos y los marcados
        if (com.latmpx.player.data.MatchCloud.on) {
            Spacer(Modifier.width(10.dp))
            com.latmpx.player.ui.screens.TvBellButton(state)
        }
        // sin perfiles, el ícono de cuenta (con perfiles Cuenta se abre desde el avatar)
        if (prof == null) Spacer(Modifier.width(14.dp))
        if (prof == null) FocusBox(
            onClick = { state.tab = Tab.ACCOUNT }, modifier = Modifier.focusRequester(tabFocus.getValue(Tab.ACCOUNT)),
            shape = RoundedCornerShape(6.dp), focusScale = 1.12f,
        ) { f ->
            Box(
                Modifier.size(38.dp)
                    .background(Brush.linearGradient(listOf(NfRed, if (com.latmpx.player.data.Tenant.brand?.colors == null) Color(0xFF8E0B12) else androidx.compose.ui.graphics.lerp(NfRed, Color.Black, 0.4f))), RoundedCornerShape(6.dp))
                    .then(if (f || state.tab == Tab.ACCOUNT) Modifier.border(2.dp, Color.White, RoundedCornerShape(6.dp)) else Modifier),
                contentAlignment = Alignment.Center,
            ) {
                Text(com.latmpx.player.data.Store.shownUser(state.session).take(1).uppercase().ifEmpty { "U" }, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 17.sp)
            }
        }
    }
}

/** Submenú del avatar (perfiles, como Vega y Roku): Cambiar perfil, Administrar perfiles, Cuenta. */
@Composable
private fun TvProfileMenu(name: String, onDismiss: () -> Unit, onPick: (Int) -> Unit) {
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(60); runCatching { first.requestFocus() } }
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxSize().background(Color(0x8C000000)), contentAlignment = Alignment.TopStart) {
            Column(
                Modifier.padding(start = 40.dp, top = 79.dp).width(339.dp)
                    .background(Color(0xFA1F1F1F), RoundedCornerShape(12.dp)).border(1.dp, Color(0x26FFFFFF), RoundedCornerShape(12.dp)).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Text(name, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, modifier = Modifier.padding(start = 4.dp, bottom = 4.dp))
                listOf(R.string.prof_switch, R.string.prof_manage, R.string.account).forEachIndexed { i, res ->
                    FocusBox(
                        onClick = { onPick(i) }, modifier = Modifier.fillMaxWidth().then(if (i == 0) Modifier.focusRequester(first) else Modifier),
                        shape = RoundedCornerShape(8.dp), focusScale = 1.03f,
                    ) { f ->
                        Text(
                            stringResource(res), color = if (f) Color.Black else Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1,
                            modifier = Modifier.fillMaxWidth().height(44.dp).background(if (f) Color.White else Color(0x1AFFFFFF), RoundedCornerShape(8.dp)).padding(horizontal = 14.dp).wrapContentHeight(Alignment.CenterVertically),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TopTab(label: String, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    FocusBox(onClick = onClick, modifier = modifier, shape = RoundedCornerShape(20.dp), focusScale = 1.06f) { f ->
        val bg by animateColorAsState(if (f) Color.White else Color.Transparent, label = "tab")
        // .nf-nav a: texto #e5e5e5; la sección actual en blanco y negrita
        Text(
            label, fontSize = 16.sp, maxLines = 1,
            color = if (f) Color.Black else if (selected) Color.White else Color(0xFFE5E5E5),
            fontWeight = if (selected || f) FontWeight.Bold else FontWeight.Normal,
            modifier = Modifier.background(bg, RoundedCornerShape(20.dp)).padding(horizontal = 14.dp, vertical = 7.dp),
        )
    }
}

/** .nf-clock: hora y fecha a la derecha del menú */
@Composable
private fun Clock() {
    val now by androidx.compose.runtime.produceState(System.currentTimeMillis()) {
        while (true) { kotlinx.coroutines.delay(15_000); value = System.currentTimeMillis() }
    }
    Column(horizontalAlignment = Alignment.End) {
        Text(java.text.SimpleDateFormat("HH:mm", java.util.Locale.getDefault()).format(now), color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Text(
            java.text.SimpleDateFormat("EEE d MMM", java.util.Locale.getDefault()).format(now).replace(".", ""),
            color = NfGray2, fontSize = 11.sp,
        )
    }
}

/** Pregunta antes de cerrar la app (segundo "atrás" desde el menú). */
@Composable
private fun ExitDialog(onStay: () -> Unit, onExit: () -> Unit) {
    val stay = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { stay.requestFocus() } }
    Dialog(onDismissRequest = onStay, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(
            Modifier.fillMaxSize().background(Brush.radialGradient(listOf(Color(0xCC1A0003), Color(0xF2000000)), radius = 1400f)),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                Modifier.widthIn(max = 520.dp)
                    .background(Brush.verticalGradient(listOf(Color(0xFF1F1F1F), Color(0xFF121212))), RoundedCornerShape(18.dp))
                    .border(1.dp, Color(0x22FFFFFF), RoundedCornerShape(18.dp))
                    .padding(horizontal = 40.dp, vertical = 34.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                LogoHeader(height = 42.dp)
                Spacer(Modifier.height(22.dp))
                Text(stringResource(R.string.exit_question), color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Black)
                Text(
                    stringResource(R.string.exit_desc),
                    color = NfGray2, fontSize = 15.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp),
                )
                Spacer(Modifier.height(28.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    DialogButton(stringResource(R.string.keep_watching), primary = true, Modifier.focusRequester(stay), onStay)
                    DialogButton(stringResource(R.string.exit), primary = false, Modifier, onExit)
                }
            }
        }
    }
}

@Composable
private fun DialogButton(text: String, primary: Boolean, modifier: Modifier, onClick: () -> Unit) {
    com.latmpx.player.ui.components.AppButton(text, modifier.widthIn(min = 170.dp), primary = primary, fontSize = 17.sp, onClick = onClick)
}
