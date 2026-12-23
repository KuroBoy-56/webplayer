package com.latmpx.player.ui.screens

import kotlinx.coroutines.launch
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.latmpx.player.BuildConfig
import com.latmpx.player.Device
import com.latmpx.player.R
import com.latmpx.player.data.Session
import com.latmpx.player.data.Store
import com.latmpx.player.data.Tenant
import com.latmpx.player.ui.AppState
import com.latmpx.player.ui.components.DnsButton
import com.latmpx.player.ui.components.FocusBox
import com.latmpx.player.ui.components.languageChoiceLabel
import com.latmpx.player.ui.theme.NfBg
import com.latmpx.player.ui.theme.NfBg2
import com.latmpx.player.ui.theme.NfGray2
import com.latmpx.player.ui.theme.NfOnRed
import com.latmpx.player.ui.theme.NfRed

/**
 * Cuenta y ajustes en Android TV, como Roku y Vega: a la izquierda la tarjeta de la línea (usuario, estado, vencimiento,
 * conexiones, servidor, cuánto contenido tiene, distribuidor y el código del equipo); a la derecha «Ajustes», una fila
 * por ajuste con su valor, todo con el foco del control remoto. El celular sigue con su pantalla (AccountScreen).
 */
@Composable
fun AccountTv(
    state: AppState,
    s: Session,
    streamFormat: String,
    extPlayer: Boolean,
    onLang: () -> Unit,
    onParental: (String) -> Unit,
    onStreamFormat: () -> Unit,
    onPlayer: () -> Unit,
    onChangeDistributor: () -> Unit,
    onLogout: () -> Unit,
) {
    val user = Store.shownUser(s)
    val b = Tenant.brand
    fun count(l: List<*>) = if (l.isEmpty() && (state.catalogLoading || state.loading)) "…" else l.size.toString()
    // el menú de arriba ya va encima (la pantalla empieza debajo de él): poco margen arriba y abajo
    Row(Modifier.fillMaxSize().background(NfBg).padding(start = sidePad(), top = 16.dp, bottom = 20.dp)) {
        // tarjeta de la línea: todo centrado; los datos en dos columnas (nombre a la izquierda, valor a la derecha) y el
        // código del equipo al pie (antes iba encima de los últimos datos)
        Column(
            Modifier.width(400.dp).fillMaxHeight().background(NfBg2, RoundedCornerShape(10.dp)).padding(horizontal = 22.dp, vertical = 18.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(Modifier.size(104.dp).background(NfRed, CircleShape), contentAlignment = Alignment.Center) {
                Text(user.take(1).uppercase(), color = NfOnRed, fontSize = 42.sp, fontWeight = FontWeight.ExtraBold)
            }
            Text(user, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
            Text(
                if (Store.demo) stringResource(R.string.demo_account) + Store.demoLength().let { if (it.isEmpty()) "" else " · $it" } else stringResource(R.string.subscription_active),
                color = if (Store.demo) Color(0xFFF5C518) else Color(0xFF46D369), fontSize = 14.sp, fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
            )
            Column(Modifier.fillMaxWidth().padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                // DEMO: solo el fin que dice el panel (hora exacta); nada de la línea demo del servidor
                if (Store.demo) {
                    Line(stringResource(R.string.expiration), Store.demoEndText().ifEmpty { "—" })
                } else {
                    Line(stringResource(R.string.expiration), s.expires)
                    Line(stringResource(R.string.connections), "${s.activeCons} / ${s.maxCons}")
                    if (s.createdAt.isNotBlank()) Line(stringResource(R.string.member_since), s.createdAt)
                    Line(stringResource(R.string.dns_server), s.dnsName)
                }
                Line(stringResource(R.string.live_channels), count(state.live))
                Line(stringResource(R.string.movies), count(state.movies))
                Line(stringResource(R.string.series), count(state.series))
                if (b != null) Line(stringResource(R.string.distributor), "${b.name.ifBlank { b.code }} (${b.code})")
            }
            Spacer(Modifier.weight(1f))
            Column(
                Modifier.fillMaxWidth().background(Color(0x14FFFFFF), RoundedCornerShape(8.dp)).padding(vertical = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(stringResource(R.string.mac_address), color = Color(0xFF9A9A9A), fontSize = 12.sp)
                Text(Device.id(LocalContext.current), color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1,
                    modifier = Modifier.padding(top = 2.dp))
            }
        }
        // ajustes como Roku: la misma lista y en el mismo orden, 8 filas a la vista (la altura de cada fila sale del alto
        // que queda) y la lista se desplaza con el foco; margen a la izquierda y arriba: la fila enfocada crece y no se corta
        Column(Modifier.weight(1f).padding(start = 13.dp)) {
            Text(stringResource(R.string.settings), color = Color.White, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(start = 12.dp, bottom = 9.dp))
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
            val rowH = ((maxHeight - 6.dp - ROW_GAP * 8) / 8).coerceIn(44.dp, 72.dp)
            androidx.compose.runtime.CompositionLocalProvider(LocalRowH provides rowH) {
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 12.dp, top = 3.dp, bottom = 30.dp, end = sidePad())) {
            // perfiles: Cambiar perfil y Administrar perfiles están en el submenú del avatar de la barra (como Vega y Roku)
            // control parental en cuatro filas, como Roku (el PIN se pide antes de cambiar algo protegido)
            val rev = state.refresh
            val adultHidden = remember(rev) { Store.hideAdult }
            val unlocked = remember(rev) { Store.unlockedNow }
            val blocked = remember(rev) { Store.blockedCats.size }
            Setting(stringResource(R.string.pin_parental), "••••") { onParental("PIN") }
            Setting(stringResource(R.string.adult_content), stringResource(if (adultHidden) R.string.adult_hidden else R.string.adult_visible)) {
                if (adultHidden) onParental("ADULT") else { Store.hideAdult = true; state.refresh++ }
            }
            Setting(stringResource(R.string.block_categories), androidx.compose.ui.res.pluralStringResource(R.plurals.hidden_folders, blocked, blocked)) { onParental("CATS") }
            Setting(stringResource(R.string.protected_session), stringResource(if (unlocked) R.string.protected_unlocked else R.string.protected_locked)) {
                if (unlocked) { Store.unlockedNow = false; state.refresh++ } else onParental("UNLOCK")
            }
            // con perfiles y las plataformas del distribuidor: vuelven en Inicio debajo de «En vivo ahora»
            if (com.latmpx.player.data.MatchCloud.on && com.latmpx.player.data.Tenant.platformsEnabled) {
                var plat by remember(com.latmpx.player.data.Profiles.current) { mutableStateOf(com.latmpx.player.data.Store.platformCards) }
                Setting(stringResource(R.string.sl_plat), stringResource(if (plat) R.string.sl_plat_on else R.string.sl_plat_off)) {
                    plat = !plat
                    com.latmpx.player.data.Store.platformCards = plat
                }
            }
            // con perfiles: «En vivo ahora» de Inicio solo con la disciplina elegida (todas las que da el panel)
            if (com.latmpx.player.data.MatchCloud.on) {
                // lo último de la nube (lo que se eligió en otro equipo de la línea y el perfil)
                androidx.compose.runtime.LaunchedEffect(Unit) { runCatching { com.latmpx.player.data.MatchCloud.refresh(force = true) } }
                var spOpen by remember { mutableStateOf(false) }
                val spRev = com.latmpx.player.data.SportsLive.prefRev
                val spName = remember(com.latmpx.player.data.Profiles.current, spRev) {
                    com.latmpx.player.data.Store.liveSport.takeIf { it.isNotEmpty() }?.let { com.latmpx.player.data.Store.liveSportName.ifEmpty { it } }
                }
                Setting(stringResource(R.string.sl_fav), spName ?: stringResource(R.string.sl_all)) { spOpen = true }
                if (spOpen) TvSportPrefDialog { spOpen = false }
                // Ligas favoritas: varias a la vez; «En vivo ahora» solo con esas
                var lgOpen by remember { mutableStateOf(false) }
                val lgs = remember(com.latmpx.player.data.Profiles.current, spRev) { com.latmpx.player.data.Store.liveLeagues }
                Setting(stringResource(R.string.sl_lg), when (lgs.size) {
                    0 -> stringResource(R.string.sl_lg_all)
                    1 -> lgs[0].name
                    else -> stringResource(R.string.sl_lg_n, lgs.size)
                }) { lgOpen = true }
                if (lgOpen) TvLeaguePrefDialog { lgOpen = false }
            }
            // con perfiles: los equipos favoritos se guardan en la nube (avisa el celular; aquí, la campanita)
            if (com.latmpx.player.data.MatchCloud.on) {
                var teamsOpen by remember { mutableStateOf(false) }
                val tl = com.latmpx.player.data.MatchCloud.teamList
                Setting(stringResource(R.string.tb_teams), if (tl.isEmpty()) stringResource(R.string.tb_teams_none) else tl.joinToString(" · ") { it.label.ifBlank { it.name } }) { teamsOpen = true }
                if (teamsOpen) TvTeamsDialog { teamsOpen = false }
            }
            Setting(stringResource(R.string.stream_format), when (streamFormat) { "ts" -> "MPEG-TS (.ts)"; "auto" -> stringResource(R.string.automatic); else -> "HLS (.m3u8)" }, onStreamFormat)
            Setting(stringResource(R.string.player), stringResource(if (extPlayer) R.string.player_external else R.string.player_internal), onPlayer)
            DnsButton(Modifier.fillMaxWidth().padding(bottom = ROW_GAP)) { f, label -> SettingRow("DNS", label, f) }
            Setting(stringResource(R.string.app_language), languageChoiceLabel(), onLang)
            // subtítulos de películas y series: apagados o el idioma preferido (el reproductor también lo recuerda)
            var sub by remember { mutableStateOf(Store.subLang) }
            Setting(stringResource(R.string.subtitles), subLabel(sub)) {
                val i = SUB_LANGS.indexOf(sub?.take(2)?.lowercase())
                sub = SUB_LANGS[(i + 1) % SUB_LANGS.size]
                Store.subLang = sub
            }
            // como Roku: registra este equipo en el panel con la línea abierta (la próxima vez entra solo)
            if (!Store.demo) {
                val regCtx = LocalContext.current
                val regScope = androidx.compose.runtime.rememberCoroutineScope()
                var regBusy by remember { mutableStateOf(false) }
                Setting(stringResource(R.string.register_device), if (regBusy) stringResource(R.string.pin_saving) else "") {
                    if (regBusy) return@Setting
                    regBusy = true
                    regScope.launch {
                        val r = com.latmpx.player.data.Panel.submitUrl(Store.deviceIdOrEmpty(), s.user, s.pass, s.base, validated = true, expTs = s.expTs)
                        regBusy = false
                        android.widget.Toast.makeText(regCtx, if (r.value != null) com.latmpx.player.tr(R.string.register_ok) else (r.error ?: com.latmpx.player.tr(R.string.register_fail)), android.widget.Toast.LENGTH_SHORT).show()
                    }
                }
            }
            // multilistas del panel: solo si el dueño las encendió para esta app y el distribuidor tiene permiso
            if (com.latmpx.player.data.Lists.max > 0 && !Store.demo) Setting(stringResource(R.string.lists_setting), stringResource(R.string.lists_upto, com.latmpx.player.data.Lists.max)) { state.listsOpen = true }
            // como Roku: vuelve a traer películas, series y canales del servidor IPTV (lo nuevo que agregó el proveedor)
            val reloadCtx = LocalContext.current
            Setting(stringResource(R.string.catalog_reload), stringResource(if (state.catalogReloading) R.string.catalog_reloading else R.string.catalog_reload_desc)) {
                if (state.reloadCatalog()) android.widget.Toast.makeText(reloadCtx, com.latmpx.player.tr(R.string.catalog_reloading), android.widget.Toast.LENGTH_SHORT).show()
            }
            Setting(stringResource(R.string.change_distributor), if (b != null) "${b.name.ifBlank { b.code }} (${b.code})" else stringResource(R.string.none), onChangeDistributor)
            Setting(stringResource(R.string.logout), "", onLogout)
            // Acerca de: los términos y condiciones de MPX Player (solo un reproductor, sin contenido propio)
            var aboutOpen by remember { mutableStateOf(false) }
            Setting(stringResource(R.string.about), stringResource(R.string.about_desc)) { aboutOpen = true }
            if (aboutOpen) com.latmpx.player.ui.components.AboutDialog { aboutOpen = false }
            Text("${stringResource(R.string.version)} ${BuildConfig.VERSION_NAME}", color = Color(0xFF808080), fontSize = 11.sp, modifier = Modifier.padding(top = 20.dp))
            }
            }
            }
        }
    }
}

