/** Keeps the text behind an (i) inside its card: the card scrolls and would cut off whatever sticks out. */

const GAP = 6;

/** Visible box around `el`: the viewport, cut by every scrolling or clipping ancestor. */
function visibleBox(el: Element): { l: number; t: number; r: number; b: number } {
  const box = { l: 0, t: 0, r: document.documentElement.clientWidth, b: window.innerHeight };
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).overflow === 'visible') continue;
    const c = p.getBoundingClientRect();
    box.l = Math.max(box.l, c.left + p.clientLeft);
    box.t = Math.max(box.t, c.top + p.clientTop);
    box.r = Math.min(box.r, c.left + p.clientLeft + p.clientWidth);
    box.b = Math.min(box.b, c.top + p.clientTop + p.clientHeight);
  }
  return box;
}

/** Where the tip goes along one axis: at `want`, moved just far enough to stay between `min` and `max`. */
export const keepInside = (want: number, size: number, min: number, max: number): number =>
  Math.max(min, Math.min(want, max - size));

function place(info: HTMLElement): void {
  const tip = info.querySelector<HTMLElement>('.tip');
  if (!tip) return;
  const box = visibleBox(info),
    at = info.getBoundingClientRect();
  tip.style.maxWidth = `${Math.min(260, box.r - box.l - 2 * GAP)}px`;
  const { width, height } = tip.getBoundingClientRect();
  if (!width) return;
  const x = keepInside(at.right + 8 - width, width, box.l + GAP, box.r - GAP),
    below = at.bottom + GAP,
    above = at.top - GAP - height,
    // above the (i) only when there is no room below but enough on top
    y = below + height > box.b - GAP && above >= box.t + GAP ? above : below;
  tip.style.right = 'auto';
  tip.style.left = `${x - at.left - info.clientLeft}px`;
  tip.style.top = `${y - at.top - info.clientTop}px`;
}

export function initTips(): void {
  for (const type of ['pointerover', 'focusin'])
    document.addEventListener(type, (e) => {
      const info = (e.target as Element | null)?.closest?.<HTMLElement>('.info');
      if (info) place(info);
    });
}
