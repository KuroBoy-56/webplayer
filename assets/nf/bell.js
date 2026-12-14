/* Campanita (con perfiles, como las apps de TV): los partidos de hoy de los equipos favoritos, los partidos marcados y
   los programas con aviso de la guía dentro del canal (alerts_api.php -> api/alerts.php del panel, por línea y perfil).
   «Hoy 20:00: …», «Empieza en N min: …», «¡En vivo! …», «Final: …» / «Terminó: …». Punto rojo con avisos sin ver. */
(function () {
    var btn = document.getElementById('nfBell');
    if (!btn) return;
    var box = document.getElementById('nfBellBox'), dot = btn.querySelector('.dot');
    var tr = window.NF_T || function (s, p) { if (p) for (var k in p) s = s.split('{' + k + '}').join(p[k]); return s; };
    var seenKey = 'nf_bell_seen|' + (btn.getAttribute('data-prof') || '');
    var FIN = /^(FT|AET|PEN|AP|AWD|WO|Match Finished|Finished|Final|Ended|Terminado)/i;
    var msgs = [];

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function hm(s) { var d = new Date(s * 1000); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); }
    function sameDay(s) { var a = new Date(s * 1000), b = new Date(); return a.toDateString() === b.toDateString(); }
    function seen() { try { return JSON.parse(localStorage.getItem(seenKey) || '[]'); } catch (x) { return []; } }
    function tag(m) { return m.key + ':' + m.order; }

    function build(j) {
        var now = Date.now() / 1000, out = [], inAgenda = {};
        (j.agenda || []).forEach(function (e) {
            inAgenda[e.id] = 1;
            var who = e.h && e.a ? e.h + ' vs ' + e.a : e.ev || e.lg;
            var score = e.h && e.a && e.hs !== '' && e.as !== '' ? e.h + ' ' + e.hs + '-' + e.as + ' ' + e.a : who;
            if (FIN.test(String(e.st || '').trim()) || now >= e.s + e.min * 60) { if (sameDay(e.s)) out.push({ key: e.id, order: 2, s: e.s, text: tr('Final: {x}', { x: score }) }); }
            else if (now >= e.s) out.push({ key: e.id, order: 0, s: e.s, text: tr('¡En vivo! {x}', { x: score }) });
            else if (e.s - now <= 1800) out.push({ key: e.id, order: 1, s: e.s, text: tr('Empieza en {n} min: {x}', { n: Math.max(1, Math.round((e.s - now) / 60)), x: who }) });
            else if (sameDay(e.s)) out.push({ key: e.id, order: 1, s: e.s, text: tr('Hoy {x}: {y}', { x: hm(e.s), y: who }) });
        });
        var ev = j.events || {};
        Object.keys(ev).forEach(function (id) {
            if (inAgenda[id]) return;
            var x = ev[id] || {}, t = String(x.t || ''), s = 0, e = 0;
            if (id.indexOf('tv:') === 0) {
                // programa de la guía dentro del canal: «tv:canal:inicio:fin» (segundos)
                var p = id.split(':');
                s = +p[p.length - 2] || 0; e = +p[p.length - 1] || 0;
            } else {
                s = Math.floor((+x.s || 0) / 1000); e = s + 2 * 3600;
            }
            if (s <= 0 || e <= s || now - e > 6 * 3600 || s - now > 18 * 3600) return;
            if (now >= e) out.push({ key: id, order: 2, s: s, text: tr(id.indexOf('tv:') === 0 ? 'Terminó: {x}' : 'Final: {x}', { x: t }) });
            else if (now >= s) out.push({ key: id, order: 0, s: s, text: tr(id.indexOf('tv:') === 0 ? '¡Empezó! {x}' : '¡En vivo! {x}', { x: t }) });
            else if (s - now <= 1800) out.push({ key: id, order: 1, s: s, text: tr('Empieza en {n} min: {x}', { n: Math.max(1, Math.round((s - now) / 60)), x: t }) });
            else if (sameDay(s)) out.push({ key: id, order: 1, s: s, text: tr('Hoy {x}: {y}', { x: hm(s), y: t }) });
        });
        return out.sort(function (a, b) { return a.order - b.order || (a.order === 2 ? b.s - a.s : a.s - b.s); });
    }

    function paint() {
        var sn = seen();
        dot.hidden = !msgs.some(function (m) { return sn.indexOf(tag(m)) < 0; });
        box.innerHTML = '<h4>' + esc(tr('Avisos')) + '</h4>' + (msgs.length
            ? msgs.map(function (m) { return '<div class="it' + (m.order === 0 ? ' live' : '') + '">' + esc(m.text) + '</div>'; }).join('')
            : '<div class="none">' + esc(tr('Hoy no hay avisos de tus equipos, partidos o programas.')) + '</div>');
    }

    // un pedido a la vez (si llega un cambio mientras tanto, se pide otra vez al terminar)
    var busy = false, again = false, last = 0;
    function load() {
        if (busy) { again = true; return; }
        busy = true;
        last = Date.now();
        fetch('alerts_api.php', { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
            .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
            .then(function (j) {
                busy = false;
                if (again) { again = false; load(); return; }
                if (!j || !j.enabled) { btn.hidden = true; return; }
                btn.hidden = false;
                window.NF_ALERTS = j.events || {};
                msgs = build(j);
                paint();
            });
    }

    btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        box.hidden = !box.hidden;
        if (!box.hidden) {
            try { localStorage.setItem(seenKey, JSON.stringify(msgs.map(tag))); } catch (x) {}
            dot.hidden = true;
        }
    });
    document.addEventListener('click', function (ev) { if (!box.hidden && !ev.target.closest('#nfBellWrap')) box.hidden = true; });
    window.addEventListener('nf-alerts', load);
    load();
    // cada 2 min, nada con la pestaña oculta (al volver, si ya pasaron)
    setInterval(function () { if (!document.hidden && Date.now() - last >= 60000) load(); }, 120000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - last >= 120000) load(); });
})();
