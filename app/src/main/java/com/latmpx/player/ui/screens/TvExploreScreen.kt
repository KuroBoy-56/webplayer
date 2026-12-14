package com.latmpx.player.ui.screens

import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.first
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.material3.Text
import com.latmpx.player.R
import com.latmpx.player.data.Category
import com.latmpx.player.data.Cloud
import com.latmpx.player.data.Item
import com.latmpx.player.data.Genres
import com.latmpx.player.data.Platforms
import com.latmpx.player.data.Store
import com.latmpx.player.data.Tenant
import com.latmpx.player.ui.AppState
import com.latmpx.player.ui.Route
import com.latmpx.player.ui.components.FocusBox
import com.latmpx.player.ui.components.PosterCard
import com.latmpx.player.ui.components.TvTextFieldBox
import com.latmpx.player.ui.components.rememberTvField
import com.latmpx.player.ui.components.tvKeyboard
import com.latmpx.player.ui.theme.NfBg
import com.latmpx.player.ui.theme.NfGray2
import com.latmpx.player.ui.theme.NfRed

/**
 * Explorar en la TV (la lupa de la barra, solo con perfiles): como browse.php del web player en horizontal. «Explorar» y
 * su subtítulo sobre el degradado del color, la cápsula Todo / Películas / Series, «Categorías», el orden (solo los tres
 * del web player: Agregados recientemente / A - Z / Mejor valorados), «Filtrar por título…» (OK abre el teclado), el
 * total, los géneros, las plataformas, el divisor y la cuadrícula de carátulas. Solo las carpetas que el cliente ve
 * (control parental). «Ver todo» de una fila la abre con el filtro de esa fila (init); Atrás vuelve a la fila.
 */
/** espacio arriba de la cuadrícula de Explorar: la fila con el foco queda a esta distancia del borde */
private val EX_TOP = 10.dp

