/**
 * Page frame: top bar, and the main view. On desktop the main view is the office and every area opens as the
 * object it lives in (see `devices.ts`); on a phone a bottom bar switches the areas and the office is the head of the first one.
 */
import { esc, money, qStr } from '../format.js';
import { ambience, musicMood, setMood } from '../music.js';
import { mountHqPictures } from '../scene/hq.js';
import { focusCamera, registerScenes, swapKeepingScenes } from '../scene/index.js';
import { PHONE_TIME, resizeOffice } from '../scene/office.js';
import { SND } from '../sound.js';
import { $, isPhone, S, UI } from '../state.js';
import { HQ_TEXT, SEASON_NAME } from '../texts.js';
import { vBank } from './bank.js';
import { vAwards, vBoard, vDecision } from './board.js';
import { drawChart } from './chart.js';
import { LOGO, meP, todo, V } from './common.js';
import { crest } from './companies.js';
import {
  deviceHead,
  deviceHtml,
  deviceTitle,
  sameKind,
  stopClosing,
  swapIn,
  wallet,
  zoomIn,
  zoomOut,
} from './devices.js';
import { decorTray } from './decor.js';
import { ICON } from './icons.js';
import { vLobby } from './lobby.js';
import { vMarket } from './market.js';
import { vNews } from './news.js';
import { rivalCall, mountOffice, notepad, officeScene, vOffice } from './office.js';
import { vOverview } from './overview.js';
import { vRivals } from './rivals.js';
import { syncNear, vSites } from './sites.js';

const SPK_ON =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/></svg>';
const SPK_OFF =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';

const soundButton = (label: string): string =>
  `<button class="btn icon" data-act="sound" aria-label="Ton ${SND.on ? 'aus' : 'an'}schalten" title="Ton ${SND.on ? 'aus' : 'an'}">${SND.on ? SPK_ON : SPK_OFF}${label}</button>`;

/** Music and ambience follow the company's situation and the open area. */
function renderSound(): void {
  const v = V(),
    P = meP(),
    // on a phone the areas are tabs, on the desktop objects in front of the office
    area = isPhone() ? UI.tab : UI.folder;
  ambience(area === 'sites' ? UI.region : null);
  setMood(
    musicMood({
      cash: P.cash,
      loan: P.loan,
      creditLimit: v.me.creditLimit,
      rank: v.me.rank,
      players: v.players.filter((p) => !p.out).length,
      turn: v.turn,
    }),
  );
}
const COG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>';
const settingsButton = (label: string): string =>
  `<button class="btn icon" data-act="settings" aria-label="Einstellungen" title="Einstellungen">${COG}${label}</button>`;

export function render(): void {
  if (!S.view) return;
  renderTop();
  renderView();
  renderSound();
}
/** The bars around the view: the header, and on a phone the bottom bar. */
export function renderTop(): void {
  const v = V();
  const endq = v.over
    ? '<button class="btn primary big endq" data-act="newGameDlg">Neues Spiel</button>'
    : `<button class="btn primary big endq" data-act="endQuarter" ${S.busy ? 'disabled' : ''}>Quartal beenden →</button>`;
  const phone = isPhone();
  $('#top')!.innerHTML = phone ? phoneTop() : deskTop(endq);
  $('#dock')!.innerHTML = phone ? dock(endq) : '';
}

function deskTop(endq: string): string {
  const v = V(),
    alive = v.players.filter((p) => !p.out).length;
  // the office shows cash, loan and price (laptop, exchange monitor), an opened object has them in its header
  return `
    <div class="hq">${crest(0, 38)}<div class="hq-name"><span class="game">${LOGO}Wattmogul · ${HQ_TEXT[v.me.hq].name}</span><b>${esc(meP().name)}</b></div></div>
    <div class="stats">
      <div class="stat cal"><span class="label">Quartal</span><span class="v">${qStr(v.year, v.q)} <span class="season s${v.q}">${SEASON_NAME[v.q]}</span></span></div>
      <div class="stat rank r${v.me.rank}"><i class="ribbon" aria-hidden="true">${v.me.rank}</i><span><span class="label">Rang</span><span class="v">${v.me.rank} von ${alive}</span></span></div>
    </div>
    <div class="row" style="flex-wrap:nowrap"><button class="btn icon" data-act="rules" aria-label="Spielregeln" title="Spielregeln">?</button>${settingsButton('')}${soundButton('')}
    ${endq}</div>`;
}

