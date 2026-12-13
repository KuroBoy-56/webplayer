// Rastro acotado del primer plano. Solo pantallas, profundidad, horas y memoria de Hermes.
import type { Route } from '../nav';
import { jsMemory } from '../player/membudget';
import { APP_VERSION } from '../version';
import { bbPending } from './blackbox';
import { recordStall } from './stalls';
import { read, readJson, remove, writeJson } from './storage';

const ACTIVE_KEY = 'bb_run';
// 3.2.9: la app se cerró a propósito tras 15 min fuera (no es un cierre: no va al panel; se anota en la sesión siguiente)
const BYE_KEY = 'bb_bye';
const PENDING = { playback: 'bb_due_play', navigation: 'bb_due_run' };
const WRITE_INTERVAL = 2000;
const REPORT_TTL = 7 * 24 * 60 * 60 * 1000;
const MAX_STEPS = 6;
const STALL_MS = 1500; // hilo de JS sin responder: en el equipo real (no en el emulador) el sistema mata la app si dura
type ReportType = keyof typeof PENDING;
export type MainSection = 'home' | 'series' | 'movies' | 'live' | 'sports' | 'mylist' | 'search' | 'account';
type Trace = { startedAt: number; version: string; steps: string[] };
type PendingReport = { capturedAt: number; detail: string };

let trace: Trace | null = null;
let active = false;
let route: Route['name'] | undefined;
let section: MainSection | undefined;
let depth = 0;
let lastWrite = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

// Una vez por proceso, aunque la raíz de React se vuelva a montar al limpiar la caché.
export function startRunTrace(isActive: boolean): void {
  if (trace) return;
  const prior = readJson<Trace>(ACTIVE_KEY);
  const play = bbPending();
  const capturedAt = Date.now();
  const navigation = prior && prior.startedAt > 0 && prior.startedAt <= capturedAt && Array.isArray(prior.steps)
    ? ['inicio=' + new Date(prior.startedAt).toISOString() + ' version=' + prior.version, ...prior.steps.slice(-MAX_STEPS)].join('\n')
    : '';
  if (play) {
    const detail = [play, navigation].filter(Boolean).join('\n\n');
    writeJson(PENDING.playback, { capturedAt, detail: detail.slice(0, 8000) });
  } else if (navigation) {
    writeJson(PENDING.navigation, { capturedAt, detail: navigation });
  }
  remove(ACTIVE_KEY);
  trace = { startedAt: Date.now(), version: APP_VERSION, steps: [] };
  active = isActive;
  const bye = readJson<{ at: number; mins: number }>(BYE_KEY);
  if (bye) {
    remove(BYE_KEY);
    trace.steps.push('0.0s salida por ' + bye.mins + ' min fuera (' + new Date(bye.at).toISOString() + ')');
  }
  // vigía: un tic por segundo; si llega muy tarde, el hilo estuvo trabado y queda anotado cuánto y en qué pantalla
  let last = Date.now();
  const tick = setInterval(() => {
    const now = Date.now();
    const late = now - last - 1000;
    last = now;
    if (late >= STALL_MS && active) recordStall(now); // en segundo plano los tics se atrasan sin que haya traba
    if (late >= STALL_MS) step('hilo trabado ' + (late / 1000).toFixed(1) + 's en ' + routeLabel(), true);
  }, 1000);
  (tick as unknown as { unref?: () => void }).unref?.(); // en las pruebas con Node no deja el proceso abierto
}

export function pendingRunReport(type: ReportType): PendingReport | null {
  if (!trace || !read(PENDING[type])) return null;
  const pending = readJson<PendingReport>(PENDING[type]);
  if (pending && Number.isFinite(pending.capturedAt) && Date.now() - pending.capturedAt <= REPORT_TTL && typeof pending.detail === 'string') return pending;
  remove(PENDING[type]);
  return null;
}

export function completeRunReport(type: ReportType, sent: PendingReport): void {
  const current = pendingRunReport(type);
  if (current?.capturedAt === sent.capturedAt && current.detail === sent.detail) remove(PENDING[type]);
}

function flush(): void {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  if (!trace || !active) return;
  lastWrite = Date.now();
  writeJson(ACTIVE_KEY, trace);
}

function step(label: string, immediate = false): void {
  if (!trace || !active) return;
  trace.steps.push(((Date.now() - trace.startedAt) / 1000).toFixed(1) + 's ' + label + jsMemory());
  if (trace.steps.length > MAX_STEPS) trace.steps.shift();
  const wait = WRITE_INTERVAL - (Date.now() - lastWrite);
  if (immediate || wait <= 0) flush();
  else if (timer === undefined) timer = setTimeout(flush, wait);
}

export function traceRoute(next: Route['name'], nextDepth: number): void {
  if (route === next && depth === nextDepth) return;
  route = next;
  depth = nextDepth;
  step(routeLabel());
}

function routeLabel(): string {
  return 'pantalla=' + route + (route === 'main' && section ? '/' + section : '') + ' profundidad=' + depth;
}

export function traceMainSection(next: MainSection): void {
  if (section === next) return;
  section = next;
  if (route === 'main') step(routeLabel());
}

export function setRunTraceActive(next: boolean): void {
  if (!trace || active === next) return;
  active = next;
  if (next) {
    if (route) step('primer plano: ' + routeLabel(), true);
  } else {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    remove(ACTIVE_KEY);
  }
}

// 3.3.1: avance de algo largo (la carga del catálogo) en una sola línea que se reescribe mientras sea la última; se
// escribe en el equipo al momento, así el próximo cierre dice en qué lista y en qué paso murió
let progressLine = '';
export function traceProgress(label: string): void {
  if (!trace || !active) return;
  if (progressLine && trace.steps[trace.steps.length - 1] === progressLine) trace.steps.pop();
  step(label, true);
  progressLine = trace.steps[trace.steps.length - 1];
}

export function traceMemoryWarning(): void {
  step('aviso del sistema: memoria baja', true);
}

// un cálculo síncrono largo (el vigía solo ve el efecto; esto dice cuál fue)
// extra: lo que se agrega al final (p. ej. el cálculo del mux sin las esperas)
export function traceSlow(name: string, since: number, limit = 300, extra = ''): void {
  const ms = Date.now() - since;
  if (ms > limit) step('lento ' + name + ' ' + ms + 'ms' + extra, true);
}

// 3.2.9: vuelta tras 15 min o más fuera (arranque limpio) y la salida del proceso en segundo plano
export function traceAway(label: string): void {
  setRunTraceActive(true);
  step(label, true);
}
export function noteAwayExit(mins: number): void {
  remove(ACTIVE_KEY);
  writeJson(BYE_KEY, { at: Date.now(), mins });
}

// el lector de canales pasó al modo liviano (MPEG-TS sin convertir) por trabas repetidas o por el mux lento
export function traceLightMode(why = 'trabas'): void {
  step('modo liviano: ' + why, true);
}