@Composable
fun TvExploreScreen(state: AppState, init: Route.ExploreAt? = null) {
    var type by rememberSaveable { mutableStateOf(init?.type ?: 0) } // 0 todo, 1 películas, 2 series
    // «Categorías»: una carpeta del servidor IPTV ("" = todas), como el selector de Películas / Series del web player
    var cat by rememberSaveable { mutableStateOf(init?.cat ?: "") }
    var catKind by rememberSaveable { mutableStateOf(init?.catKind ?: "") } // "m" películas, "s" series
    var sort by rememberSaveable { mutableStateOf(init?.sort ?: 0) } // 0 recientes, 1 A - Z, 2 mejor valorados
    var sortOpen by remember { mutableStateOf(false) }
    var genre by rememberSaveable { mutableStateOf(init?.genre ?: "") }
    var platform by rememberSaveable { mutableStateOf(init?.platform ?: "") }
    var query by rememberSaveable { mutableStateOf("") }

    val mCats = remember(state.movieCats, state.refresh) { Store.visibleCats(state.movieCats) }
    val sCats = remember(state.seriesCats, state.refresh) { Store.visibleCats(state.seriesCats) }
    val cats: List<Category> = when (type) { 1 -> mCats; 2 -> sCats; else -> mCats + sCats }
    val catName = (if (catKind == "s") sCats else mCats).firstOrNull { it.id == cat }?.name.orEmpty()
    // los títulos visibles del tipo elegido: sus géneros de TMDB (api/genres.php) también cuentan
    val typed = remember(type, state.movies, state.series, mCats, sCats) {
        val m = if (type == 2) emptyList() else mCats.map { it.id }.toHashSet().let { ids -> state.movies.filter { it.categoryId in ids } }
        val s = if (type == 1) emptyList() else sCats.map { it.id }.toHashSet().let { ids -> state.series.filter { it.categoryId in ids } }
        m + s
    }
    val tmdbGenres by androidx.compose.runtime.produceState(emptySet<String>(), typed, Genres.rev) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { Genres.keysOf(typed) }
    }
    val genres = remember(cats, state.movies, state.series, tmdbGenres) {
        val gs = (state.movies.asSequence() + state.series.asSequence()).map { it.genre }.filter { it.isNotEmpty() }.toHashSet()
        Platforms.genres.filter { (_, kw) -> Platforms.genreAvailable(cats, gs, kw, tmdbGenres) }
    }
    val platforms = remember(mCats, sCats) {
        if (!Tenant.platformsEnabled) emptyList() else Platforms.list.filter { p -> Platforms.categoriesFor(mCats + sCats, p.kw).isNotEmpty() }
    }
    val plat = platforms.find { it.key == platform }
    val gen = Platforms.genres.find { it.first == genre }
    val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    // géneros de TMDB de todo el tipo visible en segundo plano: primero la plataforma o carpeta abierta, después el resto
    androidx.compose.runtime.LaunchedEffect(typed, cat, plat?.key) {
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
            val first = when {
                cat.isNotEmpty() -> typed.filter { it.categoryId == cat }
                plat != null -> Platforms.categoriesFor(cats, plat.kw).let { ids -> typed.filter { it.categoryId in ids } }
                else -> emptyList()
            }
            Genres.want(first + typed)
        }
        // un lote por vuelta al ritmo de PanelPace; nada con la app en segundo plano (sigue al volver)
        while (true) {
            lifecycle.currentStateFlow.first { it.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED) }
            kotlinx.coroutines.delay(runCatching { Genres.askPending() }.getOrNull() ?: break)
        }
    }
    // filtrar y ordenar todo el catálogo en segundo plano (la vista de siempre ya viene armada desde Inicio): la lupa abre al momento
    val key = ExploreCache.key(state.movies, state.series, mCats, sCats, type, cat, catKind, gen?.first, if (gen != null) Genres.rev else 0, plat?.key, query, sort)
    val ready by androidx.compose.runtime.produceState(ExploreCache.peek(key), key) {
        value = ExploreCache.peek(key) ?: kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
            ExploreCache.compute(key, state.movies, state.series, mCats, sCats, type, cat, catKind, cats, plat?.kw, gen?.second, query, sort)
        }
    }
    val shown = ready ?: emptyList()
    val progress = remember(state.refresh, Cloud.rev) { Cloud.progressList().associateBy { it.key.split(":").take(2).joinToString(":") } }
    val pad = sidePad()
    val accent = plat?.let { Color(it.color) } ?: NfRed
    val full: (androidx.compose.foundation.lazy.grid.LazyGridItemSpanScope) -> GridItemSpan = { GridItemSpan(it.maxLineSpan) }
    // al abrir la lupa el foco entra a «Filtrar por título…» (sin teclado; OK lo abre), como la web y la computadora; de
    // vuelta de una ficha, TvLayer (focusRestorer) lo devuelve a la carátula que se abrió y Atrás vuelve a la lupa
    val field = rememberTvField()
    androidx.compose.runtime.LaunchedEffect(Unit) {
        kotlinx.coroutines.delay(120)
        runCatching { field.box.requestFocus() }
    }
    // en ese orden en la lista; el número es el de siempre (2 = Mejor valorados del «Ver todo» del Top 10) y Z - A es el 3
    val sortLabels = linkedMapOf(0 to stringResource(R.string.ex_sort_recent), 1 to "A - Z", 3 to "Z - A", 2 to stringResource(R.string.ex_sort_rating))

    // con el foco en los filtros la cuadrícula vuelve arriba del todo: el título nunca queda escondido bajo el menú
    val grid = androidx.compose.foundation.lazy.grid.rememberLazyGridState()
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize().background(NfBg)) {
    // pósters más chicos que en las filas (más columnas, como el web player) y de un alto en que entran tres filas
    // enteras en la pantalla, con el foco agrandado incluido: nunca queda una fila cortada abajo (480p a 4K)
    val rowGap = 14.dp
    // como Roku: 7 pósters por fila (232 × 342 en 1080p); el ancho sale de la pantalla, así llenan la fila justo
    val pw = (maxWidth - pad * 2 - 10.dp * 6) / 7
    val genreFirst = androidx.compose.runtime.remember { FocusRequester() }
    // la fila de géneros es perezosa: si se movió a la derecha, «Todos los géneros» ya no existe y bajar hacia él cerraba la app
    // si el primer chip de géneros está enganchado al árbol (es lo que pide genreFirst para no tirar «FocusRequester is not
    // initialized» al bajar desde la barra); sigue al nodo y no a la composición, que en la fila perezosa no van a la par
    var genreOn by remember { mutableStateOf(false) }
    LazyVerticalGrid(
        columns = GridCells.Fixed(7), contentPadding = PaddingValues(start = pad, end = pad, top = EX_TOP, bottom = 60.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(rowGap),
        modifier = Modifier.fillMaxSize(), state = grid,
    ) {
        item(key = "head", span = full) {
            Column(
                Modifier.bleed(pad).fillMaxWidth().drawBehind {
                    // el resplandor del color arriba a la izquierda (radial-gradient(1200px 300px at 0 0) del web player)
                    scale(4f, 1f, pivot = Offset.Zero) {
                        drawRect(Brush.radialGradient(listOf(accent.copy(alpha = 0.33f), Color.Transparent), center = Offset.Zero, radius = size.height), size = Size(size.width / 4f, size.height))
                    }
                // la lupa (Tab.SEARCH) ya tiene el menú arriba: el título un poco más arriba, sin tocarlo; abierta desde
                // Inicio, Películas o Series (un género, «Ver todo», una plataforma) va sola, sin bajar de más
                }.padding(start = pad, end = pad, top = if (init == null) 2.dp else 16.dp, bottom = 4.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (plat != null) {
                        Image(painterResource(plat.image), null, contentScale = ContentScale.Fit, modifier = Modifier.size(56.dp, 40.dp).clip(RoundedCornerShape(5.dp)))
                        Spacer(Modifier.width(12.dp))
                    }
                    Text(if (cat.isNotEmpty()) catName else plat?.label ?: gen?.first ?: stringResource(R.string.explore), color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1)
                }
                Text(
                    when {
                        cat.isNotEmpty() -> stringResource(if (catKind == "s") R.string.ex_sub_cat_series else R.string.ex_sub_cat_movies, catName)
                        plat != null -> stringResource(R.string.ex_sub_platform, plat.label)
                        gen != null -> stringResource(R.string.ex_sub_genre, gen.first.lowercase())
                        else -> stringResource(R.string.explore_sub)
                    },
                    color = NfGray2, fontSize = 14.sp, maxLines = 1, modifier = Modifier.padding(top = 2.dp),
                )
            }
        }
        item(key = "bar", span = full) {
            Column(Modifier.bleed(pad).fillMaxWidth().onFocusChanged { f ->
                if (f.hasFocus && grid.firstVisibleItemIndex + grid.firstVisibleItemScrollOffset > 0) scope.launch { runCatching { grid.animateScrollToItem(0) } }
            }.drawBehind {
                drawLine(Color(0xFF222222), Offset(0f, size.height - 1f), Offset(size.width, size.height - 1f), 2f)
            }.padding(start = pad, end = pad, top = 8.dp, bottom = 10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Row(Modifier.border(1.dp, Color(0xFF444444), RoundedCornerShape(50)).clip(RoundedCornerShape(50))) {
                        listOf(stringResource(R.string.ex_all), stringResource(R.string.movies), stringResource(R.string.series)).forEachIndexed { i, l ->
                            // el foco como en los géneros y plataformas (sin tapar las letras); abajo va a los géneros
                            FocusBox(onClick = { type = i; genre = ""; cat = "" }, shape = RoundedCornerShape(50), focusScale = 1.05f, ring = false,
                                modifier = Modifier.focusProperties { if (cat.isEmpty() && genreOn) down = genreFirst }) { f ->
                                Text(
                                    l, color = if (type == i) Color.Black else Color.White, fontSize = 13.sp, fontWeight = if (type == i) FontWeight.Bold else FontWeight.Normal,
                                    modifier = Modifier.background(if (type == i) Color.White else if (f) Color(0x33FFFFFF) else Color.Transparent, RoundedCornerShape(50))
                                        .border(if (f) 2.dp else 0.dp, if (f) Color.White else Color.Transparent, RoundedCornerShape(50)).padding(horizontal = 16.dp, vertical = 7.dp),
                                )
                            }
                        }
                    }
                    Spacer(Modifier.width(10.dp))
                    FocusBox(onClick = { sortOpen = true }, shape = RoundedCornerShape(4.dp), focusScale = 1.05f,
                        modifier = Modifier.focusProperties { if (cat.isEmpty() && genreOn) down = genreFirst }) { f ->
                        Text(
                            sortLabels[sort].orEmpty() + "  ▾", color = Color.White, fontSize = 13.sp, maxLines = 1,
                            modifier = Modifier.background(Color.Black).border(1.dp, if (f) Color.White else Color(0xFF555555), RoundedCornerShape(4.dp)).padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                    }
                    Spacer(Modifier.width(10.dp))
                    TitleFilter(field, query) { query = it }
                    Spacer(Modifier.weight(1f))
                    if (shown.isNotEmpty()) Text(stringResource(R.string.ex_count, shown.size), color = NfGray2, fontSize = 12.sp)
                }
                if (cat.isEmpty()) LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(top = 12.dp, bottom = 2.dp)) {
                    item {
                        ExChip(stringResource(R.string.ex_all_genres), genre.isEmpty(), Modifier.focusRequester(genreFirst).then(AttachedFlag { genreOn = it })) { genre = "" }
                    }
                    items(genres, key = { it.first }) { (label, _) -> ExChip(label, genre == label) { genre = label } }
                }
                if (cat.isEmpty() && platforms.isNotEmpty()) LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(top = 6.dp, bottom = 2.dp)) {
                    // con una plataforma elegida, el primero la quita (en la web se vuelve con Atrás)
                    if (plat != null) item { ExChip(stringResource(R.string.ex_all_platforms), false) { platform = "" } }
                    items(platforms, key = { it.key }) { p -> ExChip(p.label, p.key == platform) { platform = if (p.key == platform) "" else p.key } }
                }
            }
        }
        if (ready != null && shown.isEmpty()) item(key = "none", span = full) { Box(Modifier.fillMaxWidth().height(160.dp)) { Empty(stringResource(R.string.ex_none)) } }
        // con el foco en un póster su fila sube arriba de la pantalla: se ven tres filas enteras y los géneros y
        // plataformas de arriba ya no quedan asomando (al subir a los filtros vuelve todo arriba)
        val first = if (ready != null && shown.isEmpty()) 3 else 2
        itemsIndexed(shown, key = { _, it -> it.key }) { i, it ->
            val p = progress[it.key]
            PosterCard(it, pw, onClick = { state.push(Route.Detail(it)) }, progress = if (p != null && p.duration > 0) p.position.toFloat() / p.duration else 0f,
                onFocus = { scope.launch { runCatching { grid.animateScrollToItem(first + i) } } })
        }
    }
    }
    if (sortOpen) {
        ExploreCatsDialog(sortLabels.map { (i, l) -> l to i.toString() }, sort.toString(), onDismiss = { sortOpen = false }, title = stringResource(R.string.ex_sort)) { v ->
            sortOpen = false
            sort = v.toIntOrNull() ?: 0
        }
    }
}

