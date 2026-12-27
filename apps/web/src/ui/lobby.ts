/** Lobby tab: spy on rivals, choose a trick and a target, protect yourself with detectives. */
import { DETECTIVE_KEYS, TRICK_KEYS, trickTargetIds, type PlayerSummary } from '@power-tycoon/engine';
import { esc, money, turnStr } from '../format.js';
import { UI } from '../state.js';
import { DEPT_TEXT, DETECTIVE_TEXT, detectivesText, GRADE_TEXT, PLANT_NAME, siteName, TRICK_TEXT } from '../texts.js';
import { btn, disabledUnless, fundsHint, help, optionFor, V } from './common.js';
import { crest } from './companies.js';

/** A small labelled meter for a share (chance, protection). */
const meter = (label: string, x: number): string =>
  `<span class="meter"><span>${label}</span><b>${Math.round(x * 100)} %</b><i><u style="width:${x * 100}%"></u></i></span>`;

function spyRow(p: PlayerSummary): string {
  const v = V(),
    I = p.intel;
  const fact = (k: string, val: string) => `<span><span class="k">${k}:</span> ${val}</span>`;
  // the file on the rival: a compact sheet with the report, or one redacted line without it
  const facts = I
    ? `<div class="secret"><span class="conf">VERTRAULICH</span><div class="spyfacts">${[
        fact('Gültig bis', turnStr(v.startYear, I.until)),
        fact('Lieferverträge', String(I.contracts.length)),
        fact(
          'Vorstand',
          I.board.length
            ? I.board.map((e) => DEPT_TEXT[e.dept].short + ' (' + GRADE_TEXT[e.grade] + ')').join(', ')
            : 'niemand',
        ),
        fact('Schutz', detectivesText(I.detectives)),
        fact('Tricks frei', String(I.tricksLeft)),
      ].join('')}</div></div>`
    : '<div class="secret redacted"><span class="conf">VERTRAULICH</span><span>Verträge <span class="redact" style="width:2.5em"></span></span><span>Vorstand <span class="redact" style="width:4em"></span></span><span>Schutz <span class="redact" style="width:3em"></span></span></div>';
  const spy = { type: 'spy', targetId: p.id } as const;
  return `<li class="spyrow"><div class="spyhead">${crest(p.id, 22)}<b>${esc(p.name)}</b>${
    I
      ? '<span class="chip good">Bericht liegt vor</span>'
      : `<button class="btn small" data-act="spy" data-v="${p.id}" ${disabledUnless(spy)}><span>Spion schicken</span><small>${money(v.constants.spyCost, true)}</small></button>`
  }</div>${facts}</li>`;
}

function detectives(): string {
  const v = V(),
    mine = v.me.detectives;
  const status = mine
    ? `<p style="margin:0"><span class="chip good">Aktiv</span> ${DETECTIVE_TEXT[mine.level].name} schützt dich noch ${mine.left} Quartal${mine.left > 1 ? 'e' : ''}.</p>`
    : '<p class="muted" style="margin:0">Keine Detektei unter Vertrag. Tricks und Spione der Konkurrenz treffen dich ungeschützt.</p>';
  const offers = DETECTIVE_KEYS.map((k) => {
    const D = v.detectives[k],
      opt = optionFor({ type: 'hireDetectives', level: k });
    if (!opt) return '';
    const label = mine?.level === k ? 'Unter Vertrag' : 'Beauftragen';
    return `<div class="sabopt agency"><b>${DETECTIVE_TEXT[k].name}</b><span class="mono">${v.constants.detectiveQuarters} Quartale Schutz</span>${meter('Schutz vor Tricks', 1 - D.shield)}${meter('Täter enttarnt', D.catchFailed)}${btn('hire', k, label, opt, { cls: 'small' })}</div>`;
  }).join('');
  // a greyed-out agency says why: the cheapest one that the cash does not cover
  const poor = DETECTIVE_KEYS.find(
    (k) => optionFor({ type: 'hireDetectives', level: k })?.error === 'insufficientFunds',
  );
  const hint = poor ? fundsHint(optionFor({ type: 'hireDetectives', level: poor }), DETECTIVE_TEXT[poor].name) : '';
  return `<section class="panel stack"><div class="phead"><h3>Detektive</h3></div>${status}${offers ? `<div class="sab two">${offers}</div>` : ''}${hint}${help('Was bringen Detektive?', `${DETECTIVE_TEXT.basic.name}: ${DETECTIVE_TEXT.basic.desc}<br>${DETECTIVE_TEXT.pro.name}: ${DETECTIVE_TEXT.pro.desc}<br>Enttarnt werden vor allem Täter, deren Trick scheitert – manchmal auch nach einem Erfolg.`)}</section>`;
}

