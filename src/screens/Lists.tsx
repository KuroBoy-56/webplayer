// Ajustes › «Agregar / cambiar de lista de reproducción» (multilistas del panel, solo si el dueño las encendió para esta
// app y el distribuidor tiene acceso): un recuadro por lista de este equipo, con el nombre de su servidor en el panel.
// Al elegir una: cargarla, cambiarle el usuario y la contraseña o eliminarla. El panel decide: un servidor que el equipo
// ya tiene reescribe su lista y otro servidor es una lista nueva, hasta el máximo (includes/multilists.php del panel).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { panelDnsList, PanelLine, panelLists, panelSubmit } from '../api/panel';
import { Highlight, weekHighlights } from '../api/tmdb';
import { loginAll } from '../api/xtream';
import { BackdropSlides, SLIDE_MS } from '../components/BackdropSlides';
import KeyboardModal from '../components/KeyboardModal';
import { hideProfileEnter, showProfileEnter } from '../components/ProfileEnter';
import { Shade } from '../components/Shade';
import { Button, Focusable, Loader, Logo } from '../components/ui';
import { t } from '../lib/i18n';
import { sameLine, sameServer } from '../lib/lists';
import { dateText } from '../lib/util';
import { Nav, useNav } from '../nav';
import { deviceId, enterRoute, getState, loadCatalog, logout, logoutByHand, setSession, showNotice } from '../state';
import { alpha, C, px, SIDE, themed } from '../theme';

// Carga una lista: primero se comprueba en su servidor (si no entra, la app sigue con la que tenía) y después, con el
// porcentaje encima, se cierra la anterior y se baja todo antes de ir a los perfiles o a Inicio. Fuera de la pantalla:
// al quitar Inicio de abajo esta pantalla se vuelve a montar.
async function openList(l: PanelLine, nav: Nav): Promise<string> {
  const r = await loginAll([{ name: l.name, base: l.base }], l.user, l.pass);
  if (!r.session) return r.error || t('No se pudo iniciar sesión');
  nav.reset({ name: 'lists' });
  logout();
  showProfileEnter(l.name, '');
  try {
    // la que entra sola la próxima vez que se abra la app; si el panel no contesta, se carga igual
    await panelLists(deviceId(), { use: l.id });
    setSession(r.session);
    const ses = getState().session;
    const [to] = await Promise.all([
      enterRoute(),
      Promise.race([loadCatalog().catch(() => {}), new Promise<void>(res => setTimeout(res, 90000))]),
    ]);
    if (getState().session === ses) nav.reset(to);
  } finally {
    hideProfileEnter();
  }
  return '';
}

type Typing = { step: 'user' | 'pass'; user: string; pass: string; edit: PanelLine | null };

