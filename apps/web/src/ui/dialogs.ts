/** Dialogs: quarterly report, end of game, start screen and "plant built". */
import {
  GAME_YEAR_OPTIONS,
  GAME_YEARS,
  isConfrontation,
  rivalProfile,
  START_YEAR,
  type QuarterReport,
  type RegionKey,
  type RivalActionLog,
  type SiteView,
} from '@power-tycoon/engine';
import { esc, eur, money, mwh, qStr, quarterLabel, tons } from '../format.js';
import { openModal } from '../modal.js';
import { playerColor } from '../players.js';
import { SND } from '../sound.js';
import { RMO, S, UI } from '../state.js';
import {
  GAME_LENGTH_TEXT,
  PLANT_NAME,
  partialText,
  REGION_TEXT,
  reportEventText,
  reportLineText,
  rivalActionText,
  rivalSummaryText,
  RIVAL_TEXT,
  DUEL_HINT,
} from '../texts.js';
import { disabledUnless, LOGO, optionFor, V } from './common.js';
import { drawChart } from './chart.js';
import { assistantPortrait, crest, execPortrait, portrait } from './companies.js';
import { carsText, climateBonus, turningPoints } from './final.js';
import { isBusy } from '../scene/showcase.js';
import { biggestRegion } from './moments.js';
import { byRank } from './rivals.js';

/** Events shown at once in the report; the rest is folded. */
const TOP_EVENTS = 4;
const URGENCY = { bad: 0, warn: 1, good: 2, info: 3 };

