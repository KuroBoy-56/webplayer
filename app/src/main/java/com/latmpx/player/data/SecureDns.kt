package com.latmpx.player.data

import com.latmpx.player.tr
import com.latmpx.player.R
import okhttp3.Dns
import okhttp3.Interceptor
import okhttp3.Response
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.dnsoverhttps.DnsOverHttps
import java.io.IOException
import java.net.ConnectException
import java.net.InetAddress
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/**
 * DNS elegido por el usuario (botón "DNS"). Se aplica a todo el tráfico de la app porque el cliente
 * OkHttp único (Net.client) resuelve nombres con SecureDns: panel, Xtream, imágenes y ExoPlayer.
 */
object SecureDns : Dns {
    data class Option(val key: String, val name: String, val noteRes: Int, val url: String, val bootstrap: List<String>) {
        /** nombre y descripción en el idioma de la app ("" = Automático) */
        val label: String get() = name.ifEmpty { tr(R.string.automatic) }
        val note: String get() = tr(noteRes)
    }

    // servidor DoH por IP (anda aunque la red bloquee su nombre; OkHttp no resuelve una IP); NextDNS no tiene IP fija
    val options = listOf(
        Option("auto", "", R.string.dns_auto_desc, "", emptyList()),
        Option("cloudflare", "Cloudflare", R.string.dns_cloudflare_desc, "https://1.1.1.1/dns-query", listOf("1.1.1.1", "1.0.0.1")),
        Option("google", "Google", R.string.dns_google_desc, "https://8.8.8.8/dns-query", listOf("8.8.8.8", "8.8.4.4")),
        Option("quad9", "Quad9", R.string.dns_quad9_desc, "https://9.9.9.9/dns-query", listOf("9.9.9.9", "149.112.112.112")),
        Option("adguard", "AdGuard", R.string.dns_adguard_desc, "https://94.140.14.14/dns-query", listOf("94.140.14.14", "94.140.15.15")),
        Option("nextdns", "NextDNS", R.string.dns_nextdns_desc, "https://dns.nextdns.io/dns-query", listOf("45.90.28.0", "45.90.30.0")),
        Option("opendns", "OpenDNS", R.string.dns_opendns_desc, "https://208.67.222.222/dns-query", listOf("146.112.41.2", "146.112.41.3")),
    )

    // cliente aparte para las consultas DoH (sin SecureDns, para no entrar en bucle)
    private val bootstrapClient: OkHttpClient by lazy {
        OkHttpClient.Builder().connectTimeout(8, TimeUnit.SECONDS).readTimeout(8, TimeUnit.SECONDS).build()
    }

    @Volatile private var resolver: Dns = Dns.SYSTEM
    @Volatile var current: Option = options.first()
        private set

    private fun doh(opt: Option): Dns = if (opt.url.isEmpty()) Dns.SYSTEM else try {
        DnsOverHttps.Builder()
            .client(bootstrapClient)
            .url(opt.url.toHttpUrl())
            .bootstrapDnsHosts(opt.bootstrap.map { InetAddress.getByName(it) })
            .includeIPv6(false)
            .build()
    } catch (e: Exception) {
        Dns.SYSTEM
    }

    /** Cambia el DNS; las conexiones abiertas se cierran para que lo siguiente use el nuevo. */
    fun select(key: String) {
        val opt = options.firstOrNull { it.key == key } ?: options.first()
        resolver = doh(opt)
        current = opt
        runCatching { Net.client.connectionPool.evictAll() }
    }

    fun dohFor(key: String): Dns = doh(options.first { it.key == key })

    override fun lookup(hostname: String): List<InetAddress> {
        val r = resolver
        if (r === Dns.SYSTEM) return Dns.SYSTEM.lookup(hostname)
        return try {
            r.lookup(hostname)
        } catch (e: Exception) {
            // si el DNS seguro no responde, se usa el de la red para no dejar la app sin conexión
            Dns.SYSTEM.lookup(hostname)
        }
    }
}

/**
 * Automático: un pedido a la línea (no al panel, que tiene su puerta) que no contestó se repite una vez con Cloudflare y
 * después con Google por DoH; el que contesta queda elegido en DNS, como en Roku. Una vez por servidor en cada arranque.
 */
object AutoDns : Interceptor {
    private val tried: MutableSet<String> = java.util.Collections.newSetFromMap(ConcurrentHashMap()) // minSdk 23: sin newKeySet

    /** sin respuesta del servidor (código 0): nombre que no resuelve, conexión rechazada o que no llega */
    fun noAnswer(e: IOException): Boolean = e is UnknownHostException || e is ConnectException ||
        e is NoRouteToHostException || (e is SocketTimeoutException && e.message.orEmpty().contains("connect", true))

    override fun intercept(chain: Interceptor.Chain): Response {
        val req = chain.request()
        try {
            return chain.proceed(req)
        } catch (e: IOException) {
            if (SecureDns.current.key != "auto" || !noAnswer(e) || chain.call().isCanceled() ||
                PanelDoor.isPanel(req.url.toString()) || !tried.add(req.url.host)) throw e
            for (key in listOf("cloudflare", "google")) {
                val dns = SecureDns.dohFor(key)
                val res = try {
                    Net.client.newBuilder().dns(dns).build().newCall(req).execute()
                } catch (x: IOException) {
                    continue
                }
                Store.dns = key
                return res
            }
            throw e
        }
    }
}
