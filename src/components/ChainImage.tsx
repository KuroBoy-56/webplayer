// Imagen con respaldo: si una dirección no carga, prueba la siguiente (carátula del panel → img.php → original).
// Además del error, un tiempo límite: en Vega una imagen que no existe a veces no avisa el error y la tarjeta quedaba
// en blanco para siempre; si en 6 s no cargó, se pasa a la siguiente dirección.
import React, { memo, useEffect, useRef, useState } from 'react';
import { Image, ImageResizeMode, ImageStyle, Platform, StyleProp, View } from 'react-native';
import { whenQuiet } from '../../web/quiet';
import { isHuge, noteSize } from '../lib/images';

export const ChainImage = memo(function ChainImage({ sources, style, resizeMode, blurRadius, cls }: { sources: string[]; style?: StyleProp<ImageStyle>; resizeMode?: ImageResizeMode; blurRadius?: number; cls?: string }) {
  const [i, setI] = useState(0);
  const sig = sources.join('\n');
  const loaded = useRef(false);
  useEffect(() => setI(0), [sig]);
  const uri = sources[i];
  useEffect(() => {
    loaded.current = false;
    if (!uri || i >= sources.length - 1) return;
    const id = setTimeout(() => !loaded.current && setI(n => (n === i ? n + 1 : n)), 6000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, i]);
  if (!uri) return null;
  if (cls) return <Poster key={uri} cls={cls} uri={uri} loaded={loaded} fail={() => setI(n => n + 1)} />;
  const img = (st: StyleProp<ImageStyle>) => (
    <Image
      source={{ uri }}
      style={st}
      resizeMode={resizeMode}
      blurRadius={blurRadius}
      onLoad={e => {
        loaded.current = true;
        noteSize(uri, e?.nativeEvent?.source?.width || 0);
      }}
      onError={() => setI(n => n + 1)}
    />
  );
  // televisores con la app web: el desenfoque CSS deja los bordes de la imagen transparentes (un marco oscuro
  // alrededor); la imagen va más grande que su lugar y se recorta, así el borde borroso queda afuera
  if (blurRadius && Platform.OS === 'web') {
    const e = -blurRadius * 3;
    return <View style={[style as any, { overflow: 'hidden' }]}>{img({ position: 'absolute', left: e, top: e, right: e, bottom: e })}</View>;
  }
  return img(style);
});

// carátula de las filas y las cuadrículas: un <img> con su clase (components/Tiles.tsx), sin nada alrededor. Oculta hasta
// que llegó: así se sabe su tamaño antes de que el navegador la abra. Las enormes (2000 × 3000, de algunos servidores)
// entran de a una y con el control quieto; mientras tanto se ve el nombre
function Poster({ cls, uri, loaded, fail }: { cls: string; uri: string; loaded: React.MutableRefObject<boolean>; fail: () => void }) {
  const cancel = useRef(() => {});
  useEffect(() => () => cancel.current(), []);
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget;
    loaded.current = true;
    noteSize(uri, el.naturalWidth);
    const show = () => (el.style.visibility = 'visible');
    if (isHuge(uri)) cancel.current = whenQuiet(show, 'huge');
    else show();
  };
  return <img className={cls} src={uri} alt="" decoding="async" draggable={false} style={HIDDEN} onLoad={onLoad} onError={fail} />;
}
const HIDDEN = { visibility: 'hidden' } as const;
