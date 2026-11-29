package com.latmpx.player.player

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.latmpx.player.R
import com.latmpx.player.data.EpgEntry
import com.latmpx.player.data.Item
import com.latmpx.player.data.LiveGuide
import com.latmpx.player.data.PanelEpg
import com.latmpx.player.data.Store
import com.latmpx.player.ui.components.TvFocusable
import com.latmpx.player.ui.components.channelFallback
import com.latmpx.player.ui.screens.epgDayLabel
import com.latmpx.player.ui.screens.epgDayStart
import com.latmpx.player.ui.screens.epgWindow
import com.latmpx.player.ui.theme.NfRed
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val Yellow = Color(0xFFFFD54F)
private val Dim = Color(0xFF9A9AA6)
private val Soft = Color(0xFFCFCFD8)
private val CardBg = Color(0xF01B1B21)
private val RowFocus = Color(0xFF34343F)
private val hmFmt = SimpleDateFormat("HH:mm", Locale.getDefault())
private fun hm(t: Long) = synchronized(hmFmt) { hmFmt.format(Date(t)) }
private fun dayDate(t: Long) = SimpleDateFormat("EEE d MMM", Locale.getDefault()).format(Date(t)).replace(".", "").lowercase()

/** programa en sintonía (o el próximo) de una guía */
private fun nowOf(g: List<EpgEntry>?, now: Long): EpgEntry? = g?.firstOrNull { it.start <= now && it.end > now }

/**
 * Dentro del canal, izquierda (como las apps de IPTV de TV), todo en una sola vista: los canales de la carpeta con lo
 * que da cada uno ahora (amarillo) y su avance; la programación del canal enfocado de ayer a pasado mañana (con el día
 * cuando cambia y lo de ahora marcado); la columna de días y el recuadro con la descripción. Derecha desde un canal
 * pasa el foco a su programación (al programa de ahora); recorriéndola, la marca de los días sigue al día del programa
 * y elegir un día lleva la lista a ese día. OK: el de ahora pone el canal, uno terminado lo dice y uno que viene activa
 * su aviso en la nube (como Deportes: el celular y Windows avisan). Izquierda / Atrás vuelven a los canales.
 */
