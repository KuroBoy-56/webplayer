package com.latmpx.player.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import com.latmpx.player.R
import com.latmpx.player.data.Lists
import com.latmpx.player.data.Panel
import com.latmpx.player.data.Profiles
import com.latmpx.player.data.Session
import com.latmpx.player.data.Store
import com.latmpx.player.data.Xtream
import com.latmpx.player.tr
import com.latmpx.player.ui.components.AppButton
import com.latmpx.player.ui.components.FocusBox
import com.latmpx.player.ui.components.LocalIsTv
import com.latmpx.player.ui.components.LogoHeader
import com.latmpx.player.ui.theme.NfBg
import com.latmpx.player.ui.theme.NfBg2
import com.latmpx.player.ui.theme.NfGray2
import com.latmpx.player.ui.theme.NfRed
import kotlinx.coroutines.launch

/** datos de una lista que se está escribiendo: de = null para agregar otra */
private data class Typing(val de: Lists.Entry?)

/**
 * Cuenta › «Agregar / cambiar de lista de reproducción» (multilistas del panel, data/Lists.kt): un recuadro por lista de
 * este equipo, con el nombre de su servidor en el panel. Al elegir una: cargarla, cambiarle el usuario y la contraseña o
 * eliminarla. onOpen carga una lista (AppRoot) y devuelve el motivo si no entró: la app sigue con la que tenía.
 * El mismo archivo en las 6 ramas de Android.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ListsScreen(session: Session?, onOpen: suspend (Lists.Entry) -> String?, onBack: () -> Unit, onLogout: () -> Unit) {
    val tv = LocalIsTv.current
    val conf = LocalConfiguration.current
    val wide = tv || conf.screenWidthDp > conf.screenHeightDp
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    var data by remember { mutableStateOf<Lists.Reply?>(null) }
    var busy by remember { mutableStateOf<String?>(tr(R.string.lists_checking)) }
    var err by remember { mutableStateOf<String?>(null) }
    var menu by remember { mutableStateOf<Lists.Entry?>(null) }
    var del by remember { mutableStateOf<Lists.Entry?>(null) }
    var typing by remember { mutableStateOf<Typing?>(null) }
    // el recuadro que toma el foco al abrir y al cerrar una ventana (0 = la lista en uso o la primera)
    var focusId by remember { mutableLongStateOf(0L) }
    val first = remember { FocusRequester() }
    val featured by produceState(emptyList<Profiles.Featured>()) { value = runCatching { Profiles.featuredList() }.getOrDefault(emptyList()) }

    fun toast(msg: String) = android.widget.Toast.makeText(ctx, msg, android.widget.Toast.LENGTH_SHORT).show()

    /** una sola cosa a la vez; lo que devuelve es el error (null = salió bien) */
    fun act(label: String, block: suspend () -> String?) {
        if (busy != null) return
        err = null
        busy = label
        scope.launch { err = block(); busy = null }
    }
    suspend fun load(): String? {
        val r = Lists.ask()
        r.value?.let { data = it }
        return r.error
    }
    LaunchedEffect(Unit) { err = load(); busy = null }

    fun open(l: Lists.Entry) = act(tr(R.string.lists_checking)) { onOpen(l) }

    // usuario y contraseña escritos: se comprueban desde el equipo (los de una lista, en su servidor; los nuevos, en los
    // del panel) y el panel los guarda
    fun save(user: String, pass: String, edit: Lists.Entry?) = act(tr(R.string.lists_searching)) {
        val mine = data?.lists.orEmpty()
        val known = mine.filter { it.user == user && it.pass == pass }
        val servers = if (edit != null) listOf(edit.name to edit.base) else {
            val d = Panel.fetchDns()
            val all = d.value ?: return@act d.error
            all.mapIndexed { i, s -> tr(R.string.server_n, i + 1) to Xtream.normalize(s) }.filter { (_, b) -> known.none { Lists.sameServer(it.base, b) } }
        }
        if (servers.isEmpty()) return@act tr(if (known.isNotEmpty()) R.string.lists_have else R.string.login_no_servers)
        val r = Xtream.login(servers, user, pass)
        if (r is Xtream.LoginResult.Fail) return@act if (known.isNotEmpty()) tr(R.string.lists_have) else r.message
        val ses = (r as Xtream.LoginResult.Ok).session
        val reg = Panel.submitUrl(Store.deviceIdOrEmpty(), user, pass, ses.base, validated = true, expTs = ses.expTs, list = true, edit = edit?.id ?: 0L)
        if (reg.value == null) return@act reg.error
        val now = Lists.ask().let { a -> a.value ?: return@act a.error }
        data = now
        val same = now.lists.filter { it.user == user && it.pass == pass }
        val added = same.firstOrNull { Lists.sameServer(it.base, ses.base) } ?: same.firstOrNull()
        // la lista en uso cambió de usuario: se abre la nueva
        if (added != null && now.lists.none { Lists.isCurrent(it, session) }) return@act onOpen(added)
        focusId = added?.id ?: focusId
        toast(tr(if (edit != null || now.lists.size == mine.size) R.string.lists_updated else R.string.lists_added))
        null
    }

    fun remove(l: Lists.Entry) = act(tr(R.string.lists_deleting)) {
        val now = Lists.ask(del = l.id).let { a -> a.value ?: return@act a.error }
        data = now
        focusId = 0L
        if (!Lists.isCurrent(l, session)) { toast(tr(R.string.lists_deleted)); return@act null }
        // era la que se estaba viendo: se carga otra; si ninguna entra (o no queda), el inicio de sesión
        for (x in now.lists) if (onOpen(x) == null) return@act null
        onLogout()
        null
    }

    BackHandler(enabled = busy == null) { onBack() }

    val lists = data?.lists.orEmpty()
    val max = data?.max ?: 0
    val want = lists.firstOrNull { it.id == focusId } ?: lists.firstOrNull { Lists.isCurrent(it, session) } ?: lists.firstOrNull()
    Box(Modifier.fillMaxSize().background(NfBg)) {
        ProfileBackdrops(featured, wide, Modifier.fillMaxSize())
        Box(Modifier.fillMaxSize().background(Color(0x99000000)))
        Column(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = sidePad() + 6.dp, vertical = 14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                AppButton(stringResource(R.string.lists_back), minHeight = 40.dp, fontSize = 14.sp) { if (busy == null) onBack() }
                Spacer(Modifier.weight(1f))
                LogoHeader(height = if (wide) 34.dp else 28.dp)
            }
            Text(stringResource(R.string.lists_title), color = Color.White, fontSize = if (wide) 30.sp else 24.sp, fontWeight = FontWeight.Black, textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(top = 14.dp))
            Text(if (max > 0) stringResource(R.string.lists_count, lists.size, max) else " ", color = NfGray2, fontSize = 15.sp, modifier = Modifier.padding(top = 4.dp, bottom = 10.dp))
            err?.let { Text(it, color = Color(0xFFFF6B6B), fontSize = 15.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.padding(bottom = 10.dp)) }
            FlowRow(
                Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                lists.forEach { l ->
                    ListTile(wide, if (l == want) Modifier.focusRequester(first) else Modifier, onClick = { if (busy == null) { focusId = l.id; menu = l } }) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text(l.name, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                            if (Lists.isCurrent(l, session)) Text(stringResource(R.string.lists_in_use), color = Color(0xFF46D369), fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                        }
                        Text(l.user, color = NfGray2, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
                        Text("${stringResource(R.string.expiration)}: ${day(l.expires)}", color = Color(0xFF9A9A9A), fontSize = 13.sp, maxLines = 1, modifier = Modifier.padding(top = 6.dp))
                    }
                }
                if (max > lists.size) ListTile(wide, if (want == null) Modifier.focusRequester(first) else Modifier, onClick = { if (busy == null) { focusId = 0L; typing = Typing(null) } }) {
                    Text("+  " + stringResource(R.string.lists_add), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                }
                if (data == null && busy == null) AppButton(stringResource(R.string.retry), Modifier.focusRequester(first)) { act(tr(R.string.lists_checking)) { load() } }
            }
        }
    }
    // el foco (TV) al abrir y al cerrar una ventana
    LaunchedEffect(data, busy, menu, del, typing) {
        if (busy == null && menu == null && del == null && typing == null) { kotlinx.coroutines.delay(120); runCatching { first.requestFocus() } }
    }

    menu?.let { l ->
        ListDialog(l.name, l.user, onDismiss = { menu = null }) { req ->
            AppButton(stringResource(if (Lists.isCurrent(l, session)) R.string.lists_reload else R.string.lists_load), Modifier.fillMaxWidth().focusRequester(req), primary = true) { menu = null; open(l) }
            AppButton(stringResource(R.string.lists_edit), Modifier.fillMaxWidth()) { menu = null; typing = Typing(l) }
            AppButton(stringResource(R.string.remove), Modifier.fillMaxWidth()) { menu = null; del = l }
            AppButton(stringResource(R.string.cancel), Modifier.fillMaxWidth()) { menu = null }
        }
    }
    del?.let { l ->
        ListDialog(stringResource(R.string.lists_del_q, l.name), stringResource(if (Lists.isCurrent(l, session)) R.string.lists_del_used else R.string.lists_del_desc), onDismiss = { del = null }) { req ->
            AppButton(stringResource(R.string.cancel), Modifier.fillMaxWidth().focusRequester(req)) { del = null }
            AppButton(stringResource(R.string.remove), Modifier.fillMaxWidth(), primary = true) { del = null; remove(l) }
        }
    }
    typing?.let { t ->
        var user by remember(t) { mutableStateOf(t.de?.user.orEmpty()) }
        var pass by remember(t) { mutableStateOf(t.de?.pass.orEmpty()) }
        var msg by remember(t) { mutableStateOf<String?>(null) }
        ListDialog(t.de?.name ?: stringResource(R.string.lists_add), msg, onDismiss = { typing = null }) { req ->
            ProfTextField(user, { user = it; msg = null }, stringResource(R.string.username), password = false, modifier = Modifier.fillMaxWidth().focusRequester(req))
            ProfTextField(pass, { pass = it; msg = null }, stringResource(R.string.password), password = true, modifier = Modifier.fillMaxWidth())
            AppButton(stringResource(R.string.save), Modifier.fillMaxWidth(), primary = true) {
                if (user.isBlank() || pass.isBlank()) msg = tr(R.string.login_enter_credentials)
                else { typing = null; save(user.trim(), pass.trim(), t.de) }
            }
            AppButton(stringResource(R.string.cancel), Modifier.fillMaxWidth()) { typing = null }
        }
    }
    busy?.let { b ->
        Dialog(onDismissRequest = {}) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                CircularProgressIndicator(color = NfRed)
                Text(b, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 16.dp))
            }
        }
    }
}

