// Diagnóstico en el equipo (sin herramientas de programador): las últimas cosas que fallaron (red, imágenes, fondos).
// MPX Station lo muestra con la tecla amarilla del control (web/diag.ts). Nunca guarda contraseñas ni tokens.
const notes: string[] = [];

export function diagNote(s: string): void {
  const line = new Date().toTimeString().slice(0, 8) + ' ' + s.replace(/([?&](?:token|password|pass|data)=)[^&\s]*/gi, '$1…').slice(0, 150);
  if (notes[notes.length - 1]?.slice(9) === line.slice(9)) return;
  notes.push(line);
  if (notes.length > 25) notes.shift();
}

export const diagNotes = (): string[] => notes.slice();
