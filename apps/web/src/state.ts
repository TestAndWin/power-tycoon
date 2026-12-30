import type { Mood } from './ui/companies.js';
import type { PlantSize, PlayerView, QuarterReport, TrickType } from '@power-tycoon/engine';
import type { StoredGame } from './api.js';

/** UI state (legacy `UI`). */
export const UI = {
  tab: 'overview',
  region: 'nd' as PlayerView['sites'][number]['r'],
  sel: null as string | null,
  trick: 'klage' as TrickType,
  /** Plant size for new permits. */
  size: 'std' as PlantSize,
  target: '',
  confirm: null as string | null,
  /** Desktop: the area opened from the office (a key as in `tab`), null = the office. */
  folder: null as string | null,
  /** Desktop: the areas the open one was reached from, the last one is where "back" leads. */
  trail: [] as string[],
  /** Phone: the sheet with the areas that have no place of their own in the bottom bar is open. */
  more: false,
  /** Map table: close-up of the selected plot. */
  near: false,
  /** The office is being decorated: the tray with the choices is open. */
  decorating: false,
};

/** Current game: the last view from the server replaces the legacy global `G`. */
export const S = {
  view: null as PlayerView | null,
  game: null as StoredGame | null,
  busy: false,
  /** The last quarterly report of this session (bookings on the bank statement). */
  report: null as QuarterReport | null,
  /** Latest moves of each rival (newest first), collected from the quarterly reports of this session. */
  rivalMoves: {} as Record<number, { d: string; text: string }[]>,
  /** A rival CEO on the phone (after a confrontation or an overtaking), until the player hangs up. */
  call: null as { pid: number; kind: 'overtook' | 'duelWon' | 'caught' | 'tricked' } | null,
  /** How each rival CEO looks right after the last quarter (grin after a blow against the player, sad when caught). */
  mood: {} as Record<number, Mood>,
};

/** Phone layout: a bottom bar instead of the office with its objects. */
export const isPhone = (): boolean => typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;

export const $ = <T extends HTMLElement = HTMLElement>(s: string): T | null => document.querySelector<T>(s);
export const RMO = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