export function vLobby(): string {
  const v = V(),
    T = v.tricks[UI.trick],
    ts = trickTargetIds(v, UI.trick)
      .map((id) => v.sites.find((s) => s.id === id)!)
      .filter(Boolean);
  if (UI.target && !ts.find((x) => x.id === UI.target)) UI.target = '';
  const opts = ts
    .map(
      (x) =>
        `<option value="${x.id}" ${UI.target === x.id ? 'selected' : ''}>${siteName(x)} · ${PLANT_NAME[x.type!]} · ${esc(v.players[x.owner]!.name)}${v.players[x.owner]!.intel ? '' : ' (kein Bericht)'}</option>`,
    )
    .join('');
  const target = v.sites.find((s) => s.id === UI.target);
  const noReport =
    !!target && optionFor({ type: 'lobby', trick: UI.trick, siteId: target.id })?.error === 'noSpyReport';
  const rivals = v.players.filter((p) => p.id !== v.playerId && !p.out);
  // two columns: what you do (tricks, detectives) and what you know (espionage, risk)
  return `<div class="grid g2 lobby"><div class="stack"><section class="panel stack">
    <div class="phead"><h2>Lobby & Tricks</h2><span class="muted">${v.me.tricksLeft} Aktionen in diesem Quartal übrig</span></div>
    <div class="sab">${TRICK_KEYS.map((k) => `<button class="sabopt" aria-pressed="${UI.trick === k}" data-act="trick" data-v="${k}"><b>${TRICK_TEXT[k].name}</b><span class="mono">${money(v.tricks[k].cost, true)}</span>${meter('Chance', v.tricks[k].chance)}</button>`).join('')}</div>
    <p class="picked">${TRICK_TEXT[UI.trick].desc}</p>
    <label for="trickTarget" class="label">Ziel</label>
    <select id="trickTarget" data-act="trickTarget">${ts.length ? '<option value="">Projekt wählen …</option>' + opts : '<option value="">Gerade kein passendes Ziel</option>'}</select>
    ${noReport ? `<p class="hint">Über ${esc(v.players[target!.owner]!.name)} liegt kein Spionagebericht vor – erst einen Spion schicken.</p>` : ''}
    <div class="row"><button class="btn primary big" data-act="doTrick" ${UI.target ? disabledUnless({ type: 'lobby', trick: UI.trick, siteId: UI.target }) : 'disabled'}>Auftrag vergeben · ${money(T.cost, true)}</button></div>
  </section>${detectives()}</div><div class="stack"><section class="panel stack"><div class="phead"><h3>Spionage</h3><span class="muted">${money(v.constants.spyCost, true)} · ${v.constants.spyQuarters} Quartale gültig</span></div>
    <ul class="list spylist">${rivals.map(spyRow).join('')}</ul>
    ${help('Was liefert ein Spion?', 'Standortdaten, Wirkungsgrade, Genehmigungsstände und Lieferverträge eines Konzerns. Ohne Bericht ist keine Lobby-Aktion gegen ihn möglich. Detektive des Ziels können den Spion enttarnen.')}
  </section><section class="panel stack"><h3>Wenn du auffliegst</h3>
    <div class="tw"><table class="t"><thead><tr><th>Trick</th><th class="r">Strafe</th><th class="r">ans Opfer</th></tr></thead><tbody>${TRICK_KEYS.map((k) => `<tr><td>${TRICK_TEXT[k].name}</td>${v.tricks[k].fine || v.tricks[k].damages ? `<td class="r num">${money(v.tricks[k].fine, true)}</td><td class="r num">${money(v.tricks[k].damages, true)}</td>` : '<td class="r" colspan="2"><span class="chip good">legal</span></td>'}</tr>`).join('')}</tbody></table></div>
    ${help('Wie schütze ich mich und mein Netz?', 'Hat das Ziel Detektive, gelingen Tricks seltener und Täter fliegen öfter auf. Ganz ohne Risiko hilft eine Netzreservierung unter Standorte: Wer die Kapazität hat, bekommt den Anschluss.')}</section></div></div>`;
}
