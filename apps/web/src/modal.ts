import type { RegionKey } from '@power-tycoon/engine';
import { registerScenes } from './scene/index.js';
import { countUp } from './sound.js';
import { $ } from './state.js';

export let modalLocked = false;

/**
 * Opens the dialog with `html`. A `minigame` dialog has one fixed frame for all minigames (width, minimum
 * height, top edge), so a flow of several minigames does not jump; a following minigame replaces the content
 * of the open dialog. A `backdrop` region fills the screen behind the dialog (start screen). `cls` is an extra
 * class: the look of a minigame or the final report.
 */
export function openModal(
  html: string,
  o: { wide?: boolean; locked?: boolean; minigame?: boolean; backdrop?: RegionKey; cls?: string } = {},
): void {
  const c = $('#mcard')!;
  c.className =
    'mcard' + (o.wide || o.minigame ? ' wide' : '') + (o.minigame ? ' mg' : '') + (o.cls ? ' ' + o.cls : '');
  c.innerHTML = html;
  const m = $('#modal')!;
  setBackdrop(m, o.backdrop);
  m.classList.toggle('start', !!c.querySelector('.startcard'));
  m.hidden = false;
  modalLocked = !!o.locked;
  // a new dialog starts at its top, even if the previous one was scrolled or its first button sits at the bottom
  m.scrollTop = 0;
  const f = c.querySelector<HTMLElement>('input,button');
  f?.focus({ preventScroll: true });
  registerScenes();
  countUp(c);
}

/** The full-screen landscape behind the dialog; it keeps running while the dialog's content changes. */
function setBackdrop(m: HTMLElement, region?: RegionKey): void {
  const old = m.querySelector<HTMLCanvasElement>('canvas.backdrop');
  if (old && old.dataset.scene === region) return;
  old?.remove();
  if (!region) return;
  const cv = document.createElement('canvas');
  cv.className = 'backdrop';
  cv.dataset.scene = region;
  cv.dataset.backdrop = '';
  cv.setAttribute('aria-hidden', 'true');
  m.prepend(cv);
}

export function closeModal(): void {
  const m = $('#modal')!;
  m.hidden = true;
  setBackdrop(m);
  $('#mcard')!.innerHTML = '';
  modalLocked = false;
}

export const modalOpen = (): boolean => !$('#modal')!.hidden;

let toastT: ReturnType<typeof setTimeout> | undefined;
export function toast(t: string): void {
  const el = $('#toast')!;
  el.textContent = t;
  el.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (el.hidden = true), 2600);
}
