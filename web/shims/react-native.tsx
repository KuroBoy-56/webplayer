// 'react-native' en el televisor: react-native-web con lo que la app usa del TV de React Native
// (botón Atrás del control y hasTVPreferredFocus: el foco empieza en ese botón).
import React, { forwardRef, useEffect, useRef } from 'react';
import { Image as WebImage, Pressable as WebPressable, TextInput as WebTextInput } from 'react-native-web';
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

export const Pressable = withPreferredFocus(WebPressable);
export const TextInput = withPreferredFocus(WebTextInput);

// react-native-web observa cada <Image> con ResizeObserver (solo lo usa con resizeMode center / repeat u onLayout) y mide
// cada imagen nueva forzando el cálculo de la página: al bajar de fila eran unas 10 medidas por tecla en la tele.
// Las imágenes que no lo necesitan llevan data-nl y no se observan
const RO = (window as any).ResizeObserver;
if (RO) {
  (window as any).ResizeObserver = class extends RO {
    observe(el: HTMLElement, o?: any) {
      if (!el.dataset || !el.dataset.nl) super.observe(el, o);
    }
  };
}

export const Image: typeof WebImage = Object.assign(
  forwardRef<any, any>((props, ref) => {
    const needs = props.onLayout || props.resizeMode === 'center' || props.resizeMode === 'repeat';
    return <WebImage ref={ref} {...props} dataSet={needs ? props.dataSet : { ...props.dataSet, nl: '1' }} />;
  }),
  { getSize: WebImage.getSize, prefetch: WebImage.prefetch, queryCache: WebImage.queryCache },
) as any;
