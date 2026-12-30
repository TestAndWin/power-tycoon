import { describe, expect, it } from 'vitest';
import type { PlayerView, QuarterReport } from '@power-tycoon/engine';
import { overtakers, quarterMoments, rivalMoods } from '../src/ui/moments.js';

/** A view with the worth history of players 0 (human) and 1; only what the moments read. */
const view = (h0: number[], h1: number[]): PlayerView =>
  ({
    playerId: 0,
    over: null,
    me: { name: 'Deichwatt AG' },
    sites: [],
    players: [h0, h1].map((hist, id) => ({
      id,
      name: id ? 'Rival' : 'Deichwatt AG',
      out: false,
      worth: hist.at(-1),
      hist,
    })),
  }) as unknown as PlayerView;
const rep = { events: [] } as unknown as QuarterReport;
const headlines = (v: PlayerView) => quarterMoments(v, v, rep, 'nd').map((m) => m.headline);

describe('quarterMoments', () => {
  it('celebrates taking the lead at the end of a quarter', () => {
    expect(headlines(view([30, 50], [40, 45]))).toEqual(['Deichwatt AG übernimmt die Spitze']);
  });
  it('stays quiet when the player led at the end of the last quarter already', () => {
    // building during the turn may push the worth below the rival for a while: no reference
    expect(headlines(view([50, 60], [40, 45]))).toEqual([]);
  });
});

describe('capacity marks', () => {
  it('count the plants connected during the turn as new', () => {
    const v = view([50, 50], [40, 40]);
    v.sites = Array.from({ length: 6 }, (_, i) => ({
      id: 'nd' + i,
      owner: 0,
      type: 'wind',
      size: 'std',
      built: true,
      grid: true,
    })) as unknown as PlayerView['sites'];
    expect(quarterMoments(v, v, rep, 'nd')).toEqual([]);
    expect(quarterMoments(v, v, rep, 'nd', ['nd0', 'nd1'])[0]?.headline).toContain('100-Megawatt-Marke');
  });
});

describe('rivalMoods', () => {
  it('compares the worth at the ends of the quarters', () => {
    expect(rivalMoods(view([50, 60], [40, 70]), rep)).toEqual({ 1: 'grin' });
    expect(rivalMoods(view([50, 60], [40, 45]), rep)).toEqual({});
  });
});

describe('overtakers', () => {
  it('names a rival who passed the player between two quarter ends', () => {
    expect(overtakers(view([50, 50, 50, 60], [50, 40, 40, 70]))).toEqual([1]);
    expect(overtakers(view([50, 50, 30, 60], [50, 40, 40, 70]))).toEqual([]);
  });
  it('stays quiet before the third quarter is played', () => {
    expect(overtakers(view([50, 60], [50, 70]))).toEqual([]);
    expect(overtakers(view([50, 50, 60], [50, 40, 70]))).toEqual([]);
  });
});