private val ROW_GAP = 6.dp
private val LocalRowH = androidx.compose.runtime.compositionLocalOf { 56.dp }
private val SUB_LANGS = listOf(null, "es", "en", "pt")

@Composable
private fun subLabel(code: String?): String {
    if (code.isNullOrEmpty()) return stringResource(R.string.subs_off)
    val ui = androidx.compose.ui.platform.LocalConfiguration.current.locales[0]
    return java.util.Locale(code.take(2)).getDisplayLanguage(ui).replaceFirstChar { it.titlecase(ui) }
}

@Composable
private fun Line(k: String, v: String) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(k, color = Color(0xFFB3B3B3), fontSize = 14.sp, maxLines = 1)
        Text(v.ifBlank { "—" }, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.End, modifier = Modifier.weight(1f).padding(start = 8.dp))
    }
}

/** una fila de ajuste (como el botón de Vega / Roku): nombre a la izquierda, valor a la derecha; con el foco, más clara */
@Composable
private fun Setting(label: String, value: String, onClick: () -> Unit) {
    FocusBox(onClick = onClick, modifier = Modifier.fillMaxWidth().padding(bottom = ROW_GAP), shape = RoundedCornerShape(8.dp), focusScale = 1.02f) { f -> SettingRow(label, value, f) }
}

@Composable
private fun BoxScope.SettingRow(label: String, value: String, f: Boolean) {
    // nombre completo a la izquierda (nunca se corta) y el valor pegado a la derecha (si no cabe, termina en «…»)
    Row(
        Modifier.fillMaxWidth().height(LocalRowH.current).background(Color.White.copy(alpha = if (f) 0.25f else 0.15f), RoundedCornerShape(8.dp)).padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
        Text(value, color = if (f) Color.White else NfGray2, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.End, modifier = Modifier.weight(1f).padding(start = 16.dp))
    }
}
