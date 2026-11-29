// Guía dentro del canal (TV): lo que da cada canal de la carpeta y la guía completa del canal elegido, como Android TV.
// - Lo de ahora de cada canal: la guía del panel por lotes (api/epg.php, hasta 400 canales por pedido; un pedido a la
//   vez y, si el panel no respondió, no se insiste por 60 s).
// - La guía completa (de ayer a pasado mañana): get_simple_data_table del servidor IPTV; si no trae nada por venir,
//   también get_short_epg, y si tampoco, la del panel. 10 min en memoria (40 canales).
import { b64Decode } from '../lib/crypto';
import { http, json } from '../lib/http';
import { enc, int, nowSec, parseIso, str } from '../lib/util';
import { cloud, Session } from '../api/panel';
import { api, EpgEntry } from '../api/xtream';

export type GuideCh = { id: string; epg: string; name: string };

const DAY = 86400;
const panel = new Map<string, EpgEntry[]>();
let panelFailedAt = 0;
let busy: Promise<void> | null = null;
const full = new Map<string, { at: number; g: EpgEntry[] }>();

// 00:00 (hora del equipo) del día de [sec]
export function dayStart(sec: number): number {
  const d = new Date(sec * 1000);
  d.setHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

// ventana de la guía: desde las 00:00 de ayer hasta el final de pasado mañana
export function guideWindow(now = nowSec()): [number, number] {
  const today = dayStart(now);
  return [dayStart(today - DAY / 2), dayStart(today + 3 * DAY + DAY / 2)];
}

// programa en sintonía de una guía
export function nowOf(g: EpgEntry[] | undefined, now = nowSec()): EpgEntry | undefined {
  return g ? g.find(e => e.s <= now && now < e.e) : undefined;
}

export function panelCached(id: string): EpgEntry[] | undefined {
  return panel.get(id);
}

export function fullCached(id: string): EpgEntry[] | undefined {
  const c = full.get(id);
  return c && Date.now() - c.at < 600000 ? c.g : undefined;
}

// la guía del panel de los canales que todavía no se pidieron (el primero y sus vecinos, hasta 400)
export async function panelBatch(list: GuideCh[]): Promise<void> {
  while (busy) await busy.catch(() => {});
  if (Date.now() - panelFailedAt < 60000) return;
  const pending = list.filter(c => c && !panel.has(c.id)).slice(0, 400);
  if (!pending.length) return;
  busy = (async () => {
    try {
      const r = json(await cloud('epg.php', 'POST', { channels: pending.map(c => ({ id: c.id, epg: c.epg, name: c.name })) }));
      const epg = r && r.epg;
      if (!epg || typeof epg !== 'object') {
        panelFailedAt = Date.now();
        return;
      }
      for (const c of pending) {
        const lst = Array.isArray(epg[c.id]) ? epg[c.id] : [];
        panel.set(
          c.id,
          lst
            .map((e: any) => ({ t: str(e.t), d: str(e.d), s: int(e.s), e: int(e.e) }))
            .filter((e: EpgEntry) => e.s > 0 && e.e > e.s)
            .sort((a: EpgEntry, b: EpgEntry) => a.s - b.s),
        );
      }
    } catch {
      panelFailedAt = Date.now();
    }
  })();
  try {
    await busy;
  } finally {
    busy = null;
  }
}

function listings(j: any): EpgEntry[] {
  const out: EpgEntry[] = [];
  if (!j || !Array.isArray(j.epg_listings)) return out;
  for (const e of j.epg_listings) {
    const s = int(e.start_timestamp) || parseIso(str(e.start));
    const en = int(e.stop_timestamp) || parseIso(str(e.end || e.stop));
    if (s > 0 && en > s) out.push({ t: b64Decode(str(e.title)), d: b64Decode(str(e.description)), s, e: en });
  }
  const seen = new Set<number>();
  return out.sort((a, b) => a.s - b.s).filter(e => (seen.has(e.s) ? false : (seen.add(e.s), true)));
}

async function provider(s: Session, id: string, action: string, extra: string): Promise<EpgEntry[]> {
  try {
    return listings(json(await http(api(s, action, '&stream_id=' + enc(id) + extra), { timeout: 15000 })));
  } catch {
    return [];
  }
}

export async function fullGuide(s: Session, ch: GuideCh, neighbors: GuideCh[]): Promise<EpgEntry[]> {
  const c = fullCached(ch.id);
  if (c) return c;
  const [from, to] = guideWindow();
  const inWin = (l: EpgEntry[]) => l.filter(e => e.e > from && e.s < to);
  let g = inWin(await provider(s, ch.id, 'get_simple_data_table', ''));
  if (!g.some(e => e.e > nowSec())) {
    const short = await provider(s, ch.id, 'get_short_epg', '&limit=60');
    const seen = new Set<number>();
    g = inWin(g.concat(short).sort((a, b) => a.s - b.s).filter(e => (seen.has(e.s) ? false : (seen.add(e.s), true))));
  }
  // sin nada en sintonía ni por venir (guía vacía o vieja del servidor): la del panel
  if (!g.some(e => e.e > nowSec())) {
    await panelBatch([ch, ...neighbors]);
    const p = inWin(panel.get(ch.id) || []);
    if (p.some(e => e.e > nowSec())) g = p;
  }
  if (g.length) {
    full.delete(ch.id);
    full.set(ch.id, { at: Date.now(), g });
    while (full.size > 40) full.delete(full.keys().next().value!);
  }
  return g;
}
