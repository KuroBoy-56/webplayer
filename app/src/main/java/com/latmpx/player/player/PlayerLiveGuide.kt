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
import kotlinx.coroutines.delay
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
 * Dentro del canal, izquierda (como las apps de IPTV de TV): tres columnas sobre el video. A la izquierda los canales de
 * la carpeta, cada uno con lo que da ahora (en amarillo; «Sin información» sin guía) y su avance; al centro la
 * programación del canal enfocado (lo de ahora en amarillo, con el día cuando cambia) y a la derecha un recuadro con la
 * descripción. Derecha sobre un canal abre su guía: programas del día, columna de días y la descripción del elegido.
 */
@Composable
internal fun LiveGuidePanel(m: PlayerUiModel, a: PlayerActions) {
    val now by produceState(System.currentTimeMillis()) { while (true) { delay(15_000); value = System.currentTimeMillis() } }
    var focused by remember { mutableIntStateOf(m.index.coerceIn(0, (m.liveItems.size - 1).coerceAtLeast(0))) }
    DisposableEffect(Unit) { onDispose { m.guideFor = -1 } }
    val items = m.liveItems
    val play: (Int) -> Unit = { i ->
        if (i != m.index) a.pickEpisode(i)
        m.liveList = false
        m.guideFor = -1
        m.visible = false
    }
    Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color(0xF2000000), Color(0xE0000000), Color(0xC8000000))))) {
        Text(hm(now), color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.align(Alignment.TopEnd).padding(top = 18.dp, end = 32.dp))
        val g = m.guideFor
        if (g >= 0 && g < items.size) GuideMode(m, items, g, now, play)
        else ListMode(m, items, focused, now, onFocus = { focused = it; m.poke() }, onGuide = { focused = it; m.guideFor = it; m.poke() }, play = play)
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
private fun ListMode(m: PlayerUiModel, items: List<Item>, focused: Int, now: Long, onFocus: (Int) -> Unit, onGuide: (Int) -> Unit, play: (Int) -> Unit) {
    val list = rememberLazyListState()
    val req = remember { FocusRequester() }
    // al abrir la lista y al volver de la guía: el foco en el canal (el que suena o el de la guía), a la vista
    LaunchedEffect(m.focusTick, m.guideFor) {
        if (m.guideFor >= 0) return@LaunchedEffect
        list.scrollToItem((focused - 3).coerceAtLeast(0))
        delay(60)
        runCatching { req.requestFocus() }
    }
    val guide = rememberGuide(items, focused, 300)
    val ch = items.getOrNull(focused)
    Row(Modifier.fillMaxSize().padding(start = 28.dp, end = 28.dp, top = 22.dp, bottom = 18.dp)) {
        // canales de la carpeta
        Column(Modifier.width(392.dp).fillMaxHeight()) {
            Text(m.folder.ifBlank { stringResource(R.string.channels) }.uppercase(), color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold,
                letterSpacing = 1.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 8.dp, bottom = 10.dp))
            LazyColumn(Modifier.weight(1f), state = list, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                itemsIndexed(items, key = { _, c -> c.id }) { i, c ->
                    ChannelCell(
                        m, items, i, c, now, playing = i == m.index,
                        modifier = if (i == focused) Modifier.focusRequester(req) else Modifier,
                        onFocus = { onFocus(i) }, onRight = { onGuide(i) }, onClick = { play(i) },
                    )
                }
            }
            Text(stringResource(R.string.live_hint_list), color = Dim, fontSize = 12.sp, modifier = Modifier.padding(start = 8.dp, top = 8.dp))
        }
        Spacer(Modifier.width(24.dp))
        // programación del canal enfocado
        Column(Modifier.width(420.dp).fillMaxHeight().padding(top = 44.dp)) {
            if (ch != null) ChannelHeader(ch, focused + 1, m.folder)
            Spacer(Modifier.height(14.dp))
            ProgramPreview(guide, now, if (focused == m.index) m.epg else null)
        }
        Spacer(Modifier.width(24.dp))
        // descripción de lo que da ahora
        val g = guide ?: m.epg.takeIf { focused == m.index }
        DescCard(nowOf(g, now) ?: g?.firstOrNull { it.start > now }, now, Modifier.weight(1f).padding(top = 44.dp))
    }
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
            Modifier.fillMaxWidth().background(if (f) RowFocus else if (playing) Color(0x33E50914) else Color(0x14FFFFFF))
                .then(if (f) Modifier.border(2.dp, Color.White, RoundedCornerShape(8.dp)) else Modifier)
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Logo(c.poster, Modifier.size(58.dp, 40.dp))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("${i + 1}  ${c.name}", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(cur?.title ?: stringResource(R.string.epg_no_info), color = if (cur != null) Yellow else Dim, fontSize = 13.sp,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
                if (cur != null) Bar(cur, now, Modifier.padding(top = 5.dp).fillMaxWidth())
            }
            if (playing) Box(Modifier.padding(start = 8.dp).size(8.dp).clip(RoundedCornerShape(4.dp)).background(NfRed))
        }
    }
}

