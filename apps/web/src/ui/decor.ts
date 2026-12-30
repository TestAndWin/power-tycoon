/** The tray under the office with the choices for its decoration (kept in this browser, no effect on the game). */
import { HQ_TEXT, DECOR_TEXT } from '../texts.js';
import { DECOR, DECOR_KEYS, decorAt } from '../prefs.js';
import { UI } from '../state.js';
import { V } from './common.js';

export function decorTray(): string {
  const hq = V().me.hq;
  if (!UI.decorating) return '<button class="btn small decorbtn" data-act="decorate">Einrichten</button>';
  const now = decorAt(hq);
  const rows = DECOR_KEYS.map(
    (k) =>
      `<div class="drow" role="group" aria-label="${DECOR_TEXT[k].name}"><span class="label">${DECOR_TEXT[k].name}</span>${DECOR[
        k
      ]
        .map((o) => {
          const locked = o.hq > hq,
            name = DECOR_TEXT[k].options[o.k]!;
          return `<button class="swatch" data-act="decor" data-v="${k}|${o.k}" aria-pressed="${now[k] === o.k}" ${locked ? 'disabled' : ''} title="${locked ? `Ab Firmensitz „${HQ_TEXT[o.hq].name}“` : name}"><i style="${o.col ? `background:${o.col}` : ''}"${o.col ? '' : ' class="none"'}></i><span>${name}</span>${locked ? '<em aria-hidden="true">🔒</em>' : ''}</button>`;
        })
        .join('')}</div>`,
  ).join('');
  return `<section class="decortray" aria-label="Büro einrichten"><header><h3>Büro einrichten</h3><button class="btn small" data-act="decorate">Fertig</button></header>${rows}</section>`;
}
