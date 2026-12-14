package com.latmpx.player.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URLEncoder
import java.text.Normalizer
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

data class SportEvent(
    val id: String,
    val sport: String,
    val league: String,
    val leagueBadge: String,
    val title: String,
    val home: String,
    val away: String,
    val homeBadge: String,
    val awayBadge: String,
    val homeScore: String,
    val awayScore: String,
    val start: Long,
    val venue: String,
    val status: String,
    val postponed: Boolean,
    /** canales donde se transmite (panel: "tv"), los de la región primero */
    val tv: List<TvChannel> = emptyList(),
    /** sin "tv": donde suelen ir los partidos de local de su equipo (o de su liga) en los últimos 60 días (panel "tvh") */
    val tvh: List<TvChannel> = emptyList(),
    /** liga del partido en los JSON de Equipos / Selecciones (api/sports_fixtures.php: "l") */
    val leagueId: String = "",
    /** en vivo (api/sports_live.php "pr"): minuto o periodo tal como lo da TheSportsDB ("67", "Q3 5:21", "HT") */
    val progress: String = "",
    /** selecciones en el idioma de la app (api/sports_fixtures.php "hn" / "an"); vacío = el nombre de siempre */
    val homeLabel: String = "",
    val awayLabel: String = "",
    /** imagen del evento (api/sports_live.php "th"): la portada de Inicio la muestra con el foco en el partido */
    val thumb: String = "",
    /** empieza en 5 minutos o menos (api/sports_live.php?soon=1): todavía sin marcador */
    val soon: Boolean = false,
)

/** usual = no es de la agenda: es donde suele transmitirse (panel "tvh") */
data class TvChannel(val name: String, val country: String, val usual: Boolean = false)

data class SportInfo(val label: String, val icon: String, val minutes: Int)

/** Reglas para encontrar el canal de cada partido ("match" de api/sports.php). */
class MatchRules(
    val stop: Set<String>,
    val alias: Map<String, String>,
    val eventCategory: Regex,
    val fullName: Int = 2,
    val token: Int = 1,
    val teamWeight: Int = 10,
    val bothTeamsBonus: Int = 15,
    val leagueBonus: Int = 3,
    val eventCategoryBonus: Int = 6,
    val singleTokenWeight: Int = 8,
)

/**
 * tablesOn / fixturesOn / nationsOn: el panel ofrece Tablas, Equipos y Selecciones (api/sports.php "tables" y
 * "fixtures"); *Rev: versión de esos JSON (si no cambió, lo guardado sirve).
 */
data class SportsData(
    val events: List<SportEvent>, val sports: Map<String, SportInfo>, val rules: MatchRules,
    val tablesOn: Boolean = false, val tablesRev: Long = 0, val fixturesOn: Boolean = false, val nationsOn: Boolean = false, val fixturesRev: Long = 0,
    /** «Solo los canales del servidor IPTV» del panel ("chan": "iptv"): en cada partido solo se nombran los que el cliente tiene */
    val iptvOnly: Boolean = false,
    /** "cups": copas internacionales y de selecciones del panel (Champions, Libertadores, Mundial FIFA…) para «Eventos favoritos» */
    val cups: List<FavLeague> = emptyList(),
)

/** canales de un partido en la lista del cliente: el automático, cada canal que lo transmite (ch = el del cliente),
 *  los de la guía del panel y el de los equipos (como Roku y Vega) */
data class SportMatch(
    val best: Item?, val teams: Item?, val tv: List<Pair<TvChannel, Item?>>, val epg: List<Item> = emptyList(),
    /** best es solo un canal habitual (sin agenda, guía ni equipos): la fila «En vivo ahora» no lo usa */
    val guess: Boolean = false,
) {
    /** con la guía del panel: el que lo transmite (de la agenda) y si no, el de la guía; uno habitual nunca le gana */
    fun withEpg(epg: List<Item>): SportMatch = if (epg.isEmpty()) this
        else copy(epg = epg, best = tv.firstOrNull { it.second != null && !it.first.usual }?.second ?: epg.first(), guess = false)

    /** todos los del cliente, sin repetir: el automático primero */
    fun owned(): List<Item> = (listOf(best) + tv.map { it.second } + epg + listOf(teams)).filterNotNull().distinctBy { it.id }
}

