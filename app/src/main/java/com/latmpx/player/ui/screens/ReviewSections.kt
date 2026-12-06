package com.latmpx.player.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.latmpx.player.BuildConfig
import com.latmpx.player.R
import com.latmpx.player.data.Panel
import com.latmpx.player.player.Play
import com.latmpx.player.ui.components.FocusBox

private val RvGray = Color(0xFF566074)

@Composable
internal fun ReviewSection(tv: Boolean, page: ReviewPage, review: Panel.Review, onSelect: (ReviewPage) -> Unit, onLogout: () -> Unit) {
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(bottom = if (tv) 20.dp else 10.dp), horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally)) {
            listOf(ReviewPage.HOME to R.string.review_home, ReviewPage.MOVIES to R.string.movies, ReviewPage.SERIES to R.string.series, ReviewPage.SETTINGS to R.string.settings).forEach { (p, label) ->
                val on = p == page
                val shape = RoundedCornerShape(50)
                Box(Modifier.shadow(if (on) 0.dp else 4.dp, shape)) {
                    FocusBox(onClick = { onSelect(p) }, shape = shape, focusScale = 1.05f, ring = false) { f ->
                        Text(stringResource(label), color = if (on) Color.White else RvGray, fontSize = if (tv) 18.sp else 14.sp, fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.background(if (on) RvInk else Color.White, shape).then(if (f) Modifier.border(3.dp, RvOrange, shape) else Modifier)
                                .padding(horizontal = if (tv) 26.dp else 16.dp, vertical = if (tv) 10.dp else 6.dp))
                    }
                }
            }
        }
        when (page) {
            ReviewPage.MOVIES -> Videos(review.movies, tv)
            ReviewPage.SERIES -> Videos(review.series, tv)
            ReviewPage.SETTINGS -> Panel(Modifier.weight(1f)) {
                val first = remember { FocusRequester() }
                LaunchedEffect(Unit) { if (tv) runCatching { first.requestFocus() } }
                val shape = RoundedCornerShape(16.dp)
                FocusBox(onClick = onLogout, modifier = Modifier.focusRequester(first), shape = shape, focusScale = 1.05f, ring = false) { f ->
                    Row(Modifier.background(RvInk, shape).then(if (f) Modifier.border(5.dp, RvOrange, shape) else Modifier).padding(horizontal = 40.dp, vertical = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.AutoMirrored.Filled.Logout, null, tint = Color.White)
                        Spacer(Modifier.size(12.dp))
                        Text(stringResource(R.string.logout), color = Color.White, fontSize = if (tv) 22.sp else 18.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
            else -> Panel(Modifier.weight(1f)) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(stringResource(R.string.app_name), color = RvInk, fontSize = if (tv) 32.sp else 24.sp, fontWeight = FontWeight.Bold)
                    Text("${stringResource(R.string.version)} ${BuildConfig.VERSION_NAME}", color = RvGray, fontSize = if (tv) 18.sp else 14.sp, modifier = Modifier.padding(top = 6.dp))
                    Text(stringResource(R.string.review_about_text), color = RvInk, fontSize = if (tv) 20.sp else 15.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 16.dp))
                }
            }
        }
    }
}

@Composable
private fun Panel(modifier: Modifier, content: @Composable () -> Unit) {
    Box(modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        Box(Modifier.shadow(6.dp, RoundedCornerShape(28.dp)).background(Color.White, RoundedCornerShape(28.dp)).padding(horizontal = 56.dp, vertical = 36.dp), contentAlignment = Alignment.Center) { content() }
    }
}

@Composable
private fun ColumnScope.Videos(list: List<Panel.ReviewVideo>, tv: Boolean) {
    val ctx = LocalContext.current
    if (list.isEmpty()) {
        Text(stringResource(R.string.review_no_videos), color = RvGray, fontSize = 18.sp)
        return
    }
    var sel by remember { mutableIntStateOf(0) }
    val cur = list[sel.coerceIn(0, list.lastIndex)]
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (tv) runCatching { first.requestFocus() } }
    Row(Modifier.fillMaxWidth().weight(1f), horizontalArrangement = Arrangement.spacedBy(if (tv) 32.dp else 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.fillMaxHeight().aspectRatio(16f / 9f, matchHeightConstraintsFirst = true)
            .background(Brush.linearGradient(listOf(Color(0xFFFFB36B), Color(0xFFFF6B8B), Color(0xFF7A6BFF))), RoundedCornerShape(28.dp)), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.PlayArrow, null, tint = Color.White, modifier = Modifier.size(if (tv) 96.dp else 56.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.Center) {
            Text(cur.name, color = RvInk, fontSize = if (tv) 34.sp else 22.sp, fontWeight = FontWeight.Bold, maxLines = 3, overflow = TextOverflow.Ellipsis)
            Text(stringResource(R.string.review_demo_video), color = Color(0xFF8A93A6), fontSize = if (tv) 18.sp else 14.sp, modifier = Modifier.padding(vertical = 8.dp))
            val shape = RoundedCornerShape(14.dp)
            FocusBox(onClick = { Play.link(ctx, cur.name, cur.url) }, shape = shape, focusScale = 1.05f, ring = false) { f ->
                Text("▶ " + stringResource(R.string.play), color = Color.White, fontSize = if (tv) 20.sp else 16.sp, fontWeight = FontWeight.Bold,
                    modifier = Modifier.background(RvOrange, shape).then(if (f) Modifier.border(5.dp, RvInk, shape) else Modifier).padding(horizontal = 32.dp, vertical = 14.dp))
            }
        }
    }
    Spacer(Modifier.height(if (tv) 20.dp else 10.dp))
    LazyRow(horizontalArrangement = Arrangement.spacedBy(16.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(6.dp)) {
        itemsIndexed(list) { i, v ->
            val shape = RoundedCornerShape(18.dp)
            Box(Modifier.width(if (tv) 240.dp else 160.dp).shadow(6.dp, shape)) {
                FocusBox(onClick = { Play.link(ctx, v.name, v.url) }, onFocus = { sel = i }, modifier = if (i == 0) Modifier.focusRequester(first) else Modifier, shape = shape, focusScale = 1.04f, ring = false) { f ->
                    Column(Modifier.fillMaxWidth().background(Color.White, shape).then(if (f) Modifier.border(5.dp, RvOrange, shape) else Modifier)) {
                        Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).background(Brush.verticalGradient(listOf(Color(0xFFC7D3FF), Color(0xFFE5EBFF)))))
                        Text(v.name, color = RvInk, fontSize = if (tv) 16.sp else 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(10.dp))
                    }
                }
            }
        }
    }
}
