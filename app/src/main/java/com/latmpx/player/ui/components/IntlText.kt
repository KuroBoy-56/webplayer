package com.latmpx.player.ui.components

import android.content.Context
import android.graphics.Paint
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import com.latmpx.player.data.Net
import com.latmpx.player.data.PanelUrl
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * Títulos, sinopsis, reparto, dirección y biografías en cualquier escritura (chino, japonés, coreano, árabe, hebreo,
 * hindi, tailandés…): si el equipo no tiene letras para la escritura de un texto (Paint.hasGlyph), se baja una sola vez
 * la fuente Noto del panel (fonts/intl-<id>.ttf, los mismos rangos que fonts/intl.json) y el texto se vuelve a dibujar
 * con ella. Con las letras del sistema no se baja nada. Los idiomas de la app no cambian.
 */
object IntlFonts {
    // id -> rangos [desde, hasta, desde, hasta, …] (fonts/intl.json del panel); el primero que coincide gana
    private val RANGES: Array<Pair<String, IntArray>> = arrayOf(
        "kr" to intArrayOf(0x1100, 0x11FF, 0x3130, 0x318F, 0xA960, 0xA97F, 0xAC00, 0xD7AF, 0xD7B0, 0xD7FF),
        "cjk" to intArrayOf(0x3000, 0x303F, 0x3040, 0x30FF, 0x31F0, 0x31FF, 0x3400, 0x4DBF, 0x4E00, 0x9FFF, 0xF900, 0xFAFF, 0xFF00, 0xFFEF),
        "latin" to intArrayOf(0x0180, 0x024F, 0x0250, 0x02AF, 0x0370, 0x03FF, 0x0400, 0x052F, 0x1C80, 0x1C8F, 0x1E00, 0x1EFF, 0x1F00, 0x1FFF, 0x2DE0, 0x2DFF, 0xA640, 0xA69F),
        "hebrew" to intArrayOf(0x0590, 0x05FF, 0xFB1D, 0xFB4F),
        "arabic" to intArrayOf(0x0600, 0x06FF, 0x0750, 0x077F, 0x08A0, 0x08FF, 0xFB50, 0xFDFF, 0xFE70, 0xFEFF),
        "armenian" to intArrayOf(0x0530, 0x058F, 0xFB13, 0xFB17),
        "devanagari" to intArrayOf(0x0900, 0x097F, 0xA8E0, 0xA8FF),
        "bengali" to intArrayOf(0x0980, 0x09FF),
        "gurmukhi" to intArrayOf(0x0A00, 0x0A7F),
        "gujarati" to intArrayOf(0x0A80, 0x0AFF),
        "oriya" to intArrayOf(0x0B00, 0x0B7F),
        "tamil" to intArrayOf(0x0B80, 0x0BFF),
        "telugu" to intArrayOf(0x0C00, 0x0C7F),
        "kannada" to intArrayOf(0x0C80, 0x0CFF),
        "malayalam" to intArrayOf(0x0D00, 0x0D7F),
        "sinhala" to intArrayOf(0x0D80, 0x0DFF),
        "thai" to intArrayOf(0x0E00, 0x0E7F),
        "lao" to intArrayOf(0x0E80, 0x0EFF),
        "myanmar" to intArrayOf(0x1000, 0x109F, 0xAA60, 0xAA7F),
        "georgian" to intArrayOf(0x10A0, 0x10FF, 0x1C90, 0x1CBF, 0x2D00, 0x2D2F),
        "ethiopic" to intArrayOf(0x1200, 0x139F, 0x2D80, 0x2DDF, 0xAB00, 0xAB2F),
        "khmer" to intArrayOf(0x1780, 0x17FF, 0x19E0, 0x19FF),
        "tibetan" to intArrayOf(0x0F00, 0x0FFF),
        "mongolian" to intArrayOf(0x1800, 0x18AF),
        "syriac" to intArrayOf(0x0700, 0x074F, 0x0860, 0x086F),
        "thaana" to intArrayOf(0x0780, 0x07BF),
        "nko" to intArrayOf(0x07C0, 0x07FF),
        "tifinagh" to intArrayOf(0x2D30, 0x2D7F),
        "vai" to intArrayOf(0xA500, 0xA63F),
        "adlam" to intArrayOf(0x1E900, 0x1E95F),
        "bamum" to intArrayOf(0xA6A0, 0xA6FF),
        "cherokee" to intArrayOf(0x13A0, 0x13FF, 0xAB70, 0xABBF),
        "canadian" to intArrayOf(0x1400, 0x167F, 0x18B0, 0x18FF),
        "yi" to intArrayOf(0xA000, 0xA4CF),
        "olchiki" to intArrayOf(0x1C50, 0x1C7F),
        "javanese" to intArrayOf(0xA980, 0xA9DF),
        "balinese" to intArrayOf(0x1B00, 0x1B7F),
        "sundanese" to intArrayOf(0x1B80, 0x1BBF, 0x1CC0, 0x1CCF),
        "meetei" to intArrayOf(0xABC0, 0xABFF, 0xAAE0, 0xAAFF),
        "taiviet" to intArrayOf(0xAA80, 0xAADF),
        "cham" to intArrayOf(0xAA00, 0xAA5F),
        "taile" to intArrayOf(0x1950, 0x197F),
        "newtailue" to intArrayOf(0x1980, 0x19DF),
        "taitham" to intArrayOf(0x1A20, 0x1AAF),
        "lepcha" to intArrayOf(0x1C00, 0x1C4F),
        "limbu" to intArrayOf(0x1900, 0x194F),
        "buginese" to intArrayOf(0x1A00, 0x1A1F),
        "batak" to intArrayOf(0x1BC0, 0x1BFF),
    )