/** Agenda deportiva del panel y búsqueda del canal en vivo (misma puntuación que la web). */
object Sports {
    /** Zona horaria del panel (la del distribuidor o del dueño, "tz" de api/sports.php): la hora de los partidos
     *  y Hoy / Mañana van en esa zona, no en la del equipo. Un panel viejo sin "tz": la del equipo. */
    @Volatile var zone: TimeZone = TimeZone.getDefault()
        private set

    private val DEFAULT_STOP = setOf("fc", "cf", "sc", "ac", "cd", "ca", "club", "de", "del", "la", "el", "los", "las", "the", "and", "vs", "v",
        "city", "united", "real", "sporting", "atletico", "deportivo", "union", "women", "femenil", "w", "u20", "u21", "u23", "sub")
    private const val DEFAULT_EVENT_CAT = "event|ppv|pay per view|deportes? en vivo|live sport|partidos? (de )?hoy"

    private val agenda = Joined<Net.Resp?>()

    suspend fun load(): SportsData? {
        // Inicio, la campanita y Deportes a la vez: un solo pedido
        val r = agenda.run(lineKey()) { Cloud.call { t -> Net.get(PanelUrl.api("sports.php") + "?token=" + URLEncoder.encode(t, "UTF-8")) } } ?: return null
        val j = r.json() ?: return null
        return withContext(Dispatchers.Default) { parse(j) }
    }

    private fun parse(j: JSONObject): SportsData {
        // siempre la zona horaria del equipo: el panel manda solo "s" (segundos UTC); un panel viejo todavía puede mandar
        // "tz" / "tzo" (su zona) y se ignoran, así un cliente de otro país nunca ve la hora corrida
        zone = TimeZone.getDefault()
        val events = j.optJSONArray("events").mapObj { e -> event(e) }.sortedBy { it.start }
        val sports = LinkedHashMap<String, SportInfo>()
        j.optJSONObject("sports")?.let { so ->
            so.keys().forEach { k -> so.optJSONObject(k)?.let { o -> sports[k] = SportInfo(o.s("label").ifEmpty { k }, o.s("icon"), o.i("minutes").takeIf { it > 0 } ?: 120) } }
        }
        val rules = rulesOf(j.optJSONObject("match"))
        val tb = j.optJSONObject("tables")
        val fx = j.optJSONObject("fixtures")
        return SportsData(
            events, sports, rules,
            tablesOn = tb?.optBoolean("on", false) == true, tablesRev = tb?.optLong("t", 0L) ?: 0L,
            fixturesOn = fx?.optBoolean("on", false) == true, nationsOn = fx?.optBoolean("on", false) == true && fx.optBoolean("nat", true),
            fixturesRev = fx?.optLong("t", 0L) ?: 0L, iptvOnly = j.s("chan") == "iptv",
            cups = j.optJSONArray("cups")?.let { a -> (0 until a.length()).mapNotNull { a.optJSONObject(it) }.filter { it.s("id").isNotEmpty() }.map { FavLeague(it.s("id"), it.s("n"), it.s("sp")) } }.orEmpty(),
        )
    }

    /** reglas para encontrar el canal ("match" de api/sports.php y api/sports_live.php) */
    fun rulesOf(m: JSONObject?): MatchRules {
        val stop = m?.optJSONArray("stop")?.let { a -> (0 until a.length()).map { a.optString(it) }.toSet() }?.takeIf { it.isNotEmpty() } ?: DEFAULT_STOP
        val alias = HashMap<String, String>()
        m?.optJSONObject("alias")?.let { ao -> ao.keys().forEach { k -> alias[norm(k)] = norm(ao.optString(k)) } }
        val evCat = runCatching { Regex(m?.s("eventCategory").orEmpty().ifEmpty { DEFAULT_EVENT_CAT }, RegexOption.IGNORE_CASE) }
            .getOrDefault(Regex(DEFAULT_EVENT_CAT, RegexOption.IGNORE_CASE))
        val sc = m?.optJSONObject("scoring")
        fun w(k: String, def: Int) = sc?.optInt(k, def) ?: def
        return MatchRules(
            stop, alias, evCat, w("fullName", 2), w("token", 1), w("teamWeight", 10), w("bothTeamsBonus", 15),
            w("leagueBonus", 3), w("eventCategoryBonus", 6), w("singleTokenWeight", 8),
        )
    }