@Composable
internal fun LiveGuidePanel(m: PlayerUiModel, a: PlayerActions) {
    val now by produceState(System.currentTimeMillis()) { while (true) { delay(15_000); value = System.currentTimeMillis() } }
    val items = m.liveItems
    var focused by remember { mutableIntStateOf(m.index.coerceIn(0, (items.size - 1).coerceAtLeast(0))) }
    DisposableEffect(Unit) { onDispose { m.guideFor = -1 } }
    val play: (Int) -> Unit = { i ->
        if (i != m.index) a.pickEpisode(i)
        m.liveList = false
        m.guideFor = -1
        m.visible = false
    }
    val ch = items.getOrNull(focused) ?: return
    val inProgs = m.guideFor >= 0
    val guide = rememberGuide(items, focused, if (inProgs) 0 else 300) ?: m.epg.takeIf { focused == m.index && it.isNotEmpty() }
    val progs = guide.orEmpty()
    val days = remember(guide) { progs.map { epgDayStart(it.start) }.distinct().sorted() }
    val today = epgDayStart(now)
    val liveAt = progs.indexOfFirst { it.end > now }.coerceAtLeast(0)
    var pick by remember(ch.id, progs.size) { mutableIntStateOf(liveAt) }
    // el día marcado: el del programa enfocado (o el de ahora con el foco en los canales)
    val selDay = progs.getOrNull(pick)?.let { epgDayStart(it.start) } ?: today
    // filas de la programación: el día cuando cambia y cada programa
    val rows = remember(guide) {
        val out = ArrayList<Pair<Long, Int>>()
        var last = -1L
        progs.forEachIndexed { j, p -> val d = epgDayStart(p.start); if (d != last) { out += d to -1; last = d }; out += d to j }
        out
    }
    val rowOf: (Int) -> Int = { j -> rows.indexOfFirst { it.second == j }.coerceAtLeast(0) }
    val chList = rememberLazyListState()
    val pgList = rememberLazyListState()
    val chReq = remember { FocusRequester() }
    val progReq = remember { FocusRequester() }
    val dayReq = remember { FocusRequester() }
    val scope = rememberCoroutineScope()
    // al abrir: el foco en el canal que suena; Atrás desde la programación (PlayerActivity) vuelve al canal
    LaunchedEffect(m.focusTick, inProgs) {
        if (inProgs) return@LaunchedEffect
        chList.scrollToItem((focused - 3).coerceAtLeast(0))
        delay(60)
        runCatching { chReq.requestFocus() }
    }
    // otro canal enfocado: su programación desde lo de ahora
    LaunchedEffect(ch.id, rows.size) { if (!inProgs && rows.isNotEmpty()) pgList.scrollToItem((rowOf(liveAt) - 2).coerceAtLeast(0)) }
    val toProgs: () -> Unit = {
        m.guideFor = focused
        pick = liveAt
        scope.launch { if (rows.isNotEmpty()) pgList.scrollToItem((rowOf(liveAt) - 2).coerceAtLeast(0)); delay(40); runCatching { progReq.requestFocus() } }
    }
    Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color(0xF2000000), Color(0xE0000000), Color(0xC8000000))))) {
        Text(hm(now), color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.align(Alignment.TopEnd).padding(top = 18.dp, end = 32.dp))
        Row(Modifier.fillMaxSize().padding(start = 24.dp, end = 24.dp, top = 22.dp, bottom = 16.dp)) {
            // canales de la carpeta: en la programación (→) se esconden y la programación, los días y la descripción (más
            // ancha) pasan a la izquierda; ← vuelve a la lista y el foco al canal (LaunchedEffect de arriba)
            if (!inProgs) Column(Modifier.width(330.dp).fillMaxHeight()) {
                Text(m.folder.ifBlank { stringResource(R.string.channels) }.uppercase(), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 8.dp, bottom = 10.dp))
                LazyColumn(Modifier.weight(1f), state = chList, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    itemsIndexed(items, key = { _, c -> c.id }) { i, c ->
                        ChannelCell(
                            m, items, i, c, now, playing = i == m.index,
                            modifier = if (i == focused) Modifier.focusRequester(chReq) else Modifier,
                            onFocus = { focused = i; m.guideFor = -1; m.poke() }, onRight = toProgs, onClick = { play(i) },
                        )
                    }
                }
                Text(stringResource(if (inProgs) R.string.live_hint_guide else R.string.live_hint_list), color = Dim, fontSize = 12.sp, maxLines = 2,
                    modifier = Modifier.padding(start = 8.dp, top = 6.dp))
            }
            if (!inProgs) Spacer(Modifier.width(14.dp))
            // programación del canal enfocado (todos los días)
            Column(Modifier.width(400.dp).fillMaxHeight().padding(top = 40.dp)) {
                ChannelHeader(ch, focused + 1, m.folder)
                Spacer(Modifier.height(10.dp))
                if (progs.isEmpty()) {
                    TvFocusable(
                        onClick = { play(focused) }, scale = 1f, border = false, shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.focusRequester(progReq).fillMaxWidth().onPreviewKeyEvent { e ->
                            if (e.type == KeyEventType.KeyDown && e.key == Key.DirectionLeft) { m.guideFor = -1; true } else false
                        },
                    ) { f ->
                        Text(stringResource(if (guide == null) R.string.loading_guide else R.string.epg_no_info), color = if (f) Color.White else Dim, fontSize = 15.sp,
                            modifier = Modifier.fillMaxWidth().background(if (f) RowFocus else Color(0x10FFFFFF)).padding(14.dp))
                    }
                } else LazyColumn(Modifier.weight(1f), state = pgList, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    itemsIndexed(rows, key = { _, r -> if (r.second < 0) "d${r.first}" else "p${progs[r.second].start}" }) { _, r ->
                        if (r.second < 0) Text(epgDayLabel(r.first, now), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold,
                            modifier = Modifier.padding(start = 6.dp, top = 8.dp, bottom = 2.dp))
                        else {
                            val j = r.second
                            val p = progs[j]
                            ProgramCell(
                                p, now, marked = progId(ch, p) in com.latmpx.player.data.MatchCloud.marked,
                                modifier = if (j == pick) Modifier.focusRequester(progReq) else Modifier,
                                onFocus = { pick = j; m.guideFor = focused; m.poke() },
                                onLeft = { m.guideFor = -1 },
                                onRight = { runCatching { dayReq.requestFocus() } },
                                onClick = { pickProgram(m, ch, p, focused, play, scope) },
                            )
                        }
                    }
                }
                // la ayuda de teclas (con la lista de canales escondida, va aquí)
                if (inProgs) Text(stringResource(R.string.live_hint_guide), color = Dim, fontSize = 12.sp, maxLines = 2,
                    modifier = Modifier.padding(start = 8.dp, top = 6.dp))
            }
            Spacer(Modifier.width(14.dp))
            // días: la marca sigue al programa enfocado; elegir uno lleva la programación a ese día
            Column(Modifier.width(120.dp).padding(top = 40.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                days.forEach { d ->
                    DayCell(
                        d, now, selected = d == selDay, today = d == today,
                        modifier = if (d == selDay) Modifier.focusRequester(dayReq) else Modifier,
                        onFocus = {
                            m.guideFor = focused
                            val j = if (d == today) liveAt else progs.indexOfFirst { epgDayStart(it.start) == d }
                            if (j >= 0 && j != pick) { pick = j; scope.launch { pgList.scrollToItem((rowOf(j) - 1).coerceAtLeast(0)) } }
                            m.poke()
                        },
                        onLeft = { runCatching { progReq.requestFocus() } },
                    )
                }
            }
            Spacer(Modifier.width(14.dp))
            DescCard(progs.getOrNull(pick) ?: nowOf(guide, now), now, Modifier.weight(1f).padding(top = 40.dp))
        }
    }
}