@Composable
private fun ChannelHeader(c: Item, n: Int, folder: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Logo(c.poster, Modifier.size(72.dp, 50.dp))
        Spacer(Modifier.width(14.dp))
        Column {
            Text("$n  ${c.name}", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (folder.isNotBlank()) Text(folder, color = Dim, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** lo que viene en el canal enfocado: desde lo de ahora, con el día cuando cambia */
@Composable
private fun ProgramPreview(guide: List<EpgEntry>?, now: Long, fallback: List<EpgEntry>?) {
    val g = guide ?: fallback
    if (g == null) { Text(stringResource(R.string.loading_guide), color = Dim, fontSize = 14.sp); return }
    val next = g.filter { it.end > now }.take(24)
    if (next.isEmpty()) { Text(stringResource(R.string.epg_no_info), color = Dim, fontSize = 14.sp); return }
    Column(Modifier.fillMaxWidth().clipToBounds()) {
        var lastDay = epgDayStart(now)
        next.forEach { p ->
            val d = epgDayStart(p.start)
            if (d != lastDay) {
                lastDay = d
                Text(epgDayLabel(p.start, now), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(top = 10.dp, bottom = 4.dp))
            }
            val live = p.start <= now && p.end > now
            Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(hm(p.start), color = if (live) Yellow else Soft, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(58.dp))
                Text(p.title, color = if (live) Yellow else Color.White, fontSize = 14.sp, fontWeight = if (live) FontWeight.Bold else FontWeight.Normal,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** recuadro de la descripción: título, horario, avance y lo que queda (si se está dando) y la sinopsis */
@Composable
private fun DescCard(p: EpgEntry?, now: Long, modifier: Modifier) {
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(CardBg).border(1.dp, Color(0x22FFFFFF), RoundedCornerShape(14.dp)).padding(22.dp)) {
        if (p == null) { Text(stringResource(R.string.epg_no_info), color = Dim, fontSize = 15.sp); return@Column }
        val live = p.start <= now && p.end > now
        Text(p.title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 24.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
        Text((if (live) "" else epgDayLabel(p.start, now) + "  ") + "${hm(p.start)} — ${hm(p.end)}", color = Soft, fontSize = 14.sp, modifier = Modifier.padding(top = 6.dp))
        if (live) Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Bar(p, now, Modifier.weight(1f))
            Spacer(Modifier.width(12.dp))
            Text("${((p.end - now) / 60_000).coerceAtLeast(1)} min", color = Soft, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        }
        if (p.desc.isNotBlank()) Text(p.desc, color = Color(0xFFD0D0D8), fontSize = 14.sp, lineHeight = 20.sp, maxLines = 14, overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 14.dp))
    }
}

/** guía del canal [idx]: programas del día elegido, la columna de días y la descripción del programa enfocado */
@Composable
private fun GuideMode(m: PlayerUiModel, items: List<Item>, idx: Int, now: Long, play: (Int) -> Unit) {
    val c = items[idx]
    val guide = rememberGuide(items, idx, 0) ?: m.epg.takeIf { idx == m.index && it.isNotEmpty() }
    val days = remember(guide) { guide.orEmpty().map { epgDayStart(it.start) }.distinct().sorted() }
    val today = epgDayStart(now)
    var day by remember(c.id) { mutableIntStateOf(-1) }
    val selDay = days.getOrNull(day) ?: days.firstOrNull { it == today } ?: days.firstOrNull() ?: today
    val progs = guide.orEmpty().filter { epgDayStart(it.start) == selDay }
    var pick by remember(c.id, selDay) { mutableIntStateOf(progs.indexOfFirst { it.end > now }.coerceAtLeast(0)) }
    val progReq = remember { FocusRequester() }
    val dayReq = remember { FocusRequester() }
    val list = rememberLazyListState()
    LaunchedEffect(c.id, guide != null) {
        if (guide != null && progs.isNotEmpty()) list.scrollToItem((pick - 2).coerceAtLeast(0))
        delay(60)
        runCatching { progReq.requestFocus() }
    }
    // otro día: la lista de ese día desde el programa de ahora (o el primero); el foco sigue en los días
    LaunchedEffect(selDay) { if (progs.isNotEmpty()) list.scrollToItem((pick - 2).coerceAtLeast(0)) }
    Column(Modifier.fillMaxSize().padding(start = 28.dp, end = 28.dp, top = 22.dp, bottom = 18.dp)) {
        ChannelHeader(c, idx + 1, m.folder)
        Spacer(Modifier.height(16.dp))
        Row(Modifier.weight(1f)) {
            Column(Modifier.width(500.dp).fillMaxHeight()) {
                if (progs.isEmpty()) {
                    // cargando o sin guía: igual queda algo con el foco (izquierda vuelve a la lista, OK ve el canal)
                    TvFocusable(
                        onClick = { play(idx) }, scale = 1f, border = false, shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.focusRequester(progReq).fillMaxWidth().onPreviewKeyEvent { e ->
                            if (e.type == KeyEventType.KeyDown && e.key == Key.DirectionLeft) { m.guideFor = -1; m.poke(); true } else false
                        },
                    ) { f ->
                        Text(
                            stringResource(if (guide == null) R.string.loading_guide else R.string.no_guide_for, c.name), color = if (f) Color.White else Dim, fontSize = 15.sp,
                            modifier = Modifier.fillMaxWidth().background(if (f) RowFocus else Color(0x10FFFFFF)).padding(14.dp),
                        )
                    }
                } else {
                    LazyColumn(Modifier.weight(1f), state = list, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        itemsIndexed(progs, key = { _, p -> p.start }) { j, p ->
                            ProgramCell(
                                p, now, modifier = if (j == pick) Modifier.focusRequester(progReq) else Modifier,
                                onFocus = { pick = j; m.poke() },
                                onLeft = { m.guideFor = -1; m.poke() },
                                onRight = { runCatching { dayReq.requestFocus() } },
                                onClick = { play(idx) },
                            )
                        }
                    }
                }
                Spacer(Modifier.weight(0.001f))
                Text(stringResource(R.string.live_hint_guide), color = Dim, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
            }
            Spacer(Modifier.width(20.dp))
            Column(Modifier.width(170.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                days.forEachIndexed { k, d ->
                    DayCell(
                        d, now, selected = d == selDay, today = d == today,
                        modifier = if (d == selDay) Modifier.focusRequester(dayReq) else Modifier,
                        onFocus = { day = k; m.poke() },
                        onLeft = { runCatching { progReq.requestFocus() } },
                    )
                }
            }
            Spacer(Modifier.width(20.dp))
            DescCard(progs.getOrNull(pick) ?: nowOf(guide, now), now, Modifier.weight(1f))
        }
    }
}

@Composable
private fun ProgramCell(p: EpgEntry, now: Long, modifier: Modifier, onFocus: () -> Unit, onLeft: () -> Unit, onRight: () -> Unit, onClick: () -> Unit) {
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
            Modifier.fillMaxWidth().background(if (f) RowFocus else if (live) Color(0x33E50914) else Color(0x10FFFFFF))
                .then(if (f) Modifier.border(2.dp, Color.White, RoundedCornerShape(8.dp)) else Modifier)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(hm(p.start), color = if (live) Yellow else if (past) Dim else Soft, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(62.dp))
            if (live) {
                Text("▶ " + stringResource(R.string.live_badge), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Black,
                    modifier = Modifier.background(NfRed, RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp))
                Spacer(Modifier.width(10.dp))
            }
            Text(p.title, color = if (live) Yellow else if (past) Color(0xFF8A8A96) else Color.White, fontSize = 15.sp,
                fontWeight = if (live || f) FontWeight.Bold else FontWeight.Normal, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
        Column(
            Modifier.fillMaxWidth().background(if (f) Color.White else if (selected) Color(0x33FFFFFF) else Color(0x10FFFFFF))
                .then(if (today && !f) Modifier.border(1.dp, NfRed, RoundedCornerShape(8.dp)) else Modifier)
                .padding(horizontal = 12.dp, vertical = 8.dp),
        ) {
            Text(epgDayLabel(d, now), color = if (f) Color.Black else if (today) Color.White else Soft, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1)
            Text(dayDate(d), color = if (f) Color(0xFF444444) else Dim, fontSize = 12.sp, maxLines = 1)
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

@Composable
private fun Bar(p: EpgEntry, now: Long, modifier: Modifier) {
    val pct = if (p.end > p.start) ((now - p.start).toFloat() / (p.end - p.start)).coerceIn(0f, 1f) else 0f
    Box(modifier.height(4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x40FFFFFF))) {
        Box(Modifier.fillMaxWidth(pct).fillMaxHeight().background(Yellow))
    }
}
