package com.latmpx.player.ui.screens

import android.annotation.SuppressLint
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Tv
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.latmpx.player.R
import com.latmpx.player.data.Panel
import com.latmpx.player.player.Play
import com.latmpx.player.ui.components.FocusBox
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.delay

@SuppressLint("SimpleDateFormat")
@Composable
internal fun ReviewHome(tv: Boolean, review: Panel.Review, demo: Panel.ReviewVideo?, from: ReviewPage, open: (ReviewPage) -> Unit) {
    val ctx = LocalContext.current
    var clock by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { while (true) { clock = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date()); delay(20_000) } }
    val req = remember { ReviewPage.values().associateWith { FocusRequester() } }
    LaunchedEffect(Unit) { if (tv) runCatching { req.getValue(from).requestFocus() } }
    val gap = if (tv) 20.dp else 10.dp
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(bottom = if (tv) 20.dp else 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("MPX Player · Demo", color = Color.White, fontSize = if (tv) 28.sp else 20.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            Text(clock, color = Color(0xFFC9BFF0), fontSize = if (tv) 22.sp else 16.sp)
        }
        Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(gap)) {
            Block(stringResource(R.string.review_play_demo), demo?.name ?: stringResource(R.string.review_no_videos), Icons.Filled.PlayArrow,
                listOf(Color(0xFFFF7A59), Color(0xFFC2375B)), Color.White, tv, big = true,
                modifier = Modifier.weight(0.9f).fillMaxHeight().focusRequester(req.getValue(ReviewPage.HOME))) {
                demo?.let { Play.link(ctx, it.name, it.url) }
            }
            Column(Modifier.weight(1.1f).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(gap)) {
                Row(Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(gap)) {
                    Block(stringResource(R.string.movies), stringResource(R.string.review_n_videos, review.movies.size), Icons.Filled.Movie,
                        listOf(Color(0xFF4BB3FD), Color(0xFF3A5BD9)), Color.White, tv, modifier = Modifier.weight(1f).fillMaxHeight().focusRequester(req.getValue(ReviewPage.MOVIES))) { open(ReviewPage.MOVIES) }
                    Block(stringResource(R.string.series), stringResource(R.string.review_n_videos, review.series.size), Icons.Filled.Tv,
                        listOf(Color(0xFF35D0A0), Color(0xFF178A6B)), Color.White, tv, modifier = Modifier.weight(1f).fillMaxHeight().focusRequester(req.getValue(ReviewPage.SERIES))) { open(ReviewPage.SERIES) }
                }
                Row(Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(gap)) {
                    Block(stringResource(R.string.settings), stringResource(R.string.review_settings_sub), Icons.Filled.Settings,
                        listOf(Color(0xFFFFC94D), Color(0xFFE08A1E)), Color(0xFF2B1A00), tv, modifier = Modifier.weight(1f).fillMaxHeight().focusRequester(req.getValue(ReviewPage.SETTINGS))) { open(ReviewPage.SETTINGS) }
                    Block(stringResource(R.string.about), stringResource(R.string.review_about_sub), Icons.Filled.Info,
                        listOf(Color(0xFFA06BFF), Color(0xFF6A3FD1)), Color.White, tv, modifier = Modifier.weight(1f).fillMaxHeight().focusRequester(req.getValue(ReviewPage.ABOUT))) { open(ReviewPage.ABOUT) }
                }
            }
        }
    }
}

@Composable
private fun Block(title: String, sub: String, icon: ImageVector, colors: List<Color>, ink: Color, tv: Boolean, modifier: Modifier, big: Boolean = false, onClick: () -> Unit) {
    val shape = RoundedCornerShape(24.dp)
    FocusBox(onClick = onClick, modifier = modifier, shape = shape, focusScale = 1.03f, ring = false) { f ->
        Box(Modifier.fillMaxSize().background(Brush.linearGradient(colors), shape).then(if (f) Modifier.border(6.dp, Color.White, shape) else Modifier).padding(if (tv) 24.dp else 12.dp)) {
            if (big) Icon(icon, null, tint = ink, modifier = Modifier.align(Alignment.Center).size(if (tv) 120.dp else 72.dp))
            else Box(Modifier.align(Alignment.TopStart).size(if (tv) 44.dp else 32.dp).background(Color(0x33FFFFFF), RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                Icon(icon, null, tint = ink, modifier = Modifier.size(if (tv) 26.dp else 20.dp))
            }
            Column(Modifier.align(Alignment.BottomStart)) {
                Text(title, color = ink, fontSize = if (tv) 26.sp else 18.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(sub, color = ink.copy(alpha = 0.85f), fontSize = if (tv) 14.sp else 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}
