package com.latmpx.player.ui

import com.latmpx.player.tr
import com.latmpx.player.R
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.latmpx.player.data.Category
import com.latmpx.player.data.Item
import com.latmpx.player.data.Kind
import com.latmpx.player.data.Platform
import com.latmpx.player.data.Session
import com.latmpx.player.data.Kids
import com.latmpx.player.data.Profiles
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Android 9 o anterior: una vista con video (PlayerView, WebView) no se quita de Compose mientras se dibuja su video */
val OLD_VIDEO_VIEWS = android.os.Build.VERSION.SDK_INT < 29

/** deja pasar dos cuadros: la vista ya soltó su video y se dibujó vacía antes de quitarla */
suspend fun videoSettle() { repeat(2) { androidx.compose.runtime.withFrameNanos { } } }

enum class Tab(private val res: Int) {
    HOME(R.string.tab_home), MOVIES(R.string.movies), SERIES(R.string.series), LIVE(R.string.live_tv), SPORTS(R.string.sports), MYLIST(R.string.my_list), SEARCH(R.string.search), ACCOUNT(R.string.account);
    /** nombre en el idioma de la app */
    val label: String get() = tr(res)
}

/** Pantallas que se apilan sobre las pestañas (atrás vuelve a la anterior). */
sealed class Route {
    data class Detail(val item: Item) : Route()
    data class Browse(val title: String, val kind: Kind, val categoryIds: Set<String>) : Route()
    data class PlatformPage(val platform: Platform) : Route()
    /** actor del elenco: tmdbId 0 = se busca por nombre en TMDB */
    data class ActorPage(val name: String, val tmdbId: Int = 0, val photo: String = "") : Route()
    /** rejilla completa de "Continuar viendo" (true) o de "Mi lista" (false) */
    data class Saved(val continueWatching: Boolean) : Route()
    /**
     * «Ver todo» de una fila, como browse.php del web player: Explorar con el filtro de esa fila. type 0 todo / 1 películas /
     * 2 series; sort 0 Agregados recientemente / 1 A - Z / 2 Mejor valorados; genre = el nombre del género; catKind "m" / "s".
     */
    data class ExploreAt(val type: Int = 0, val sort: Int = 0, val platform: String = "", val genre: String = "", val cat: String = "", val catKind: String = "") : Route()
    /** Cuenta › Mis descargas (celular) */
    data object Downloads : Route()
}

class AppState {
    var session by mutableStateOf<Session?>(null)
    var tab by mutableStateOf(Tab.HOME)
    val stack = mutableStateListOf<Route>()
    /** celular: video a pantalla completa (se ocultan la barra inferior y las del sistema) */
    var immersive by mutableStateOf(false)
    /** TV: el aviso del panel (bienvenida o vencimiento) está abierto: el cartel de la campanita espera a que se cierre */
    var alertOpen by mutableStateOf(false)
    var movieCats by mutableStateOf<List<Category>>(emptyList())
    var seriesCats by mutableStateOf<List<Category>>(emptyList())
    var liveCats by mutableStateOf<List<Category>>(emptyList())
    var movies by mutableStateOf<List<Item>>(emptyList())
    var series by mutableStateOf<List<Item>>(emptyList())
    var live by mutableStateOf<List<Item>>(emptyList())
    var loading by mutableStateOf(false)
    /** el catálogo (películas, series y canales) todavía se está bajando del servidor */
    var catalogLoading by mutableStateOf(false)
    /** cuántos tipos (películas, series, canales) ya terminaron en esta carga: el porcentaje de la carga del perfil */
    var catalogDone by mutableStateOf(0)
    /** cambia cada vez que se vuelve del reproductor, para refrescar "Continuar viendo" */
    var refresh by mutableStateOf(0)
    /** Cuenta › «Actualizar catálogo» (como Roku): cada toque sube el número y AppRoot vuelve a bajar todo del servidor */
    var catalogRev by mutableStateOf(0)
    /** esa actualización está en curso (el botón dice «Actualizando el catálogo…» y no se repite) */
    var catalogReloading by mutableStateOf(false)

