/** The final report: the turning points of the player's game, read from the net worth history and the news. */
import type { PlayerView } from '@power-tycoon/engine';
import { money, tons } from '../format.js';
import { siteName, TRICK_TEXT } from '../texts.js';

export interface TurningPoint {
  /** The quarter (turn) it happened in, also the index in the net worth history. */
  i: number;
  kind: 'good' | 'bad' | 'lead';
  text: string;
}

/** The climate bonus a player got at the end of the game (from the news). */
export const climateBonus = (v: PlayerView, pid: number): number =>
  v.news.reduce((s, n) => s + (n.event.type === 'climateBonus' && n.event.playerId === pid ? n.event.amount : 0), 0);

/** Tonnes of CO₂ a car emits per year: about 100 Mt for 49 million cars in Germany (Destatis), rounded. */
const CAR_TONS = 2;
export const carsText = (co2: number): string =>
  `So viel stoßen etwa ${(Math.round(co2 / CAR_TONS / 100) * 100).toLocaleString('de-DE')} Autos in einem Jahr aus (bei ${tons(CAR_TONS)} je Auto).`;

/** Up to five turning points in their order: first plant, best and worst quarter, worst trick, the lead. */
export function turningPoints(v: PlayerView): TurningPoint[] {
  const me = v.playerId,
    // a bankrupt company has no worth any more: its history ends there
    hist = v.players[me]!.hist.filter((x): x is number => x != null),
    out: TurningPoint[] = [];
  const last = hist.length - 1;
  // the growth in quarter i, without the climate bonus paid at the very end
  const growth = (i: number): number => hist[i + 1]! - hist[i]! - (i + 1 === last ? climateBonus(v, me) : 0);
  const first = v.me.awards.find((a) => a.key === 'firstPlant');
  if (first) out.push({ i: Math.max(0, first.turn - 1), kind: 'good', text: 'Deine erste Anlage geht ans Netz.' });

  const turns = Array.from({ length: Math.max(0, last) }, (_, i) => i).sort((a, b) => growth(b) - growth(a));
  const best = turns[0],
    worst = turns[turns.length - 1];
  if (best !== undefined && growth(best) > 0)
    out.push({ i: best, kind: 'good', text: `Dein bestes Quartal: +${money(growth(best), true)} Vermögen.` });
  if (worst !== undefined && growth(worst) < 0)
    out.push({ i: worst, kind: 'bad', text: `Dein schwerstes Quartal: ${money(growth(worst), true)} Vermögen.` });

  // the trick on the player in the quarter that went worst
  const hit = v.news
    .flatMap(({ year, q, event: e }) =>
      e.type === 'trickSucceeded' && e.targetId === me ? [{ i: (year - v.startYear) * 4 + q, e }] : [],
    )
    .filter(({ i }) => i < last)
    .sort((a, b) => growth(a.i) - growth(b.i))[0];
  if (hit) {
    const x = v.sites.find((s) => s.id === hit.e.siteId),
      by = hit.e.actorId === null ? '' : v.players[hit.e.actorId]!.name,
      culprit = !by ? 'Täter unbekannt' : hit.e.caught ? by : `Verdacht: ${by}`;
    out.push({
      i: hit.i,
      kind: 'bad',
      text: `${TRICK_TEXT[hit.e.trick].name}${x ? `, betroffen: ${siteName(x)}` : ''} (${culprit}).`,
    });
  }

  // the lead: taken for good, or lost for good
  const leads = hist.map((h, i) => v.players.every((p) => p.id === me || (p.hist[i] ?? -Infinity) < h));
  if (leads[last]) {
    const from = leads.lastIndexOf(false) + 1;
    if (from > 0)
      out.push({ i: from - 1, kind: 'lead', text: 'Du übernimmst die Spitze und gibst sie nicht mehr ab.' });
  } else {
    const lost = leads.lastIndexOf(true) + 1;
    if (lost > 1)
      out.push({ i: lost - 1, kind: 'lead', text: 'Du verlierst die Spitze und holst sie nicht mehr zurück.' });
  }
  return out.sort((a, b) => a.i - b.i);
}