/** «Filtrar por título…»: el recuadro del web player; con el control, OK abre el teclado */
@Composable
private fun TitleFilter(field: com.latmpx.player.ui.components.TvField, value: String, onChange: (String) -> Unit) {
    val focused by field.interaction.collectIsFocusedAsState()
    val kb = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    TvTextFieldBox(field, Modifier.width(230.dp)) { fieldModifier ->
        BasicTextField(
            value = value, onValueChange = onChange, singleLine = true, cursorBrush = SolidColor(Color.White),
            textStyle = TextStyle(color = Color.White, fontSize = 13.sp), interactionSource = field.interaction,
            keyboardOptions = tvKeyboard(KeyboardOptions(imeAction = ImeAction.Search)),
            keyboardActions = KeyboardActions(onSearch = { kb?.hide(); field.leave() }, onDone = { kb?.hide(); field.leave() }),
            modifier = fieldModifier,
            decorationBox = { inner ->
                Box(Modifier.fillMaxWidth().background(Color.Black).border(1.dp, if (focused) Color.White else Color(0xFF555555), RoundedCornerShape(4.dp)).padding(horizontal = 10.dp, vertical = 7.dp)) {
                    if (value.isEmpty()) Text(stringResource(R.string.ex_filter_title), color = Color(0xFF8C8C8C), fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    inner()
                }
            },
        )
    }
}

@Composable
private fun ExChip(text: String, on: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    FocusBox(onClick = onClick, shape = RoundedCornerShape(50), focusScale = 1.08f, modifier = modifier) { f ->
        Text(
            text, color = if (on) Color.Black else Color.White, fontSize = 13.sp, fontWeight = if (on) FontWeight.Bold else FontWeight.Normal, maxLines = 1,
            modifier = Modifier.background(if (on) Color.White else if (f) Color(0x33FFFFFF) else Color(0x99141414))
                .border(1.dp, if (on || f) Color.White else Color(0x59FFFFFF), RoundedCornerShape(50)).padding(horizontal = 14.dp, vertical = 6.dp),
        )
    }
}

/** a todo el ancho de la pantalla dentro de la cuadrícula (el degradado y el divisor llegan a los bordes) */
private fun Modifier.bleed(pad: Dp): Modifier = layout { m, c ->
    val side = pad.roundToPx()
    val p = m.measure(c.copy(minWidth = c.minWidth + side * 2, maxWidth = c.maxWidth + side * 2))
    layout(c.maxWidth, p.height) { p.place(-side, 0) }
}

/** «Categorías» (o «Ordenar») de Explorar: la lista de carpetas del servidor IPTV; OK elige una (la elegida tiene el foco al abrir) */
@Composable
private fun ExploreCatsDialog(rows: List<Pair<String, String>>, current: String, onDismiss: () -> Unit, title: String = stringResource(R.string.categories), onPick: (String) -> Unit) {
    androidx.compose.ui.window.Dialog(onDismissRequest = onDismiss) {
        Column(Modifier.width(560.dp).background(com.latmpx.player.ui.theme.NfBg2, RoundedCornerShape(10.dp)).padding(20.dp)) {
            Text(title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
            val start = rows.indexOfFirst { it.second == current }.coerceAtLeast(0)
            val first = remember { androidx.compose.ui.focus.FocusRequester() }
            val listState = androidx.compose.foundation.lazy.rememberLazyListState(initialFirstVisibleItemIndex = (start - 3).coerceAtLeast(0))
            androidx.compose.foundation.lazy.LazyColumn(
                Modifier.heightIn(max = 400.dp).padding(top = 10.dp), state = listState, verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                items(rows.size, key = { rows[it].second }) { i ->
                    val (label, v) = rows[i]
                    FocusBox(onClick = { onPick(v) }, modifier = Modifier.fillMaxWidth().then(if (i == start) Modifier.focusRequester(first) else Modifier), focusScale = 1.02f) { fo ->
                        Text(label, color = if (fo) Color.Black else Color.White, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            fontWeight = if (v == current) FontWeight.Bold else FontWeight.Normal,
                            modifier = Modifier.fillMaxWidth().background(if (fo) Color.White else if (v == current) Color(0x44FFFFFF) else Color(0x22FFFFFF), RoundedCornerShape(6.dp)).padding(horizontal = 14.dp, vertical = 9.dp))
                    }
                }
            }
            androidx.compose.runtime.LaunchedEffect(Unit) { kotlinx.coroutines.delay(100); runCatching { first.requestFocus() } }
        }
    }
}

/**
 * Explorar al instante: las carpetas visibles ya filtradas y las últimas listas ordenadas (por fecha) quedan guardadas,
 * y Inicio arma la vista de siempre (Todo, sin filtros) en segundo plano a los 3 s. Las claves llevan las listas del
 * catálogo: se comparan por referencia (ArrayList.equals mira primero si es la misma), así que no recorren 20 000 títulos.
 */
object ExploreCache {
    private var baseKey: List<Any?>? = null
    private var base = Triple<List<Item>, List<Item>, List<Item>>(emptyList(), emptyList(), emptyList())
    private val shown = ArrayDeque<Pair<List<Any?>, List<Item>>>()

    fun key(vararg v: Any?): List<Any?> = v.toList()

    @Synchronized fun peek(k: List<Any?>): List<Item>? = shown.firstOrNull { it.first == k }?.second

    @Synchronized private fun put(k: List<Any?>, v: List<Item>) {
        shown.removeAll { it.first == k }
        shown.addFirst(k to v)
        while (shown.size > 6) shown.removeLast()
    }

    @Synchronized private fun base(movies: List<Item>, series: List<Item>, mCats: List<Category>, sCats: List<Category>): Triple<List<Item>, List<Item>, List<Item>> {
        val k = listOf(movies, series, mCats, sCats)
        if (k != baseKey) {
            val m = mCats.map { it.id }.toHashSet().let { ids -> movies.filter { it.categoryId in ids } }
            val s = sCats.map { it.id }.toHashSet().let { ids -> series.filter { it.categoryId in ids } }
            base = Triple(m, s, m + s)
            baseKey = k
        }
        return base
    }

    fun compute(
        k: List<Any?>, movies: List<Item>, series: List<Item>, mCats: List<Category>, sCats: List<Category>,
        type: Int, cat: String, catKind: String, cats: List<Category>, platKw: List<String>?, genKw: List<String>?, query: String,
        sort: Int = 0,
    ): List<Item> {
        val b = base(movies, series, mCats, sCats)
        var l = when {
            cat.isNotEmpty() -> (if (catKind == "s") b.second else b.first).filter { it.categoryId == cat }
            type == 1 -> b.first
            type == 2 -> b.second
            else -> b.third
        }
        // con una carpeta elegida no hay géneros ni plataformas (como el web player)
        if (cat.isEmpty()) {
            // plataforma por carpeta; género por título (carpeta, `genre`, mismo nombre en otra carpeta, anime)
            if (platKw != null) { val ids = Platforms.categoriesFor(cats, platKw); l = l.filter { it.categoryId in ids } }
            if (genKw != null) l = l.filter(Platforms.genreFilter(b.third, Platforms.categoriesFor(cats, genKw), genKw))
        }
        val q = Platforms.fold(query.trim())
        if (q.isNotEmpty()) l = l.filter { Platforms.fold(it.name).contains(q) }
        // los órdenes del web player (browse.php) más Z - A
        val out = when (sort) {
            1 -> java.text.Collator.getInstance(java.util.Locale("es")).let { c -> l.sortedWith { a, b -> c.compare(a.name, b.name) } }
            3 -> java.text.Collator.getInstance(java.util.Locale("es")).let { c -> l.sortedWith { a, b -> c.compare(b.name, a.name) } }
            2 -> l.sortedByDescending { it.rating }
            else -> l.sortedByDescending { it.added }
        }
        return out.also { put(k, it) }
    }

    /** desde Inicio: deja lista la vista por defecto, con las mismas claves que arma la pantalla */
    suspend fun warm(state: AppState) = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
        val m = Store.visibleCats(state.movieCats)
        val s = Store.visibleCats(state.seriesCats)
        val k = key(state.movies, state.series, m, s, 0, "", "", null, 0, null, "", 0)
        if ((state.movies.isNotEmpty() || state.series.isNotEmpty()) && peek(k) == null) compute(k, state.movies, state.series, m, s, 0, "", "", m + s, null, null, "")
    }
}

/** Avisa cuando el modificador entra al árbol de nodos y cuando sale (onAttach / onDetach), igual que el de focusRequester. */
private data class AttachedFlag(val onChange: (Boolean) -> Unit) : androidx.compose.ui.node.ModifierNodeElement<AttachedFlagNode>() {
    override fun create() = AttachedFlagNode(onChange)
    override fun update(node: AttachedFlagNode) { node.onChange = onChange }
}

private class AttachedFlagNode(var onChange: (Boolean) -> Unit) : Modifier.Node() {
    override fun onAttach() = onChange(true)
    override fun onDetach() = onChange(false)
}
