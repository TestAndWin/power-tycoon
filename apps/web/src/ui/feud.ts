/**
 * The relationship between the player and each rival, read from the public news: who struck whom, how heated it
 * is, and what the rival CEO has to say about it. Only what the player may know counts.
 */
import type { PlayerSummary, PlayerView } from '@power-tycoon/engine';
import type { Mood, StandingKey } from './companies.js';

/** Quarters a blow counts for the heat; the rivals remember tricks for the same time. */
const MEMORY = 8;

export interface Feud {
  /** 0 calm … 3 arch enemies. */
  level: 0 | 1 | 2 | 3;
  /** Tricks of the rival against the player and the other way round (known culprits only, also failed ones). */
  theirs: number;
  mine: number;
  duelsWon: number;
  duelsLost: number;
  /** Who struck last with a trick within the memory. */
  last: 'me' | 'them' | null;
}

export function feud(v: PlayerView, pid: number): Feud {
  const me = v.playerId,
    f: Feud = { level: 0, theirs: 0, mine: 0, duelsWon: 0, duelsLost: 0, last: null };
  let heat = 0;
  for (const n of v.news) {
    const e = n.event,
      recent = v.turn - ((n.year - v.startYear) * 4 + n.q) <= MEMORY;
    if (e.type === 'trickSucceeded' || e.type === 'trickFailed') {
      const known = e.type === 'trickSucceeded' ? e.suspected || !!e.caught : e.caught,
        byThem = e.actorId === pid && e.targetId === me,
        byMe = e.actorId === me && e.targetId === pid;
      if (!byThem && !byMe) continue;
      if (byThem) f.theirs++;
      else f.mine++;
      // the rival does not know about an attack that stayed secret
      if (!recent || (byMe && !known)) continue;
      heat += 2;
      // the news run from new to old
      f.last ??= byMe ? 'me' : 'them';
    } else if (e.type === 'gridDuel') {
      const iPlayed = e.playerId === me && e.rivalId === pid,
        theyPlayed = e.playerId === pid && e.rivalId === me;
      if (!iPlayed && !theyPlayed) continue;
      if (iPlayed === e.won) f.duelsWon++;
      else f.duelsLost++;
      if (recent) heat += 1;
    } else if (e.type === 'spied' && e.caught && recent)
      if ((e.playerId === me && e.targetId === pid) || (e.playerId === pid && e.targetId === me)) heat += 1;
  }
  f.level = heat >= 6 ? 3 : heat >= 3 ? 2 : heat >= 1 ? 1 : 0;
  return f;
}

export type Situation = 'out' | 'revenge' | 'taunt' | 'falling' | 'leads' | 'ahead' | 'close' | 'behind';

/** What moves the rival CEO most right now. `change` = change of the net worth in the last quarter. */
export function situation(p: PlayerSummary, standing: StandingKey, f: Feud, change: number | null): Situation {
  if (p.out) return 'out';
  if (f.level >= 1 && f.last === 'me') return 'revenge';
  if (f.level >= 1 && f.last === 'them') return 'taunt';
  if (change !== null && change < -0.04 * Math.abs(p.worth)) return 'falling';
  return standing;
}
export const SITUATION_MOOD: Record<Situation, Mood> = {
  out: 'sad',
  revenge: 'angry',
  taunt: 'smug',
  falling: 'sad',
  leads: 'grin',
  ahead: 'smug',
  close: 'think',
  behind: 'think',
};
