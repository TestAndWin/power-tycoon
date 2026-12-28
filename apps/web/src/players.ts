/** How players are marked in the UI and the scenes. */
import { rivalProfile } from '@power-tycoon/engine';
import { S } from './state.js';

/** CSS colour of a player (`--c0` … `--c3`). */
export const playerColor = (id: number): string => `var(--c${id})`;

/** Letter on a player's flag and labels: ★ for the human, else the company's initial. */
export const playerMark = (pid: number): string => {
  if (pid === 0) return '★';
  // without a game (start screen) the rivals' usual names
  const name = S.view?.players[pid]?.name ?? rivalProfile(pid).name;
  return (name.trim()[0] || '?').toUpperCase();
};

/** The player colours as hex values from the CSS (for canvas drawings and standalone SVG images). */
export function readPlayerColors(): string[] {
  const fallback = ['#2f5bd3', '#d0532f', '#13897c', '#c4900f'];
  if (typeof getComputedStyle !== 'function') return fallback;
  const cs = getComputedStyle(document.documentElement);
  return fallback.map((f, i) => cs.getPropertyValue('--c' + i).trim() || f);
}
