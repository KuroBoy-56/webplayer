package com.latmpx.player.ui.screens
import androidx.compose.ui.res.stringResource
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Language
import androidx.compose.ui.res.pluralStringResource
import com.latmpx.player.tr
import com.latmpx.player.R

import kotlinx.coroutines.launch

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.OndemandVideo
import androidx.compose.material.icons.filled.ArrowForwardIos
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.foundation.border
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.latmpx.player.BuildConfig
import com.latmpx.player.Device
import com.latmpx.player.data.Store
import com.latmpx.player.data.Cloud
import com.latmpx.player.ui.AppState
import com.latmpx.player.ui.Route
import com.latmpx.player.ui.components.DnsButton
import com.latmpx.player.ui.components.LogoHeader
import com.latmpx.player.ui.components.PosterCard
import com.latmpx.player.ui.theme.NfBg
import com.latmpx.player.ui.theme.NfGray2
import com.latmpx.player.ui.theme.NfRed

@Composable
fun AccountScreen(state: AppState, onLogout: () -> Unit, onChangeDistributor: () -> Unit = {}) {
    val s = state.session ?: return
    val progressList = remember(state.refresh, Cloud.rev) { Cloud.progressList() }
    
    var streamFormat by remember { mutableStateOf(com.latmpx.player.data.Store.streamFormat) }
    var extPlayer by remember { mutableStateOf(com.latmpx.player.data.Store.externalPlayer) }
    var pinDialog by remember { mutableStateOf(false) }
    var pinValue by remember { mutableStateOf("") }
    
    // PIN parental siempre activo: es el del panel (0000 de fábrica); un cambio se guarda en el panel
    var pinStep by remember { mutableStateOf("ENTER") }
    var tempPin by remember { mutableStateOf("") }
    var pinError by remember { mutableStateOf(false) }
    var pinMsg by remember { mutableStateOf<String?>(null) }
    var pinBusy by remember { mutableStateOf(false) }
    var currentPin by remember { mutableStateOf("") }
    val pinScope = androidx.compose.runtime.rememberCoroutineScope()
    var blockedCatsState by remember { mutableStateOf(com.latmpx.player.data.Store.blockedCats) }
    // TV: cada fila de control parental va directo a lo suyo después del PIN ("" = el menú de siempre, celular)
    var pinAction by remember { mutableStateOf("") }
    
    var langDialog by remember { mutableStateOf(false) }
    if (langDialog) com.latmpx.player.ui.components.LanguageDialog { langDialog = false }

    if (pinDialog) {
        androidx.compose.ui.window.Dialog(onDismissRequest = { pinDialog = false; tempPin = "" }, properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false)) {
            Box(Modifier.widthIn(max = 560.dp).fillMaxWidth(0.6f).background(Brush.verticalGradient(listOf(Color(0xE61A1A1A), Color(0xF2000000))), RoundedCornerShape(16.dp)).border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(16.dp)).padding(24.dp)) {
                Column(Modifier.fillMaxWidth()) {
                    Text(when(pinStep) { "CREATE" -> stringResource(R.string.pin_new); "ENTER" -> stringResource(R.string.pin_enter); "SETTINGS" -> stringResource(R.string.parental_control); "CATS" -> stringResource(R.string.blocked_folders); else -> "" }, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 16.dp))
                    
                    when (pinStep) {
                        "CREATE", "ENTER" -> {
                            Text(stringResource(if (pinStep == "CREATE") R.string.pin_new_prompt else R.string.pin_enter_prompt), color = Color.White)
                            Spacer(Modifier.height(8.dp))
                            com.latmpx.player.ui.components.PinPad(tempPin, onChange = { tempPin = it; pinError = false; pinMsg = null }, error = pinError, onDone = {
                                if (pinBusy || tempPin.length != 4) return@PinPad
                                if (pinStep == "ENTER") {
                                    if (tempPin == com.latmpx.player.data.Store.parentalPin) {
                                        currentPin = tempPin; tempPin = ""
                                        when (pinAction) {
                                            "PIN" -> pinStep = "CREATE"
                                            "CATS" -> pinStep = "CATS"
                                            "ADULT" -> { com.latmpx.player.data.Store.hideAdult = false; state.refresh++; pinDialog = false }
                                            "UNLOCK" -> { com.latmpx.player.data.Store.unlockedNow = true; state.refresh++; pinDialog = false }
                                            else -> pinStep = "SETTINGS"
                                        }
                                    }
                                    else { pinError = true; tempPin = "" }
                                } else {
                                    val newPin = tempPin
                                    pinBusy = true; pinMsg = tr(R.string.pin_saving)
                                    pinScope.launch {
                                        val r = com.latmpx.player.data.Panel.setPin(com.latmpx.player.data.Store.deviceIdOrEmpty(), currentPin, newPin)
                                        pinBusy = false
                                        if (r.value != null) { currentPin = newPin; tempPin = ""; pinMsg = null; if (pinAction.isNotEmpty()) pinDialog = false else pinStep = "SETTINGS" }
                                        else { pinError = true; tempPin = ""; pinMsg = r.error ?: tr(R.string.pin_save_failed) }
                                    }
                                }
                            })
                            pinMsg?.let { Text(it, color = if (pinBusy) Color(0xFFB3B3B3) else Color(0xFFFF8A80), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp)) }
                        }
                        "SETTINGS" -> {
                            val firstRow = remember { androidx.compose.ui.focus.FocusRequester() }
                            LaunchedEffect(Unit) { runCatching { firstRow.requestFocus() } }
                            com.latmpx.player.ui.components.TvSettingsRow(Icons.Filled.Lock, stringResource(R.string.pin_change), stringResource(R.string.pin_change_desc), Modifier.focusRequester(firstRow)) { pinStep = "CREATE"; tempPin = "" }
                            Divider(color = Color(0xFF333333))
                            com.latmpx.player.ui.components.TvSettingsRow(Icons.Filled.OndemandVideo, stringResource(R.string.blocked_folders), pluralStringResource(R.plurals.hidden_folders, blockedCatsState.size, blockedCatsState.size)) { pinStep = "CATS" }
                            // como Roku: adultos visibles u ocultos y todo lo protegido desbloqueado en esta sesión (el PIN ya se pidió)
                            Divider(color = Color(0xFF333333))
                            var adultHidden by remember { mutableStateOf(com.latmpx.player.data.Store.hideAdult) }
                            com.latmpx.player.ui.components.TvSettingsRow(Icons.Filled.Lock, stringResource(R.string.adult_content), stringResource(if (adultHidden) R.string.adult_hidden else R.string.adult_visible)) {
                                adultHidden = !adultHidden
                                com.latmpx.player.data.Store.hideAdult = adultHidden
                                state.refresh++
                            }
                            Divider(color = Color(0xFF333333))
                            var unlockedNow by remember { mutableStateOf(com.latmpx.player.data.Store.unlockedNow) }
                            com.latmpx.player.ui.components.TvSettingsRow(Icons.Filled.Lock, stringResource(R.string.protected_session), stringResource(if (unlockedNow) R.string.protected_unlocked else R.string.protected_locked)) {
                                unlockedNow = !unlockedNow
                                com.latmpx.player.data.Store.unlockedNow = unlockedNow
                                state.refresh++
                            }
                            Divider(color = Color(0xFF333333))
                            com.latmpx.player.ui.components.TvSettingsRow(Icons.Filled.Lock, stringResource(R.string.show_all_folders), stringResource(R.string.show_all_folders_desc)) {
                                com.latmpx.player.data.Store.blockedCats = emptySet()
                                blockedCatsState = emptySet()
                                state.refresh++
                            }
                        }
                        "CATS" -> {
                            val allCats = remember { (state.movieCats + state.seriesCats + state.liveCats).distinctBy { it.id }.sortedBy { it.name } }
                            Column(Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState())) {
                                allCats.forEach { cat ->
                                    com.latmpx.player.ui.components.FocusBox(onClick = {
                                        val m = blockedCatsState.toMutableSet()
                                        if (m.contains(cat.id)) m.remove(cat.id) else m.add(cat.id)
                                        blockedCatsState = m
                                    }, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(8.dp), focusScale = 1.01f) { f ->
                                        Row(Modifier.fillMaxWidth().background(if (f) Color(0x33FFFFFF) else Color.Transparent).padding(vertical = 6.dp, horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Checkbox(checked = blockedCatsState.contains(cat.id), onCheckedChange = null, colors = CheckboxDefaults.colors(checkedColor = NfRed))
                                            Spacer(Modifier.width(8.dp))
                                            Text(cat.name, color = Color.White, fontWeight = if (f) FontWeight.Bold else FontWeight.Normal)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // en TV el PIN se confirma con la tecla ✓ del teclado; aquí quedan Cancelar / Guardar / Cerrar
                    Row(Modifier.fillMaxWidth().padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End)) {
                        if (pinStep != "SETTINGS") {
                            com.latmpx.player.ui.components.TvDialogButton(stringResource(R.string.cancel), primary = false) {
                                if (pinStep == "CATS" && pinAction.isEmpty()) { pinStep = "SETTINGS"; blockedCatsState = com.latmpx.player.data.Store.blockedCats }
                                else { pinDialog = false; tempPin = ""; pinMsg = null }
                            }
                        }
                        if (pinStep == "CATS") {
                            com.latmpx.player.ui.components.TvDialogButton(stringResource(R.string.save), primary = true) {
                                com.latmpx.player.data.Store.blockedCats = blockedCatsState
                                if (pinAction.isNotEmpty()) pinDialog = false else pinStep = "SETTINGS"
                                state.refresh++
                            }
                        } else if (pinStep == "SETTINGS") {
                            com.latmpx.player.ui.components.TvDialogButton(stringResource(R.string.close), primary = true) { pinDialog = false }
                        }
                    }
                }
            }
        }
    }

    // Android TV: como Roku y Vega (tarjeta de la línea a la izquierda, ajustes a la derecha, solo con el foco)
    if (com.latmpx.player.ui.components.LocalIsTv.current) {
        AccountTv(
            state, s, streamFormat, extPlayer,
            onLang = { langDialog = true },
            onParental = { action ->
                pinAction = action
                blockedCatsState = com.latmpx.player.data.Store.blockedCats
                pinValue = com.latmpx.player.data.Store.parentalPin
                pinStep = "ENTER"; pinError = false; pinMsg = null
                tempPin = ""
                pinDialog = true
            },
            onStreamFormat = {
                streamFormat = when (streamFormat) { "m3u8" -> "ts"; "ts" -> "auto"; else -> "m3u8" }
                com.latmpx.player.data.Store.streamFormat = streamFormat
            },
            onPlayer = {
                extPlayer = !extPlayer
                com.latmpx.player.data.Store.externalPlayer = extPlayer
            },
            onChangeDistributor = onChangeDistributor,
            onLogout = onLogout,
        )
        return
    }
    Column(Modifier.fillMaxSize().background(NfBg).verticalScroll(rememberScrollState()).padding(sidePad())) {
        LogoHeader(height = 50.dp)
        Spacer(Modifier.height(24.dp))
        
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(64.dp).background(NfRed, RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
                Text(Store.shownUser(s).take(1).uppercase(), color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.width(16.dp))
            Column {
                // demo: nunca el usuario ni la contraseña de la línea
                Text(Store.shownUser(s), color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                if (Store.demo) Text(Store.demoLength().let { if (it.isEmpty()) stringResource(R.string.demo_account) else stringResource(R.string.demo_account) + " · $it" }, color = Color(0xFFFFB300), fontSize = 14.sp)
                else Text(stringResource(R.string.subscription_active), color = Color(0xFF4CAF50), fontSize = 14.sp)
            }
        }
        
        Spacer(Modifier.height(32.dp))
        
        if (progressList.isNotEmpty()) {
            Text(stringResource(R.string.continue_watching), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 12.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(progressList) { p ->
                    val it = state.itemFromProgress(p)
                    if (it != null) {
                        PosterCard(it.copy(poster = p.poster.ifEmpty { it.poster }), posterWidth(), onClick = { state.push(Route.Detail(it)) }, progress = if (p.duration > 0) p.position.toFloat() / p.duration else 0f)
                    }
                }
            }
            Spacer(Modifier.height(32.dp))
        }

        Text(stringResource(R.string.account_details), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 12.dp))
        Column(Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color(0xFF2A2A2A), Color(0xFF1A1A1A))), RoundedCornerShape(12.dp)).border(1.dp, Color(0x1AFFFFFF), RoundedCornerShape(12.dp)).padding(16.dp)) {
            // demo: solo el fin que dice el panel (hora exacta); nada de la línea demo del servidor
            if (Store.demo) {
                Row2(stringResource(R.string.expiration), Store.demoEndText().ifEmpty { "—" })
            } else {
                Row2(stringResource(R.string.expiration), s.expires)
                Divider(color = Color(0xFF333333), modifier = Modifier.padding(vertical = 12.dp))
                Row2(stringResource(R.string.connections), "${s.activeCons} / ${s.maxCons}")
                Divider(color = Color(0xFF333333), modifier = Modifier.padding(vertical = 12.dp))
                Row2(stringResource(R.string.dns_server), s.dnsName)
                Divider(color = Color(0xFF333333), modifier = Modifier.padding(vertical = 12.dp))
                Row2(stringResource(R.string.member_since), s.createdAt)
            }
            // contenido del servidor (catálogo cargado; "…" mientras se baja)
            listOf(R.string.live_channels to state.live, R.string.movies to state.movies, R.string.series to state.series).forEach { (label, l) ->
                Divider(color = Color(0xFF333333), modifier = Modifier.padding(vertical = 12.dp))
                Row2(stringResource(label), if (l.isEmpty() && (state.catalogLoading || state.loading)) "…" else l.size.toString())
            }
        }

        Spacer(Modifier.height(32.dp))
        
        Text(stringResource(R.string.app_settings), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 12.dp))
        Column(Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color(0xFF2A2A2A), Color(0xFF1A1A1A))), RoundedCornerShape(12.dp)).border(1.dp, Color(0x1AFFFFFF), RoundedCornerShape(12.dp)).padding(vertical = 8.dp)) {
            // perfiles (docs/PERFILES.md del panel): cambiar y administrar
            com.latmpx.player.data.Profiles.current?.let { p ->
                SettingsItem(Icons.Filled.AccountCircle, stringResource(R.string.prof_switch), p.name) { state.openProfiles(false) }
                SettingsItem(Icons.Filled.Settings, stringResource(R.string.prof_manage), "") { state.openProfiles(true) }
            }
            SettingsItem(Icons.Filled.Lock, stringResource(R.string.parental_control), stringResource(R.string.parental_control_desc)) {
                pinValue = com.latmpx.player.data.Store.parentalPin
                // siempre se pide el PIN al abrir (antes se quedaba en el menú ya desbloqueado)
                pinStep = "ENTER"; pinError = false; pinMsg = null
                tempPin = ""
                pinDialog = true
            }
            Divider(color = Color(0xFF333333), modifier = Modifier.padding(horizontal = 16.dp))
            // celular: películas y episodios guardados para ver sin internet
            if (!com.latmpx.player.ui.components.LocalIsTv.current) {
                val dl = remember(com.latmpx.player.data.Downloads.rev) { com.latmpx.player.data.Downloads.all() }
                val done = dl.count { it.state == com.latmpx.player.data.Downloads.State.DONE }
                val busy = dl.count { it.state == com.latmpx.player.data.Downloads.State.RUNNING || it.state == com.latmpx.player.data.Downloads.State.QUEUED }
                SettingsItem(Icons.Filled.Download, stringResource(R.string.my_downloads), when {
                    busy > 0 -> stringResource(R.string.dl_ready_busy, done, busy)
                    done > 0 -> stringResource(R.string.dl_ready_offline, done)
                    else -> stringResource(R.string.dl_desc)
                }) { state.push(com.latmpx.player.ui.Route.Downloads) }
                Divider(color = Color(0xFF333333), modifier = Modifier.padding(horizontal = 16.dp))
            }
            SettingsItem(Icons.Filled.OndemandVideo, stringResource(R.string.stream_format), when(streamFormat) { "ts" -> "MPEG-TS (.ts)"; "auto" -> stringResource(R.string.automatic); else -> "HLS (.m3u8)" }) {
                streamFormat = when(streamFormat) { "m3u8" -> "ts"; "ts" -> "auto"; else -> "m3u8" }
                com.latmpx.player.data.Store.streamFormat = streamFormat
            }
            Divider(color = Color(0xFF333333), modifier = Modifier.padding(horizontal = 16.dp))
            SettingsItem(Icons.Filled.PlayCircle, stringResource(R.string.player), stringResource(if (extPlayer) R.string.player_external else R.string.player_internal)) {
                extPlayer = !extPlayer
                com.latmpx.player.data.Store.externalPlayer = extPlayer
            }
            Divider(color = Color(0xFF333333), modifier = Modifier.padding(horizontal = 16.dp))
            SettingsItem(Icons.Filled.Language, stringResource(R.string.app_language), com.latmpx.player.ui.components.languageChoiceLabel()) { langDialog = true }
            Divider(color = Color(0xFF333333), modifier = Modifier.padding(horizontal = 16.dp))
            // como Roku: vuelve a traer todo del servidor IPTV (lo nuevo que agregó el proveedor)
            val reloadCtx = LocalContext.current
            SettingsItem(Icons.Filled.Refresh, stringResource(R.string.catalog_reload),
                stringResource(if (state.catalogReloading) R.string.catalog_reloading else R.string.catalog_reload_desc)) {
                if (state.reloadCatalog()) android.widget.Toast.makeText(reloadCtx, tr(R.string.catalog_reloading), android.widget.Toast.LENGTH_SHORT).show()
            }
            Divider(color = Color(0xFF333333), modifier = Modifier.padding(horizontal = 16.dp))
            
            Box(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                DnsButton()
            }
            
            Divider(color = Color(0xFF333333), modifier = Modifier.padding(horizontal = 16.dp))
            Row(Modifier.fillMaxWidth().padding(16.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(stringResource(R.string.version), color = NfGray2, fontSize = 15.sp)
                Text(BuildConfig.VERSION_NAME, color = Color.White, fontSize = 15.sp)
            }
            Divider(color = Color(0xFF333333), modifier = Modifier.padding(horizontal = 16.dp))
            Row(Modifier.fillMaxWidth().padding(16.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(stringResource(R.string.mac_address), color = NfGray2, fontSize = 15.sp)
                Text(Device.id(LocalContext.current), color = Color.White, fontSize = 15.sp)
            }
        }
        
        Spacer(Modifier.height(32.dp))
        // número de distribuidor, vencimiento y "Cambiar distribuidor" (también para quien eligió Omitir)
        DistributorAccountCard(onChangeDistributor)
        Spacer(Modifier.height(32.dp))
        HeroButton(stringResource(R.string.logout), Icons.AutoMirrored.Filled.Logout, false, onClick = onLogout)
        Spacer(Modifier.height(16.dp))
        // Acerca de: los términos y condiciones de MPX Player (solo un reproductor, sin contenido propio)
        var aboutOpen by remember { mutableStateOf(false) }
        SettingsItem(Icons.Filled.Info, stringResource(R.string.about), stringResource(R.string.about_desc)) { aboutOpen = true }
        if (aboutOpen) com.latmpx.player.ui.components.AboutDialog { aboutOpen = false }
        Spacer(Modifier.height(60.dp))
    }
}

@Composable
private fun SettingsItem(icon: ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    // TV: la fila se pinta de blanco con el foco del control remoto
    com.latmpx.player.ui.components.TvSettingsRow(icon, title, subtitle, onClick = onClick)
}

@Composable
private fun Row2(k: String, v: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text(k, color = NfGray2, fontSize = 15.sp)
        Text(v.ifBlank { "—" }, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
    }
}
