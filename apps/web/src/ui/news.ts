/** News tab and the news list of the overview. */
import type { GameEvent, RegionKey } from '@power-tycoon/engine';
import { qStr } from '../format.js';
import {
  MILESTONE_NAME,
  milestoneEffects,
  newsTexts,
  REGION_TEXT,
  SEASON_NAME,
  siteName,
  type NewsKind,
} from '../texts.js';
import { V } from './common.js';
import { portrait } from './companies.js';

interface Story {
  d: string;
  kind: NewsKind;
  text: string;
  event: GameEvent;
}
export function newsList(): Story[] {
  const v = V();
  return v.news.flatMap((n) => newsTexts(v, n.event).map((t) => ({ d: qStr(n.year, n.q), event: n.event, ...t })));
}
/** How much room an event deserves on the front page; everything else is a short notice. */
const WEIGHT: Partial<Record<GameEvent['type'], number>> = {
  playerBankrupt: 10,
  worldEvent: 9,
  historicEvent: 9,
  trickSucceeded: 7,
  trickFailed: 6,
  gridDuel: 6,
  awardWon: 6,
  climateBonus: 5,
  executiveLeft: 5,
  hqUpgraded: 5,
  plantFault: 4,
  permitDecided: 4,
  gridWorkStarted: 4,
};
const weight = (s: Story): number => {
  const me = V().playerId,
    e = s.event as { playerId?: number; actorId?: number | null; targetId?: number; rivalId?: number };
  return (WEIGHT[s.event.type] ?? 2) + (e.targetId === me || e.rivalId === me || e.playerId === me ? 1.5 : 0);
};
/** Front page: the lead and two more stories of the last two quarters by weight, the rest in order. */
export function layout(list: Story[]): { top: Story[]; rest: Story[] } {
  const days = [...new Set(list.map((s) => s.d))].slice(0, 2),
    // the older of the two quarters counts a little less
    w = (s: Story) => weight(s) - (s.d === days[0] ? 0 : 2);
  const top = list
    .filter((s) => days.includes(s.d))
    .sort((a, b) => w(b) - w(a))
    .slice(0, 3);
  return { top, rest: list.filter((s) => !top.includes(s)) };
}
/**
 * What became of an outage the paper reported at an own plant: a story stays in the paper, but a fault may be
 * gone before the player's next turn. Only the latest outage of a plant can still be open. Null = nothing to add.
 */
export function outage(event: GameEvent, list: Pick<Story, 'event'>[]): 'open' | 'over' | null {
  const v = V(),
    siteOf = (e: GameEvent) =>
      (e.type === 'trickSucceeded' && e.trick === 'hack') || e.type === 'plantFault' ? e.siteId : null,
    id = siteOf(event),
    x = id === null ? undefined : v.sites.find((s) => s.id === id);
  // the view hides faults once the game is over
  if (!x || x.owner !== v.playerId || !x.built || v.over) return null;
  return x.fault && list.find((s) => siteOf(s.event) === id)?.event === event ? 'open' : 'over';
}
/** Region an event happened in. */
function where(e: GameEvent): RegionKey {
  const x = e as { siteId?: string; region?: RegionKey };
  if (x.region) return x.region;
  const site = V().sites.find((s) => s.id === x.siteId);
  if (site) return site.r;
  if (e.type === 'worldEvent')
    return e.key === 'stormSeries' ? 'ns' : e.key === 'recordSummer' ? 'ib' : e.key === 'drought' ? 'al' : 'nd';
  return 'nd';
}
/** The rival a story is about, for the portrait. */
function who(e: GameEvent): number | null {
  const x = e as { playerId?: number; actorId?: number | null; targetId?: number; rivalId?: number };
  return [x.actorId, x.playerId, x.rivalId, x.targetId].find((p): p is number => p != null && p > 0) ?? null;
}
/** Announced milestones that are still ahead (the next `limit` ones). */
export function milestoneList(limit = Infinity): string {
  const v = V();
  const items = v.milestones.slice(0, limit);
  if (!items.length) return `<p class="muted" style="margin:0">Keine weiteren Termine bis Spielende.</p>`;
  return `<ul class="list">${items
    .map((h) => {
      const n = (h.year - v.startYear) * 4 + h.q - v.turn;
      const when = n === 0 ? 'zum Quartalsende' : n === 1 ? 'nächstes Quartal' : `in ${n} Quartalen`;
      return `<li><span class="mono muted small" style="min-width:62px">${qStr(h.year, h.q)}</span><span><b>${MILESTONE_NAME[h.key]}</b> <span class="muted">· ${when}</span><br><span class="muted">${milestoneEffects(h).join(' · ')}</span></span></li>`;
    })
    .join('')}</ul>`;
}

export function vNews(): string {
  const k: Record<string, string> = { bad: 'bad', good: 'good', world: 'warn', sab: 'warn', comp: 'acc', info: '' },
    l: Record<string, string> = {
      bad: 'Gegen dich',
      good: 'Erfolg',
      world: 'Welt',
      sab: 'Lobby',
      comp: 'Konkurrenz',
      info: 'Info',
    };
  const v = V(),
    list = newsList(),
    {
      top: [lead, ...more],
      rest,
    } = layout(list);
  const chip = (n: Story) =>
    `<span class="d">${n.d} · <span class="chip ${k[n.kind] || ''}">${l[n.kind] || 'Info'}</span></span>`;
  const after = (n: Story) => {
    const o = outage(n.event, list),
      x = o && v.sites.find((s) => s.id === (n.event as { siteId?: string }).siteId);
    if (!x) return '';
    return o === 'open'
      ? `<div class="after"><button class="btn small" data-act="goSite" data-v="${x.id}">${siteName(x)} reparieren</button></div>`
      : `<div class="after ok">✓ Inzwischen behoben</div>`;
  };
  return `<article class="paper"><div class="mast"><h2>ENERGIE-KURIER</h2></div>
    <div class="dateline"><span>${SEASON_NAME[v.q]} ${v.year}</span><span>Ausgabe ${qStr(v.year, v.q)}</span></div>
    ${
      lead
        ? `<div class="front"><div>${chip(lead)}<p class="lead">${lead.text}</p>${after(lead)}</div><figure><canvas data-scene="${where(lead.event)}" aria-hidden="true"></canvas><figcaption>${REGION_TEXT[where(lead.event)].name}</figcaption></figure></div>`
        : ''
    }
    ${
      more.length
        ? `<div class="second">${more
            .map((n) => {
              const p = who(n.event);
              return `<div>${p === null ? '' : portrait(p, 58)}<div>${chip(n)}<p>${n.text}</p>${after(n)}</div></div>`;
            })
            .join('')}</div>`
        : ''
    }
    <div class="cols">${rest.map((n) => `<div class="note">${chip(n)}${n.text}${after(n)}</div>`).join('')}</div></article>
  <section class="panel" style="margin-top:16px"><h2 style="margin-bottom:8px">Angekündigte Termine</h2>${milestoneList()}</section>`;
}