/** The quarterly report in three steps: the result, what mattered, then the rivals; the accounts are folded. */
export function showReport(rep: QuarterReport, rivals: RivalActionLog[]): void {
  const v = V();
  const lines = rep.lines
    .map(
      (l) =>
        `<span>${esc(reportLineText(l))}</span><span class="v ${l.amount < 0 ? 'down' : ''}">${money(l.amount)}</span>`,
    )
    .join('');
  const br = biggestRegion(v, UI.region);
  const evs = rep.events
    .map((e) => reportEventText(v, e))
    .filter((e) => !!e)
    .sort((a, b) => URGENCY[a.kind] - URGENCY[b.kind]);
  const ev = evs.map(
    (e) =>
      `<li><span class="chip${e.kind === 'info' ? '' : ' ' + e.kind}">${{ bad: 'Achtung', warn: 'Ereignis', good: 'Gut', info: 'Info' }[e.kind]}</span><span>${e.text}</span></li>`,
  );
  const more = ev.length - TOP_EVENTS;
  const events = ev.length
    ? `<ul class="list">${ev.slice(0, TOP_EVENTS).join('')}</ul>${more > 0 ? `<details class="help"><summary><i aria-hidden="true">+</i>${more} weitere Meldung${more > 1 ? 'en' : ''}</summary><ul class="list">${ev.slice(TOP_EVENTS).join('')}</ul></details>` : ''}`
    : '<p class="muted">Ein ruhiges Quartal ohne besondere Ereignisse.</p>';
  const delta = rep.endCash - rep.startCash,
    income = rep.lines.reduce((a, l) => a + Math.max(0, l.amount), 0),
    costs = rep.lines.reduce((a, l) => a - Math.min(0, l.amount), 0),
    top = Math.max(1, income, costs);
  const bar = (label: string, n: number, cls: string) =>
    `<div class="bar"><span>${label}</span><i class="${cls}" style="width:${(n / top) * 100}%"></i><span class="mono">${money(n, true)}</span></div>`;
  openModal(`<div class="banner"><canvas data-scene="${br}" data-mini="1" aria-hidden="true"></canvas><div class="bcap"><span class="label">Vorstandssitzung</span><h2>${qStr(rep.year, rep.q)}</h2></div></div>
    <section class="result"><div class="${delta < 0 ? 'down' : 'up'}"><span class="label">${delta < 0 ? 'Verlust' : 'Gewinn'} im Quartal</span><b data-count="${delta}">${money(delta)}</b></div>
      <div class="bars">${bar('Einnahmen', income, 'in')}${bar('Ausgaben', costs, 'out')}</div></section>
    <div class="figs"><span><span class="label">Kasse</span><b>${money(rep.endCash, true)}</b></span><span><span class="label">Erzeugung</span><b data-count="${rep.gen}" data-fmt="mwh">${mwh(rep.gen)}</b></span><span><span class="label">Börsenpreis</span><b>${eur(rep.price)}</b></span></div>
    <details class="help"><summary><i aria-hidden="true">€</i>Abrechnung im Einzelnen</summary><div class="rep">${lines}<span class="sum">Veränderung Kasse</span><span class="v sum ${delta < 0 ? 'down' : 'up'}">${money(delta)}</span></div></details>
    <section><div class="meeting"><h3>Was wichtig war</h3>${v.me.board.map((e) => execPortrait(e.dept, e.grade, 30)).join('') || assistantPortrait(30)}</div>${events}</section>
    <section><h3>Züge der Konkurrenz</h3>${compLog(rivals)}</section><div class="foot sticky"><button class="btn primary" data-act="closeReport">Weiter</button></div>`);
  animateRivals();
  if (evs.some((e) => e.kind === 'bad')) SND.alarm();
  else if (delta >= 0) SND.coin();
  else SND.report();
}
/** One line per rival with its counted moves (all of them when unfolded); confrontations stay in view. */
function compLog(rivals: RivalActionLog[]): string {
  const v = V();
  const rows = rivals.flatMap((r) => {
    const moves = r.events.flatMap((e) => {
      const t = rivalActionText(v, e);
      return t ? [{ t, hit: isConfrontation(e) }] : [];
    });
    if (!moves.length) return [];
    const hits = moves.filter((m) => m.hit),
      quiet = moves.filter((m) => !m.hit);
    return `<li class="rv" style="--oc:${playerColor(r.playerId)}">${portrait(r.playerId, 34, hits.length ? (S.mood[r.playerId] ?? null) : null)}<div>
      ${quiet.length ? `<details><summary><b>${esc(v.players[r.playerId]!.name)}</b><span class="muted">${rivalSummaryText(r.events)}</span></summary><ul>${quiet.map((m) => `<li>${m.t}</li>`).join('')}</ul></details>` : `<b>${esc(v.players[r.playerId]!.name)}</b>`}
      ${hits.map((m) => `<p class="hitline">${m.t}</p>`).join('')}</div></li>`;
  });
  return rows.length ? `<ul class="list" id="compList">${rows.join('')}</ul>` : '<p class="muted">Ruhiges Quartal.</p>';
}
/** Shows the rivals one after the other. */
function animateRivals(): void {
  if (RMO) return;
  document.querySelectorAll<HTMLElement>('#compList > li.rv').forEach((li, i) => {
    li.classList.add('hidden-rv');
    setTimeout(() => li.classList.remove('hidden-rv'), 250 + i * 280);
  });
}
/** The final report: result, net worth over the years with the player's turning points, ranking and CO₂. */
export function showEnd(): void {
  const v = V();
  const reason =
    {
      time: 'Die Zeit ist um.',
      monopoly: 'Alle Konkurrenten sind insolvent!',
      bankrupt: 'Dein Konzern ist insolvent.',
    }[v.over as string] ?? '';
  const rank = v.players.slice().sort(byRank),
    broke = v.over === 'bankrupt',
    won = !broke && rank[0]!.human,
    P = v.players[v.playerId]!,
    points = turningPoints(v),
    bonus = (id: number) => climateBonus(v, id);
  const cards = rank
    .map(
      (p, i) =>
        `<li style="--oc:var(--c${p.id})"><span class="muted small">${i + 1}. Platz</span><b>${crest(p.id, 20)}<span>${esc(p.name)}</span></b><span class="mono">${p.out ? 'insolvent' : money(p.worth, true)}</span><small>${tons(p.co2)} CO₂${bonus(p.id) ? ` · Bonus ${money(bonus(p.id), true)}` : ''}</small></li>`,
    )
    .join('');
  openModal(
    `<header class="finhead ${won ? '' : broke ? 'lost' : 'plain'}"><div><span class="label">Abschlussbericht ${v.startYear}–${v.endYear - 1}</span><h2>${won ? 'Du führst die Energiewende an!' : 'Spielende'}</h2><p>${reason} ${broke ? '' : `${esc(P.name)} landet auf Platz ${rank.indexOf(P) + 1} von ${rank.length}.`}</p></div><b class="mono">${broke ? 'insolvent' : money(P.worth, true)}</b></header>
    <div class="fingrid"><section><h3>Vermögen der Konzerne</h3><div class="chart" data-chart="worth" data-marks="${JSON.stringify(points.map((p) => p.i))}"></div></section>
    ${points.length ? `<section><h3>Deine Wendepunkte</h3><ol class="turning">${points.map((p, k) => `<li class="${p.kind}"><i aria-hidden="true">${k + 1}</i><span><small>${quarterLabel(v.startYear, p.i)}</small>${esc(p.text)}</span></li>`).join('')}</ol></section>` : ''}</div>
    <ol class="finrank">${cards}</ol>
    ${v.me.co2 >= 100 ? `<div class="finco2"><b class="mono">${tons(v.me.co2)} CO₂</b><span>hast du vermieden. ${carsText(v.me.co2)}${bonus(v.playerId) ? ` Dafür gab es ${v.constants.co2Bonus} € Klimabonus je Tonne, er ist im Vermögen enthalten.` : ''}</span></div>` : ''}
    <div class="foot"><button class="btn" data-act="closeModal">Endstand ansehen</button><button class="btn primary" data-act="newGameDlg">Neues Spiel</button></div>`,
    { cls: 'final' },
  );
  document.querySelectorAll<HTMLElement>('#mcard [data-chart]').forEach(drawChart);
}
// The links live once in index.html (page footer); the start dialog covers that footer.
const legalLinks = (): string => [...document.querySelectorAll('.foot-legal a')].map((a) => a.outerHTML).join('');
/** The landscape behind the start screen: the player's own region, or the made-up one while that is nearly empty. */
export function startRegion(): RegionKey {
  const r = S.view ? biggestRegion(S.view, 'nd') : 'nd';
  return isBusy(S.view?.sites.filter((x) => x.r === r) ?? []) ? r : 'nd';
}
export function showStart(canContinue: boolean, name = 'Deichwatt AG', years = GAME_YEARS): void {
  openModal(
    `<header class="hero"><span class="label">Ab ${START_YEAR} · 5 oder 10 Jahre Energiewende</span><h2>${LOGO}Wattmogul</h2><p>Vier Konzerne, vier Regionen: pachten, genehmigen, bauen, ans Netz – und der Konkurrenz ab und zu eine Klage an den Hals hängen.</p></header><div class="startcard">
    <div class="foes"><span class="label">Deine Gegner</span><div class="foe-row">${[1, 2, 3].map((id) => `<div class="foe" style="--oc:var(--c${id})">${portrait(id, 44)}<span><b>${esc(RIVAL_TEXT[id]!.ceo)}</b><span class="muted">${esc(rivalProfile(id).name)}</span><i>„${esc(RIVAL_TEXT[id]!.motto)}“</i></span></div>`).join('')}</div></div>
    <div class="field-grid">
      <label for="sName">Konzernname<input type="text" id="sName" value="${esc(name)}" maxlength="24" aria-describedby="sNameHint" autocomplete="off"></label>
      <label for="sYears">Spieldauer<select id="sYears">${GAME_YEAR_OPTIONS.map((y) => `<option value="${y}" ${y === years ? 'selected' : ''}>${GAME_LENGTH_TEXT[y]}</option>`).join('')}</select></label>
    </div>
    <p class="muted fine" id="sNameHint">Der Konzernname wird auf dem Server gespeichert. Bitte denk dir einen aus und gib keinen echten Namen ein.</p>
    <label class="check"><input type="checkbox" id="sAuto"> Minispiele überspringen (Ergebnis wird ausgewürfelt)</label>
    <p class="muted fine">Alle Firmen und Personen im Spiel sind frei erfunden. Ereignisse nach 2026 sind fiktive Szenarien. Dein Spielstand liegt auf dem Server; nur dieser Browser kennt den Zugangsschlüssel.</p>
    <div class="foot start-foot"><div class="mlegal">${legalLinks()}</div><button class="btn" data-act="rules">So wird gespielt</button>${
      // with a saved game, continuing is the main action: a new game would replace it
      canContinue
        ? '<button class="btn" data-act="start">Neues Spiel starten</button><button class="btn primary big" data-act="continue">Weiterspielen</button>'
        : '<button class="btn primary big" data-act="start">Spiel starten</button>'
    }</div></div>`,
    { backdrop: startRegion() },
  );
}
export function showBuilt(x: SiteView): void {
  const v = V();
  if (!x.type) return;
  const free = v.grid[x.r].free,
    connect = { type: 'connectGrid', siteId: x.id } as const,
    part = free > 0 && free < x.mw,
    duel = !!x.own?.duelRisk,
    price = optionFor(connect)?.cost ?? 0;
  openModal(
    `<h2>${PLANT_NAME[x.type]} steht</h2><p style="margin:0">Jetzt fehlt nur noch der Netzanschluss (${x.mw} MW, frei in ${REGION_TEXT[x.r].name}: ${free} MW).${free <= 0 ? ' Gerade ist kein Netz frei. Du kannst dafür eine andere deiner Anlagen abschalten.' : part ? ' ' + partialText(x.mw, free) : ''}${duel ? ' ' + DUEL_HINT : ''}</p><div class="foot"><button class="btn" data-act="closeModal">Später</button><button class="btn primary" data-act="connectNow" data-v="${x.id}" ${disabledUnless(connect)}>Anschließen · ${money(price, true)}</button></div>`,
  );
}
