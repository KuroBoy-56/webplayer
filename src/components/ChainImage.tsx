// Imagen con respaldo: si una dirección no carga, prueba la siguiente (carátula del panel → img.php → original).
// Además del error, un tiempo límite: en Vega una imagen que no existe a veces no avisa el error y la tarjeta quedaba
// en blanco para siempre. La copia del panel (la primera) tiene 3 s (si existe es un archivo chico servido sin PHP);
// las demás, 6 s. Qué dirección cargó cada imagen se recuerda mientras la app está abierta (src/lib/imagememory.ts).
// 3.3.0: cada imagen espera su turno (src/lib/imagegate.ts, pocas a la vez) y el tiempo límite corre desde que se pide.
import React, { createContext, memo, useContext, useEffect, useRef, useState } from 'react';
import { Image, ImageResizeMode, ImageStyle, StyleProp, View } from 'react-native';
import { firstSource, sourceFailed, sourceLoaded } from '../lib/imagememory';
import { takeImageSlot } from '../lib/imagegate';

// 2.8.0: true en las pantallas que quedan debajo del reproductor (App.tsx). Ahí no se dibuja ninguna carátula ni fondo:
// Inicio y la ficha seguían montadas con decenas de imágenes (fondos en Full HD) ocupando la memoria que necesita el
// video (Vega cierra la app al pasar de 420 MB). Al cerrar el reproductor vuelven a dibujarse
export const ImagesOff = createContext(false);
export const useImagesOff = () => useContext(ImagesOff);
// 3.3.6: true en las pantallas tapadas por otra (Inicio debajo de la ficha). Lo ya dibujado se queda, pero ninguna imagen
// nueva pide su turno hasta que la pantalla se vea: al cerrar el reproductor, Inicio (debajo de la ficha) pedía de golpe
// todas sus carátulas, se ponía primero en la fila (imagegate) y la ficha que se estaba viendo quedaba sin ninguna
export const Behind = createContext(false);

export const ChainImage = memo(function ChainImage({ sources, style, resizeMode, blurRadius }: { sources: string[]; style: StyleProp<ImageStyle>; resizeMode?: ImageResizeMode; blurRadius?: number }) {
  const sig = sources.join('\n');
  const [i, setI] = useState(() => firstSource(sources));
  const loaded = useRef(false);
  useEffect(() => setI(firstSource(sources)), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const uri = sources[i];
  const off = useImagesOff();
  const behind = useContext(Behind);
  const [ready, setReady] = useState(false);
  const shown = useRef(false);
  const release = useRef<(() => void) | null>(null);
  useEffect(() => {
    shown.current = false;
    setReady(false);
  }, [uri, off]);
  useEffect(() => {
    if (off || !uri || shown.current || behind) return;
    const rel = takeImageSlot(() => {
      shown.current = true;
      setReady(true);
    });
    release.current = rel;
    return () => {
      release.current = null;
      rel();
    };
  }, [uri, off, behind]);
  useEffect(() => {
    loaded.current = false;
    // (sin dibujarse no se espera ninguna: no se pasa a otra dirección por no cargar)
    if (off || !ready || !uri || i >= sources.length - 1) return;
    const id = setTimeout(() => !loaded.current && setI(n => (n === i ? n + 1 : n)), i === 0 ? 3000 : 6000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, i, off, ready]);
  if (!uri) return null;
  if (off) return <View style={style} />;
  if (!ready) return null;
  return (
    <Image
      source={{ uri }}
      style={style}
      resizeMode={resizeMode}
      blurRadius={blurRadius}
      onLoad={() => {
        loaded.current = true;
        release.current?.();
        sourceLoaded(sources, uri);
      }}
      onError={() => {
        release.current?.();
        sourceFailed(uri);
        setI(n => (n === i ? n + 1 : n));
      }}
    />
  );
});
