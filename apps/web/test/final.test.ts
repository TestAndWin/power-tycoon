import { describe, expect, it } from 'vitest';
import { createGame, playerView, type GameState } from '@power-tycoon/engine';
import { turningPoints } from '../src/ui/final.js';

function points(setup: (g: GameState) => void) {
  const g = createGame({ companyName: 'Test AG', autoMinigames: true, seed: 7 });
  g.players.forEach((p) => (p.hist = [30e6, 30e6, 30e6, 30e6, 30e6]));
  setup(g);
  return turningPoints(playerView(g, 0));
}

describe('turning points of the final report', () => {
  it('names the first plant, the best and the worst quarter, the worst trick and the lead', () => {
    const list = points((g) => {
      g.players[0]!.hist = [30e6, 32e6, 27e6, 40e6, 41e6];
      g.players[0]!.awards = [{ key: 'firstPlant', turn: 1, gold: true }];
      const siteId = g.sites[0]!.id;
      g.news = [
        {
          year: 2026,
          q: 1,
          event: { type: 'trickSucceeded', trick: 'hack', actorId: null, targetId: 0, siteId, suspected: false },
        },
      ];
    });
    expect(list.map((p) => [p.i, p.kind])).toEqual([
      [0, 'good'],
      [1, 'bad'],
      [1, 'bad'],
      [2, 'good'],
      [2, 'lead'],
    ]);
    expect(list[1]!.text).toContain('−5');
    expect(list[2]!.text).toContain('Täter unbekannt');
    expect(list[4]!.text).toContain('übernimmst die Spitze');
  });

  it('does not count the climate bonus as a good quarter', () => {
    const list = points((g) => {
      g.players[0]!.hist = [30e6, 33e6, 34e6, 34e6, 54e6];
      g.news = [{ year: 2027, q: 0, event: { type: 'climateBonus', playerId: 0, co2: 1e6, amount: 20e6 } }];
    });
    expect(list.find((p) => p.text.includes('bestes Quartal'))?.i).toBe(0);
  });

  it('a bankrupt company has a history that ends early, a fresh game has no turning points', () => {
    expect(points((g) => (g.players[0]!.hist = [30e6, 10e6, null])).map((p) => p.i)).toEqual([0]);
    expect(points((g) => g.players.forEach((p) => (p.hist = [30e6])))).toEqual([]);
  });
});
