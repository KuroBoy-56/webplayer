// Trabajo de a poco y solo con el control quieto: lo que viene (la fila de abajo, las carátulas de más a la derecha) se
// arma entre pulsación y pulsación. Al apretar una flecha ya está todo hecho y solo se mueve el foco.
type Kind = 'row' | 'huge' | 'hero';
type Rule = { quiet: number; max: number; gap: number };

// quiet: ms sin teclas; max: ms y se hace igual (con la flecha sostenida nunca hay silencio y las filas tienen que
// seguir apareciendo); gap: ms entre dos del mismo tipo
const RULES: Record<Kind, Rule> = {
  row: { quiet: 120, max: 300, gap: 0 },
  // carátulas enormes: abrir una le lleva a la tele cerca de un segundo
  huge: { quiet: 250, max: Infinity, gap: 250 },
  // fondo de la portada: hay que dibujar toda la pantalla
  hero: { quiet: 700, max: Infinity, gap: 0 },
};

type Job = { at: number; kind: Kind; run: () => void };
const jobs: Job[] = [];
const done: Record<Kind, number> = { row: 0, huge: 0, hero: 0 };
let keyAt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

if (typeof document !== 'undefined') document.addEventListener('keydown', () => (keyAt = Date.now()), true);

/** el primero que ya puede correr (-1: ninguno todavía) */
export function nextJob(list: { at: number; kind: Kind }[], now: number, key: number, last: Record<Kind, number>): number {
  return list.findIndex(j => {
    const r = RULES[j.kind];
    return now - last[j.kind] >= r.gap && (now - key >= r.quiet || now - j.at >= r.max);
  });
}

function plan(): void {
  if (!timer && jobs.length) timer = setTimeout(tick, jobs.some(j => j.kind === 'row') ? 16 : 60);
}

function tick(): void {
  timer = null;
  const now = Date.now();
  const i = nextJob(jobs, now, keyAt, done);
  if (i >= 0) {
    const [j] = jobs.splice(i, 1);
    done[j.kind] = now;
    j.run();
  }
  plan();
}

/** uno por vuelta; devuelve cómo cancelarlo */
export function whenQuiet(run: () => void, kind: Kind = 'row'): () => void {
  const job: Job = { at: Date.now(), kind, run };
  jobs.push(job);
  plan();
  return () => {
    const i = jobs.indexOf(job);
    if (i >= 0) jobs.splice(i, 1);
  };
}