export default function Lists({ active }: { active: boolean }) {
  const nav = useNav();
  const [lists, setLists] = useState<PanelLine[] | null>(null);
  const [max, setMax] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [typing, setTyping] = useState<Typing | null>(null);
  const [menu, setMenu] = useState<PanelLine | null>(null);
  const [del, setDel] = useState<PanelLine | null>(null);
  const [hls, setHls] = useState<Highlight[]>([]);
  const [hi, setHi] = useState(0);
  // vuelve a montar los recuadros para que el foco quede en focusId al cerrar una ventana
  const [focusId, setFocusId] = useState(0);
  const [rev, setRev] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setError('');
    const r = await panelLists(deviceId());
    if (!alive.current) return;
    if (!r.ok) {
      setError(r.error);
      setLists([]);
      return;
    }
    setMax(r.max);
    setLists(r.lists);
  }, []);
  useEffect(() => {
    load();
    weekHighlights().then(setHls).catch(() => {});
  }, [load]);
  useEffect(() => {
    if (!active || hls.length < 2) return;
    const id = setInterval(() => setHi(i => (i + 1) % hls.length), SLIDE_MS);
    return () => clearInterval(id);
  }, [active, hls.length]);

  const refocus = (id = focusId) => {
    setFocusId(id);
    setRev(r => r + 1);
  };
  const say = (msg: string) => {
    if (!alive.current) return;
    setBusy('');
    setError(msg);
    refocus();
  };
  const isCurrent = (l: PanelLine) => sameLine(l, getState().session);

  const open = async (l: PanelLine) => {
    setError('');
    setBusy(t('Comprobando la lista…'));
    const err = await openList(l, nav);
    if (err) say(err);
  };

  // usuario y contraseña escritos: se comprueban desde el equipo (los de una lista, en su servidor; los nuevos, en los
  // del panel) y el panel los guarda
  const save = async (user: string, pass: string, edit: PanelLine | null) => {
    const mine = lists || [];
    if (!user || !pass) return say(t('Escribe tu usuario y contraseña'));
    setError('');
    setBusy(t('Buscando tu cuenta en los servidores…'));
    const known = mine.filter(l => l.user === user && l.pass === pass);
    const servers = edit ? [{ name: edit.name, base: edit.base }] : (await panelDnsList()).filter(d => !known.some(l => sameServer(l.base, d.base)));
    if (!edit && !servers.length && known.length) return say(t('Ya tienes esa lista en este equipo.'));
    const r = await loginAll(servers, user, pass);
    if (!r.session) return say(known.length ? t('Ya tienes esa lista en este equipo.') : r.error || t('No se pudo iniciar sesión'));
    const reg = await panelSubmit(deviceId(), user, pass, r.session.base, false, { list: 1, ...(edit ? { edit: edit.id } : {}) }).catch(() => ({ ok: false, error: '' }));
    if (!reg.ok) return say(reg.error || t('No se pudo conectar con el panel. Revisa tu conexión a internet.'));
    const now = await panelLists(deviceId());
    if (!alive.current) return;
    if (!now.ok) return say(now.error);
    setMax(now.max);
    setLists(now.lists);
    const added = now.lists.find(l => l.user === user && l.pass === pass && sameServer(l.base, r.session!.base)) || now.lists.find(l => l.user === user && l.pass === pass);
    // la lista en uso cambió de usuario: se abre la nueva
    if (added && !now.lists.some(isCurrent)) return open(added);
    setBusy('');
    showNotice(edit || now.lists.length === mine.length ? t('Lista actualizada') : t('Lista agregada'));
    refocus(added?.id || focusId);
  };

  const removeList = async (l: PanelLine) => {
    setError('');
    setBusy(t('Eliminando…'));
    const used = isCurrent(l);
    const r = await panelLists(deviceId(), { del: l.id });
    if (!alive.current) return;
    if (!r.ok) return say(r.error);
    setLists(r.lists);
    if (!used) {
      setBusy('');
      showNotice(t('Lista eliminada'));
      return refocus(r.lists[0]?.id || 0);
    }
    // era la que se estaba viendo: se carga otra; si ninguna entra (o no queda), el inicio de sesión
    for (const x of r.lists) if (!(await openList(x, nav))) return;
    logoutByHand();
    nav.reset({ name: 'login' });
  };

  const list = lists || [];
  const want = list.some(l => l.id === focusId) ? focusId : (list.find(isCurrent) || list[0])?.id;
  const modal = !!typing || !!menu || !!del || !!busy;

  return (
    <View style={s.root}>
      <View style={s.bgBox} pointerEvents="none">
        {hls.length ? <BackdropSlides items={hls} index={hi} /> : null}
      </View>
      <View style={s.dark} pointerEvents="none" />
      <Shade side="bottom" style={s.shadeBottom} />
      <View style={s.logo}><Logo size={70} /></View>
      <Text style={s.title} numberOfLines={1}>{t('Mis listas de reproducción')}</Text>
      <Text style={s.sub}>{max ? t('{n} de {m} listas en este equipo', { n: list.length, m: max }) : ' '}</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      {!lists ? <Loader /> : null}
      {lists ? (
        <ScrollView style={s.scroll} contentContainerStyle={s.grid} key={rev}>
          {list.map(l => (
            <Focusable key={l.id} preferred={l.id === want && !modal} onPress={() => { setFocusId(l.id); setMenu(l); }} style={f => [s.tile, f && s.tileF]}>
              {isCurrent(l) ? <Text style={s.badge}>{t('En uso')}</Text> : null}
              <Text style={s.name} numberOfLines={2}>{l.name}</Text>
              <Text style={s.user} numberOfLines={1}>{l.user}</Text>
              <Text style={s.exp} numberOfLines={1}>{t('Vence:') + ' ' + dateText(l.expires)}</Text>
            </Focusable>
          ))}
          {max > list.length ? (
            <Focusable key="add" preferred={!list.length && !modal} onPress={() => { setFocusId(0); setTyping({ step: 'user', user: '', pass: '', edit: null }); }} style={f => [s.tile, s.add, f && s.tileF]}>
              <Text style={s.plus}>+</Text>
              <Text style={s.user}>{t('Agregar lista')}</Text>
            </Focusable>
          ) : null}
          {!max ? <Button label={t('Reintentar')} preferred onPress={() => { setLists(null); load(); }} /> : null}
        </ScrollView>
      ) : null}
      <View style={s.back}>
        <Button label={t('Volver a Ajustes')} small last onPress={() => nav.pop()} />
      </View>

      {menu ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => { setMenu(null); refocus(); }}>
          <View style={s.dlgBack}>
            <View style={s.dlg}>
              <Text style={s.dlgTitle} numberOfLines={2}>{menu.name}</Text>
              <Text style={s.dlgText}>{menu.user}</Text>
              <View style={s.opt}>
                <Button label={isCurrent(menu) ? t('Volver a cargar') : t('Cargar esta lista')} primary preferred left last onPress={() => { const l = menu; setMenu(null); open(l); }} />
              </View>
              <View style={s.opt}>
                <Button label={t('Editar usuario y contraseña')} left last onPress={() => { setTyping({ step: 'user', user: menu.user, pass: menu.pass, edit: menu }); setMenu(null); }} />
              </View>
              <View style={s.opt}>
                <Button label={t('Eliminar')} left last onPress={() => { setDel(menu); setMenu(null); }} />
              </View>
              <Button label={t('Cancelar')} left last onPress={() => { setMenu(null); refocus(); }} />
            </View>
          </View>
        </Modal>
      ) : null}
      {del ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => { setDel(null); refocus(); }}>
          <View style={s.dlgBack}>
            <View style={s.dlg}>
              <Text style={s.dlgTitle} numberOfLines={2}>{t('¿Eliminar la lista {n}?', { n: del.name })}</Text>
              <Text style={s.dlgText}>{isCurrent(del) ? t('Es la lista que estás viendo: la app cargará otra o volverá al inicio de sesión.') : t('Se quita solo de este equipo.')}</Text>
              <View style={s.btns}>
                <Button label={t('Eliminar')} primary onPress={() => { const l = del; setDel(null); removeList(l); }} />
                <Button label={t('Cancelar')} preferred last onPress={() => { setDel(null); refocus(); }} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
      {typing ? (
        <KeyboardModal
          key={typing.step}
          title={typing.step === 'user' ? t('Usuario') : t('Contraseña')}
          value={typing.step === 'user' ? typing.user : typing.pass}
          secret={typing.step === 'pass'}
          onClose={() => { setTyping(null); refocus(); }}
          onDone={v => {
            if (typing.step === 'user') {
              if (v.trim()) setTyping({ ...typing, step: 'pass', user: v.trim() });
              return;
            }
            const { user, edit } = typing;
            setTyping(null);
            save(user, v.trim(), edit);
          }}
        />
      ) : null}
      {busy ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => {}}>
          <View style={s.dlgBack}>
            <Loader />
            <Text style={s.busy}>{busy}</Text>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg, overflow: 'hidden' },
    bgBox: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
    dark: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: alpha('#000000', 0.6) },
    shadeBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: px(340), opacity: 0.8 },
    logo: { position: 'absolute', top: px(36), right: SIDE },
    title: { marginTop: px(60), textAlign: 'center', color: C.text, fontSize: px(50), fontWeight: '800', lineHeight: px(70) },
    sub: { textAlign: 'center', color: C.sub, fontSize: px(26), marginBottom: px(20) },
    error: { textAlign: 'center', color: '#ff6b6b', fontSize: px(28), fontWeight: '700', marginBottom: px(16), paddingHorizontal: SIDE },
    scroll: { flex: 1, marginBottom: px(130) },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', paddingHorizontal: SIDE, paddingVertical: px(24) },
    tile: { width: px(430), height: px(250), margin: px(16), borderRadius: px(16), borderWidth: px(4), borderColor: alpha(C.text, 0.2), backgroundColor: alpha(C.bg2, 0.92), padding: px(26), justifyContent: 'center' },
    tileF: { borderColor: C.focus, transform: [{ scale: 1.05 }] },
    badge: { position: 'absolute', top: px(16), right: px(18), color: '#46D369', fontSize: px(22), fontWeight: '800' },
    name: { color: C.text, fontSize: px(36), fontWeight: '800' },
    user: { color: C.sub, fontSize: px(28), fontWeight: '600', marginTop: px(12) },
    exp: { color: C.dim, fontSize: px(22), marginTop: px(8) },
    add: { alignItems: 'center', borderStyle: 'dashed', borderColor: alpha(C.text, 0.45) },
    plus: { color: C.text, fontSize: px(80), lineHeight: px(90), fontWeight: '300' },
    back: { position: 'absolute', left: SIDE, bottom: px(40) },
    dlgBack: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center' },
    dlg: { backgroundColor: C.bg2, borderRadius: px(12), padding: px(50), width: px(760) },
    dlgTitle: { color: C.text, fontSize: px(38), fontWeight: '800', marginBottom: px(10) },
    dlgText: { color: C.sub, fontSize: px(28), marginBottom: px(30) },
    opt: { marginBottom: px(12) },
    btns: { flexDirection: 'row' },
    busy: { color: C.text, fontSize: px(30), fontWeight: '700', marginTop: px(24) },
  }),
);
