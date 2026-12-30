/** Boot, event delegation and action handlers (legacy `A`), now calling the API. */
import './fonts.css';
import './styles.css';
import type {
  Action,
  Challenge,
  Department,
  DetectiveLevel,
  ExecGrade,
  GameEvent,
  PlantSize,
  PlantType,
  PlayerView,
  QuarterReport,
  RegionKey,
  TrickType,
} from '@power-tycoon/engine';
import { api, ApiError, loadReport, loadStored, saveReport, saveStored } from './api.js';
import { money, quarters } from './format.js';
import { playChallenge } from './minigames/index.js';
import { closeModal, modalLocked, openModal, toast } from './modal.js';
import { initMusic, sync as syncAudio } from './music.js';
import { DECOR, PREFS, savePrefs, type DecorKey } from './prefs.js';
import { mountHqPictures } from './scene/hq.js';
import { registerScenes, setHover } from './scene/index.js';
import { drinkCoffee, toggleLamp, touchPet, touchPlant } from './scene/office.js';
import { SND, toggleSound } from './sound.js';
import { $, isPhone, RMO, S, UI } from './state.js';
import {
  decisionResultText,
  DEPT_TEXT,
  DETECTIVE_TEXT,
  errorText,
  execName,
  HQ_TEXT,
  newsTexts,
  REGION_TEXT,
  siteName,
  siteQuality,
} from './texts.js';
import {
  redrawCharts,
  render,
  renderTop,
  selectSite,
  showBuilt,
  showEnd,
  showReport,
  showRules,
  showStart,
} from './ui/index.js';
import { playBuild, playConnect, playFinale, showFrontPage, type Moment } from './ui/cine.js';
import { filmScenes, MAX_SCENES, playFilm, workScenes } from './ui/film.js';
import { biggestRegion, overtakers, quarterMoments, rivalMoods } from './ui/moments.js';
import { playMove } from './ui/move.js';
import { recordRivalMoves } from './ui/rivals.js';
import { showSettings } from './ui/settings.js';
import { syncNear } from './ui/sites.js';
import { loadWorks, recordWorks } from './ui/works.js';
import { initTips } from './ui/tip.js';

/** Game length in years of a running game (for the "new game" dialog). */
const yearsOf = (v: PlayerView | null): number | undefined => (v ? v.endYear - v.startYear : undefined);

function handleError(e: unknown): void {
  if (e instanceof ApiError) {
    toast(e.message);
    if (e.status === 401 || e.status === 404) {
      saveStored(null);
      S.game = null;
      showStart(false);
    }
  } else {
    console.error(e);
    toast(errorText('internalError'));
  }
}

