// 3.2.9: la app fuera (segundo plano) 15 min o más queda muerta. Al pasar a segundo plano se suelta lo que trabaja (los
// reproductores, la miniatura, la descarga de las listas, los sondeos de App y de la campanita) y a los 15 min se cierra
// el proceso; si el sistema no corrió ese temporizador, al volver con 15 min o más fuera se arranca de cero (App.tsx:
// la raíz se vuelve a montar y entra como al abrir la app). Solo quedan las listas IPTV ya bajadas (en memoria) y lo
// guardado en el equipo y en la nube. Con menos de 15 min, como antes.
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export const AWAY_MS = 15 * 60000;

// 'cold' = arranque de cero; 'keep' = sigue donde estaba (con 5-15 min el reproductor vuelve a la ficha, Player.tsx)
export function awayAction(ms: number): 'cold' | 'keep' {
  return ms >= AWAY_MS ? 'cold' : 'keep';
}

// la app está a la vista (no en segundo plano): la miniatura de TV en vivo solo conecta así
export function useForeground(): boolean {
  const [fg, setFg] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', st => setFg(st !== 'background'));
    return () => sub.remove();
  }, []);
  return fg;
}

export const inForeground = () => AppState.currentState !== 'background';
