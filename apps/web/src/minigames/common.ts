/** Building blocks shared by the minigames: canvas setup, animation loop, key handling, result box. */
import { SND } from '../sound.js';
import { $ } from '../state.js';

/**
 * Head of a minigame: what object the player looks at (`kicker`), the title, something on the right and the
 * rules in up to three short steps, each with a sign (a symbol or a number).
 */
export const gameHead = (kicker: string, title: string, side: string, steps: [string, string][]): string =>
  `<header class="mghead"><div><span class="label">${kicker}</span><h2>${title}</h2></div>${side}</header>
  <ol class="steps">${steps.map(([sign, text]) => `<li><i aria-hidden="true">${sign}</i><span>${text}</span></li>`).join('')}</ol>`;

/** Canvas of W × H CSS pixels, sharp on high-density screens. */
export function setupCanvas(cv: HTMLCanvasElement, W: number, H: number): CanvasRenderingContext2D {
  const d = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * d;
  cv.height = H * d;
  const c = cv.getContext('2d')!;
  c.setTransform(d, 0, 0, d, 0, 0);
  return c;
}

/**
 * Calls `frame(t, dt)` on every animation frame (dt in seconds, at most 0.05) until stopped. When the tab goes
 * to the background the game pauses (dt 0) until the player continues on the pause card.
 */
export function animate(frame: (t: number, dt: number) => void): {
  stop: () => void;
  resetClock: () => void;
  paused: () => boolean;
} {
  let last = performance.now(),
    raf = 0,
    paused = false;
  const tick = (t: number) => {
    const dt = paused ? 0 : Math.min(0.05, (t - last) / 1000);
    last = t;
    frame(t, dt);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  let card: HTMLElement | null = null;
  const onHide = () => {
    if (!document.hidden || paused) return;
    paused = true;
    card = document.createElement('div');
    card.className = 'stack mgresult';
    card.innerHTML =
      '<div class="row"><span class="chip">Pause</span><h3>Kurz unterbrochen</h3></div><p class="muted" style="margin:0">Das Minispiel wartet, solange das Fenster im Hintergrund ist.</p><div class="foot"><button class="btn primary">Weiter</button></div>';
    $('#mcard')!.appendChild(card);
    card.querySelector('button')!.onclick = () => {
      card?.remove();
      card = null;
      last = performance.now();
      paused = false;
    };
  };
  document.addEventListener('visibilitychange', onHide);
  return {
    stop: () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onHide);
      card?.remove();
    },
    resetClock: () => (last = performance.now()),
    paused: () => paused,
  };
}

/** Registers window key handlers; the returned function removes them again. */
export function listenKeys(handlers: {
  keydown?: (e: KeyboardEvent) => void;
  keyup?: (e: KeyboardEvent) => void;
}): () => void {
  if (handlers.keydown) window.addEventListener('keydown', handlers.keydown);
  if (handlers.keyup) window.addEventListener('keyup', handlers.keyup);
  return () => {
    if (handlers.keydown) window.removeEventListener('keydown', handlers.keydown);
    if (handlers.keyup) window.removeEventListener('keyup', handlers.keyup);
  };
}

/**
 * Shows the outcome as a card over the minigame, so the dialog keeps its height. "Weiter" calls `done`; the
 * dialog stays open until the server answered (it closes it, or the next minigame replaces the content).
 */
export function resultBox(ok: boolean, title: string, text: string, done: () => void, label?: string): void {
  const box = document.createElement('div');
  box.className = 'stack mgresult';
  if (ok) SND.ok();
  else SND.fail();
  box.innerHTML =
    '<div class="row"><span class="chip ' +
    (ok ? 'good' : 'bad') +
    '">' +
    (label || (ok ? 'Erfolg' : 'Fehlschlag')) +
    '</span><h3>' +
    title +
    '</h3></div><p class="muted" style="margin:0">' +
    text +
    '</p><div class="foot"><button class="btn primary" id="mgDone">Weiter</button></div>';
  $('#mcard')!.appendChild(box);
  const b = $<HTMLButtonElement>('#mgDone')!;
  b.focus();
  b.onclick = () => {
    b.disabled = true;
    done();
  };
}

/**
 * Ends an animated minigame: hides the controls (`#mgCtl`, keeping their space), lets the last frames play
 * for `delay` ms, then stops the animation and shows the result.
 */
export function finishAnimated(
  loop: { stop: () => void },
  delay: number,
  ok: boolean,
  title: string,
  text: string,
  done: () => void,
): void {
  $('#mgCtl')!.style.visibility = 'hidden';
  setTimeout(() => {
    loop.stop();
    resultBox(ok, title, text, done);
  }, delay);
}
