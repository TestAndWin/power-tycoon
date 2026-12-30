/** The move into a better headquarters: the van leaves the old building and arrives at the new one. */
import type { HqLevel } from '@power-tycoon/engine';
import { esc } from '../format.js';
import { readPlayerColors } from '../players.js';
import { drawHq } from '../scene/hq.js';
import { SND } from '../sound.js';
import { RMO } from '../state.js';
import { HQ_TEXT } from '../texts.js';
import { confetti, once, setCap, shot } from './cine.js';

/** The van leaves, the new building stands in view, the van has arrived. */
const CUT = 2.0,
  ARRIVED = 3.6,
  END = 6.8;

export function playMove(level: HqLevel, name: string): Promise<void> {
  if (RMO || level === 0) return Promise.resolve();
  const old = (level - 1) as HqLevel,
    col = readPlayerColors()[0] ?? '#2f5bd3',
    at = once();
  return shot(
    `<div class="cine-stage"><canvas class="cine-cv" aria-hidden="true"></canvas><div class="cine-cap"><span class="label" data-k>Umzug</span><h2 data-t>Kisten packen …</h2><p data-s>Auf Wiedersehen, ${esc(HQ_TEXT[old].name)}!</p></div></div>`,
    END,
    (s, el) => {
      const cv = el.querySelector('canvas')!,
        c = cv.getContext('2d'),
        d = Math.min(2, window.devicePixelRatio || 1),
        W = cv.clientWidth,
        H = cv.clientHeight;
      if (!c || !W) return;
      if (cv.width !== Math.round(W * d)) {
        cv.width = Math.round(W * d);
        cv.height = Math.round(H * d);
      }
      c.setTransform(d, 0, 0, d, 0, 0);
      const first = s < CUT,
        roll = Math.min(1, Math.max(0, (s - CUT) / (ARRIVED - CUT)));
      drawHq(c, W, H, {
        level: first ? old : level,
        col,
        name: first ? '' : s > ARRIVED + 0.3 ? name : '',
        t: s,
        // the windows light up one after the other once the boxes are in
        lights: first ? 0.3 * (1 - s / CUT) : Math.min(1, Math.max(0, (s - ARRIVED) / 1.6)),
        base: 0.72,
        van: first ? (s < 0.7 ? 0.45 : 0.45 + ((s - 0.7) / 1.3) ** 2 * 0.8) : -0.2 + (1 - (1 - roll) ** 2) * 1.05,
        dusk: !first,
      });
      // a short fade at the cut
      const f = Math.abs(s - CUT) / 0.25;
      if (f < 1) {
        c.fillStyle = `rgba(42,32,22,${1 - f})`;
        c.fillRect(0, 0, W, H);
      }
      at(s, 0.2, () => SND.clank());
      at(s, 0.8, () => SND.whoosh());
      at(s, CUT, () => setCap(el, 'Neue Adresse', HQ_TEXT[level].name, ''));
      at(s, ARRIVED, () => SND.stamp());
      at(s, ARRIVED + 0.4, () => {
        SND.ok();
        setCap(el, null, `Willkommen ${HQ_TEXT[level].at}!`, HQ_TEXT[level].desc);
        confetti(el, 3);
      });
    },
  );
}