/** Reactions to the player's own events (toasts, sounds, dialogs). */
function react(events: GameEvent[]): void {
  const v = S.view!;
  for (const e of events) {
    switch (e.type) {
      case 'siteSurveyed': {
        const x = v.sites.find((s) => s.id === e.siteId)!;
        toast('Gutachten ' + siteName(x) + ': ' + siteQuality(x));
        break;
      }
      case 'siteLeased':
        SND.coin();
        break;
      case 'permitApplied':
        if (e.quarters)
          toast('Antrag gestellt. Bescheid in ' + e.quarters + ' Quartal' + (e.quarters > 1 ? 'en' : '') + '.');
        break;
      case 'plantBuilt': {
        const x = v.sites.find((s) => s.id === e.siteId)!;
        SND.clank();
        void playBuild(x).then(() => showBuilt(S.view!.sites.find((s) => s.id === e.siteId) ?? x));
        break;
      }
      case 'gridConnected': {
        const x = v.sites.find((s) => s.id === e.siteId)!;
        if (RMO) {
          SND.zap();
          toast('Am Netz!');
        } else void playConnect(x);
        break;
      }
      case 'plantSwitched':
      case 'feedInRaised': {
        const name = siteName(v.sites.find((s) => s.id === e.siteId)!);
        SND.zap();
        toast(
          e.type === 'plantSwitched' && !e.on
            ? `${name} ist abgeschaltet: ${e.mw} MW Netz sind frei.`
            : `${name} speist jetzt mit ${e.mw} MW ein.`,
        );
        break;
      }
      case 'gridConnectFailed':
        toast('Anschluss gescheitert.');
        break;
      case 'gridDuel':
        // played duels show their own result; automatic ones get a toast
        if (v.settings.autoMinigames) toast(newsTexts(v, e)[0]!.text);
        break;
      case 'repowered':
        SND.clank();
        toast(`Repowering läuft: ${siteName(v.sites.find((s) => s.id === e.siteId)!)} ist ein Quartal vom Netz.`);
        break;
      case 'spied':
        openModal(
          `<h2>${e.caught ? 'Spion enttarnt' : 'Spionagebericht'}</h2><p style="margin:0">${
            e.caught
              ? `Die Detektive von ${v.players[e.targetId]!.name} haben deinen Spion erwischt. Kein Bericht – das Geld ist weg.`
              : `Dein Spion hat geliefert: Standortdaten, Wirkungsgrade, Genehmigungen und Verträge von ${v.players[e.targetId]!.name} siehst du jetzt bis zum Ende des Berichts.`
          }</p><div class="foot"><button class="btn primary" data-act="closeModal">OK</button></div>`,
        );
        break;
      case 'detectivesHired':
        toast(`${DETECTIVE_TEXT[e.level].name} schützt dich ${e.quarters} Quartale lang.`);
        break;
      case 'repaired':
        if (e.method === 'service') toast('Der Servicetrupp hat die Störung behoben.');
        break;
      case 'gridWorkStarted':
        toast(
          `Netzausbau in ${REGION_TEXT[e.region].name} beauftragt: in ${quarters(v.constants.expandQuarters, true)} fertig.`,
        );
        break;
      case 'gridReserved':
        toast(e.mw + ' MW in ' + REGION_TEXT[e.region].name + ' für vier Quartale reserviert.');
        break;
      case 'contractAccepted':
        toast('Vertrag geschlossen.');
        break;
      case 'loanTaken':
        toast(money(e.amount) + ' Kredit aufgenommen.');
        break;
      case 'loanRepaid':
        toast(money(e.amount) + ' getilgt.');
        break;
      case 'trickSucceeded': {
        const t = newsTexts(v, e)[0]!.text.replace(/^Lobby-Erfolg: /, '');
        openModal(
          `<h2>Auftrag ausgeführt</h2><p style="margin:0">${t}</p><div class="foot"><button class="btn primary" data-act="closeModal">OK</button></div>`,
        );
        break;
      }
      case 'executiveHired':
        SND.ok();
        toast(`${execName(e.dept, e.grade)} leitet jetzt ${DEPT_TEXT[e.dept].name}.`);
        break;
      case 'executiveLeft':
        toast(`${execName(e.dept, e.grade)} verlässt den Vorstand.`);
        break;
      case 'hqUpgraded':
        if (RMO) {
          SND.ok();
          toast(`Umzug geschafft: Willkommen ${HQ_TEXT[e.level].at}!`);
        } else void playMove(e.level, v.me.name).then(showNewOffice);
        break;
      case 'decisionTaken':
        if (UI.folder === 'decision') UI.folder = null;
        if (UI.tab === 'decision') UI.tab = 'overview';
        SND.stamp();
        // a decision with a chance gets its outcome as a dialog, a toast is too easy to miss
        if (e.success !== undefined)
          openModal(
            `<h2>${e.success ? 'Gute Nachricht' : 'Leider nicht'}</h2><p style="margin:0">${decisionResultText(v, e)}</p><div class="foot"><button class="btn primary" data-act="closeModal">OK</button></div>`,
          );
        else toast(decisionResultText(v, e));
        break;
      case 'trickFailed':
        openModal(
          `<h2>Hat nicht geklappt</h2><p style="margin:0">${e.caught ? 'Du bist aufgeflogen. Das kostet dich ' + money(e.fine) + ' Strafe' + (e.damages ? ' und ' + money(e.damages) + ' Schadensersatz an ' + v.players[e.targetId]!.name : '') + '.' : e.trick === 'klage' ? 'Das Gericht hat die Klage abgewiesen.' : 'Niemand weiß, wer dahintersteckt.'}</p><div class="foot"><button class="btn primary" data-act="closeModal">OK</button></div>`,
        );
        break;
      default:
        break;
    }
    if ((e.type === 'trickFailed' || e.type === 'trickSucceeded') && e.caught && e.actorId === v.playerId)
      S.call = { pid: e.targetId, kind: 'caught' };
  }
}

