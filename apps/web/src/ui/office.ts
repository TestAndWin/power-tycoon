/**
 * The office (phase 8): the main view on desktop. The canvas scene shows the company; clicking an object zooms
 * into it and shows its area (see `devices.ts`). The open tasks stand on a notepad; a rival CEO who
 * calls speaks in a bubble above the phone.
 */
import { feedMw, operating, REGION_KEYS, type PlayerSummary, type RegionKey } from '@power-tycoon/engine';
import { esc } from '../format.js';
import { readPlayerColors } from '../players.js';
import { decorAt } from '../prefs.js';
import {
  DETECTIVE_HOTSPOT,
  LAMP_HOTSPOT,
  mapRegionHotspots,
  MUG_HOTSPOT,
  officeHotspots,
  PET_HOTSPOT,
  PLANT_HOTSPOT,
  OFFICE_H,
  OFFICE_W,
  showOffice,
  type OfficeData,
} from '../scene/office.js';
import { $, S, UI } from '../state.js';
import {
  CALL_TEXT,
  DECISION_TEXT,
  decisionContext,
  DETECTIVE_TEXT,
  REGION_TEXT,
  RIVAL_TEXT,
  siteName,
  TODO_TEXT,
} from '../texts.js';
import { meP, siteStatus, todo, V } from './common.js';
import { portrait, portraitSvg, standing, trend, type Mood } from './companies.js';
import { feud, situation, SITUATION_MOOD } from './feud.js';
import { decorTray } from './decor.js';
import { byRank } from './rivals.js';
import { newsList } from './news.js';

/** Region in the window: the one with the largest own capacity (Norddeutschland without plants). */
function windowRegion(): RegionKey {
  const v = V();
  let best: RegionKey = 'nd',
    mw = 0;
  for (const r of REGION_KEYS) {
    const m = v.sites
      .filter((x) => x.r === r && x.owner === v.playerId && operating(x))
      .reduce((a, x) => a + feedMw(x), 0);
    if (m > mw) [best, mw] = [r, m];
  }
  return best;
}

