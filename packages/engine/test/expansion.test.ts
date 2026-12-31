import { describe, expect, it } from 'vitest';
import {
  endQuarter,
  EXPAND_COST,
  EXPAND_MW,
  EXPAND_PRIORITY,
  playerView,
  SmartOpponent,
  type GameState,
  type OpponentStrategy,
} from '../src/index.js';
import { fails, newGame, ok, setupSite, site } from './helpers.js';

const quarters = async (g: GameState, n: number, opp: (OpponentStrategy | undefined)[] = []): Promise<GameState> => {
  for (let i = 0; i < n; i++) g = (await endQuarter(g, opp)).state;
  return g;
};
const expand = { type: 'expandGrid', region: 'nd' } as const;

describe('grid expansion', () => {
  it('costs money at once and adds capacity after two quarters, reserved for the payer', async () => {
    const g0 = newGame();
    const r = ok(g0, expand);
    expect(g0.players[0]!.cash - r.state.players[0]!.cash).toBe(EXPAND_COST.nd);
    expect(r.state.news[0]!.event).toMatchObject({ type: 'gridWorkStarted', playerId: 0, region: 'nd' });
    expect(playerView(r.state, 1).grid.nd.work).toEqual({ playerId: 0, mw: EXPAND_MW, left: 2 });
    let g = await quarters(r.state, 1);
    expect(g.grid.nd).toBe(g0.grid.nd);
    g = await quarters(g, 1);
    expect(g.grid.nd).toBe(g0.grid.nd + EXPAND_MW);
    const mine = playerView(g, 0).grid.nd;
    expect(mine).toMatchObject({ work: null, myReserved: EXPAND_MW, free: g.grid.nd });
    expect(playerView(g, 1).grid.nd.free).toBe(g0.grid.nd);
    // the payer keeps the priority for its next four turns
    g = await quarters(g, EXPAND_PRIORITY - 1);
    expect(playerView(g, 0).grid.nd.myReserved).toBe(EXPAND_MW);
    g = await quarters(g, 1);
    expect(playerView(g, 0).grid.nd.myReserved).toBe(0);
  });

  it('runs once at a time per region and gets more expensive', async () => {
    const g = ok(newGame(), expand).state;
    g.players[1]!.cash = 100e6;
    fails(g, expand, 'gridWorkRunning', 1);
    ok(g, { type: 'expandGrid', region: 'ib' }, 1);
    const later = await quarters(g, 2);
    expect(playerView(later, 1).grid.nd.expandCost).toBe(EXPAND_COST.nd * 1.5);
  });

  it('needs the money and enough time before the end', () => {
    const g = newGame();
    g.players[0]!.cash = EXPAND_COST.nd - 1;
    fails(g, expand, 'insufficientFunds');
    g.players[0]!.cash = 100e6;
    Object.assign(g, { year: 2036, q: 1, turn: 37 });
    ok(g, expand);
    Object.assign(g, { q: 2, turn: 38 });
    fails(g, expand, 'invalidState');
  });

  it("raises the payer's limited plants first, not those of others", async () => {
    const g = newGame();
    Object.assign(setupSite(g, 'nd0', 1, 'operating', 'wind'), { gridMw: 4, age: 9 });
    Object.assign(setupSite(g, 'nd1', 0, 'operating', 'wind'), { gridMw: 4 });
    g.grid.nd = 8;
    const s = await quarters(ok(g, expand).state, 2);
    expect(site(s, 'nd1').gridMw).toBeUndefined();
    expect(site(s, 'nd0').gridMw).toBe(4);
    expect(playerView(s, 0).grid.nd.myReserved).toBe(EXPAND_MW - 20);
  });

  it('leaves the capacity to everyone when the payer is bankrupt', async () => {
    const g = ok(newGame(), expand, 1).state;
    g.players[1]!.out = true;
    const s = await quarters(g, 2);
    expect(s.grid.nd).toBe(newGame().grid.nd + EXPAND_MW);
    expect(s.res).toEqual([]);
  });

  it('a game stored before the feature keeps working', async () => {
    const g = newGame();
    expect(g.works).toBeUndefined();
    const s = await quarters(g, 1);
    expect(playerView(s, 0).grid.nd).toMatchObject({ work: null, expandCost: EXPAND_COST.nd });
  });

  it('a rival pays for one when the grid is full and money is there, not with free grid', async () => {
    const g = newGame(5, true);
    Object.assign(g, { year: 2032, q: 0, turn: 20 });
    g.players[1]!.cash = 300e6;
    for (const x of g.sites) if (x.r === 'nd') x.wind = 9;
    const ctx = { playerId: 1, profile: { name: 'X', pref: [] }, random: () => 0.5 };
    const orders = async () =>
      (await new SmartOpponent().decide(playerView(g, 1), [], ctx)).filter((a) => a.type === 'expandGrid');
    expect(await orders()).toEqual([]);
    for (const id of ['nd0', 'nd1', 'nd2']) setupSite(g, id, 2, 'operating', 'wind');
    g.grid.nd = 72;
    expect(await orders()).toEqual([expand]);
  });
});
