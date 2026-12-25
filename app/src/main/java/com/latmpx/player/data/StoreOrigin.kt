package com.latmpx.player.data

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.latmpx.player.BuildConfig
import org.json.JSONObject
import java.security.MessageDigest

/**
 * De dónde salió esta copia: quién la instaló y con qué firma. El panel solo lo anota (página Play Integrity del dueño) y
 * nunca bloquea: Whale TV no publica el paquete de su tienda ni si vuelve a firmar los APK. Con lo que quede anotado de una
 * copia instalada desde la tienda se sabrá qué exigir.
 */
object StoreOrigin {
    private const val DAY = 86_400_000L

    /** SHA-256 en hexadecimal de la firma con la que está instalada la app ("" si el sistema no la da) */
    @Suppress("DEPRECATION")
    private fun certificate(ctx: Context): String = runCatching {
        val pm = ctx.packageManager
        val sigs = if (Build.VERSION.SDK_INT >= 28) pm.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners
        else pm.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNATURES).signatures
        MessageDigest.getInstance("SHA-256").digest(sigs!!.first().toByteArray()).joinToString("") { "%02x".format(it) }
    }.getOrDefault("")

    private fun installer(ctx: Context): String = runCatching {
        val pm = ctx.packageManager
        if (Build.VERSION.SDK_INT >= 30) pm.getInstallSourceInfo(ctx.packageName).installingPackageName
        else @Suppress("DEPRECATION") pm.getInstallerPackageName(ctx.packageName)
    }.getOrNull().orEmpty()

    /** con sesión, una vez al día como mucho; sin respuesta no pasa nada */
    suspend fun report(ctx: Context) {
        if (System.currentTimeMillis() - Store.originAt in 0 until DAY) return
        runCatching {
            val body = JSONObject().put("step", "whale").put("package", ctx.packageName).put("device", Store.deviceIdOrEmpty())
                .put("installer", installer(ctx)).put("cert", certificate(ctx)).put("version", BuildConfig.VERSION_NAME)
            val v = Cloud.call { t -> Net.postJson(PanelUrl.api("integrity.php"), JSONObject(body.toString()).put("token", t)) }?.json()
            if (v?.optBoolean("success") == true) Store.originAt = System.currentTimeMillis()
        }.onFailure { if (it is kotlinx.coroutines.CancellationException) throw it }
    }
}