/** After the move: straight into the new office, with the tray for its decoration open. */
function showNewOffice(): void {
  UI.folder = null;
  UI.trail = [];
  UI.tab = 'overview';
  UI.decorating = true;
  render();
}

/** A rival CEO calls after the quarter: after a trick on the player, a won cable duel or overtaking. */
function rivalCall(after: PlayerView, rep: QuarterReport): void {
  const me = after.playerId;
  for (const e of rep.events) {
    if (e.type === 'trickSucceeded' && e.targetId === me && e.actorId !== null && e.actorId !== me && !e.caught) {
      S.call = { pid: e.actorId, kind: 'tricked' };
      return;
    }
  }
  for (const e of rep.events) {
    if (e.type === 'gridDuel' && e.rivalId === me && e.won) {
      S.call = { pid: e.playerId, kind: 'duelWon' };
      return;
    }
  }
  const passed = overtakers(after)[0];
  if (passed !== undefined) S.call = { pid: passed, kind: 'overtook' };
}

/** Sends one action; plays minigame challenges until the flow is finished. */
async function run(action: Action): Promise<boolean> {
  if (!S.game || S.busy) return false;
  S.busy = true;
  try {
    const res = await api.action(S.game, action);
    // the minigame dialog stays open while a flow goes on with the next minigame
    if (action.type === 'minigameResult' && !res.challenge) closeModal();
    S.view = res.view;
    UI.confirm = null;
    S.busy = false;
    render();
    recordWorks(S.game.gameId, res.view, res.events);
    react(res.events);
    if (res.challenge) await resolveChallenge(res.challenge);
    return true;
  } catch (e) {
    if (action.type === 'minigameResult') closeModal();
    S.busy = false;
    render();
    handleError(e);
    return false;
  }
}

async function resolveChallenge(ch: Challenge): Promise<void> {
  const x = S.view!.sites.find((s) => s.id === ch.siteId)!;
  const outcome = await playChallenge(ch, x);
  await run({ type: 'minigameResult', challengeId: ch.id, outcome });
}

async function endQuarter(): Promise<void> {
  if (!S.game || S.busy || modalLocked) return;
  S.busy = true;
  UI.more = false;
  SND.stamp();
  renderTop();
  try {
    const before = S.view!,
      works = loadWorks(S.game.gameId, before);
    const res = await api.endQuarter(S.game);
    S.view = res.view;
    UI.folder = null;
    S.call = null;
    rivalCall(res.view, res.report);
    S.report = res.report;
    saveReport(S.game.gameId, res.report);
    recordRivalMoves(res.report, res.rivalActions);
    S.mood = rivalMoods(res.view, res.report);
    const r = biggestRegion(res.view, UI.region);
    const connected = Object.keys(works).filter((id) => works[id]!.includes('grid'));
    moments = quarterMoments(before, res.view, res.report, r, connected);
    UI.confirm = null;
    UI.near = false;
    S.busy = false;
    render();
    const scenes = [...workScenes(before, works), ...filmScenes(res.view, res.report, res.rivalActions)];
    await playFilm(scenes.slice(0, MAX_SCENES), before, res.report);
    showReport(res.report, res.rivalActions);
  } catch (e) {
    S.busy = false;
    render();
    handleError(e);
  }
}