    /** un partido de la agenda o de Equipos / Selecciones (mismas claves en los dos JSON del panel) */
    fun event(e: JSONObject): SportEvent? {
        val start = e.optLong("s", 0L).takeIf { it > 0 }?.let { it * 1000 } ?: parseTs(e.s("ts"))
        return if (start <= 0) null else SportEvent(
            id = e.s("id"), sport = e.s("sp"), league = e.s("lg"), leagueBadge = e.s("lb"), title = e.s("ev"),
            home = e.s("h"), away = e.s("a"), homeBadge = e.s("hb"), awayBadge = e.s("ab"),
            homeScore = e.s("hs"), awayScore = e.s("as"), start = start, venue = e.s("v"), status = e.s("st"),
            postponed = e.optBoolean("pp", false),
            tv = e.optJSONArray("tv").mapObj { t -> t.s("n").takeIf { it.isNotBlank() }?.let { TvChannel(it, t.s("c")) } },
            tvh = e.optJSONArray("tvh").mapObj { t -> t.s("n").takeIf { it.isNotBlank() }?.let { TvChannel(it, t.s("c"), usual = true) } },
            leagueId = e.s("l").ifEmpty { e.s("li") }, homeLabel = e.s("hn"), awayLabel = e.s("an"),
        )
    }

