// Sin calentamiento de índices (3.1.7): no se precargan mientras se navega. Queda el no-op de idxWarmHold para las
// pantallas que aún lo llaman (Detail, LivePreview, PlayerLive); borrar este archivo cuando dejen de importarlo.
export function idxWarmHold(_on: boolean): void {}
