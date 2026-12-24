// 'react-native' en el televisor: react-native-web con lo que la app usa del TV de React Native
// (botón Atrás del control y hasTVPreferredFocus: el foco empieza en ese botón).
import React, { forwardRef, useEffect, useRef } from 'react';
import { Image as WebImage, Modal as WebModal, Pressable as WebPressable, StyleSheet as WebStyleSheet, TextInput as WebTextInput, View as WebView } from 'react-native-web';
import { BackHandler } from '../back';
import { preferFocus } from '../spatial';

export * from 'react-native-web';
export { BackHandler } from '../back';

function withPreferredFocus<P extends { hasTVPreferredFocus?: boolean }>(Comp: any) {
  return forwardRef<any, P>((props, ref) => {
    const node = useRef<any>(null);
    useEffect(() => {
      if (props.hasTVPreferredFocus && node.current) preferFocus(node.current);
    }, [props.hasTVPreferredFocus]);
    return (
      <Comp
        {...props}
        ref={(n: any) => {
          node.current = n;
          if (typeof ref === 'function') ref(n);
          else if (ref) ref.current = n;
        }}
      />
    );
  });
}

// El Modal de react-native-web solo se cierra con Esc: con el Atrás del control, la pantalla de atrás se iba con la
// ventana abierta. onRequestClose va al BackHandler (como en Android TV); no se le pasa a él para no cerrar dos veces
export function Modal({ onRequestClose, ...props }: any) {
  const close = useRef(onRequestClose);
  close.current = onRequestClose;
  const open = props.visible !== false;
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close.current?.();
      return true;
    });
    return () => sub.remove();
  }, [open]);
  return <WebModal {...props} />;
}

export const Pressable = withPreferredFocus(WebPressable);
export const TextInput = withPreferredFocus(WebTextInput);

// react-native-web observa cada <Image> con ResizeObserver (solo lo usa con resizeMode center / repeat u onLayout) y mide
// cada imagen nueva forzando el cálculo de la página: al bajar de fila eran unas 10 medidas por tecla en la tele.
// Las imágenes que no lo necesitan llevan data-nl y no se observan
// (se cambia observe en el prototipo y no con una clase hija: app.js va en ES5 y una clase ES5 no puede heredar de una del navegador)
const RO = (window as any).ResizeObserver;
if (RO && RO.prototype && RO.prototype.observe) {
  const observe = RO.prototype.observe;
  RO.prototype.observe = function (el: HTMLElement, o?: any) {
    if (!el.dataset || !el.dataset.nl) observe.call(this, el, o);
  };
}

// Imagen simple: una caja (View) con un <img> del navegador adentro. El Image de react-native-web lleva su propio
// estado de carga y se volvía a dibujar solo: con la flecha sostenida eran unas 40 imágenes por cada redibujo en la tele.
// decoding async: la pantalla no espera a que se abra la imagen. Sin eso, con las carátulas grandes de algunos servidores
// cada flecha tardaba 2 a 4 segundos en un televisor LG.
// Lo que necesita el de react-native-web (tintColor, blurRadius, onLayout, center / repeat) sigue yendo por él.
const FIT: Record<string, string> = { cover: 'cover', contain: 'contain', stretch: 'fill' };
const FILL = { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', border: 0 } as const;
const BOX = { overflow: 'hidden' } as const;
export const Image: typeof WebImage = Object.assign(
  forwardRef<any, any>((props, ref) => {
    const { source, style, resizeMode = 'cover', onLoad, onError, blurRadius, onLayout, pointerEvents } = props;
    const uri = typeof source === 'string' ? source : source && !Array.isArray(source) && typeof source === 'object' ? source.uri : '';
    const fit = FIT[resizeMode];
    if (!uri || !fit || blurRadius || onLayout || (WebStyleSheet.flatten(style) || {}).tintColor) {
      const needs = onLayout || resizeMode === 'center' || resizeMode === 'repeat';
      return <WebImage ref={ref} {...props} dataSet={needs ? props.dataSet : { ...props.dataSet, nl: '1' }} />;
    }
    return (
      <WebView ref={ref} style={[BOX, style]} pointerEvents={pointerEvents}>
        <img src={uri} alt="" decoding="async" draggable={false} onLoad={onLoad && ((e: any) => onLoad({ nativeEvent: { source: { uri, width: e.target.naturalWidth, height: e.target.naturalHeight } } }))} onError={onError && (() => onError())} style={{ ...FILL, objectFit: fit } as any} />
      </WebView>
    );
  }),
  { getSize: WebImage.getSize, prefetch: WebImage.prefetch, queryCache: WebImage.queryCache },
) as any;