    /** false si ya se está actualizando */
    fun reloadCatalog(): Boolean {
        if (catalogReloading || session == null) return false
        catalogReloading = true
        catalogRev++
        return true
    }
    /** TV: sección cuya cartelera ya tomó el foco (así no lo roba al volver a verse al hacer scroll) */
    var billboardFocusedTab: Tab? = null
    /** TV: el menú superior (transparente sobre el destacado) se oculta al bajar por las filas, como Netflix para TV */
    var tvHeaderHidden by mutableStateOf(false)
    /** TV: al aumentar, Inicio / Series / Películas vuelven arriba (atrás desde las filas) */
    var tvScrollTop by mutableStateOf(0)

    /* ---------- perfiles (docs/PERFILES.md del panel) ---------- */
    /** pantalla de perfiles abierta: false = elegir, true = administrar (null = cerrada) */
    var profilesOpen by mutableStateOf<Boolean?>(null)
    /** abierta desde Cuenta (Atrás vuelve a la app) o al entrar (Atrás sale de la app) */
    var profilesFromAccount by mutableStateOf(false)
    /** lo último que mandó el panel (api/profiles.php) */
    var profilesData by mutableStateOf<Profiles.State?>(null)
    /** el perfil ya se eligió (o no hay perfiles): ya se pueden leer Continuar viendo y Mi lista */
    var profileReady by mutableStateOf(false)
    /** el perfil recién elegido: su avatar en el centro con el circulito hasta que Inicio está listo (ProfileEnter.kt) */
    var entering by mutableStateOf<com.latmpx.player.data.Profiles.Profile?>(null)
    /** todo listo: el avatar de la carga va a su lugar en Inicio (ProfileEnterOverlay) antes de quitarse */
    var enterLeaving by mutableStateOf(false)

    /** Android 9 o anterior: TV en vivo suelta su miniatura antes de que se quite el menú principal (ver leaveLive) */
    var liveHold by mutableStateOf(false)
        private set

    /**
     * Cambio que quita el menú principal (perfiles, cerrar sesión, distribuidor). Android 9 o anterior con TV en vivo en
     * pantalla: quitar de Compose la miniatura con el video sonando cierra la app al dibujar (NullPointerException mViewFlags
     * en ViewGroup.dispatchGetDisplayList); primero se suelta su reproductor y pasan dos cuadros con la vista vacía.
     * En las demás secciones TV en vivo ya está oculta y suelta (TvShell); Android 10 o más nuevo: enseguida, como siempre.
     */
    fun leaveLive(scope: kotlinx.coroutines.CoroutineScope, change: () -> Unit) {
        if (!OLD_VIDEO_VIEWS || tab != Tab.LIVE || liveHold) { change(); return }
        liveHold = true
        scope.launch {
            try { videoSettle() } finally { change(); liveHold = false }
        }
    }

    /** Cuenta › «Agregar / cambiar de lista de reproducción» (ListsScreen.kt) */
    var listsOpen by mutableStateOf(false)
    /** nombre de la lista que se está cargando: tapa todo con el porcentaje hasta que está su catálogo (null = ninguna) */
    var listLoading by mutableStateOf<String?>(null)

    fun openProfiles(manage: Boolean) {
        profilesFromAccount = true
        profilesOpen = manage
    }

    /* ---------- catálogo completo y lo que se ve (perfil infantil: Kids.kt) ---------- */
    private var allMovieCats: List<Category> = emptyList()
    private var allSeriesCats: List<Category> = emptyList()
    private var allLiveCats: List<Category> = emptyList()
    private var allMovies: List<Item> = emptyList()
    private var allSeries: List<Item> = emptyList()
    private var allLive: List<Item> = emptyList()
    /** claves de lo que se ve (con un perfil infantil, una ficha de otra cosa no se abre) */
    @Volatile private var shownKeys: Set<String> = emptySet()

