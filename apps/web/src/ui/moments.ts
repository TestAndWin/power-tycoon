/**
 * What a quarter meant beyond the numbers: milestones of the player for the front page, and how each
 * rival CEO feels about the quarter (their portraits grin or sweat).
 */
import { REGION_KEYS, operating, type PlayerView, type QuarterReport, type RegionKey } from '@power-tycoon/engine';
import { money } from '../format.js';
import type { Mood } from './companies.js';
import type { Moment } from './cine.js';
import { AWARD_TEXT, REGION_TEXT } from '../texts.js';
import { byRank } from './rivals.js';

const MW_MARKS = [100, 250, 500, 1000, 2000];

/** The player's region with the most capacity in operation (or the given fallback). */
export function biggestRegion(v: PlayerView, fallback: RegionKey): RegionKey {
  const big = REGION_KEYS.map((r) => ({
    r,
    mw: v.sites.filter((x) => x.r === r && x.owner === v.playerId && operating(x)).reduce((a, x) => a + x.mw, 0),
  })).sort((a, b) => b.mw - a.mw)[0]!;
  return big.mw ? big.r : fallback;
}

const rankOf = (v: PlayerView): number =>
  v.players
    .slice()
    .sort(byRank)
    .findIndex((p) => p.id === v.playerId) + 1;
const ownMw = (v: PlayerView): number =>
  v.sites.filter((x) => x.owner === v.playerId && operating(x)).reduce((a, x) => a + x.mw, 0);

/** Milestones of this quarter, the most important first (at most two). */
export function quarterMoments(before: PlayerView, after: PlayerView, rep: QuarterReport, r: RegionKey): Moment[] {
  const me = after.playerId,
    name = after.me.name,
    out: Moment[] = [];
  const r0 = rankOf(before),
    r1 = rankOf(after);
  if (!after.over && r1 < r0)
    out.push(
      r1 === 1
        ? {
            headline: `${name} übernimmt die Spitze`,
            sub: `Kein Energiekonzern ist mehr wert: ${money(after.players[me]!.worth, true)}. Die Konkurrenz muss nachlegen.`,
            r,
          }
        : {
            headline: `${name} klettert auf Platz ${r1}`,
            sub: `Mit ${money(after.players[me]!.worth, true)} Vermögen zieht dein Konzern an der Konkurrenz vorbei.`,
            r,
          },
    );
  const m0 = ownMw(before),
    m1 = ownMw(after),
    mark = MW_MARKS.filter((m) => m0 < m && m1 >= m).pop();
  if (mark)
    out.push({
      headline: `${name} knackt die ${mark.toLocaleString('de-DE')}-Megawatt-Marke`,
      sub: `${m1.toLocaleString('de-DE')} MW grüner Strom laufen jetzt am Netz – genug für eine ganze Großstadt.`,
      r,
    });
  for (const e of rep.events) {
    if (e.type === 'trickFailed' && e.caught && e.targetId === me && e.actorId !== null && e.actorId !== me)
      out.push({
        headline: `Sabotage aufgeflogen: ${after.players[e.actorId]!.name} erwischt`,
        sub: `Deine Detektive haben den Auftrag gegen dich aufgedeckt. Der Täter zahlt Strafe${e.damages ? ' und ' + money(e.damages) + ' Schadensersatz' : ''}.`,
        r,
      });
    if (e.type === 'awardWon' && e.playerId === me && e.award !== 'cup')
      out.push({
        headline: `${AWARD_TEXT[e.award].name} ${e.gold ? 'in Gold' : 'in Silber'} für ${name}`,
        sub: `Die Jury würdigt: ${AWARD_TEXT[e.award].cond}.`,
        r,
      });
    if (e.type === 'awardWon' && e.playerId === me && e.award === 'cup')
      out.push({
        headline: `Jahrespokal ${e.year ?? ''} geht an ${name}`,
        sub: 'Kein Konzern hat sein Vermögen im Jahr stärker gesteigert.',
        r,
      });
    if (e.type === 'playerBankrupt' && e.playerId !== me)
      out.push({
        headline: `${after.players[e.playerId]!.name} ist pleite`,
        sub: `Ein Konkurrent weniger im Rennen um ${REGION_TEXT[r].name} und den Rest Europas.`,
        r,
      });
  }
  return out.slice(0, 2);
}

/** How each rival CEO looks after the quarter. */
export function rivalMoods(before: PlayerView, after: PlayerView, rep: QuarterReport): Record<number, Mood> {
  const me = after.playerId,
    mood: Record<number, Mood> = {};
  const worth = (v: PlayerView, id: number) => v.players[id]!.worth;
  for (const p of after.players) {
    if (p.id === me || p.out) continue;
    const overtook = worth(before, p.id) <= worth(before, me) && worth(after, p.id) > worth(after, me),
      fell = worth(before, p.id) > worth(before, me) && worth(after, p.id) <= worth(after, me);
    if (overtook) mood[p.id] = 'grin';
    if (fell) mood[p.id] = 'sad';
  }
  for (const e of rep.events) {
    if (e.type === 'trickSucceeded' && e.targetId === me && e.actorId !== null && e.actorId !== me && !e.caught)
      mood[e.actorId] = 'grin';
    if (e.type === 'gridDuel' && e.rivalId === me && e.playerId !== me) mood[e.playerId] = e.won ? 'grin' : 'sad';
    if (e.type === 'trickFailed' && e.caught && e.actorId !== null && e.actorId !== me) mood[e.actorId] = 'sad';
  }
  return mood;
}