/** vencimiento de una lista en el idioma del equipo (0 = sin fecha) */
private fun day(ts: Long): String = if (ts <= 0) "—" else java.text.DateFormat.getDateInstance(java.text.DateFormat.MEDIUM).format(java.util.Date(ts * 1000))

@Composable
private fun ListTile(wide: Boolean, modifier: Modifier, onClick: () -> Unit, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    FocusBox(onClick = onClick, modifier = modifier.then(if (wide) Modifier.widthIn(min = 280.dp, max = 280.dp) else Modifier.fillMaxWidth()), shape = shape, focusScale = 1.04f) {
        Column(
            Modifier.fillMaxWidth().height(if (wide) 140.dp else 116.dp).background(NfBg2.copy(alpha = 0.92f)).border(1.dp, Color(0x33FFFFFF), shape).padding(18.dp),
            verticalArrangement = Arrangement.Center,
        ) { content() }
    }
}

/** ventana con sus botones en columna; el primero (req) toma el foco del control */
@Composable
private fun ListDialog(title: String, text: String?, onDismiss: () -> Unit, content: @Composable (FocusRequester) -> Unit) {
    val req = remember { FocusRequester() }
    Dialog(onDismissRequest = onDismiss) {
        Column(
            Modifier.widthIn(max = 460.dp).fillMaxWidth().imePadding().background(NfBg2, RoundedCornerShape(12.dp)).verticalScroll(rememberScrollState()).padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (!text.isNullOrEmpty()) Text(text, color = NfGray2, fontSize = 15.sp)
            content(req)
        }
        if (LocalIsTv.current) LaunchedEffect(Unit) { kotlinx.coroutines.delay(120); runCatching { req.requestFocus() } }
    }
}
