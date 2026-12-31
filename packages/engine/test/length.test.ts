import { describe, expect, it } from 'vitest';
import { createGame, endQuarter, HIST, historicFor, playerView } from '../src/index.js';
import { setupSite } from './helpers.js';

const game = (years?: number) => createGame({ companyName: 'Kurz AG', autoMinigames: true, seed: 7, years });

describe('game length', () => {
  it('is selectable; unknown lengths fall back to ten years', () => {
    expect(game(5).endYear).toBe(2032);
    // the 3-year game was removed (too short for the projects to pay off)
    expect(game(3).endYear).toBe(2037);
    expect(game().endYear).toBe(2037);
    expect(game(7).endYear).toBe(2037);
    expect(playerView(game(5), 0).quartersLeft).toBe(20);
  });
  it('milestones are squeezed into the game length in their order', () => {
    expect(historicFor(2027, 2037)).toEqual(HIST);
    // games saved before the start moved from 2026 to 2027 keep their schedule
    expect(historicFor(2026, 2036)).toEqual(HIST.map((h) => ({ ...h, year: h.year - 1 })));
    for (const years of [3, 5]) {
      const h = historicFor(2027, 2027 + years);
      const turns = h.map((m) => (m.year - 2027) * 4 + m.q);
      expect(h.map((m) => m.key)).toEqual(HIST.map((m) => m.key));
      expect(new Set(turns).size).toBe(turns.length);
      expect(turns).toEqual([...turns].sort((a, b) => a - b));
      expect(Math.max(...turns)).toBeLessThan(years * 4);
    }
  });
  it('a five-year game ends after 20 quarters with all milestones', async () => {
    let g = game(5);
    const milestones = playerView(g, 0).milestones.length;
    let seen = 0;
    let quarters = 0;
    while (!g.over) {
      const r = await endQuarter(g, []);
      seen += r.report.events.filter((e) => e.type === 'historicEvent').length;
      g = r.state;
      quarters++;
    }
    expect(quarters).toBe(20);
    expect(g.over).toBe('time');
    expect(seen).toBe(milestones);
    expect(milestones).toBe(HIST.length);
  });
  it('no plant fails in the last quarter, and a finished game shows no faults', async () => {
    let faultsBefore = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = createGame({ companyName: 'Kurz AG', autoMinigames: true, seed, years: 5 });
      for (const x of g.sites) setupSite(g, x.id, 0, 'operating');
      g.year = 2031;
      g.q = 2;
      const third = await endQuarter(g, []);
      faultsBefore += third.report.events.filter((e) => e.type === 'plantFault').length;
      const last = await endQuarter(third.state, []);
      expect(last.state.over).toBe('time');
      expect(last.report.events.filter((e) => e.type === 'plantFault')).toEqual([]);
      expect(playerView(last.state, 0).sites.filter((x) => x.fault)).toEqual([]);
    }
    // the quarter before still has them
    expect(faultsBefore).toBeGreaterThan(0);
  });
});
