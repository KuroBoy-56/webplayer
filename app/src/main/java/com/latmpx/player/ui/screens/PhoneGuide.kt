package com.latmpx.player.ui.screens

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.latmpx.player.R
import com.latmpx.player.data.EpgEntry
import com.latmpx.player.data.Item
import com.latmpx.player.data.LiveGuide
import com.latmpx.player.data.MatchAlerts
import com.latmpx.player.data.Session
import com.latmpx.player.ui.theme.NfRed
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Guía completa de un canal en el celular (un toque en la guía de TV en vivo): todos los programas de hoy a pasado mañana
 * por día, como la guía dentro del canal de la TV. Tocar uno que todavía no empieza (a más de 5 minutos) agenda el aviso:
 * se guarda en la nube (api/alerts.php, la misma cola que los partidos) y avisan este celular, la TV y la computadora de
 * la misma línea y perfil; tocarlo otra vez lo quita. La X de arriba cierra.
 */
@Composable
fun PhoneGuideSheet(s: Session, ch: Item, neighbors: List<Item>, onClose: () -> Unit) {
    val ctx = LocalContext.current
    var tick by remember { mutableIntStateOf(0) }
    val now = remember(tick) { System.currentTimeMillis() }
    val list by produceState<List<EpgEntry>?>(null, ch.id) {
        val t = System.currentTimeMillis()
        value = runCatching { LiveGuide.full(s, ch, neighbors, t - 3 * 3600_000L, t + 3 * 86_400_000L) }.getOrDefault(emptyList())
            .filter { it.end > t }
    }
    val state = rememberLazyListState()
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Column(Modifier.fillMaxSize().background(Color(0xFF141414)).statusBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.program_guide), color = Color(0xFF999999), fontSize = 12.sp)
                    Text(ch.name, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Box(Modifier.size(44.dp).clip(CircleShape).clickable { onClose() }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Filled.Close, stringResource(R.string.close), tint = Color.White)
                }
            }
            Text(stringResource(R.string.prog_hint), color = Color(0xFF888888), fontSize = 12.sp, modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp))
            val l = list
            when {
                l == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = NfRed) }
                l.isEmpty() -> Text(stringResource(R.string.guide_unavailable), color = Color(0xFF888888), fontSize = 14.sp, modifier = Modifier.padding(16.dp))
                else -> {
                    val rows = remember(l) { withDays(l) }
                    LaunchedEffect(rows) { rows.indexOfFirst { it.second != null && it.second!!.end > System.currentTimeMillis() }.takeIf { it > 0 }?.let { state.scrollToItem(it - 1) } }
                    LazyColumn(Modifier.fillMaxSize(), state = state, contentPadding = PaddingValues(bottom = 24.dp)) {
                        items(rows, key = { it.first }) { (key, p) ->
                            if (p == null) DayHeader(key) else GuideRow(p, ch, now, MatchAlerts.isMarked(progId(ch, p))) {
                                when {
                                    p.end <= now -> say(ctx, R.string.prog_ended)
                                    p.start <= now -> onClose()
                                    else -> {
                                        val r = MatchAlerts.toggleProgram(progId(ch, p), "${p.title} · ${ch.name}", p.start)
                                        say(ctx, when (r) { null -> R.string.prog_notify_soon; true -> R.string.prog_notify_on; false -> R.string.prog_notify_off })
                                        tick++
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** el mismo id que la TV, Roku y webOS («tv:canal:inicio:fin», en segundos): todos ven el mismo aviso */
private fun progId(c: Item, p: EpgEntry): String = "tv:${c.id}:${p.start / 1000}:${p.end / 1000}"

private fun say(ctx: android.content.Context, res: Int) = Toast.makeText(ctx, ctx.getString(res), Toast.LENGTH_SHORT).show()

private val hmFmt = SimpleDateFormat("HH:mm", Locale.getDefault())
private fun dayKey(ms: Long): String = SimpleDateFormat("yyyyMMdd", Locale.US).format(ms)

/** «Hoy», «Mañana» o la fecha antes de los programas de cada día */
private fun withDays(l: List<EpgEntry>): List<Pair<String, EpgEntry?>> {
    val out = ArrayList<Pair<String, EpgEntry?>>()
    var last = ""
    for (p in l) {
        val d = dayKey(p.start)
        if (d != last) { out += "d$d" to null; last = d }
        out += "p${p.start}" to p
    }
    return out
}

@Composable
private fun DayHeader(key: String) {
    val d = key.removePrefix("d")
    val cal = Calendar.getInstance()
    val today = dayKey(cal.timeInMillis)
    cal.add(Calendar.DAY_OF_YEAR, 1)
    val label = when (d) {
        today -> stringResource(R.string.today)
        dayKey(cal.timeInMillis) -> stringResource(R.string.tomorrow)
        else -> runCatching { SimpleDateFormat("EEEE d MMM", Locale.getDefault()).format(SimpleDateFormat("yyyyMMdd", Locale.US).parse(d)!!) }.getOrDefault(d)
            .replaceFirstChar { it.titlecase() }
    }
    Text(label, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.fillMaxWidth().background(Color(0xFF1A1A1A)).padding(horizontal = 16.dp, vertical = 8.dp))
}

@Composable
private fun GuideRow(p: EpgEntry, ch: Item, now: Long, marked: Boolean, onClick: () -> Unit) {
    val live = p.start <= now && p.end > now
    Column(Modifier.fillMaxWidth().background(if (live) Color(0x1FE50914) else Color.Transparent).clickable { onClick() }) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("${hmFmt.format(p.start)} - ${hmFmt.format(p.end)}", color = if (live) NfRed else Color(0xFF999999), fontSize = 14.sp, modifier = Modifier.width(110.dp))
            Text(p.title, color = Color.White, fontSize = 14.sp, fontWeight = if (live) FontWeight.Bold else FontWeight.Normal, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            if (live) Text(stringResource(R.string.live_badge), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(start = 8.dp).background(NfRed, androidx.compose.foundation.shape.RoundedCornerShape(4.dp)).padding(horizontal = 6.dp, vertical = 2.dp))
            else if (marked) Icon(Icons.Filled.Notifications, null, tint = NfRed, modifier = Modifier.padding(start = 8.dp).size(20.dp))
        }
        Spacer(Modifier.fillMaxWidth().height(1.dp).background(Color(0xFF262626)))
    }
}
