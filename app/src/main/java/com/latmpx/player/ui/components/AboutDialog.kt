package com.latmpx.player.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.latmpx.player.BuildConfig
import com.latmpx.player.R
import com.latmpx.player.ui.theme.NfBg2
import com.latmpx.player.ui.theme.NfGray2
import kotlinx.coroutines.delay

private val ABOUT_SECTIONS = listOf(
    R.string.about_h1 to R.string.about_p1,
    R.string.about_h2 to R.string.about_p2,
    R.string.about_h3 to R.string.about_p3,
    R.string.about_h4 to R.string.about_p4,
    R.string.about_h5 to R.string.about_p5,
    R.string.about_h6 to R.string.about_p6,
    R.string.about_h7 to R.string.about_p7,
    R.string.about_h8 to R.string.about_p8,
)

/**
 * Ajustes › Acerca de: los términos y condiciones de MPX Player (solo un reproductor: no da listas ni contenido, cada
 * distribuidor responde por lo que transmite y las denuncias van a ese servidor). Igual en todas las apps (Roku, TV,
 * celular, computadora). Con el control remoto cada párrafo toma el foco y la lista baja sola; Atrás o «Cerrar» la cierran.
 */
@Composable
fun AboutDialog(onDismiss: () -> Unit) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        val first = remember { FocusRequester() }
        Column(
            Modifier.fillMaxWidth(0.9f).fillMaxHeight(0.9f).background(NfBg2, RoundedCornerShape(12.dp)).padding(horizontal = 22.dp, vertical = 18.dp),
        ) {
            Text(stringResource(R.string.about_title), color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
            Text(stringResource(R.string.about_subtitle), color = NfGray2, fontSize = 14.sp, modifier = Modifier.padding(top = 2.dp))
            LazyColumn(Modifier.weight(1f).fillMaxWidth().padding(top = 12.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                item(key = "intro") {
                    FocusBox(onClick = {}, modifier = Modifier.fillMaxWidth().focusRequester(first), focusScale = 1f) { f ->
                        Text(stringResource(R.string.about_intro), color = if (f) Color.White else NfGray2, fontSize = 14.sp, lineHeight = 20.sp,
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp))
                    }
                }
                items(ABOUT_SECTIONS, key = { it.first }) { (h, p) ->
                    FocusBox(onClick = {}, modifier = Modifier.fillMaxWidth(), focusScale = 1f) { f ->
                        Column(Modifier.fillMaxWidth().background(if (f) Color(0x22FFFFFF) else Color.Transparent, RoundedCornerShape(6.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp)) {
                            Text(stringResource(h), color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            Text(stringResource(p), color = if (f) Color.White else NfGray2, fontSize = 14.sp, lineHeight = 20.sp, modifier = Modifier.padding(top = 4.dp))
                        }
                    }
                }
                item(key = "ver") {
                    Text("MPX Player ${BuildConfig.VERSION_NAME}", color = NfGray2, fontSize = 12.sp, modifier = Modifier.padding(start = 10.dp, top = 6.dp))
                }
            }
            AppButton(stringResource(R.string.close), modifier = Modifier.fillMaxWidth(), primary = true, onClick = onDismiss)
        }
        LaunchedEffect(Unit) {
            delay(80)
            runCatching { first.requestFocus() }
        }
    }
}
