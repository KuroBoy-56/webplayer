// Tema de prueba del dueño, solo con Omitir y si el panel lo ofrece (Pantalla Falsa): tablero de bloques de colores en
// Inicio (ReviewHome) y secciones claras con pestañas (ReviewSections). Reproduce los videos de la carpeta player del
// panel con un reproductor sencillo. No guarda sesión, progreso ni caché.
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { KeplerVideoSurfaceView, VideoPlayer } from '@amazon-devices/react-native-w3cmedia';
import { panelScheme, type Review as ReviewData, type ReviewVideo } from '../api/panel';
import { Focusable } from '../components/ui';
import { t } from '../lib/i18n';
import { useNav } from '../nav';
import { logoutByHand } from '../state';
import { alpha, px } from '../theme';
import { Page, ReviewHome } from './ReviewHome';
import { ReviewSections } from './ReviewSections';

export default function Review({ data }: { data: ReviewData }) {
  const nav = useNav();
  const [page, setPage] = useState<Page>('home');
  const [from, setFrom] = useState<Page>('home'); // de dónde se volvió al tablero: ahí queda el foco
  const [playing, setPlaying] = useState<ReviewVideo | null>(null);
  const go = (p: Page) => {
    if (p === 'home') setFrom(page === 'home' ? 'home' : page);
    setPage(p);
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (playing) setPlaying(null);
      else if (page !== 'home') {
        setFrom(page);
        setPage('home');
      } else {
        BackHandler.exitApp();
      }
      return true;
    });
    return () => sub.remove();
  }, [page, playing]);

  if (playing) return <ReviewPlayer video={playing} onClose={() => setPlaying(null)} />;
  if (page === 'home') return <ReviewHome movies={data.movies} series={data.series} focus={from} onGo={go} onPlay={setPlaying} />;
  return (
    <ReviewSections
      key={page}
      page={page}
      list={page === 'series' ? data.series : data.movies}
      onGo={go}
      onPlay={setPlaying}
      onLogout={() => {
        logoutByHand();
        nav.reset({ name: 'login' });
      }}
    />
  );
}

// reproductor sencillo para un video del panel (sin sesión ni progreso): OK pausa / sigue, Atrás cierra
function ReviewPlayer({ video, onClose }: { video: ReviewVideo; onClose: () => void }) {
  const v = useRef<VideoPlayer | null>(null);
  const surface = useRef('');
  const ready = useRef(false);
  const [state, setState] = useState(t('Cargando…'));
  useEffect(() => {
    const p = new VideoPlayer();
    v.current = p;
    let alive = true;
    // el video con el protocolo con el que este equipo llega al panel (televisores viejos: https con certificado que no
    // aceptan); si no abre, una vez con el otro antes del aviso
    const first = panelScheme() === 'http' ? video.url.replace(/^https:/i, 'http:') : video.url;
    let other = false;
    const onPlaying = () => alive && setState('');
    const onPause = () => alive && setState(t('En pausa'));
    const onError = () => {
      if (!alive) return;
      if (!other) {
        other = true;
        setState(t('Cargando…'));
        p.src = /^https:/i.test(first) ? first.replace(/^https:/i, 'http:') : first.replace(/^http:/i, 'https:');
        p.play();
        return;
      }
      setState(t('No se pudo reproducir este contenido.'));
    };
    const onEnded = () => alive && onClose();
    p.initialize()
      .then(() => {
        if (!alive) return;
        ready.current = true;
        p.addEventListener('playing', onPlaying);
        p.addEventListener('pause', onPause);
        p.addEventListener('error', onError);
        p.addEventListener('ended', onEnded);
        if (surface.current) p.setSurfaceHandle(surface.current);
        p.src = first;
        p.play();
      })
      .catch(onError);
    return () => {
      alive = false;
      try {
        p.pause();
        p.removeEventListener('playing', onPlaying);
        p.removeEventListener('pause', onPause);
        p.removeEventListener('error', onError);
        p.removeEventListener('ended', onEnded);
        if (surface.current) p.clearSurfaceHandle(surface.current);
      } catch {
        // ya cerrado
      }
      p.deinitialize().catch(() => {});
    };
  }, [video, onClose]);
  const toggle = () => {
    const p = v.current;
    if (!p || !ready.current) return;
    if (p.paused) p.play();
    else p.pause();
  };
  return (
    <View style={s.playerRoot}>
      <KeplerVideoSurfaceView
        style={s.video}
        onSurfaceViewCreated={(h: string) => {
          surface.current = h;
          if (ready.current) v.current?.setSurfaceHandle(h);
        }}
        onSurfaceViewDestroyed={(h: string) => {
          v.current?.clearSurfaceHandle(h);
          surface.current = '';
        }}
      />
      <Focusable preferred onPress={toggle} style={() => s.playerTap}>
        <View style={s.playerBar}>
          <Text style={s.playerTitle} numberOfLines={1}>
            {video.name}
          </Text>
          {state ? <Text style={s.playerState}>{state}</Text> : null}
        </View>
      </Focusable>
    </View>
  );
}

const s = StyleSheet.create({
  playerRoot: { flex: 1, backgroundColor: '#000' },
  video: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  playerTap: { flex: 1, justifyContent: 'flex-end' },
  playerBar: { padding: px(40), backgroundColor: alpha('#000000', 0.45) },
  playerTitle: { color: '#fff', fontSize: px(34), fontWeight: '700' },
  playerState: { color: '#ddd', fontSize: px(26), marginTop: px(8) },
});