/** Milestones of the last quarter, shown as front pages once the report is closed. */
let moments: Moment[] = [];

/** After the report: the milestones on the front page, then the finale or the phone. */
async function afterReport(): Promise<void> {
  const v = S.view;
  if (!v) return;
  const list = moments;
  moments = [];
  for (const m of list) await showFrontPage(m, v);
  if (v.over) {
    await playFinale(v);
    showEnd();
  } else if (v.me.decision || S.call) SND.buzz();
}

async function startGame(): Promise<void> {
  const name = ($<HTMLInputElement>('#sName')?.value.trim() || 'Deichwatt AG').slice(0, 24);
  const auto = !!$<HTMLInputElement>('#sAuto')?.checked;
  const years = Number($<HTMLSelectElement>('#sYears')?.value || 10);
  try {
    const res = await api.create(name, auto, years);
    S.game = { gameId: res.gameId, token: res.token };
    saveStored(S.game);
    S.view = res.view;
    S.rivalMoves = {};
    S.report = null;
    S.mood = {};
    S.call = null;
    UI.near = false;
    UI.decorating = false;
    UI.tab = 'overview';
    UI.sel = null;
    closeModal();
    render();
  } catch (e) {
    handleError(e);
  }
}

/** Opens an area: the object in the office, or a tab on the phone. */
function openArea(v: string): void {
  if (!UI.folder) UI.trail = [];
  else if (UI.folder !== v) UI.trail.push(UI.folder);
  // back in an area visited before: its own way back counts
  if (UI.trail.includes(v)) UI.trail.length = UI.trail.indexOf(v);
  UI.tab = v;
  UI.folder = isPhone() ? null : v;
  UI.more = false;
  render();
  if (isPhone()) window.scrollTo({ top: 0 });
}

/** Phone: opens or closes the sheet with the other areas above the bottom bar. */
function toggleMore(): void {
  UI.more = !UI.more;
  renderTop();
  $(UI.more ? '.mitem' : '.dtab[data-act="more"]')?.focus({ preventScroll: true });
}

/** Returns from the rules sheet to the start dialog it was opened from. */
let rulesBack = (): void => closeModal();

