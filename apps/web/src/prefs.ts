/** Personal settings of this browser (volumes, quarter film, office decoration). They never touch the game state. */
import type { HqLevel } from '@power-tycoon/engine';

export interface Decor {
  wall: string;
  desk: string;
  plant: string;
  lamp: string;
  pet: string;
}
export interface Prefs {
  /** Volumes 0..1. */
  music: number;
  ambience: number;
  effects: number;
  /** Show the film of the quarter before the report. */
  film: boolean;
  decor: Decor;
}

export const DECOR_KEYS = ['wall', 'desk', 'plant', 'lamp', 'pet'] as const;
export type DecorKey = (typeof DECOR_KEYS)[number];
export interface DecorOption {
  k: string;
  /** Colour in the drawing and on the swatch; null: the one that comes with the room. */
  col: string | null;
  /** Headquarters level from which it can be chosen. */
  hq: HqLevel;
}
/** Decoration of the office: purely cosmetic, a better headquarters unlocks more. The first option is the default. */
export const DECOR: Record<DecorKey, DecorOption[]> = {
  wall: [
    { k: 'std', col: null, hq: 0 },
    { k: 'sage', col: '#9db694', hq: 0 },
    { k: 'terra', col: '#d99a76', hq: 1 },
    { k: 'night', col: '#5d7391', hq: 2 },
  ],
  desk: [
    { k: 'std', col: null, hq: 0 },
    { k: 'birch', col: '#dcbf8d', hq: 0 },
    { k: 'mahogany', col: '#7b3320', hq: 1 },
    { k: 'slate', col: '#46505a', hq: 2 },
  ],
  plant: [
    { k: 'std', col: '#4d8f4f', hq: 0 },
    { k: 'cactus', col: '#5c9a62', hq: 0 },
    { k: 'palm', col: '#6aa84a', hq: 1 },
  ],
  lamp: [
    { k: 'std', col: '#2f6b4f', hq: 0 },
    { k: 'red', col: '#b5402c', hq: 0 },
    { k: 'blue', col: '#2f5bd3', hq: 1 },
    { k: 'brass', col: '#d9a83a', hq: 2 },
  ],
  pet: [
    { k: 'none', col: null, hq: 0 },
    { k: 'dog', col: '#b9783f', hq: 0 },
    { k: 'cat', col: '#6d6a72', hq: 1 },
    { k: 'gull', col: '#f4f4f0', hq: 2 },
  ],
};

const KEY = 'wattmogul-prefs';
const DEFAULTS: Prefs = {
  music: 0.4,
  ambience: 0.5,
  effects: 1,
  film: true,
  decor: { wall: 'std', desk: 'std', plant: 'std', lamp: 'std', pet: 'none' },
};

const vol = (x: unknown, def: number): number =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : def;

/** Stored settings with defaults for everything missing or broken. */
export function parsePrefs(json: string | null): Prefs {
  let o: Partial<Prefs> = {};
  try {
    const p: unknown = JSON.parse(json ?? '{}');
    if (p && typeof p === 'object') o = p as Partial<Prefs>;
  } catch {
    /* broken entry: defaults */
  }
  const decor = { ...DEFAULTS.decor };
  for (const k of DECOR_KEYS) {
    const v = o.decor?.[k];
    if (DECOR[k].some((d) => d.k === v)) decor[k] = v!;
  }
  return {
    music: vol(o.music, DEFAULTS.music),
    ambience: vol(o.ambience, DEFAULTS.ambience),
    effects: vol(o.effects, DEFAULTS.effects),
    film: typeof o.film === 'boolean' ? o.film : DEFAULTS.film,
    decor,
  };
}

const read = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const PREFS: Prefs = parsePrefs(read());
export function savePrefs(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(PREFS));
  } catch {
    /* ignore */
  }
}

/** The chosen decoration in a headquarters of level `hq`: what is still locked there falls back to the default. */
export function decorAt(hq: HqLevel, chosen: Decor = PREFS.decor): Decor {
  const out = { ...chosen };
  for (const k of DECOR_KEYS) if ((DECOR[k].find((d) => d.k === chosen[k])?.hq ?? 0) > hq) out[k] = DECOR[k][0]!.k;
  return out;
}
export const decorColor = (k: DecorKey, v: string): string | null => DECOR[k].find((d) => d.k === v)?.col ?? null;
