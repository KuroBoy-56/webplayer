// Rastro acotado del primer plano. Solo pantallas, profundidad, horas y memoria de Hermes.
import type { Route } from '../nav';
import { jsMemory } from '../player/membudget';
import { APP_VERSION } from '../version';
import { bbPending } from './blackbox';
import { recordStall } from './stalls';
import { read, readJson, remove, writeJson } from './storage';

const ACTIVE_KEY = 'bb_run';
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

export function traceMemoryWarning(): void {
  step('aviso del sistema: memoria baja', true);
}

// un cálculo síncrono largo (el vigía solo ve el efecto; esto dice cuál fue)
export function traceSlow(name: string, since: number, limit = 300): void {
  const ms = Date.now() - since;
  if (ms > limit) step('lento ' + name + ' ' + ms + 'ms', true);
}

// el lector de canales pasó al modo liviano (MPEG-TS sin convertir) por trabas repetidas
export function traceLightMode(): void {
  step('modo liviano: trabas', true);
}