function officeData(): OfficeData {
  const v = V(),
    colors = readPlayerColors();
  const hot = new Set(todo().map((t) => t.x.id));
  const ph = v.market.priceHist;
  const pct = (h: (number | null)[]) => {
    const a = h[h.length - 2],
      b = h[h.length - 1];
    return a && b != null ? ((b - a) / Math.abs(a)) * 100 : 0;
  };
  const ticker =
    v.players
      .filter((p) => !p.out)
      .map((p) => {
        const d = pct(p.hist);
        return `${p.name.split(' ')[0]!.toUpperCase()} ${d >= 0 ? '+' : '−'}${Math.abs(d).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
      })
      .join('   ') + `   SPREAD ${Math.round(v.market.spread)} €/MWh   `;
  const card = v.me.decision;
  return {
    decor: decorAt(v.me.hq),
    hq: v.me.hq,
    q: v.q,
    turn: v.year * 4 + v.q,
    region: windowRegion(),
    colors,
    price: v.market.price,
    priceDelta: ph.length > 1 ? ph[ph.length - 1]! - ph[ph.length - 2]! : 0,
    priceHist: ph,
    cash: v.me.cash,
    loan: v.me.loan,
    ticker,
    pins: v.sites.filter((x) => x.owner >= 0).map((x) => ({ r: x.r, i: x.i, owner: x.owner, hot: hot.has(x.id) })),
    trophies: v.me.awards.map((a) => ({ cup: a.key === 'cup', gold: a.gold })),
    rivals: v.players
      .filter((p) => p.id !== v.playerId)
      .sort(byRank)
      .map((p) => ({ id: p.id, svg: portraitSvg(p.id, colors, S.mood[p.id] ?? rivalMood(p)) })),
    spy: v.players.some((p) => !!p.intel),
    detectives: v.me.detectives ? DETECTIVE_TEXT[v.me.detectives.level].name : null,
    ringing: !!card,
    caller: card ? DECISION_TEXT[card.key].kicker.replace(/^(Anruf|Post) (vom|von|aus dem|aus der) /, '') : '',
    headline:
      newsList()[0]?.text.replace(/<[^>]+>/g, '') ?? 'Energiewende: Vier Konzerne im Wettlauf um Europas beste Flächen',
  };
}

/** The photo on the wall follows the relationship and the race. */
const rivalMood = (p: PlayerSummary): Mood =>
  SITUATION_MOOD[situation(p, standing(p, meP()).key, feud(V(), p.id), trend(p))];

/** The office scene with its hotspots (buttons laid over the canvas) and `extra` things on the desk. */
export function officeScene(extra = ''): string {
  const v = V(),
    n = todo().length;
  const hot = (
    act: string,
    val: string,
    label: string,
    [x, y, w, h]: [number, number, number, number],
    desk = false,
    badge: string | number = '',
    cls = '',
  ) => {
    // vertical position in the cropped office (CSS variables set by the canvas, see `officeCrop`)
    const top = `calc(100% * (${y} - var(${desk ? '--cut' : '--top'}, 0)) / var(--vh, ${OFFICE_H}))`;
    // near the side walls the label hangs inwards instead of centred, so it is not cut off
    const cx = x + w / 2,
      side = cx < 240 ? ' left' : cx > OFFICE_W - 240 ? ' right' : '';
    return `<button class="hot${y < 160 ? ' below' : ''}${side}${cls}" data-act="${act}" data-v="${val}" style="left:${(x / OFFICE_W) * 100}%;top:${top};width:${(w / OFFICE_W) * 100}%;height:calc(100% * ${h} / var(--vh, ${OFFICE_H}))" aria-label="${esc(label)}"><span class="tag">${esc(label)}</span>${badge ? `<span class="badge">${badge}</span>` : ''}</button>`;
  };
  const hots =
    officeHotspots(v.me.hq)
      .map(({ k, label, r, desk }) =>
        hot('tab', k, label, r, desk, k === 'sites' && n ? n : k === 'decision' && v.me.decision ? '!' : ''),
      )
      .join('') +
    // each region on the wall map opens the map at that region (on top of the map hotspot)
    mapRegionHotspots()
      .map(({ r, rect }) => hot('goRegion', r, REGION_TEXT[r].name, rect, false, '', ' zone'))
      .join('') +
    (v.me.detectives ? hot('tab', 'lobby', 'Detektei im Einsatz', DETECTIVE_HOTSPOT, true) : '') +
    hot('lamp', '', 'Licht an/aus', LAMP_HOTSPOT, true) +
    hot('plant', '', 'Zimmerpflanze', PLANT_HOTSPOT) +
    (decorAt(v.me.hq).pet !== 'none' ? hot('pet', '', 'Streicheln', PET_HOTSPOT, true) : '') +
    hot('coffee', '', 'Kaffeetasse', MUG_HOTSPOT, true);
  return `<div class="office"><canvas data-office aria-label="Das Büro des Vorstandsvorsitzes" role="img"></canvas>${hots}${extra}</div>`;
}

/** Starts or updates the office animation after a render. */
export function mountOffice(): void {
  const cv = $<HTMLCanvasElement>('canvas[data-office]');
  if (cv && S.view) showOffice(cv, officeData());
}

/* ---------- a rival on the phone ---------- */

/** The speech bubble of a rival CEO who calls; what they say stands nowhere else. */
export function rivalCall(): string {
  if (!S.call) return '';
  const { pid, kind } = S.call;
  return `<div class="talk" aria-live="polite"><div class="say call">${portrait(pid, 40, kind === 'caught' ? 'sad' : 'grin')}<div><div class="who">${esc(RIVAL_TEXT[pid]!.ceo)} · ${esc(V().players[pid]!.name)} ruft an</div><p>„${CALL_TEXT[pid]![kind]}“</p><div class="row"><button class="btn small" data-act="hangUp">Auflegen</button></div></div></div></div>`;
}

/* ---------- notepad ---------- */

/** Rows on the notepad; more tasks are only counted. */
const PAD_ROWS = 5;
/** Tasks seen in this quarter: those that are gone since were done and stay on the pad, crossed out. */
let seen = { key: '', tasks: new Map<string, string>() };

/** The notepad: a waiting decision, then the open tasks, the urgent ones first. Every line opens its place. */
export function notepad(): string {
  const v = V();
  if (v.over) return '';
  const key = `${S.game?.gameId}:${v.turn}`;
  if (seen.key !== key) seen = { key, tasks: new Map() };
  const open = todo()
    .map(({ x }) => {
      const { code, k } = siteStatus(x);
      return { id: x.id, key: `${x.id}:${code}`, name: siteName(x), text: TODO_TEXT[code]!, bad: k === 'bad' };
    })
    .sort((a, b) => +b.bad - +a.bad);
  const now = new Set(open.map((t) => t.key));
  // a sold site is no task that was done
  const done = [...seen.tasks].filter(
    ([k]) => !now.has(k) && v.sites.find((x) => x.id === k.split(':')[0])?.owner === v.playerId,
  );
  for (const t of open) seen.tasks.set(t.key, `${t.name} ${t.text}`);
  const seats = v.me.seats - v.me.board.length;
  const card = v.me.decision,
    count = open.length + (card ? 1 : 0),
    max = PAD_ROWS - (card ? 1 : 0);
  const rows = open
    .slice(0, max)
    .map(
      (t) =>
        `<button class="${t.bad ? 'bad' : ''}" data-act="goSite" data-v="${t.id}"><i aria-hidden="true"></i><span><b>${t.name}</b> ${t.text}</span></button>`,
    );
  if (open.length > max)
    rows.push(
      `<button data-act="tab" data-v="sites"><i class="none"></i><span>+ ${open.length - max} weitere</span></button>`,
    );
  else if (seats > 0 && open.length < max)
    rows.push(
      '<button data-act="tab" data-v="board"><i aria-hidden="true"></i><span><b>Vorstand</b> Platz besetzen</span></button>',
    );
  if (card)
    rows.unshift(
      `<button data-act="tab" data-v="decision"><i aria-hidden="true"></i><span><b>Handy</b> ${esc(DECISION_TEXT[card.key].title(decisionContext(v, card)))}</span></button>`,
    );
  const crossed = done
    .slice(-Math.max(0, PAD_ROWS - rows.length))
    .map(([, text]) => `<p class="done"><i aria-hidden="true">✓</i><span>${text}</span></p>`);
  if (rows.length >= PAD_ROWS) crossed.length = 0;
  return `<section class="pad" aria-label="Notizblock"><h3>Zu tun${count ? `<span>${count}</span>` : ''}</h3>${rows.join('') || '<p>Alles erledigt.</p>'}${crossed.join('')}</section>`;
}

/** Desktop main view: the office with the notepad on the desk and a calling rival above the phone. */
export function vOffice(): string {
  return `<div class="office-wrap">${officeScene((UI.decorating ? '' : notepad() + rivalCall()) + decorTray())}</div>`;
}
