// Al elegir un perfil (como Netflix, Android y la app de computadora): su avatar va desde la columna de perfiles al
// centro de la pantalla, con el nombre y el circulito debajo, mientras se arma lo de ese perfil (en el infantil, el
// filtro del catálogo). Es una capa de la app, encima de las pantallas (App.tsx, ProfileEnterLayer): Profiles.tsx la
// abre (showProfileEnter) y, con todo listo, entra a Inicio por debajo y la cierra (leaveProfileEnter): el avatar va
// animado a su lugar en la barra de Inicio (arriba a la izquierda) mientras el fondo se desvanece.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, LayoutChangeEvent, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useAppSelector } from '../state';
import { C, px, SIDE } from '../theme';

const EXIT_MS = 560;
// el avatar de la barra de Inicio (Main.tsx: barra de 110, avatar de 64 a SIDE de la izquierda)
const BAR_H = 110;
const BAR_AV = 64;
const AV = 200;

type Enter = { name: string; avatar: string; leaving: boolean } | null;
let cur: Enter = null;
const subs = new Set<() => void>();
function emit() {
  subs.forEach(f => f());
}

export function showProfileEnter(name: string, avatar: string) {
  cur = { name, avatar, leaving: false };
  emit();
}

// todo listo: el avatar va a la barra y la capa se quita sola al terminar
export function leaveProfileEnter() {
  if (!cur || cur.leaving) return;
  cur = { ...cur, leaving: true };
  emit();
}

export function hideProfileEnter() {
  cur = null;
  emit();
}

export function ProfileEnterLayer() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set(n => n + 1);
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  }, []);
  if (!cur) return null;
  return <ProfileEnter key={cur.name + '|' + cur.avatar} name={cur.name} avatar={cur.avatar} leaving={cur.leaving} />;
}

export function ProfileEnter({ name, avatar, leaving = false }: { name: string; avatar: string; leaving?: boolean }) {
  const t = useRef(new Animated.Value(0)).current;
  const u = useRef(new Animated.Value(0)).current;
  // centro del avatar en la pantalla: la columna (centrada) más el avatar dentro de ella
  const col = useRef({ x: 0, y: 0 });
  const at = useRef<{ x: number; y: number } | null>(null);
  const [to, setTo] = useState({ dx: 0, dy: 0 });
  const { width } = useWindowDimensions();
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 480, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [t]);
  // porcentaje: películas, series y canales son un tercio cada uno; el que se baja avanza solo con el tiempo sin llegar
  // a su parte, y nunca vuelve atrás
  const done = useAppSelector(st => (st.loaded.vod ? 1 : 0) + (st.loaded.series ? 1 : 0) + (st.loaded.live ? 1 : 0));
  const [pct, setPct] = useState(0);
  const doneRef = useRef({ n: -1, since: 0 });
  useEffect(() => {
    const tick = () => {
      const r = doneRef.current;
      if (r.n !== done) {
        r.n = done;
        r.since = Date.now();
      }
      const sec = (Date.now() - r.since) / 1000;
      const target = done >= 3 ? 100 : Math.min(99, Math.floor(((done + 0.9 * (1 - Math.exp(-sec / 12))) / 3) * 100));
      setPct(p => (target > p ? target : p));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [done]);
  useEffect(() => {
    if (!leaving) return;
    // del centro (donde quedó el avatar) al de la barra
    const a = at.current;
    if (a) setTo({ dx: SIDE + px(BAR_AV) / 2 - (col.current.x + a.x), dy: px(BAR_H) / 2 - (col.current.y + a.y) });
    Animated.timing(u, { toValue: 1, duration: EXIT_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
      if (finished) hideProfileEnter();
    });
    // por si la animación no avisa (equipo lento): se quita igual
    const tm = setTimeout(hideProfileEnter, EXIT_MS + 600);
    return () => clearTimeout(tm);
  }, [leaving, u]);
  const onAvLayout = (e: LayoutChangeEvent) => {
    const l = e.nativeEvent.layout;
    at.current = { x: l.x + l.width / 2, y: l.y + l.height / 2 };
  };
  const move = {
    opacity: t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateX: Animated.add(t.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.33, 0] }), u.interpolate({ inputRange: [0, 1], outputRange: [0, to.dx] })) },
      { translateY: u.interpolate({ inputRange: [0, 1], outputRange: [0, to.dy] }) },
      { scale: Animated.multiply(t.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }), u.interpolate({ inputRange: [0, 1], outputRange: [1, BAR_AV / AV] })) },
    ],
  };
  const below = {
    opacity: Animated.multiply(t.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] }), u.interpolate({ inputRange: [0, 0.3, 1], outputRange: [1, 0, 0] })),
  };
  const bg = { opacity: u.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 0.85, 0] }) };
  return (
    <View style={[StyleSheet.absoluteFill, s.root]} pointerEvents={leaving ? 'none' : 'auto'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }, bg]} />
      <View style={s.col} onLayout={e => { col.current = { x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y }; }}>
        <Animated.View style={move} onLayout={onAvLayout}>
          {/* sin avatar: se está cargando una lista (Lists.tsx) */}
          {avatar ? <Image source={{ uri: avatar }} style={s.av} resizeMode="cover" /> : null}
        </Animated.View>
        <Animated.View style={[s.below, below]}>
          <Text style={[s.name, { color: C.text }]} numberOfLines={1}>{name}</Text>
          <ActivityIndicator size="large" color={C.red} />
          <Text style={[s.pct, { color: C.text }]}>{pct + '%'}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  col: { alignItems: 'center' },
  av: { width: px(AV), height: px(AV), borderRadius: px(14), backgroundColor: '#333' },
  below: { alignItems: 'center', marginTop: px(26) },
  name: { fontSize: px(30), fontWeight: '700', marginBottom: px(26) },
  pct: { fontSize: px(24), fontWeight: '700', opacity: 0.7, marginTop: px(18) },
});
