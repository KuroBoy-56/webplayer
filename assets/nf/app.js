/* WebPlayer – interfaz estilo Netflix (sin dependencias) */
(function () {
    'use strict';
    var NF = window.NF = window.NF || {};
    var NOIMG = 'assets/nf/noposter.svg';
    var d = document;
    // textos en el idioma de la app (diccionario que deja la página: includes/i18n.php)
    var tr = NF.t = window.NF_T || function (s) { return s; };

    function $(s, c) { return (c || d).querySelector(s); }
    function $$(s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    NF.esc = esc;

    /* carátula que no carga: la siguiente dirección (caché del panel → img.php del panel → original); al final,
       el póster de TMDB por el hosting y, si tampoco, la imagen vacía con el título encima */
    NF.imgErr = function (img) {
        var fb = [];
        try { fb = JSON.parse(img.getAttribute('data-fb') || '[]'); } catch (e) {}
        if (fb.length) {
            var nx = fb.shift();
            if (fb.length) img.setAttribute('data-fb', JSON.stringify(fb)); else img.removeAttribute('data-fb');
            img.src = nx;
            return;
        }
        var card = img.closest && img.closest('.nf-card');
        if (card && card.getAttribute('data-pk') && !card.getAttribute('data-tq')) {
            card.setAttribute('data-tq', '1');
            NF.posterOne(card, img);
            return;
        }
        img.onerror = null;
        img.src = NOIMG;
        img.classList.add('ok');
        if (card) card.classList.add('noimg');
    };

    /* la primera dirección que carga de la lista (fondos de la cartelera y de la ficha); cb(null) si ninguna */
    NF.firstImage = function (urls, cb) {
        var list = (urls || []).filter(Boolean), i = 0;
        (function next() {
            if (i >= list.length) { cb(null); return; }
            var u = list[i++], im = new Image();
            im.onload = function () { cb(u); };
            im.onerror = next;
            im.src = u;
        })();
    };

    /* ---------------- Caché del navegador (filas, destacado, primera página de Explorar) ---------------- */
    // Lo ya cargado queda en este navegador (localStorage), atado a la sesión, el perfil y el idioma (NF.ck, header.php):
    // al recargar o al volver se dibuja al instante y, si tiene más de 5 minutos, se pide otra vez por detrás para la
    // próxima. Al iniciar sesión otra vez (otra NF.ck) lo anterior se borra; el login también lo borra.
    var CK = 'nfr|' + (NF.ck || '') + '|', FRESH = 300000;
    function cacheGet(k, maxAge) {
        if (!NF.ck) return null;
        try {
            var v = JSON.parse(localStorage.getItem(CK + k) || 'null');
            if (v && v.t && Date.now() - v.t < maxAge) return v;
        } catch (e) {}
        return null;
    }
    function cachePrune(all) {
        try {
            var del = [];
            for (var i = 0; i < localStorage.length; i++) {
                var k = localStorage.key(i);
                if (k && k.indexOf('nfr|') === 0 && (all || k.indexOf(CK) !== 0)) del.push(k);
            }
            del.forEach(function (k) { localStorage.removeItem(k); });
        } catch (e) {}
    }
    function cacheSet(k, d) {
        if (!NF.ck) return;
        var s = JSON.stringify({ t: Date.now(), d: d });
        try { localStorage.setItem(CK + k, s); } catch (e) {
            cachePrune(true); // lleno: se empieza de cero
            try { localStorage.setItem(CK + k, s); } catch (e2) {}
        }
    }
    NF.cachePrune = cachePrune;
    // JSON de la web; con maxAge (ms) se usa lo guardado si es más nuevo que eso
    NF.getJSON = function (url, maxAge) {
        var hit = maxAge ? cacheGet(url, maxAge) : null;
        function net() {
            return fetch(url, { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' } })
                .then(function (r) {
                    // la sesión venció: al inicio de sesión de su distribuidor (login?d=), no al del dueño
                    if (r.status === 401) { location.href = NF.login || 'login'; throw new Error('auth'); }
                    return r.json();
                })
                .then(function (j) {
                    // una fila vacía también (el servidor no tiene esos títulos: no se vuelve a preguntar en 30 min)
                    if (maxAge && j && !j.error && !j.xtneed && !j.gwait && j.items && (j.items.length || url.indexOf('action=row') >= 0)) cacheSet(url, j);
                    return j;
                });
        }
        if (hit) {
            if (Date.now() - hit.t > FRESH) setTimeout(function () { net().catch(function () {}); }, 2000);
            return Promise.resolve(hit.d);
        }
        return net();
    };

    NF.api = function (params, maxAge) {
        var q = Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
        return NF.getJSON('api.php?' + q, maxAge || 0);
    };

    NF.card = function (c, progress) {
        var pk = c.t && c.id ? ' data-pk="' + esc(c.t + '|' + c.id) + '" data-tm="' + esc(c.tm || '') + '" data-y="' + esc(c.y || '') + '"' : '';
        var fb = c.f && c.f.length ? ' data-fb="' + esc(JSON.stringify(c.f)) + '"' : '';
        var h = '<a class="nf-card' + (progress != null ? ' has-pb' : '') + '" href="' + esc(c.u) + '" title="' + esc(c.n) + '"' + pk + '>' +
            '<img src="' + esc(c.i || NOIMG) + '"' + fb + ' alt="" loading="lazy" decoding="async" onload="this.classList.add(\'ok\')" onerror="NF.imgErr(this)">';
        if (c.r && parseFloat(c.r) > 0) h += '<span class="rt">★ ' + esc(c.r) + '</span>';
        h += '<span class="nm">' + esc(c.n) + '</span>';
        if (progress != null) h += '<span class="pb"><i style="width:' + Math.max(2, Math.min(100, progress)) + '%"></i></span>';
        return h + '</a>';
    };

    /* póster de TMDB por el hosting para una tarjeta cuyas direcciones fallaron todas */
    NF.posterOne = function (a, img) {
        var k = a.getAttribute('data-pk'), done = false;
        var empty = function () {
            if (done) return;
            done = true;
            img.onerror = null;
            img.src = NOIMG;
            img.classList.add('ok');
            a.classList.add('noimg');
        };
        // ya buscada en este navegador: la de TMDB al instante, o sin carátula si no tenía (2 días)
        var today = Math.floor(Date.now() / 86400000), v = k ? posterMemo()[k] : '';
        if (v && v.charAt(0) !== '-') { img.onerror = empty; img.src = v; return; }
        if (v && today - (+v.slice(1) || 0) < 2) { empty(); return; }
        fetch('api.php?action=posters', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
            body: JSON.stringify({ items: [{ k: k, t: k.split('|')[0], tm: a.getAttribute('data-tm') || '', y: a.getAttribute('data-y') || '', n: a.getAttribute('title') || '' }] }) })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (res) {
                if (!res) { empty(); return; }
                var u = (res.p || {})[k], m = {};
                m[k] = u || ('-' + today);
                posterMemo(m);
                if (!u) { empty(); return; }
                img.onerror = empty;
                img.src = u;
            })
            .catch(empty);
    };

    /* ---------------- Carátulas TMDB en alta calidad ----------------
       En todas las tarjetas: sale al momento la del servidor IPTV (o la copia del panel) y, apenas llega, el póster de
       TMDB en alta calidad la reemplaza (los del servidor suelen ser chicos o de mala calidad). Sin póster en TMDB queda
       la del servidor. */
    /* carátulas de TMDB ya encontradas (públicas, sin datos de la cuenta): hasta 3000 en este navegador */
    // por servidor (NF.sk): el mismo número es otro título en otro servidor (dueño y distribuidor en el mismo navegador)
    var MEMO = 'nfp' + (NF.sk ? '|' + NF.sk : '');
    if (NF.sk) try { localStorage.removeItem('nfp'); } catch (e) {} // la de antes, sin servidor
    function posterMemo(add) {
        var m = {};
        try { m = JSON.parse(localStorage.getItem(MEMO) || '{}') || {}; } catch (e) {}
        if (!add) return m;
        var ks = Object.keys(add);
        if (!ks.length) return m;
        ks.forEach(function (k) { delete m[k]; m[k] = add[k]; });
        var all = Object.keys(m);
        if (all.length > 3000) all.slice(0, all.length - 3000).forEach(function (k) { delete m[k]; });
        try { localStorage.setItem(MEMO, JSON.stringify(m)); } catch (e) { try { localStorage.removeItem(MEMO); localStorage.removeItem('nfp'); } catch (e2) {} }
        return m;
    }

    NF.posters = function (root) {
        var cards = $$('.nf-card[data-pk]:not([data-pd])', root || d);
        if (!cards.length) return;
        var map = {}, known = posterMemo();
        cards.forEach(function (a) { a.setAttribute('data-pd', '1'); (map[a.getAttribute('data-pk')] = map[a.getAttribute('data-pk')] || []).push(a); });
        // las que ya se buscaron en este navegador salen al instante (no se le vuelve a preguntar al hosting)
        var today = Math.floor(Date.now() / 86400000);
        Object.keys(map).forEach(function (k) {
            var v = known[k];
            if (!v) return;
            // '-<día>': TMDB no la tenía; se vuelve a preguntar pasados 2 días
            if (v.charAt(0) === '-') { if (today - (+v.slice(1) || 0) < 2) delete map[k]; return; }
            v = v.replace('/t/p/w342/', '/t/p/w500/'); // los guardados antes, en menor calidad
            map[k].forEach(function (a) { var img = a.querySelector('img'); if (img) { img.removeAttribute('data-fb'); img.src = v; img.classList.add('ok'); } });
            delete map[k];
        });
        var keys = Object.keys(map);
        for (var i = 0; i < keys.length; i += 40) (function (chunk) {
            var items = chunk.map(function (k) {
                var a = map[k][0];
                return { k: k, t: k.split('|')[0], tm: a.getAttribute('data-tm') || '', y: a.getAttribute('data-y') || '', n: a.getAttribute('title') || '' };
            });
            fetch('api.php?action=posters', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify({ items: items }) })
                .then(function (r) { return r.ok ? r.json() : { p: {} }; })
                .then(function (res) {
                    var p = res.p || {}, memo = {};
                    chunk.forEach(function (k) { memo[k] = p[k] || ('-' + today); });
                    posterMemo(memo);
                    Object.keys(p).forEach(function (k) {
                        var im = new Image();
                        im.onload = function () {
                            (map[k] || []).forEach(function (a) { var img = a.querySelector('img'); if (img) { img.removeAttribute('data-fb'); img.src = p[k]; img.classList.add('ok'); } });
                        };
                        im.src = p[k];
                    });
                })
                .catch(function () {});
        })(keys.slice(i, i + 40));
    };

    /* Top 10: el número 10 se mide con la fuente real del equipo para que el 0 nunca quede debajo de la carátula */
    NF.fitTop = function (slider) {
        var fit = function () {
            slider.querySelectorAll('.nf-topitem.ten').forEach(function (it) {
                var num = it.querySelector('.num');
                if (!num) return;
                it.style.paddingLeft = '';
                var need = Math.ceil(num.getBoundingClientRect().width) + 4;
                var have = parseFloat(getComputedStyle(it).paddingLeft) || 0;
                if (need > have) it.style.paddingLeft = need + 'px';
            });
        };
        fit();
        if (d.fonts && d.fonts.ready) d.fonts.ready.then(fit);
        if (!slider._fitBound) { slider._fitBound = 1; window.addEventListener('resize', function () { clearTimeout(slider._fitT); slider._fitT = setTimeout(fit, 150); }); }
    };

    NF.toast = function (msg) {
        var t = $('#nfToast');
        if (!t) { t = d.createElement('div'); t.id = 'nfToast'; t.className = 'nf-toast'; d.body.appendChild(t); }
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(t._h);
        t._h = setTimeout(function () { t.classList.remove('show'); }, 2200);
    };

    /* ---------------- Favoritos (Mi lista) ---------------- */
    NF.fav = function (btn, data) {
        // DEMO: Mi lista no se guarda
        if (NF.demo) { NF.toast(tr('No disponible en la DEMO')); return; }
        var on = btn.classList.contains('on');
        var fd = new FormData();
        fd.append('id', data.id);
        fd.append('type', data.type);
        fd.append('action', on ? 'remove' : 'add');
        if (data.title) fd.append('title', data.title);
        if (data.poster) fd.append('poster_url', data.poster);
        btn.classList.toggle('on', !on);
        var lbl = btn.querySelector('.lbl');
        if (lbl) lbl.textContent = on ? tr('Mi lista') : tr('En mi lista');
        var ic = btn.querySelector('.ic');
        if (ic) ic.innerHTML = on ? NF.svg.plus : NF.svg.check;
        NF.toast(on ? tr('Quitado de Mi lista') : tr('Agregado a Mi lista'));
        fetch('save_favorite.php', { method: 'POST', body: fd, credentials: 'same-origin' }).catch(function () {});
    };
    NF.svg = {
        plus: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z"/></svg>',
        check: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
        play: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M6 4v16a1 1 0 0 0 1.5.86l13-8a1 1 0 0 0 0-1.72l-13-8A1 1 0 0 0 6 4z"/></svg>'
    };

    /* ---------------- Filas horizontales ---------------- */
    function setupRow(row) {
        var slider = $('.nf-slider', row) || $('.nf-platforms', row);
        if (!slider || slider._nf) return;
        slider._nf = true;
        var l = $('.nf-arrow.l', row), r = $('.nf-arrow.r', row);
        function upd() {
            if (!l || !r) return;
            l.hidden = slider.scrollLeft < 10;
            r.hidden = slider.scrollLeft + slider.clientWidth >= slider.scrollWidth - 10;
        }
        function go(dir) { slider.scrollBy({ left: dir * slider.clientWidth * 0.9, behavior: 'smooth' }); }
        if (l) l.addEventListener('click', function () { go(-1); });
        if (r) r.addEventListener('click', function () { go(1); });
        slider.addEventListener('scroll', function () { requestAnimationFrame(upd); }, { passive: true });
        slider._upd = upd;
        upd();
    }

    function loadRow(slider) {
        if (slider._loaded) return;
        slider._loaded = true;
        // guardada 30 min en este navegador: al recargar o volver, al instante
        NF.getJSON(slider.getAttribute('data-src'), 1800000)
            .then(function (data) {
                var items = (data && data.items) || [];
                if (!items.length) {
                    var row = slider.closest('.nf-row');
                    if (row) row.remove();
                    return;
                }
                if (slider.getAttribute('data-variant') === 'top') {
                    slider.innerHTML = items.map(function (c, i) { return '<div class="nf-topitem' + (i === 9 ? ' ten' : '') + '"><span class="num">' + (i + 1) + '</span>' + NF.card(c) + '</div>'; }).join('');
                    NF.fitTop(slider);
                } else {
                    slider.innerHTML = items.map(function (c) { return NF.card(c); }).join('');
                }
                if (slider._upd) slider._upd();
                NF.posters(slider);
            })
            .catch(function () {
                var row = slider.closest('.nf-row');
                if (row) row.remove();
            });
    }

    NF.initRows = function (root) {
        $$('.nf-row, .nf-plats-row', root).forEach(setupRow);
        var lazy = $$('.nf-slider[data-src]', root);
        if (!lazy.length) return;
        if (!('IntersectionObserver' in window)) { lazy.forEach(loadRow); return; }
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                if (en.isIntersecting) { io.unobserve(en.target); loadRow(en.target); }
            });
        }, { rootMargin: '700px 0px' });
        lazy.forEach(function (s) { io.observe(s); });
    };

    /* ---------------- Rejilla infinita ---------------- */
    NF.grid = function (opts) {
        var box = opts.el, status = opts.status, page = 1, busy = false, done = false, total = 0, gen = 0, raf = 0;
        function params() { var p = opts.params(); p.page = page; return p; }
        function more() {
            if (busy || done) return;
            busy = true;
            if (status) status.textContent = tr('Cargando...');
            var g = gen;
            // la primera página de cada filtro queda guardada 10 min en este navegador
            NF.api(params(), page === 1 ? 600000 : 0).then(function (res) {
                if (g !== gen) return; // se cambió el filtro mientras cargaba: esta respuesta ya no sirve
                total = res.total || 0;
                var html = (res.items || []).map(function (c) { return NF.card(c); }).join('');
                if (page === 1) box.innerHTML = html; else box.insertAdjacentHTML('beforeend', html);
                NF.posters(box);
                done = !res.more;
                page++;
                busy = false;
                if (status) status.textContent = (page === 2 && !total) ? '' : (done ? '' : '');
                if (page === 2 && !total) {
                    box.innerHTML = '<div class="nf-empty" style="grid-column:1/-1"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M10 2a8 8 0 0 1 6.32 12.9l5.39 5.39-1.42 1.42-5.39-5.39A8 8 0 1 1 10 2zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12z"/></svg>' + esc(tr('No encontramos títulos con estos filtros.')) + '</div>';
                }
                if (opts.onTotal) opts.onTotal(total, res);
                check();
            }).catch(function () { if (g !== gen) return; busy = false; if (status) status.textContent = tr('No se pudo cargar. Desliza para reintentar.'); });
        }
        function check() {
            if (done || busy) return;
            var rect = box.getBoundingClientRect();
            if (rect.bottom - window.innerHeight < 900) more();
        }
        // un solo cálculo por cuadro (antes uno por cada evento de scroll)
        window.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; check(); }); }, { passive: true });
        return {
            reset: function () {
                gen++; busy = false; page = 1; done = false;
                box.innerHTML = new Array(19).join('<div class="nf-skel" style="width:auto"></div>');
                more();
            },
            // la primera página otra vez, sin borrar lo que se ve (solo si no se cargaron más)
            refresh: function () {
                if (page > 2 || busy) return false;
                gen++; page = 1; done = false;
                more();
                return true;
            }
        };
    };

    /* ---------------- Hero rotativo ----------------
       Como en la TV (Roku, Vega, Android TV): cambia cada 10 s y acepta destacados que llegan después (ctl.add). */
    NF.hero = function (root, items) {
        if (!root || !items || !items.length) return null;
        var bgs = $$('.nf-hero-bg', root), idx = 0, cur = 0, timer;
        var dots = $('.nf-hero-dots', root);
        var ini = $('[data-h=kicker] .n', root), letter = ini ? ini.textContent : 'M'; // inicial de la marca (no la "N")
        function fill(it) {
            $$('[data-h=title]', root).forEach(function (e) { e.textContent = it.title; });
            $$('[data-h=desc]', root).forEach(function (e) { e.textContent = it.description || ''; });
            $$('[data-h=meta]', root).forEach(function (e) {
                var m = [];
                if (it.rating) m.push('<span class="nf-match">' + Math.min(99, Math.round(parseFloat(it.rating) * 10)) + '% ' + esc(tr('para ti')) + '</span>');
                if (it.year) m.push('<span>' + esc(it.year) + '</span>');
                m.push('<span class="nf-badge">HD</span>');
                if (it.genre) m.push('<span>' + esc(it.genre) + '</span>');
                e.innerHTML = m.join('');
            });
            $$('[data-h=play]', root).forEach(function (e) { e.href = it.play_link; });
            $$('[data-h=info]', root).forEach(function (e) { e.href = it.info_link || it.play_link; });
            // «Mi lista» del destacado (como en la ficha)
            $$('[data-h=fav]', root).forEach(function (b) {
                b.hidden = !it.id;
                b._it = it;
                b.classList.toggle('on', !!it.fav);
                var ic = b.querySelector('.ic'), lbl = b.querySelector('.lbl');
                if (ic) ic.innerHTML = it.fav ? NF.svg.check : NF.svg.plus;
                if (lbl) lbl.textContent = it.fav ? tr('En mi lista') : tr('Mi lista');
                if (!b._bound) {
                    b._bound = true;
                    b.addEventListener('click', function (ev) {
                        ev.preventDefault();
                        var x = b._it;
                        if (!x) return;
                        NF.fav(b, { id: x.id, type: x.type, title: x.title, poster: x.icon || x.poster });
                        x.fav = b.classList.contains('on');
                    });
                }
            });
            $$('[data-h=kicker]', root).forEach(function (e) { e.innerHTML = '<span class="n">' + esc(letter) + '</span>' + esc(it.kind || tr('Destacado')); });
            var p = $('.nf-hero-poster', root);
            if (p) NF.firstImage([it.poster].concat(it.poster_fb || [], [it.background_image]), function (u) { if (u) p.style.backgroundImage = "url('" + u + "')"; });
        }
        // fondo de un destacado: el suyo (el del panel en Full HD y el original) y, si no carga, su carátula; nunca el de otro
        // título. cb(url) o cb(null, true) si ninguno cargó; cb(null, false) si tardó demasiado (se prueba en la próxima vuelta)
        function art(it, cb) {
            var done = false, t = setTimeout(function () { if (!done) { done = true; cb(null, false); } }, 12000);
            NF.firstImage([it.background_image].concat(it.background_fb || [], it.poster ? [it.poster] : [], it.poster_fb || []), function (u) {
                if (done) return;
                done = true;
                clearTimeout(t);
                cb(u, !u);
            });
        }
        var seq = 0;
        function show(i, tries) {
            var it = items[i], my = ++seq;
            tries = tries || 0;
            art(it, function (u, dead) {
                if (my !== seq) return; // ya se pidió otro
                if (!u) {
                    // este título no tiene imagen que cargue: va el siguiente (el que no carga ninguna sale del carrusel), así la
                    // imagen siempre es la del título que se ve (antes quedaba la del anterior y solo cambiaba el texto)
                    if (dead && items.length > 1) { items.splice(i, 1); if (i < idx) idx--; drawDots(); }
                    else i++;
                    if (items.length > 1 && tries < items.length) { show(i % items.length, tries + 1); return; }
                    // ninguno carga: sin imagen de fondo (nunca la de otro título)
                    bgs.forEach(function (b) { b.classList.remove('on'); });
                    fill(items[Math.min(i, items.length - 1)]);
                    return;
                }
                var next = bgs[(cur + 1) % bgs.length];
                next.style.backgroundImage = "url('" + u + "')";
                bgs.forEach(function (b) { b.classList.remove('on'); });
                next.classList.add('on');
                cur = (cur + 1) % bgs.length;
                // (el collage «Bienvenido» no: si no, quedaba de fondo en las demás páginas mientras llegaban sus destacados)
                if (u.indexOf('assets/images/overlay') < 0) try { sessionStorage.setItem('nf_hero_bg', u); } catch (e) {}
                fill(it);
                idx = items.indexOf(it);
                if (dots) $$('button', dots).forEach(function (b, j) { b.classList.toggle('on', j === idx); });
            });
        }
        function drawDots() {
            if (!dots) return;
            dots.innerHTML = items.length > 1 ? items.map(function (_, i) { return '<button type="button" aria-label="' + esc(tr('Destacado {n}', { n: i + 1 })) + '"' + (i === idx ? ' class="on"' : '') + '></button>'; }).join('') : '';
            $$('button', dots).forEach(function (b, i) { b.addEventListener('click', function () { show(i); restart(); }); });
        }
        function restart() { clearInterval(timer); if (items.length > 1) timer = setInterval(function () { if (!d.hidden) show((idx + 1) % items.length); }, 10000); }
        // la imagen de un destacado nuevo se baja antes de que le toque (el cambio se ve al instante)
        function warm(it) { if (it && it.background_image) NF.firstImage([it.background_image].concat(it.background_fb || []), function () {}); }
        drawDots();
        show(0);
        restart();
        return {
            add: function (it) {
                if (!it || items.length >= 8) return;
                items.push(it);
                warm(it);
                drawDots();
                if (items.length === 2) restart();
            },
            size: function () { return items.length; }
        };
    };

    /* Destacados de una página (Inicio, Películas, Series): los que ya tienen fondo salen al momento (api.php?action=hero)
       y los demás se piden de a dos (action=heroart) y se suman al carrusel a medida que llegan, como en la TV. Si al final
       no hay ninguno con fondo: opts.empty(). */
    NF.heroLoad = function (root, type, opts) {
        opts = opts || {};
        if (!root) return;
        NF.api({ action: 'hero', type: type }, 600000).then(function (res) {
            var items = ((res && res.items) || []).slice(), pend = ((res && res.pending) || []).slice(), ctl = null, busy = 0;
            if (items.length) ctl = NF.hero(root, items);
            function done() {
                if (!ctl && !busy && !pend.length && opts.empty) opts.empty();
            }
            function next() {
                if (!pend.length || (ctl && ctl.size() >= 6)) { done(); return; }
                var p = pend.shift();
                busy++;
                NF.getJSON('api.php?action=heroart&type=' + encodeURIComponent(type) + '&t=' + encodeURIComponent(p.t) + '&id=' + encodeURIComponent(p.id))
                    .then(function (r) {
                        var it = r && r.item;
                        if (!it) return;
                        if (ctl) ctl.add(it); else ctl = NF.hero(root, [it]);
                    })
                    .catch(function () {})
                    .then(function () { busy--; next(); });
            }
            next(); next();
            done();
        }).catch(function () { if (opts.empty) opts.empty(); });
    };

    /* ---------------- Cabecera, búsqueda, menú ---------------- */
    function initHeader() {
        var header = $('#nfHeader'), pills = $('#nfPills');
        var lastY = 0;
        function onScroll() {
            var y = window.scrollY || 0;
            if (header) header.classList.toggle('solid', y > 30 || d.body.classList.contains('nf-solid'));
            if (pills) {
                pills.classList.toggle('solid', y > 30);
                pills.classList.toggle('hide', y > lastY && y > 120);
            }
            lastY = y;
        }
        window.addEventListener('scroll', function () { requestAnimationFrame(onScroll); }, { passive: true });
        onScroll();

        var prof = $('#nfProfile'), pbtn = $('#nfProfileBtn');
        if (pbtn) pbtn.addEventListener('click', function (e) { e.stopPropagation(); prof.classList.toggle('open'); });
        d.addEventListener('click', function (e) {
            if (prof && !prof.contains(e.target)) prof.classList.remove('open');
            var s = $('#nfSearch');
            if (s && !s.contains(e.target)) { $('#nfSuggest').classList.remove('show'); if (!$('#nfSearchInput').value) s.classList.remove('open'); }
        });

        var search = $('#nfSearch'), sbtn = $('#nfSearchBtn'), input = $('#nfSearchInput'), sug = $('#nfSuggest');
        if (search && input) {
            if (input.value) search.classList.add('open');
            sbtn.addEventListener('click', function () {
                if (search.classList.contains('open') && input.value.trim()) { $('#search-form').submit(); return; }
                search.classList.toggle('open');
                if (search.classList.contains('open')) input.focus();
            });
            var t, lastQ = '';
            input.addEventListener('input', function () {
                clearTimeout(t);
                var q = input.value.trim();
                if (q.length < 2) { sug.classList.remove('show'); return; }
                t = setTimeout(function () {
                    lastQ = q;
                    sug.innerHTML = '<div class="empty">' + esc(tr('Buscando...')) + '</div>';
                    sug.classList.add('show');
                    NF.api({ action: 'search', q: q }).then(function (res) {
                        if (q !== lastQ) return;
                        var h = '';
                        if (res.movies && res.movies.length) h += '<h4>' + esc(tr('Películas')) + '</h4><div class="grid">' + res.movies.map(function (c) { return NF.card(c); }).join('') + '</div>';
                        if (res.series && res.series.length) h += '<h4>' + esc(tr('Series')) + '</h4><div class="grid">' + res.series.map(function (c) { return NF.card(c); }).join('') + '</div>';
                        if (res.live && res.live.length) h += '<h4>' + esc(tr('TV en vivo')) + '</h4><div class="grid">' + res.live.map(function (c) { return NF.card(c); }).join('') + '</div>';
                        if (!h) h = '<div class="empty">' + esc(tr('Sin resultados para "{q}"', { q: q })) + '</div>';
                        else h += '<a class="more" href="browse.php?q=' + encodeURIComponent(q) + '">' + esc(tr('Ver todos los resultados')) + '</a>';
                        sug.innerHTML = h;
                    }).catch(function () { sug.classList.remove('show'); });
                }, 280);
            });
            input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { sug.classList.remove('show'); search.classList.remove('open'); input.blur(); } });
        }

        // Reloj (se conserva la preferencia 12h/24h)
        var clock = $('#clockDisplay'), date = $('#dateDisplay'), box = $('#nfClock');
        if (clock) {
            var tz = d.body.getAttribute('data-tz') || undefined;
            var is24 = false;
            try { is24 = localStorage.getItem('clockFormat24') === 'true'; } catch (e) {}
            var tick = function () {
                var now = new Date();
                try {
                    clock.textContent = now.toLocaleTimeString(window.NF_LOCALE || 'es-ES', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: !is24 });
                    date.textContent = now.toLocaleDateString(window.NF_LOCALE || 'es-ES', { timeZone: tz, weekday: 'short', day: '2-digit', month: 'short' });
                } catch (e) {
                    clock.textContent = now.toLocaleTimeString();
                }
            };
            box.addEventListener('click', function () { is24 = !is24; try { localStorage.setItem('clockFormat24', is24); } catch (e) {} tick(); });
            tick();
            setInterval(tick, 15000);
        }
    }

    /* ---------------- Navegación instantánea (precarga) ---------------- */
    function initPrefetch() {
        var done = {}, timer;
        var ok = function (a) {
            if (!a || !a.href || a.target === '_blank' || a.hasAttribute('data-noprefetch')) return false;
            if (a.origin !== location.origin) return false;
            if (/logout|video_player|proxy|download|save_|api\.php|vlc:/i.test(a.href)) return false;
            if (a.href === location.href) return false;
            return true;
        };
        function pf(a) {
            if (done[a.href]) return;
            done[a.href] = 1;
            var l = d.createElement('link');
            l.rel = 'prefetch';
            l.href = a.href;
            d.head.appendChild(l);
        }
        d.addEventListener('mouseover', function (e) {
            var a = e.target.closest && e.target.closest('a');
            if (!ok(a)) return;
            clearTimeout(timer);
            timer = setTimeout(function () { pf(a); }, 90);
        }, { passive: true });
        d.addEventListener('touchstart', function (e) {
            var a = e.target.closest && e.target.closest('a');
            if (ok(a)) pf(a);
        }, { passive: true });

        // barra de progreso al navegar
        var bar = $('#nf-loadbar');
        d.addEventListener('click', function (e) {
            var a = e.target.closest && e.target.closest('a');
            if (!a || !a.href || a.target === '_blank' || e.ctrlKey || e.metaKey || a.origin !== location.origin || a.getAttribute('href').charAt(0) === '#') return;
            if (/download_file|vlc:/i.test(a.href)) return;
            if (bar) bar.classList.add('on');
        });
        window.addEventListener('pageshow', function () { if (bar) bar.classList.remove('on'); });
    }

    /* ---------------- Protección básica del código ---------------- */
    function initProtect() {
        d.addEventListener('contextmenu', function (e) {
            if (!e.target.closest('input, textarea')) e.preventDefault();
        });
        d.addEventListener('keydown', function (e) {
            var k = (e.key || '').toLowerCase();
            if (k === 'f12' ||
                ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === 'i' || k === 'j' || k === 'c')) ||
                ((e.ctrlKey || e.metaKey) && (k === 'u' || k === 's'))) {
                e.preventDefault();
            }
        });
        d.addEventListener('dragstart', function (e) { if (e.target.tagName === 'IMG') e.preventDefault(); });
    }

    /* el último banner visto se queda de fondo mientras llegan los destacados de esta página (sin pantalla negra) */
    function heroLast() {
        var b = $('#nfHero .nf-hero-bg'), u = null;
        try { u = sessionStorage.getItem('nf_hero_bg'); } catch (e) {}
        if (u && u.indexOf('assets/images/overlay') >= 0) u = null; // el collage de antes no cuenta como banner visto
        if (b && u && !$('#nfHero .nf-hero-bg.on')) { b.style.backgroundImage = "url('" + u + "')"; b.classList.add('on'); }
    }

    /* fondos con varias direcciones (data-bgs: Full HD del panel → original → carátula) */
    function initBgs() {
        $$('[data-bgs]').forEach(function (el) {
            var list = [];
            try { list = JSON.parse(el.getAttribute('data-bgs') || '[]'); } catch (e) {}
            el.removeAttribute('data-bgs');
            NF.firstImage(list, function (u) { if (u) el.style.backgroundImage = "url('" + u + "')"; });
        });
    }

    /* «Atrás» muestra la página guardada al instante: si mientras tanto se vio algo (Continuar viendo cambió) se vuelve a
       pedir; si pasó más de un minuto, se comprueba que la sesión siga abierta (si no, al inicio de sesión) */
    function initBack() {
        var t0 = Date.now();
        window.addEventListener('pageshow', function (e) {
            var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
            if (!e.persisted && !(nav && nav.type === 'back_forward')) return;
            var w = 0;
            try { w = +sessionStorage.getItem('nf_watch') || 0; } catch (x) {}
            if (w > t0) { location.reload(); return; }
            if (Date.now() - t0 > 60000) NF.api({ action: 'ping' }).catch(function () {});
        });
    }

    function boot() {
        cachePrune(false);
        initBack();
        heroLast();
        initBgs();
        initHeader();
        NF.initRows(d);
        NF.posters(d);
        initPrefetch();
        initProtect();
    }
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot); else boot();
})();

/* las filas solo se mueven de lado: si el foco o el navegador desplazan una fila hacia arriba / abajo (el número del
   Top 10 sobresalía), vuelve a su lugar al instante; así arriba / abajo pasan a la fila de arriba o abajo */
document.addEventListener('scroll', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('nf-slider') && t.scrollTop) t.scrollTop = 0;
}, true);