    /** "2026-10-03T15:00:00Z" / "+00:00" / sin segundos -> epoch ms (compatible con Android 6) */
    fun parseTs(raw: String): Long {
        var t = raw.trim().replace(' ', 'T')
        if (t.isEmpty()) return 0
        t = when {
            t.endsWith("Z", true) -> t.dropLast(1) + "+0000"
            Regex("[+-]\\d\\d:\\d\\d$").containsMatchIn(t) -> t.dropLast(3) + t.takeLast(2)
            Regex("[+-]\\d{4}$").containsMatchIn(t) -> t
            else -> "$t+0000"
        }
        for (pattern in listOf("yyyy-MM-dd'T'HH:mm:ssZ", "yyyy-MM-dd'T'HH:mm:ss.SSSZ", "yyyy-MM-dd'T'HH:mmZ")) {
            val f = SimpleDateFormat(pattern, Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC"); isLenient = false }
            runCatching { f.parse(t)?.time }.getOrNull()?.let { return it }
        }
        return 0
    }

    /* ---------- búsqueda del canal ---------- */

    /** minúsculas, sin acentos, todo lo que no sea [a-z0-9] -> espacio */
    /** Buscador de la agenda: equipos, evento, liga, deporte y canales que lo transmiten; sin acentos y
     *  con todas las palabras ("america espn"). */
    fun matches(e: SportEvent, sportLabel: String, q: String): Boolean {
        val words = norm(q).split(' ').filter { it.isNotEmpty() }
        if (words.isEmpty()) return true
        val hay = norm("${e.home} ${e.away} ${e.title} ${e.league} ${e.sport} $sportLabel ${e.tv.joinToString(" ") { it.name }}")
        return words.all { hay.contains(it) }
    }

    // compiladas una sola vez (antes se compilaban en cada llamada: cientos de miles al buscar los canales de la agenda)
    private val MARKS = Regex("\\p{M}+")
    private val NON_ALNUM = Regex("[^a-z0-9]+")

    fun norm(s: String): String =
        Normalizer.normalize(s.lowercase(Locale.ROOT), Normalizer.Form.NFD).replace(MARKS, "").replace(NON_ALNUM, " ").trim()

    private fun hasWord(chan: String, w: String): Boolean = w.isNotEmpty() && " $chan ".contains(" $w ")

    private fun tokens(s: String, r: MatchRules): List<String> = norm(s).split(' ').filter { it.length >= 3 && it !in r.stop }

    private fun aliases(name: String, r: MatchRules): List<String> {
        val n = norm(name)
        return r.alias[n]?.let { listOf(n, it) } ?: listOf(n)
    }

    /** un equipo ya normalizado (con su alias) y sus palabras distintivas: se arma una vez por partido, no por canal */
    private class Team(val names: List<String>, val toks: List<List<String>>)

    private fun team(name: String, r: MatchRules): Team? {
        if (name.isBlank()) return null
        val names = aliases(name, r)
        return Team(names, names.map { n -> tokens(n, r).filter { it.length >= 4 } })
    }

    /** 0 = no aparece, token = una palabra distintiva, fullName = nombre completo */
    private fun teamScore(chan: String, t: Team?, r: MatchRules): Int {
        if (t == null) return 0
        var best = 0
        for ((i, n) in t.names.withIndex()) {
            if (n.length >= 3 && hasWord(chan, n)) return r.fullName
            if (t.toks[i].any { hasWord(chan, it) }) best = r.token
        }
        return best
    }

    /** Canal ya normalizado con su categoría, para no repetir el trabajo en cada partido. */
    class Chan(val item: Item, val norm: String, val isEvent: Boolean) {
        val key: List<String> by lazy { channelKey(item.name) }
    }

    /**
     * Índice de palabras de los canales, como Vega / Roku: se arma una sola vez por lista de canales y cada partido compara
     * solo los canales que comparten alguna palabra con sus equipos o con su canal de TV (no todos contra todos). Antes
     * cada partido recorría todos los canales y volvía a normalizar los equipos en cada uno: al abrir Deportes (todos los
     * partidos a la vez) el equipo se trababa y salía «la aplicación no responde».
     */
    private class Index(val chans: List<Chan>) {
        val words = HashMap<String, MutableList<Int>>()
        val keys = HashMap<String, MutableList<Int>>()
        val memo = java.util.concurrent.ConcurrentHashMap<String, List<Item>>()

        init {
            fun add(m: HashMap<String, MutableList<Int>>, k: String, i: Int) {
                val l = m.getOrPut(k) { ArrayList(2) }
                if (l.isEmpty() || l[l.size - 1] != i) l.add(i)
            }
            chans.forEachIndexed { i, c ->
                for (w in c.norm.split(' ')) if (w.length >= 3) add(words, w, i)
                for (w in c.key) if (w.length >= 2 && !w.all(Char::isDigit)) add(words, w, i)
                val compact = c.key.joinToString("")
                if (compact.isNotEmpty()) add(keys, compact, i)
            }
        }
    }

    private var lastIx: Pair<List<Chan>, Index>? = null

    /** el índice de esta lista de canales (la misma lista de prepare: se arma una vez) */
    @Synchronized
    private fun ix(chans: List<Chan>): Index {
        lastIx?.let { (l, ix) -> if (l === chans) return ix }
        return Index(chans).also { lastIx = chans to it }
    }

    /* ---------- búsqueda por el canal que transmite ("ESPN 2" -> los canales ESPN 2 del cliente) ---------- */

    // lo que no distingue un canal de otro: calidad y país/región
    private val NOISE = setOf("hd", "fhd", "uhd", "sd", "4k", "8k", "hq", "hevc", "h264", "h265", "1080", "1080p", "720", "720p", "50fps", "60fps", "fps",
        "backup", "bk", "alt", "vip", "op1", "op2", "tv", "channel", "canal",
        "mx", "mex", "mexico", "us", "usa", "eeuu", "ar", "arg", "argentina", "co", "col", "colombia", "cl", "chile", "pe", "peru", "ec", "ecuador",
        "ve", "venezuela", "uy", "uruguay", "py", "paraguay", "bo", "bolivia", "cr", "pa", "panama", "gt", "hn", "sv", "ni", "do", "pr",
        "latam", "latin", "latino", "latina", "lat", "america", "es", "esp", "spain", "espana", "uk", "gb", "int", "intl", "international",
        "br", "bra", "brasil", "brazil", "pt", "portugal", "ca", "can", "canada", "fr", "france", "it", "italy", "de", "germany",
        "nl", "netherlands", "au", "australia", "nz", "zealand", "new", "ie", "ireland", "en", "network", "net",
        "hdr", "fd", "2160", "2160p", "1080i", "fullhd", "east", "west", "eastern", "western", "eng", "english", "raw", "dual")

    // números en palabra («ESPN Two», «Canal Dos»): como cifra, así se pegan igual que «ESPN 2»
    private val NUM_WORDS = mapOf(
        "one" to "1", "two" to "2", "three" to "3", "four" to "4", "five" to "5", "six" to "6", "seven" to "7", "eight" to "8",
        "nine" to "9", "ten" to "10", "eleven" to "11", "twelve" to "12", "uno" to "1", "dos" to "2", "tres" to "3", "cuatro" to "4",
        "cinco" to "5", "seis" to "6", "siete" to "7", "ocho" to "8", "nueve" to "9", "diez" to "10",
    )

    /** palabras que identifican el canal; un número va pegado a la palabra anterior ("espn 2" -> "espn2") */
    fun channelKey(name: String): List<String> {
        val out = ArrayList<String>()
        // «ESPN+», «Star+», «M+»: el + es «plus» (norm lo borraba y «ESPN+» daba el canal «ESPN»)
        for (raw in norm(name.replace("+", " plus ")).split(' ')) {
            // "M+ LaLiga" (Movistar Plus) llega como "m laliga"
            val t = if (raw == "m") "movistar" else NUM_WORDS[raw] ?: raw
            if (t.isEmpty() || t in NOISE) continue
            if (t.all(Char::isDigit) && out.isNotEmpty() && !out.last().all(Char::isDigit)) out[out.size - 1] = out.last() + t else out.add(t)
        }
        return out
    }


    // País de la emisión: desde el 26 nov el panel manda «ESPN 2» + «Honduras». Entre los canales con el mismo nombre (la
    // lista suele tener uno por país: «ESPN 2 MX», «HN: ESPN 2»…) se elige el de ese país, por su nombre o su carpeta;
    // antes ganaba el primero, de otro país, y el partido abría un canal que daba otra cosa (MotoGP)
    private val COUNTRY = mapOf(
        "mexico" to listOf("mx", "mex"), "argentina" to listOf("ar", "arg"), "colombia" to listOf("co", "col"), "chile" to listOf("cl", "chi"),
        "peru" to listOf("pe", "per"), "ecuador" to listOf("ec", "ecu"), "venezuela" to listOf("ve", "ven"), "uruguay" to listOf("uy", "uru"),
        "paraguay" to listOf("py", "par"), "bolivia" to listOf("bo", "bol"), "brasil" to listOf("br", "bra", "brazil"), "brazil" to listOf("br", "bra", "brasil"),
        "honduras" to listOf("hn", "hon"), "guatemala" to listOf("gt", "gua"), "el salvador" to listOf("sv", "slv", "salvador"),
        "nicaragua" to listOf("ni", "nic"), "costa rica" to listOf("cr", "crc"), "panama" to listOf("pa", "pan"),
        "republica dominicana" to listOf("do", "dom", "rd", "dominicana"), "dominican republic" to listOf("do", "dom", "rd", "dominicana"),
        "puerto rico" to listOf("pr"), "cuba" to listOf("cu"), "espana" to listOf("es", "esp", "spain"), "spain" to listOf("es", "esp", "espana"),
        "estados unidos" to listOf("us", "usa", "eeuu"), "usa" to listOf("us", "eeuu"), "united states" to listOf("us", "usa", "eeuu"),
        "canada" to listOf("ca", "can"), "portugal" to listOf("pt", "por"), "francia" to listOf("fr", "fra", "france"), "france" to listOf("fr", "fra", "francia"),
        "italia" to listOf("it", "ita", "italy"), "italy" to listOf("it", "ita", "italia"), "alemania" to listOf("de", "ger", "germany"),
        "germany" to listOf("de", "ger", "alemania"), "reino unido" to listOf("uk", "gb"), "united kingdom" to listOf("uk", "gb"), "uk" to listOf("gb"),
        "latinoamerica" to listOf("latam", "latino", "la"), "latin america" to listOf("latam", "latino", "la"), "latam" to listOf("latino", "la"),
    )

    /** nombres de las carpetas de TV en vivo (id -> nombre), para reconocer el país por la carpeta */
    @Volatile var folders: Map<String, String> = emptyMap()

    fun countryTokens(country: String): List<String> {
        val n = norm(country)
        return if (n.isEmpty()) emptyList() else listOf(n) + (COUNTRY[n] ?: emptyList())
    }

    /** de los canales con ese nombre, el del país de la emisión; sin ninguno de ese país, el primero de siempre */
    fun pickByCountry(list: List<Item>, country: String): Item? {
        val toks = countryTokens(country)
        if (toks.isEmpty() || list.size < 2) return list.firstOrNull()
        fun has(t: String) = " $t ".let { w -> toks.any { w.contains(" $it ") } }
        return list.firstOrNull { has(norm(it.name)) || has(norm(folders[it.categoryId].orEmpty())) } ?: list.firstOrNull()
    }

    /**
     * Canales del cliente que son el canal que transmite: primero los que se llaman igual (sin calidad
     * ni país), después los que contienen todas sus palabras. "ESPN 2" nunca da "ESPN" ni "ESPN 3".
     */
    fun findByChannel(tvName: String, chans: List<Chan>): List<Item> {
        val ix = ix(chans)
        ix.memo[tvName]?.let { return it }
        val found = findByChannelOnce(tvName, ix).ifEmpty {
            // un nombre solo es su primer canal ("ESPN" = "ESPN 1", "DAZN" = "DAZN 1")
            if (channelKey(tvName).joinToString("").lastOrNull()?.isDigit() == false) findByChannelOnce("$tvName 1", ix) else emptyList()
        }.ifEmpty {
            // «Movistar+ LaLiga» en una lista que lo llama «Movistar LaLiga»: sin el plus
            if (tvName.contains('+')) findByChannelOnce(tvName.replace('+', ' '), ix) else emptyList()
        }
        return found.also { ix.memo[tvName] = it }
    }

    private fun findByChannelOnce(tvName: String, ix: Index): List<Item> {
        val q = channelKey(tvName)
        if (q.isEmpty() || q.joinToString("").length < 2) return emptyList()
        val qs = q.toSet()
        // solo los canales que tienen la primera palabra (o el nombre pegado) del canal buscado
        val cand = LinkedHashSet<Int>()
        ix.keys[q.joinToString("")]?.let { cand.addAll(it) }
        ix.words[q[0]]?.let { cand.addAll(it) }
        val scored = ArrayList<Pair<Int, Chan>>()
        for (c in cand.sorted().map { ix.chans[it] }) {
            val k = c.key
            if (k.isEmpty()) continue
            val score = when {
                k == q -> 1000 - k.size
                k.joinToString("") == q.joinToString("") -> 900 - k.size
                k.containsAll(qs) -> 500 - 10 * (k.size - q.size)
                else -> continue
            }
            scored.add(score to c)
        }
        if (scored.isEmpty()) return findLoose(q, ix).ifEmpty { findFuzzy(q, ix) }
        return scored.sortedWith(compareByDescending<Pair<Int, Chan>> { it.first }.thenBy { it.second.item.name.length }).map { it.second.item }
    }

    /** último intento: las palabras del canal pegadas contienen cada palabra buscada sin que la siga un número
     *  ("Fox Sports" da "FOXSPORTS PREMIUM", nunca "FoxSports2") */
    private fun findLoose(q: List<String>, ix: Index): List<Item> {
        val first = q.first()
        if (first.length < 3) return emptyList()
        val want = q.joinToString("").length
        // candidatos: los canales con una palabra que empieza como la primera buscada (como Vega)
        val cand = LinkedHashSet<Int>()
        for (len in first.length downTo 2) ix.words[first.take(len)]?.let { cand.addAll(it) }
        val scored = ArrayList<Pair<Int, Chan>>()
        for (c in cand.sorted().map { ix.chans[it] }) {
            val compact = c.key.joinToString("")
            if (compact.isEmpty()) continue
            val ok = q.all { t -> val p = compact.indexOf(t); p >= 0 && compact.getOrNull(p + t.length)?.isDigit() != true }
            if (ok) scored.add((300 - (compact.length - want) - c.item.name.length) to c)
        }
        return scored.sortedByDescending { it.first }.map { it.second.item }
    }

    /**
     * Último recurso, como los emparejadores de canales de IPTV (Stream-Mapparr): parecido de Levenshtein entre las palabras
     * ordenadas («TyC Sport» = «TyC Sports»). Solo canales que comparten la mitad de las palabras, con los mismos números
     * («ESPN 2» nunca «ESPN 3» ni «ESPN») y más estricto con los nombres cortos (≤ 4 letras 95 %, ≤ 8 90 %, si no 86 %).
     */
    private fun findFuzzy(q: List<String>, ix: Index): List<Item> {
        val qLen = q.joinToString("").length
        if (qLen < 3) return emptyList()
        val qs = q.sorted().joinToString(" ")
        val qDig = keyDigits(q)
        val need = (q.size + 1) / 2
        val thr = if (qLen <= 4) 0.95 else if (qLen <= 8) 0.9 else 0.86
        val hits = LinkedHashMap<Int, Int>()
        for (t in q) (ix.words[t] ?: if (t.length >= 4) ix.words[t.dropLast(1)] else null)?.forEach { hits[it] = (hits[it] ?: 0) + 1 }
        val scored = ArrayList<Pair<Double, Chan>>()
        var tried = 0
        for ((ci, n) in hits) {
            if (n < need && q.size > 1) continue
            val c = ix.chans[ci]
            if (keyDigits(c.key) != qDig) continue
            val r = similarity(qs, c.key.sorted().joinToString(" "))
            if (r >= thr) scored.add(r to c)
            if (++tried >= 200) break
        }
        return scored.sortedWith(compareByDescending<Pair<Double, Chan>> { it.first }.thenBy { it.second.item.name.length }).map { it.second.item }
    }

    /** los números del nombre, en orden («espn2» -> "2", «fox sports 1 hd» -> "1») */
    private fun keyDigits(words: List<String>): String = words.joinToString(" ").replace(Regex("[^0-9]+"), " ").trim()

    /** 1 - distancia de Levenshtein / largo mayor (el ratio normalizado de rapidfuzz) */
    fun similarity(a: String, b: String): Double {
        if (a.isEmpty() || b.isEmpty()) return 0.0
        if (a == b) return 1.0
        val mx = maxOf(a.length, b.length)
        if (kotlin.math.abs(a.length - b.length) > mx * 0.15) return 0.0
        var prev = IntArray(b.length + 1) { it }
        for (i in 1..a.length) {
            val cur = IntArray(b.length + 1)
            cur[0] = i
            for (j in 1..b.length) cur[j] = minOf(prev[j - 1] + if (a[i - 1] == b[j - 1]) 0 else 1, prev[j] + 1, cur[j - 1] + 1)
            prev = cur
        }
        return 1.0 - prev[b.length].toDouble() / mx
    }

    /**
     * Canales de un partido como Roku y Vega: cada canal que lo transmite (el que tiene el cliente) y el de los equipos o
     * el nombre del evento; el automático es el primero de los que lo transmiten y, si no, el de los equipos.
     */
    fun match(ev: SportEvent, chans: List<Chan>, r: MatchRules): SportMatch {
        // sin los canales de la agenda: los habituales de su equipo de local o de su liga, como último recurso
        val usual = ev.tv.isEmpty()
        val tv = (if (usual) ev.tvh else ev.tv).map { t -> t to pickByCountry(findByChannel(t.name, chans), t.country) }
        val teams = find(ev, chans, r)
        val owned = tv.firstOrNull { it.second != null }?.second
        if (usual) return SportMatch(teams ?: owned, teams, tv, guess = teams == null && owned != null)
        return SportMatch(owned ?: teams, teams, tv)
    }

    // canales deportivos para buscar el partido en la guía del panel (api/sports_epg.php): por el nombre del canal o de su
    // carpeta, sin las carpetas de eventos; primero los que tienen guía propia (como Vega)
    private val SPORT_RE = Regex("sport|deport|espn|fox|tnt|tudn|dazn|bein|sky|movistar|futbol|soccer|nba|nfl|mlb|nhl|ufc|liga|win |directv|dsports|claro|vix|paramount|peacock|tyc|gol|telemundo|univision|azteca|canal 5|caracol|rcn|tsn|eurosport|teledeporte|cbs|nbc|usa network|f1|golf|tenis|tennis|box|universo|sportsnet|telefe|tv publica|teletica|tigo|max|apple tv", RegexOption.IGNORE_CASE)

    fun epgChannels(chans: List<Chan>, cats: List<Category>, maxN: Int = 600): List<Item> {
        val sportCat = cats.filter { SPORT_RE.containsMatchIn(Platforms.fold(it.name)) }.map { it.id }.toSet()
        val withEpg = ArrayList<Item>()
        val noEpg = ArrayList<Item>()
        for (c in chans) {
            if (c.isEvent) continue
            if (c.item.categoryId !in sportCat && !SPORT_RE.containsMatchIn(c.norm)) continue
            if (c.item.epgId.isNotBlank()) withEpg += c.item else noEpg += c.item
            if (withEpg.size >= maxN) break
        }
        return (withEpg + noEpg).take(maxN)
    }

    /** El canal del partido: el primero de sus canales de TV que tiene el cliente; si no, por equipos o nombre del evento. */
    fun best(ev: SportEvent, chans: List<Chan>, r: MatchRules): Item? {
        for (t in ev.tv) pickByCountry(findByChannel(t.name, chans), t.country)?.let { return it }
        find(ev, chans, r)?.let { return it }
        for (t in if (ev.tv.isEmpty()) ev.tvh else emptyList()) pickByCountry(findByChannel(t.name, chans), t.country)?.let { return it }
        return null
    }

    /** solo los canales de las carpetas que el cliente ve (las ocultas con el PIN no cuentan), como Roku y Vega */
    fun prepare(channels: List<Item>, cats: List<Category>, r: MatchRules): List<Chan> {
        val eventCats = cats.filter { r.eventCategory.containsMatchIn(Platforms.fold(it.name)) }.map { it.id }.toSet()
        val shown = Store.visibleCats(cats).map { it.id }.toSet()
        val hidden = cats.map { it.id }.filter { it !in shown }.toSet()
        return channels.filter { it.categoryId !in hidden }.map { Chan(it, norm(it.name), it.categoryId in eventCats) }
    }

    private val VS = Regex(" (vs|v|x) ")

    fun find(ev: SportEvent, chans: List<Chan>, r: MatchRules): Item? {
        val ix = ix(chans)
        val h = ev.home.trim()
        val a = ev.away.trim()
        val leagueToks = tokens(ev.league, r)
        val single = if (h.isEmpty() && a.isEmpty()) tokens(ev.title, r) else emptyList()
        val ht = team(h, r)
        val at = team(a, r)
        // canales candidatos: los que tienen alguna palabra de los equipos (o del evento), como Vega
        val want = HashSet<String>()
        for (t in listOfNotNull(ht, at)) t.names.forEach { n ->
            val tk = tokens(n, r)
            if (tk.isNotEmpty()) want.addAll(tk) else n.split(' ').filter { it.length >= 3 }.forEach { want.add(it) }
        }
        want.addAll(single)
        val cand = java.util.TreeSet<Int>()
        for (w in want) ix.words[w]?.let { cand.addAll(it) }
        var best: Chan? = null
        var bestScore = Int.MIN_VALUE
        for (ci in cand) {
            val c = ix.chans[ci]
            val chan = c.norm
            var score: Int
            if (h.isNotEmpty() || a.isNotEmpty()) {
                val hs = teamScore(chan, ht, r)
                val aw = teamScore(chan, at, r)
                if (hs == 0 && aw == 0) continue
                val both = hs > 0 && aw > 0
                // fuera de las carpetas de eventos solo cuenta si aparecen los dos equipos
                if (!c.isEvent && !both) continue
                // "Real Madrid vs Barcelona" no sirve para "Real Madrid vs Getafe"
                if (!both && VS.containsMatchIn(" $chan ")) continue
                score = hs * r.teamWeight + aw * r.teamWeight + (if (both) r.bothTeamsBonus else 0)
            } else {
                val hit = single.count { it.length >= 3 && hasWord(chan, it) }
                if (hit == 0 || (!c.isEvent && hit < 2)) continue
                score = hit * r.singleTokenWeight
            }
            if (leagueToks.any { hasWord(chan, it) }) score += r.leagueBonus
            if (c.isEvent) score += r.eventCategoryBonus
            if (best == null || score > bestScore) { best = c; bestScore = score }
        }
        return best?.item
    }
}
