// 3.3.0: imágenes que se bajan y decodifican a la vez en toda la app (ChainImage). Al entrar a Inicio con el catálogo
// recién cargado se pedían de golpe el fondo, las carátulas de varias filas y las del Top 10: en un equipo de 1 GB la
// app se cerraba justo al dibujar Inicio (reportes 3.2.9). Las demás esperan su turno en orden. Un lugar se suelta al
// cargar, al fallar, al desmontarse la imagen o a los HOLD_MS (en Vega una imagen a veces no avisa nada).
export const MAX_IMAGES = 6;
const HOLD_MS = 2500;

let busy = 0;
const queue: { go: () => void }[] = [];

function next(): void {
  while (busy < MAX_IMAGES && queue.length) {
    busy++;
    queue.shift()!.go();
  }
}

/** pide un lugar: go() se llama al tenerlo; la función devuelta lo suelta (o saca de la fila). Se puede llamar varias veces */
export function takeImageSlot(go: () => void): () => void {
  let state: 'wait' | 'run' | 'done' = 'wait';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const release = () => {
    if (state === 'wait') {
      const i = queue.indexOf(entry);
      if (i >= 0) queue.splice(i, 1);
    } else if (state === 'run') {
      if (timer !== undefined) clearTimeout(timer);
      busy--;
    }
    state = 'done';
    next();
  };
  const entry = {
    go: () => {
      state = 'run';
      timer = setTimeout(release, HOLD_MS);
      go();
    },
  };
  queue.push(entry);
  next();
  return release;
}

// para las pruebas
export const imageSlots = () => ({ busy, waiting: queue.length });