/** Phone: one slim line that stays in view. */
function phoneTop(): string {
  const v = V(),
    P = meP(),
    alive = v.players.filter((p) => !p.out).length;
  return `<button class="stat res linkstat" data-act="tab" data-v="bank" title="Bank öffnen"><i class="tok coin" aria-hidden="true">€</i><span><span class="label">Kasse</span><span class="v ${P.cash < 0 ? 'down' : ''}">${money(P.cash)}</span></span></button>
    <div class="stat when"><span class="label">Quartal</span><span class="v">${qStr(v.year, v.q)}</span></div>
    <button class="stat rank linkstat r${v.me.rank}" data-act="tab" data-v="rivals" title="Konkurrenz öffnen" aria-label="Rang ${v.me.rank} von ${alive}"><i class="ribbon" aria-hidden="true">${v.me.rank}</i></button>`;
}

/** Phone areas: key and label. The first ones are in the bottom bar, the others in its "Mehr" sheet. */
const AREAS = [
  ['overview', 'Büro'],
  ['sites', 'Standorte'],
  ['market', 'Markt'],
  ['bank', 'Bank'],
] as const;
const MORE_AREAS = [
  ['board', 'Vorstand'],
  ['lobby', 'Lobby'],
  ['rivals', 'Konkurrenz'],
  ['awards', 'Pokale'],
  ['news', 'Zeitung'],
] as const;

/** Phone: the bottom bar with the main action and the areas, always within reach of the thumb. */
function dock(endq: string): string {
  const v = V(),
    n = todo().length + (v.me.decision ? 1 : 0);
  const area = ([k, l]: readonly [keyof typeof ICON, string], cls: string) =>
    `<button class="${cls}" ${UI.tab === k ? 'aria-current="page"' : ''} data-act="tab" data-v="${k}">${ICON[k]}<span>${l}</span>${k === 'overview' && n ? `<span class="badge">${n}</span>` : ''}</button>`;
  const inMore = MORE_AREAS.some(([k]) => k === UI.tab);
  const sheet = UI.more
    ? `<div class="mshade" data-act="more"></div><div class="msheet" id="moreSheet">
      <div class="mhead">${crest(0, 34)}<div class="hq-name"><b>${esc(meP().name)}</b><span class="muted">${HQ_TEXT[v.me.hq].name}</span></div></div>
      <div class="mgrid">${MORE_AREAS.map((a) => area(a, 'mitem')).join('')}</div>
      <div class="mfoot"><button class="btn icon" data-act="rules">?<span>Spielregeln</span></button>${settingsButton('<span>Optionen</span>')}${soundButton(`<span>Ton ${SND.on ? 'aus' : 'an'}</span>`)}</div></div>`
    : '';
  return `${sheet}<div class="dock">${endq}<div class="dtabs">${AREAS.map((a) => area(a, 'dtab')).join('')}<button class="dtab ${inMore ? 'here' : ''}" data-act="more" aria-expanded="${UI.more}" aria-controls="moreSheet">${ICON.more}<span>Mehr</span></button></div></div>`;
}

const VIEWS: Record<string, () => string> = {
  overview: vOverview,
  sites: vSites,
  market: vMarket,
  bank: vBank,
  board: vBoard,
  lobby: vLobby,
  rivals: vRivals,
  awards: vAwards,
  news: vNews,
  decision: vDecision,
};

