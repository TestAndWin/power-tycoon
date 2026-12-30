/**
 * What the player built in the running quarter: plants finished, connected or repowered. The game's data does not
 * tell when that happened, so it is written down from the events; it survives a reload.
 */
import type { GameEvent, PlayerView } from '@power-tycoon/engine';

const KEY = 'wattmogul-works';

export type Work = 'built' | 'grid' | 'repower';
/** Site id → what was done there. */
export type Works = Record<string, Work[]>;
interface Stored {
  gameId: string;
  turn: string;
  works: Works;
}

const turnOf = (v: PlayerView): string => `${v.year}-${v.q}`;

export function workOf(e: GameEvent): [siteId: string, work: Work] | null {
  if (e.type === 'plantBuilt') return [e.siteId, 'built'];
  if (e.type === 'gridConnected') return [e.siteId, 'grid'];
  if (e.type === 'repowered') return [e.siteId, 'repower'];
  return null;
}

export function loadWorks(gameId: string, v: PlayerView): Works {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null;
    return o?.gameId === gameId && o.turn === turnOf(v) ? o.works : {};
  } catch {
    return {};
  }
}

/** Notes the player's own events of the running quarter. */
export function recordWorks(gameId: string, v: PlayerView, events: GameEvent[]): void {
  const fresh = events.map(workOf).filter((w) => w !== null);
  if (!fresh.length) return;
  const works = loadWorks(gameId, v);
  for (const [id, w] of fresh) works[id] = [...new Set([...(works[id] ?? []), w])];
  try {
    localStorage.setItem(KEY, JSON.stringify({ gameId, turn: turnOf(v), works } satisfies Stored));
  } catch {
    /* only the film misses the scene */
  }
}
