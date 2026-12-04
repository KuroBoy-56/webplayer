package com.latmpx.player

import android.content.pm.ActivityInfo
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import com.latmpx.player.ui.AppRoot
import com.latmpx.player.ui.components.LocalIsTv
import com.latmpx.player.ui.theme.LatMpxTheme

private const val STORE_BUILD = true

class MainActivity : ComponentActivity() {
    override fun attachBaseContext(newBase: android.content.Context) = super.attachBaseContext(com.latmpx.player.ui.components.tvContext(Lang.wrap(newBase)))

    private fun checkSignature() {
        // Google Play (rama play-store-tv, como las «sin certificado» de Amazon): Play App Signing vuelve a firmar la
        // app con la llave de Google, así que aquí no se comprueba la firma (en las ramas de siempre sí)
        if (STORE_BUILD || com.latmpx.player.BuildConfig.DEBUG) return
        try {
            // GET_SIGNING_CERTIFICATES solo existe desde Android 9; los TV Box y celulares más viejos usan GET_SIGNATURES
            val signatures = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.GET_SIGNATURES).signatures
            }
            if (signatures == null || signatures.isEmpty()) { finishAffinity(); kotlin.system.exitProcess(0) }
            val md = java.security.MessageDigest.getInstance("SHA-256")
            val hashBytes = md.digest(signatures[0].toByteArray())
            val hashBase64 = android.util.Base64.encodeToString(hashBytes, android.util.Base64.NO_WRAP)
            
            val hexStr = "425463424B6A30644A53306D467A67626543776A4C42455A6551492F426941596657774550794D764B41554A5A7A3859447841384A77346C4958493D"
            val bytes = hexStr.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
            val b64Str = String(bytes, Charsets.UTF_8)
            val xorBytes = android.util.Base64.decode(b64Str, android.util.Base64.DEFAULT)
            val key = "KURO".toByteArray(Charsets.UTF_8)
            val decrypted = ByteArray(xorBytes.size)
            for (i in xorBytes.indices) {
                decrypted[i] = (xorBytes[i].toInt() xor key[i % key.size].toInt()).toByte()
            }
            val expectedHash = String(decrypted, Charsets.UTF_8)
            
            if (hashBase64 != expectedHash) {
                finishAffinity()
                kotlin.system.exitProcess(0)
            }
        } catch (e: Exception) {
            finishAffinity()
            kotlin.system.exitProcess(0)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        checkSignature()
        // la app se abre de nuevo (no es un giro de pantalla): el aviso de bienvenida o de vencimiento vuelve a salir,
        // como en Roku. Al salir con Atrás Android deja vivo el proceso y antes no aparecía al volver a entrar
        if (savedInstanceState == null) com.latmpx.player.data.Alerts.reset()
        val tv = Device.isTv(this)
        // teléfono: siempre vertical; tablet: libre; TV: horizontal
        requestedOrientation = when {
            tv -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            Device.isTablet(this) -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            else -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        }
        setContent {
            LatMpxTheme {
                // TV: el mismo lienzo de 1280 × 720 dp en 720p, 1080p y 4K (ui/components/TvCanvas.kt)
                com.latmpx.player.ui.components.TvCanvas(tv) { CompositionLocalProvider(LocalIsTv provides tv) { AppRoot() } }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        // Android 14+: con la app a la vista, una descarga que siguió como tarea común pasa a ser iniciada por el usuario
        com.latmpx.player.data.DownloadJob.promote(this)
    }
}