const A: Record<string, (v: string, el: HTMLElement) => void> = {
  tab: (v) => openArea(v),
  more: () => toggleMore(),
  /** Back to the area this one was opened from, or to the office. */
  closeFolder: () => {
    UI.folder = UI.trail.pop() ?? null;
    UI.tab = UI.folder ?? 'overview';
    render();
  },
  lamp: () => toggleLamp(),
  plant: () => {
    if (touchPlant()) SND.rustle();
  },
  pet: () => {
    if (touchPet()) SND.pet(PREFS.decor.pet);
  },
  decorate: () => {
    UI.decorating = !UI.decorating;
    render();
  },
  decor: (v) => {
    const [k, o] = v.split('|') as [DecorKey, string];
    if (!DECOR[k].some((d) => d.k === o)) return;
    PREFS.decor[k] = o;
    savePrefs();
    SND.place();
    render();
  },
  settings: () => {
    if (UI.more) toggleMore();
    showSettings();
  },
  soundOn: () => {
    toggleSound();
    syncAudio();
    renderTop();
    showSettings();
  },
  near: () => {
    UI.near = !UI.near;
    SND.whoosh();
    syncNear();
  },
  coffee: () => {
    if (drinkCoffee()) SND.sip();
  },
  hangUp: () => {
    S.call = null;
    render();
  },
  hireExec: (v) => {
    const [dept, grade] = v.split('|');
    void run({ type: 'hireExecutive', dept: dept as Department, grade: grade as ExecGrade });
  },
  fireExec: (v, el) => {
    if (el.dataset.ok !== '1') {
      UI.confirm = 'fireExec:' + v;
      render();
      return;
    }
    void run({ type: 'fireExecutive', dept: v as Department });
  },
  upgradeHq: () => void run({ type: 'upgradeHq' }),
  decide: (v) => void run({ type: 'decide', option: v }),
  region: (v) => {
    UI.region = v as RegionKey;
    UI.sel = null;
    UI.confirm = null;
    render();
  },
  sel: (v) => {
    UI.sel = v;
    UI.confirm = null;
    if (!selectSite(v)) render();
    if (window.innerWidth < 980) $('#detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  goRegion: (v) => {
    UI.region = v as RegionKey;
    UI.sel = null;
    openArea('sites');
  },
  sound: () => {
    toggleSound();
    syncAudio();
    renderTop();
  },
  goSite: (v) => {
    const x = S.view!.sites.find((s) => s.id === v)!;
    UI.region = x.r;
    UI.sel = v;
    openArea('sites');
  },
  endQuarter: () => void endQuarter(),
  closeReport: () => {
    closeModal();
    void afterReport();
  },
  closeModal: () => closeModal(),
  newGameDlg: () => showStart(false, S.view?.me.name, yearsOf(S.view)),
  start: () => void startGame(),
  rules: () => {
    if (UI.more) toggleMore();
    // from the start dialog: keep its inputs for the way back
    const name = $<HTMLInputElement>('#sName');
    if (!name) return showRules('closeModal');
    const back = {
      canContinue: !!$('[data-act="continue"]'),
      name: name.value,
      auto: !!$<HTMLInputElement>('#sAuto')?.checked,
      years: Number($<HTMLSelectElement>('#sYears')!.value),
    };
    rulesBack = () => {
      showStart(back.canContinue, back.name, back.years);
      $<HTMLInputElement>('#sAuto')!.checked = back.auto;
    };
    showRules('rulesBack');
  },
  rulesBack: () => rulesBack(),
  continue: () => {
    closeModal();
    render();
    if (S.view?.challenge) void resolveChallenge(S.view.challenge);
  },
  survey: (v) => void run({ type: 'survey', siteId: v }),
  lease: (v) => void run({ type: 'lease', siteId: v }),
  permit: (v) => {
    const [siteId, t, size] = v.split('|');
    void run({ type: 'applyPermit', siteId: siteId!, plantType: t as PlantType, size: (size || 'std') as PlantSize });
  },
  size: (v) => {
    UI.size = v as PlantSize;
    render();
  },
  repower: (v) => void run({ type: 'repower', siteId: v }),
  spy: (v) => void run({ type: 'spy', targetId: +v }),
  hire: (v) => void run({ type: 'hireDetectives', level: v as DetectiveLevel }),
  retype: (v) => void run({ type: 'changePlantType', siteId: v }),
  build: (v) => void run({ type: 'build', siteId: v }),
  connect: (v) => void run({ type: 'connectGrid', siteId: v }),
  switchOff: (v) => void run({ type: 'switchOff', siteId: v }),
  connectNow: (v) => {
    closeModal();
    void run({ type: 'connectGrid', siteId: v });
  },
  fixSelf: (v) => void run({ type: 'repairSelf', siteId: v }),
  fixPro: (v) => void run({ type: 'repairService', siteId: v }),
  sellSite: (v, el) => {
    if (el.dataset.ok !== '1') {
      UI.confirm = 'sellSite:' + v;
      render();
      return;
    }
    void run({ type: 'sellSite', siteId: v });
  },
  reserve: (v) => void run({ type: 'reserveGrid', region: v as RegionKey }),
  expandGrid: (v, el) => {
    if (el.dataset.ok !== '1') {
      UI.confirm = 'expandGrid:' + v;
      render();
      return;
    }
    void run({ type: 'expandGrid', region: v as RegionKey });
  },
  accept: (v) => void run({ type: 'acceptContract', offerId: +v }),
  borrow: (v) => void run({ type: 'borrow', amount: +v }),
  repay: (v) => void run({ type: 'repay', amount: v === 'all' ? 'all' : +v }),
  trick: (v) => {
    UI.trick = v as TrickType;
    render();
  },
  trickTarget: (_v, el) => {
    UI.target = (el as HTMLSelectElement).value;
    render();
  },
  trickGo: (v) => {
    const [id, t] = v.split('|');
    UI.trick = t as TrickType;
    UI.target = id!;
    openArea('lobby');
  },
  doTrick: () => {
    const target = UI.target;
    UI.target = '';
    void run({ type: 'lobby', trick: UI.trick, siteId: target });
  },
};

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || el.tagName === 'SELECT' || (el as HTMLInputElement).type === 'checkbox') return;
  if (el.tagName === 'BUTTON' && el.dataset.act !== 'sound') SND.click();
  if (el.closest('#modal') === null && modalLocked) return;
  const f = A[el.dataset.act!];
  if (f) {
    e.preventDefault();
    f(el.dataset.v ?? '', el);
  }
});
document.addEventListener('change', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (el && (el.tagName === 'SELECT' || (el as HTMLInputElement).type === 'checkbox')) {
    A[el.dataset.act!]?.(el.dataset.v ?? '', el);
  }
});
// settings: volumes while dragging, the film switch at once
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement,
    k = el.dataset?.pref;
  if (!k) return;
  if (k === 'film') PREFS.film = el.checked;
  else if (k === 'music' || k === 'ambience' || k === 'effects') PREFS[k] = +el.value / 100;
  savePrefs();
  syncAudio();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#modal')!.hidden) {
    if (modalLocked) return;
    if ($('[data-act="closeReport"]')) A.closeReport!('', document.body);
    else if ($('[data-act="closeModal"]')) closeModal();
    else if ($('[data-act="rulesBack"]')) rulesBack();
  } else if (UI.near) A.near!('', document.body);
  else if (UI.folder) A.closeFolder!('', document.body);
  else if (UI.more) toggleMore();
});
// a click on the dimmed office around the opened object closes it
document.addEventListener('click', (e) => {
  if (e.target === $('#folder') && UI.folder) {
    UI.trail = [];
    A.closeFolder!('', document.body);
  }
});
let rzT: ReturnType<typeof setTimeout> | undefined;
let wasPhone = isPhone();
window.addEventListener('resize', () => {
  clearTimeout(rzT);
  rzT = setTimeout(() => {
    if (!S.view) return;
    // switching between the phone layout and the desktop office needs a full render
    if (isPhone() !== wasPhone) {
      wasPhone = isPhone();
      render();
    } else {
      redrawCharts();
      registerScenes();
      mountHqPictures();
    }
  }, 150);
});
initTips();
document.addEventListener('pointerover', (e) => {
  const h = (e.target as HTMLElement).closest?.<HTMLElement>('.hit');
  setHover(h ? (h.dataset.v ?? null) : null);
});

async function boot(): Promise<void> {
  const stored = loadStored();
  if (!stored) {
    showStart(false);
    return;
  }
  try {
    const res = await api.load(stored);
    S.game = stored;
    S.view = res.view;
    S.report = loadReport(stored.gameId);
    render();
    if (S.view.over) showEnd();
    else if (S.view.challenge) void resolveChallenge(S.view.challenge);
    else if (!(location.search === '?continue' && S.view.turn > 0)) showStart(true, S.view.me.name, yearsOf(S.view));
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 404)) saveStored(null);
    showStart(false);
    if (e instanceof ApiError && e.status !== 401 && e.status !== 404) toast(e.message);
  }
}
initMusic();
void boot();