    private var dir: File? = null
    private val ready = ConcurrentHashMap<String, FontFamily>()
    private val busy = ConcurrentHashMap.newKeySet<String>()
    private val failedAt = ConcurrentHashMap<String, Long>()
    private val io = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val paint by lazy { Paint() }

    /** sube cuando llega una fuente: los textos que la esperaban se vuelven a dibujar */
    val rev = mutableIntStateOf(0)

    fun init(ctx: Context) {
        dir = File(ctx.applicationContext.filesDir, "intl-fonts")
    }

    private fun idOf(cp: Int): String? {
        for ((id, r) in RANGES) {
            var j = 0
            while (j < r.size) {
                if (cp >= r[j] && cp <= r[j + 1]) return id
                j += 2
            }
        }
        return null
    }

    /** la escritura con más letras del texto fuera del latín de siempre; null = ninguna */
    fun scriptOf(text: String): String? {
        var best: String? = null
        var bestN = 0
        val counts = HashMap<String, Int>(4)
        var i = 0
        while (i < text.length) {
            val cp = text.codePointAt(i)
            i += Character.charCount(cp)
            if (cp < 0x0180) continue
            val id = idOf(cp) ?: continue
            val n = (counts[id] ?: 0) + 1
            counts[id] = n
            if (n > bestN) {
                best = id
                bestN = n
            }
        }
        return best
    }

    /** el equipo ya tiene letras de esa escritura (se prueban unas pocas, sin las marcas que se combinan) */
    private fun systemHas(text: String, id: String): Boolean {
        var i = 0
        var tested = 0
        while (i < text.length && tested < 6) {
            val cp = text.codePointAt(i)
            i += Character.charCount(cp)
            if (idOf(cp) != id) continue
            val t = Character.getType(cp)
            if (t == Character.NON_SPACING_MARK.toInt() || t == Character.COMBINING_SPACING_MARK.toInt() || t == Character.ENCLOSING_MARK.toInt()) continue
            tested++
            if (!paint.hasGlyph(String(Character.toChars(cp)))) return false
        }
        return true
    }

    private fun need(text: String): String? {
        val id = scriptOf(text) ?: return null
        return try {
            if (systemHas(text, id)) null else id
        } catch (e: Throwable) {
            null
        }
    }

    /** la fuente para este texto: null = la de siempre (también mientras se baja; al llegar se vuelve a dibujar) */
    @Composable
    fun family(text: String?): FontFamily? {
        if (text.isNullOrEmpty()) return null
        val id = remember(text) { need(text) } ?: return null
        rev.intValue
        return ready[id] ?: run {
            load(id)
            null
        }
    }