    /** llegó el catálogo de un tipo (del equipo o del servidor): se guarda completo y se arma lo que se ve */
    suspend fun putCatalog(kind: Kind, cats: List<Category>, items: List<Item>) {
        when (kind) {
            Kind.MOVIE -> { if (cats.isNotEmpty()) allMovieCats = cats; allMovies = items }
            Kind.SERIES -> { if (cats.isNotEmpty()) allSeriesCats = cats; allSeries = items }
            Kind.LIVE -> { if (cats.isNotEmpty()) allLiveCats = cats; allLive = items }
        }
        showKind(kind)
    }

    /** se carga otra lista: nada de la anterior queda a la vista ni en memoria */
    suspend fun clearCatalog() {
        allMovieCats = emptyList(); allSeriesCats = emptyList(); allLiveCats = emptyList()
        allMovies = emptyList(); allSeries = emptyList(); allLive = emptyList()
        movieCats = emptyList(); seriesCats = emptyList(); liveCats = emptyList()
        applyKids()
    }

    /** el perfil cambió o llegaron veredictos de TMDB: se vuelve a armar todo lo que se ve */
    suspend fun applyKids() {
        showKind(Kind.MOVIE); showKind(Kind.SERIES); showKind(Kind.LIVE)
    }

    /** cada armado de un tipo lleva un número: uno viejo que termina después de uno nuevo no pisa lo nuevo */
    private val showGen = IntArray(3)

    private suspend fun showKind(kind: Kind) {
        val gen = ++showGen[kind.ordinal]
        val cats = when (kind) { Kind.MOVIE -> allMovieCats; Kind.SERIES -> allSeriesCats; Kind.LIVE -> allLiveCats }
        val items = when (kind) { Kind.MOVIE -> allMovies; Kind.SERIES -> allSeries; Kind.LIVE -> allLive }
        val kids = Profiles.kids
        val shown = when {
            !kids -> cats to items
            // perfil infantil sin catálogo todavía: nada (nunca las categorías sin filtrar)
            items.isEmpty() -> emptyList<Category>() to items
            else -> withContext(Dispatchers.Default) { Kids.filter(kind, cats, items) }
        }
        if (gen != showGen[kind.ordinal]) return
        when (kind) {
            Kind.MOVIE -> { if (shown.first.isNotEmpty() || kids) movieCats = shown.first; movies = shown.second }
            Kind.SERIES -> { if (shown.first.isNotEmpty() || kids) seriesCats = shown.first; series = shown.second }
            Kind.LIVE -> {
                if (shown.first.isNotEmpty() || kids) liveCats = shown.first
                live = shown.second
                com.latmpx.player.player.Play.liveFolders = shown.first.associate { it.id to it.name }
                com.latmpx.player.data.Sports.folders = com.latmpx.player.player.Play.liveFolders
            }
        }
        shownKeys = if (kids) (movies + series + live).mapTo(HashSet()) { it.key } else emptySet()
    }

    /** perfil infantil: ¿se puede abrir? (sin perfil infantil, todo) */
    fun allowed(item: Item): Boolean = !Profiles.kids || item.key in shownKeys

    /** perfil infantil sin canales de niños en la lista: TV en vivo no aparece */
    val hideLive: Boolean get() = Profiles.kids && live.isEmpty() && !catalogLoading

    fun push(r: Route) {
        // lo que no pasa el filtro infantil no se abre aunque llegue por otro camino (Continuar viendo de otro equipo…)
        if (r is Route.Detail && !allowed(r.item)) return
        stack.add(r)
    }
    fun pop(): Boolean { if (stack.isEmpty()) return false; stack.removeAt(stack.lastIndex); return true }
}