/** Phone: the first tab is the office with the board's speech bubbles, then the overview. */
const vPhoneOffice = (): string =>
  `<div class="stack" style="gap:14px"><div class="office-wrap">${officeScene()}</div>${decorTray()}${rivalCall()}${notepad()}${vOverview()}</div>`;

let shownTab = '';
let shownFolder: string | null = null;
let phoneLayout: boolean | null = null;

function renderView(): void {
  const el = $('#view')!,
    phone = isPhone();
  if (phone !== phoneLayout) {
    phoneLayout = phone;
    shownTab = '';
    shownFolder = null;
  }
  document.body.classList.toggle('desk', !phone);
  document.body.classList.toggle('phone', phone);
  if (phone) {
    UI.folder = null;
    el.classList.toggle('enter', UI.tab !== shownTab);
    shownTab = UI.tab;
    swapKeepingScenes(el, UI.tab === 'overview' ? vPhoneOffice() : (VIEWS[UI.tab] ?? vOverview)());
  } else if (shownTab !== 'office') {
    shownTab = 'office';
    el.classList.remove('enter');
    swapKeepingScenes(el, vOffice());
  } else {
    // keep the office canvas: only the hotspots and bubbles change
    const wrap = el.querySelector('.office-wrap')!;
    const cv = wrap.querySelector('canvas[data-office]');
    wrap.innerHTML = vOffice().replace(/^<div class="office-wrap">|<\/div>$/g, '');
    if (cv) wrap.querySelector('canvas[data-office]')?.replaceWith(cv);
  }
  renderFolder(phone);
  mountOffice();
  document.querySelectorAll<HTMLElement>('[data-chart]').forEach(drawChart);
  registerScenes();
  mountHqPictures();
  if (document.getElementById('near')) syncNear();
  else {
    UI.near = false;
    focusCamera(null, true);
  }
}

/** Desktop: the opened object (laptop, phone, newspaper, …) in front of the office, with a back button. */
function renderFolder(phone: boolean): void {
  const layer = $('#folder')!;
  const k = phone ? null : UI.folder;
  if (!k) {
    if (shownFolder === null) return;
    const was = shownFolder;
    shownFolder = null;
    const hide = () => {
      layer.hidden = true;
      layer.innerHTML = '';
    };
    if (phone) {
      stopClosing();
      hide();
    } else zoomOut(was, layer, hide);
    return;
  }
  const time = PHONE_TIME[V().q]!;
  const sheet = layer.querySelector<HTMLElement>('.sheet');
  if (sheet && shownFolder !== null && sameKind(shownFolder, k)) {
    // the object stays: swap the content, keep the landscape canvases (and the scroll position on a re-render)
    const scroll = shownFolder === k ? sheet.scrollTop : 0;
    const dev = layer.querySelector<HTMLElement>('.dev')!;
    if (shownFolder !== k) {
      dev.dataset.area = k;
      dev.setAttribute('aria-label', deviceTitle(k));
      dev.querySelector('.dhead')!.outerHTML = deviceHead(k);
    } else {
      const w = dev.querySelector('.wallet');
      if (w) w.outerHTML = wallet();
    }
    swapKeepingScenes(sheet, (VIEWS[k] ?? vOverview)());
    sheet.scrollTop = scroll;
  } else {
    const opening = shownFolder === null;
    if (opening) stopClosing();
    layer.innerHTML = deviceHtml(k, (VIEWS[k] ?? vOverview)(), time);
    layer.hidden = false;
    const dev = layer.querySelector<HTMLElement>('.dev')!;
    if (opening) zoomIn(k, layer, dev);
    else swapIn(dev);
    layer.querySelector<HTMLElement>('.sheet')?.focus({ preventScroll: true });
    SND.paper();
  }
  shownFolder = k;
}

export function redrawCharts(): void {
  document.querySelectorAll<HTMLElement>('[data-chart]').forEach(drawChart);
  resizeOffice();
}