    private fun load(id: String) {
        val d = dir ?: return
        if (ready.containsKey(id) || System.currentTimeMillis() - (failedAt[id] ?: 0L) < 300_000L || !busy.add(id)) return
        io.launch {
            val f = File(d, "intl-$id.ttf")
            try {
                if (!f.exists() || f.length() < 1024L) {
                    val base = PanelUrl.apiBase.removeSuffix("api/")
                    check(base.isNotEmpty()) { "sin panel" }
                    d.mkdirs()
                    val tmp = File(d, "intl-$id.part")
                    Net.client.newCall(Request.Builder().url(base + "fonts/intl-$id.ttf").build()).execute().use { r ->
                        val body = r.body
                        check(r.isSuccessful && body != null) { "http ${r.code}" }
                        tmp.outputStream().use { out -> body.byteStream().copyTo(out) }
                    }
                    if (tmp.length() < 1024L || !tmp.renameTo(f)) {
                        tmp.delete()
                        error("archivo")
                    }
                }
                val family = FontFamily(androidx.compose.ui.text.font.Typeface(android.graphics.Typeface.createFromFile(f)))
                ready[id] = family
                withContext(Dispatchers.Main) { rev.intValue++ }
            } catch (e: Throwable) {
                failedAt[id] = System.currentTimeMillis()
                if (f.exists() && f.length() < 1024L) f.delete()
            } finally {
                busy.remove(id)
            }
        }
    }
}

/** Text de material3 con la fuente de la escritura del texto cuando el equipo no la tiene (IntlFonts) */
@Composable
fun Text(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    fontSize: TextUnit = TextUnit.Unspecified,
    fontStyle: FontStyle? = null,
    fontWeight: FontWeight? = null,
    fontFamily: FontFamily? = null,
    letterSpacing: TextUnit = TextUnit.Unspecified,
    textDecoration: TextDecoration? = null,
    textAlign: TextAlign? = null,
    lineHeight: TextUnit = TextUnit.Unspecified,
    overflow: TextOverflow = TextOverflow.Clip,
    softWrap: Boolean = true,
    maxLines: Int = Int.MAX_VALUE,
    minLines: Int = 1,
    onTextLayout: ((TextLayoutResult) -> Unit)? = null,
    style: TextStyle = LocalTextStyle.current,
) = androidx.compose.material3.Text(
    text = text, modifier = modifier, color = color, fontSize = fontSize, fontStyle = fontStyle, fontWeight = fontWeight,
    fontFamily = fontFamily ?: IntlFonts.family(text), letterSpacing = letterSpacing, textDecoration = textDecoration,
    textAlign = textAlign, lineHeight = lineHeight, overflow = overflow, softWrap = softWrap, maxLines = maxLines,
    minLines = minLines, onTextLayout = onTextLayout, style = style,
)

@Composable
fun Text(
    text: AnnotatedString,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    fontSize: TextUnit = TextUnit.Unspecified,
    fontStyle: FontStyle? = null,
    fontWeight: FontWeight? = null,
    fontFamily: FontFamily? = null,
    letterSpacing: TextUnit = TextUnit.Unspecified,
    textDecoration: TextDecoration? = null,
    textAlign: TextAlign? = null,
    lineHeight: TextUnit = TextUnit.Unspecified,
    overflow: TextOverflow = TextOverflow.Clip,
    softWrap: Boolean = true,
    maxLines: Int = Int.MAX_VALUE,
    minLines: Int = 1,
    inlineContent: Map<String, InlineTextContent> = mapOf(),
    onTextLayout: (TextLayoutResult) -> Unit = {},
    style: TextStyle = LocalTextStyle.current,
) = androidx.compose.material3.Text(
    text = text, modifier = modifier, color = color, fontSize = fontSize, fontStyle = fontStyle, fontWeight = fontWeight,
    fontFamily = fontFamily ?: IntlFonts.family(text.text), letterSpacing = letterSpacing, textDecoration = textDecoration,
    textAlign = textAlign, lineHeight = lineHeight, overflow = overflow, softWrap = softWrap, maxLines = maxLines,
    minLines = minLines, inlineContent = inlineContent, onTextLayout = onTextLayout, style = style,
)
