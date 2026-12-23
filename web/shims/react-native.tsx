// 'react-native' en el televisor: react-native-web con lo que la app usa del TV de React Native
// (botón Atrás del control y hasTVPreferredFocus: el foco empieza en ese botón).
import React, { forwardRef, useEffect, useRef } from 'react';
import { Modal as WebModal, Pressable as WebPressable, TextInput as WebTextInput } from 'react-native-web';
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
