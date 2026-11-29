package com.latmpx.player.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import com.latmpx.player.R

/**
 * El ojito de una contraseña: se elige con el control (OK) o con el dedo, muestra la contraseña y al presionarlo otra
 * vez la vuelve a ocultar. Con el foco se ve en blanco (en la TV se nota dónde está). [onFocus] avisa a la caja de texto
 * que el foco está en el ojito: ahí el OK es del ojito, no abre el teclado (tvTextInput).
 */
@Composable
fun PasswordEye(shown: Boolean, onToggle: () -> Unit, modifier: Modifier = Modifier, focus: FocusRequester? = null, onFocus: (Boolean) -> Unit = {}) {
    var focused by remember { mutableStateOf(false) }
    IconButton(
        onClick = onToggle,
        modifier = modifier
            .then(if (focus != null) Modifier.focusRequester(focus) else Modifier)
            .onFocusChanged { focused = it.isFocused; onFocus(it.isFocused) }
            .background(if (focused) Color.White else Color.Transparent, CircleShape),
    ) {
        Icon(
            if (shown) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
            stringResource(if (shown) R.string.hide_password else R.string.show_password),
            tint = if (focused) Color.Black else Color.White,
        )
    }
}
