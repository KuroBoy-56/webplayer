package com.latmpx.player.ui.screens

import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import com.latmpx.player.ui.components.TvTextFieldBox
import com.latmpx.player.ui.components.rememberTvField
import com.latmpx.player.ui.components.tvKeyboard
import com.latmpx.player.ui.theme.NfGray2
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import com.latmpx.player.ui.components.PasswordEye

/**
 * Campo de texto de la pantalla de perfiles (nombre, contraseña de la línea). En TV con [TvTextFieldBox] (1.5.0): el
 * control pasa por el campo sin abrir el teclado y OK empieza a escribir. Las ramas de celular tienen su propia versión
 * de este archivo (un OutlinedTextField de siempre); ProfilesScreen.kt es el mismo en todas.
 */
@Composable
fun ProfTextField(value: String, onChange: (String) -> Unit, label: String, password: Boolean, modifier: Modifier = Modifier, onDone: () -> Unit = {}) {
    val tf = rememberTvField()
    // contraseña: el ojito la muestra y la vuelve a ocultar (derecha desde el recuadro lo elige, izquierda vuelve)
    var shown by remember { mutableStateOf(false) }
    val eye = remember { FocusRequester() }
    val toEye = if (password) Modifier.onPreviewKeyEvent { e ->
        if (e.key == Key.DirectionRight && e.type == KeyEventType.KeyDown && tf.eye == null) { runCatching { eye.requestFocus() }; true } else false
    } else Modifier
    TvTextFieldBox(tf, modifier.then(toEye)) { fieldModifier ->
        OutlinedTextField(
            value = value, onValueChange = onChange, singleLine = true,
            label = { Text(label) },
            visualTransformation = if (password && !shown) PasswordVisualTransformation() else VisualTransformation.None,
            trailingIcon = if (!password) null else ({
                PasswordEye(shown, { shown = !shown }, focus = eye, onFocus = { on -> tf.eye = if (on) ({ shown = !shown }) else null },
                    modifier = Modifier.onPreviewKeyEvent { e ->
                        if (e.key == Key.DirectionLeft && e.type == KeyEventType.KeyDown) { tf.leave(); true } else false
                    })
            }),
            keyboardOptions = tvKeyboard(KeyboardOptions(keyboardType = if (password) KeyboardType.Password else KeyboardType.Text, imeAction = ImeAction.Done)),
            keyboardActions = KeyboardActions(onDone = { tf.leave(); onDone() }),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Color.White, unfocusedBorderColor = Color(0xFF555555), focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                focusedContainerColor = Color(0xFF2A2A2A), unfocusedContainerColor = Color(0xFF2A2A2A), focusedLabelColor = Color.White, unfocusedLabelColor = NfGray2,
            ),
            interactionSource = tf.interaction,
            modifier = fieldModifier,
        )
    }
}
