import { describe, expect, it } from 'vitest';
import { playerView, seasonYield } from '../src/index.js';
import { newGame, setupSite } from './helpers.js';

describe('seasonYield', () => {
  it('forecasts the generation of a plot per quarter', () => {
    const x = { wind: 8.2, sun: 1990 };
    expect(seasonYield(x, 'wind', 24).map(Math.round)).toEqual([24427, 15972, 13153, 21609]);
    expect(seasonYield(x, 'solar', 30).map(Math.round)).toEqual([8209, 20149, 21641, 9701]);
    expect(seasonYield(x, 'batt', 50)).toEqual([0, 0, 0, 0]);
  });

  it('matches the estimate of the plant built there', () => {
    const g = newGame();
    const x = setupSite(g, 'ib3', 0, 'operating', 'solar');
    g.fx = null;
    const own = playerView(g, 0).sites.find((s) => s.id === 'ib3')!.own!;
    expect(own.genEstimate).toBeCloseTo(seasonYield(x, 'solar', 30)[g.q]! * x.eff);
  });
});
