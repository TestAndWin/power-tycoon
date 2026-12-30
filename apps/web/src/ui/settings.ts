/** Settings of this browser: volumes and the film of the quarter. */
import { openModal } from '../modal.js';
import { PREFS } from '../prefs.js';
import { SND } from '../sound.js';

const slider = (k: 'music' | 'ambience' | 'effects', label: string, hint: string): string =>
  `<label class="slider"><span><b>${label}</b><small class="muted">${hint}</small></span><input type="range" min="0" max="100" step="5" data-pref="${k}" value="${Math.round(PREFS[k] * 100)}"></label>`;

export function showSettings(): void {
  openModal(`<h2>Einstellungen</h2>
    ${SND.on ? '' : '<p class="hint">Der Ton ist gerade ganz aus. <button class="btn small" data-act="soundOn">Ton einschalten</button></p>'}
    ${slider('music', 'Musik', 'Ruhige Stücke mit langen Pausen. Die Stimmung folgt deiner Lage.')}
    ${slider('ambience', 'Umgebung', 'Wind, Wellen und Tiere der Region auf dem Kartentisch.')}
    ${slider('effects', 'Effekte', 'Klicks, Stempel, Münzen und Alarme.')}
    <label class="check"><input type="checkbox" data-pref="film" ${PREFS.film ? 'checked' : ''}> Quartalsfilm vor dem Bericht zeigen</label>
    <div class="foot"><button class="btn primary" data-act="closeModal">Fertig</button></div>`);
}