/** guía completa (de ayer a pasado mañana) del canal [i]; null mientras se pide (con una pausa: recorrer la lista no la pide por cada canal) */
@Composable
private fun rememberGuide(items: List<Item>, i: Int, wait: Long): List<EpgEntry>? {
    val ch = items.getOrNull(i)
    val g by produceState(ch?.let { LiveGuide.cached(it.id) }, ch?.id) {
        val c = ch ?: run { value = emptyList(); return@produceState }
        LiveGuide.cached(c.id)?.let { value = it; return@produceState }
        value = null
        delay(wait)
        val s = Store.session() ?: run { value = emptyList(); return@produceState }
        val (from, to) = epgWindow(System.currentTimeMillis())
        value = LiveGuide.full(s, c, items.subList(i, minOf(items.size, i + 400)), from, to)
    }
    return g
}

@Composable
private fun ChannelCell(
    m: PlayerUiModel, items: List<Item>, i: Int, c: Item, now: Long, playing: Boolean,
    modifier: Modifier, onFocus: () -> Unit, onRight: () -> Unit, onClick: () -> Unit,
) {
    // lo de ahora: la guía completa si ya se pidió, la del canal que suena, o la del panel por lotes (hasta 400 vecinos)
    val panel by produceState(PanelEpg.cached(c.id), c.id) {
        if (value == null && LiveGuide.cached(c.id) == null) value = PanelEpg.guide(c, items.subList(i, minOf(items.size, i + 400)))
    }
    val cur = nowOf(LiveGuide.cached(c.id), now) ?: (if (playing) nowOf(m.epg, now) else null) ?: nowOf(panel, now)
    TvFocusable(
        onClick = onClick, onFocus = onFocus, scale = 1f, border = false, shape = RoundedCornerShape(8.dp),
        modifier = modifier.fillMaxWidth().onPreviewKeyEvent { e ->
            if (e.type == KeyEventType.KeyDown && e.key == Key.DirectionRight) { onRight(); true } else false
        },
    ) { f ->
        Row(
            Modifier.fillMaxWidth().background(if (f) RowFocus else if (playing) NfRed.copy(alpha = 0.2f) else Color(0x14FFFFFF))
                .then(if (f) Modifier.border(2.dp, Color.White, RoundedCornerShape(8.dp)) else Modifier)
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Logo(c.poster, Modifier.size(54.dp, 38.dp))
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text("${i + 1}  ${c.name}", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(cur?.title ?: stringResource(R.string.epg_no_info), color = if (cur != null) Yellow else Dim, fontSize = 13.sp,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
                if (cur != null) Bar(cur, now, Modifier.padding(top = 5.dp).fillMaxWidth())
            }
        }
    }
}

@Composable
private fun ChannelHeader(c: Item, n: Int, folder: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Logo(c.poster, Modifier.size(64.dp, 44.dp))
        Spacer(Modifier.width(12.dp))
        Column {
            Text("$n  ${c.name}", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (folder.isNotBlank()) Text(folder, color = Dim, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** recuadro de la descripción: título, horario, avance y lo que queda (si se está dando) y la sinopsis */
@Composable
private fun DescCard(p: EpgEntry?, now: Long, modifier: Modifier) {
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(CardBg).border(1.dp, Color(0x22FFFFFF), RoundedCornerShape(14.dp)).padding(18.dp)) {
        if (p == null) { Text(stringResource(R.string.epg_no_info), color = Dim, fontSize = 15.sp); return@Column }
        val live = p.start <= now && p.end > now
        Text(p.title, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 22.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
        Text((if (live) "" else epgDayLabel(p.start, now) + "  ") + "${hm(p.start)} — ${hm(p.end)}", color = Soft, fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp))
        if (live) Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Bar(p, now, Modifier.weight(1f))
            Spacer(Modifier.width(10.dp))
            Text("${((p.end - now) / 60_000).coerceAtLeast(1)} min", color = Soft, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
        if (p.desc.isNotBlank()) Text(p.desc, color = Color(0xFFD0D0D8), fontSize = 13.sp, lineHeight = 19.sp, maxLines = 14, overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 12.dp))
    }
}

@Composable
private fun ProgramCell(p: EpgEntry, now: Long, marked: Boolean, modifier: Modifier, onFocus: () -> Unit, onLeft: () -> Unit, onRight: () -> Unit, onClick: () -> Unit) {
    val live = p.start <= now && p.end > now
    val past = p.end <= now
    TvFocusable(
        onClick = onClick, onFocus = onFocus, scale = 1f, border = false, shape = RoundedCornerShape(8.dp),
        modifier = modifier.fillMaxWidth().onPreviewKeyEvent { e ->
            if (e.type != KeyEventType.KeyDown) false
            else when (e.key) { Key.DirectionLeft -> { onLeft(); true }; Key.DirectionRight -> { onRight(); true }; else -> false }
        },
    ) { f ->
        Row(
            Modifier.fillMaxWidth().background(if (f) RowFocus else if (live) NfRed.copy(alpha = 0.22f) else Color(0x10FFFFFF))
                .then(if (f) Modifier.border(2.dp, Color.White, RoundedCornerShape(8.dp)) else Modifier)
                .padding(horizontal = 12.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(hm(p.start), color = if (live) Yellow else if (past) Dim else Soft, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(56.dp))
            Text(p.title, color = if (live) Yellow else if (past) Color(0xFF8A8A96) else Color.White, fontSize = 14.sp,
                fontWeight = if (live || f) FontWeight.Bold else FontWeight.Normal, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            if (marked) Text("🔔", fontSize = 12.sp, modifier = Modifier.padding(start = 6.dp))
            // EN VIVO al final de la fila, como la referencia
            if (live) Text("▶ " + stringResource(R.string.live_badge), color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Black,
                modifier = Modifier.padding(start = 8.dp).background(NfRed, RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp))
        }
    }
}

@Composable
private fun DayCell(d: Long, now: Long, selected: Boolean, today: Boolean, modifier: Modifier, onFocus: () -> Unit, onLeft: () -> Unit) {
    TvFocusable(
        onClick = onLeft, onFocus = onFocus, scale = 1f, border = false, shape = RoundedCornerShape(8.dp),
        modifier = modifier.fillMaxWidth().onPreviewKeyEvent { e ->
            if (e.type == KeyEventType.KeyDown && e.key == Key.DirectionLeft) { onLeft(); true } else false
        },
    ) { f ->
        // la marca de color (la del panel) en el día que se está recorriendo; hoy, con el borde fino
        Column(
            Modifier.fillMaxWidth().background(if (f) Color.White else if (selected) NfRed else Color(0x10FFFFFF))
                .then(if (today && !selected && !f) Modifier.border(1.dp, NfRed, RoundedCornerShape(8.dp)) else Modifier)
                .padding(horizontal = 10.dp, vertical = 7.dp),
        ) {
            Text(epgDayLabel(d, now), color = if (f) Color.Black else Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1)
            Text(dayDate(d), color = if (f) Color(0xFF444444) else if (selected) Color(0xDDFFFFFF) else Dim, fontSize = 11.sp, maxLines = 1)
        }
    }
}

@Composable
private fun Logo(url: String, modifier: Modifier) {
    Box(modifier.clip(RoundedCornerShape(6.dp)).background(Color(0x22FFFFFF)), contentAlignment = Alignment.Center) {
        AsyncImage(
            model = url.ifBlank { null }, contentDescription = null, contentScale = ContentScale.Fit,
            placeholder = channelFallback(), error = channelFallback(), fallback = channelFallback(),
            modifier = Modifier.fillMaxSize().padding(3.dp),
        )
    }
}

/** avance con el color del panel (el del distribuidor o el del dueño), como el resto de la app */
@Composable
private fun Bar(p: EpgEntry, now: Long, modifier: Modifier) {
    val pct = if (p.end > p.start) ((now - p.start).toFloat() / (p.end - p.start)).coerceIn(0f, 1f) else 0f
    Box(modifier.height(4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x40FFFFFF))) {
        Box(Modifier.fillMaxWidth(pct).fillMaxHeight().background(NfRed))
    }
}

/** id del aviso de un programa en la nube (api/alerts.php, como un partido de Deportes): canal, inicio y fin en segundos */
internal fun progId(c: Item, p: EpgEntry): String = "tv:${c.id}:${p.start / 1000}:${p.end / 1000}"

/**
 * OK en un programa: el de ahora pone el canal; uno que ya terminó solo lo dice (las grabaciones irán aquí más adelante);
 * uno que viene activa o quita su aviso en la nube, como un partido de Deportes.
 */
private fun pickProgram(m: PlayerUiModel, c: Item, p: EpgEntry, idx: Int, play: (Int) -> Unit, scope: CoroutineScope) {
    val now = System.currentTimeMillis()
    val cloud = com.latmpx.player.data.MatchCloud
    when {
        p.start <= now && p.end > now -> play(idx)
        p.end <= now -> m.toast = com.latmpx.player.tr(R.string.prog_ended)
        !cloud.on -> m.toast = com.latmpx.player.tr(R.string.prog_notify_na)
        else -> {
            val id = progId(c, p)
            val wanted = id !in cloud.marked
            if (wanted && p.start <= now + 5 * 60_000L) { m.toast = com.latmpx.player.tr(R.string.prog_notify_soon); return }
            scope.launch {
                val ok = cloud.setProgram(id, "${p.title} · ${c.name}", p.start, wanted)
                m.toast = if (!ok) (cloud.lastError ?: com.latmpx.player.tr(R.string.prog_notify_fail)) else com.latmpx.player.tr(if (wanted) R.string.prog_notify_on else R.string.prog_notify_off)
            }
        }
    }
    m.poke()
}
