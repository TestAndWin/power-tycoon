import { describe, expect, it } from 'vitest';
import { endQuarter, playerView, plotReturn, PLANTS, type GameState } from '../src/index.js';
import { genEstimate, storeCapacity, worth } from '../src/rules.js';
import { fails, newGame, ok, setupSite, site } from './helpers.js';

/** Connects a plant and wins the cable puzzle. */
function connect(g: GameState, siteId: string): GameState {
  const r = ok(g, { type: 'connectGrid', siteId });
  return ok(r.state, { type: 'minigameResult', challengeId: r.challenge!.id, outcome: true }).state;
}
/** The player's battery is built in a region with only 25 MW left. */
function scarce(): GameState {
  const g = newGame();
  setupSite(g, 'ib0', 0, 'built', 'batt');
  setupSite(g, 'ib1', 0, 'operating', 'solar');
  g.grid.ib = PLANTS.solar.mw + 25;
  return g;
}

describe('feed-in limit', () => {
  it('connects a plant with the capacity that is left', () => {
    const g = connect(scarce(), 'ib0');
    const x = site(g, 'ib0');
    expect(x).toMatchObject({ grid: true, gridMw: 25, gridPaid: PLANTS.batt.grid });
    expect(playerView(g, 0).grid.ib).toMatchObject({ used: PLANTS.solar.mw + 25, free: 0 });
    expect(playerView(g, 0).sites.find((s) => s.id === 'ib0')).toMatchObject({ mw: 50, gridMw: 25 });
    expect(storeCapacity(x)).toBeCloseTo(storeCapacity({ ...x, gridMw: undefined }) / 2);
    fails(g, { type: 'connectGrid', siteId: 'ib0' }, 'noGridCapacity');
  });
  it('scales the generation', () => {
    const g = newGame();
    const x = setupSite(g, 'ib1', 0, 'operating', 'solar');
    const full = genEstimate(g, x);
    x.gridMw = 10;
    expect(genEstimate(g, x)).toBeCloseTo((full * 10) / PLANTS.solar.mw);
  });
  it('rises for free when capacity is added, at once or at the quarter end', async () => {
    const g = connect(scarce(), 'ib0');
    g.grid.ib += 10;
    const cash = g.players[0]!.cash;
    const now = ok(g, { type: 'connectGrid', siteId: 'ib0' });
    expect(now.challenge).toBeFalsy();
    expect(now.state.players[0]!.cash).toBe(cash);
    expect(now.events).toEqual([{ type: 'feedInRaised', playerId: 0, siteId: 'ib0', mw: 35, full: false }]);
    g.grid.ib += 100;
    const q = await endQuarter(g, []);
    expect(site(q.state, 'ib0').gridMw).toBeUndefined();
    expect(q.report.events).toContainEqual({ type: 'feedInRaised', playerId: 0, siteId: 'ib0', mw: 50, full: true });
  });
  it('leaves capacity reserved by others alone and serves the longest connected plant first', async () => {
    const g = newGame();
    const a = setupSite(g, 'ib0', 0, 'operating', 'batt');
    const b = setupSite(g, 'ib1', 1, 'operating', 'batt');
    Object.assign(a, { gridMw: 10, age: 1 });
    Object.assign(b, { gridMw: 10, age: 5 });
    g.grid.ib = 20 + 30 + 15;
    g.res.push({ pid: 2, r: 'ib', mw: 15, left: 3 });
    const s = (await endQuarter(g, [])).state;
    expect(site(s, 'ib1').gridMw).toBe(40);
    expect(site(s, 'ib0').gridMw).toBe(10);
  });
  it('repowering needs room for everything the plant does not feed in yet', () => {
    const g = newGame();
    const x = setupSite(g, 'ib1', 0, 'operating', 'solar');
    x.gridMw = 10;
    const large = ok(newGameWith(g, 1000), { type: 'repower', siteId: 'ib1' }).state;
    expect(site(large, 'ib1').gridMw).toBeUndefined();
    const L = playerView(large, 0).grid.ib.used;
    fails(newGameWith(g, L - 1), { type: 'repower', siteId: 'ib1' }, 'noGridCapacity');
    ok(newGameWith(g, L), { type: 'repower', siteId: 'ib1' });
  });
});
const newGameWith = (g: GameState, ib: number): GameState => {
  const c = structuredClone(g);
  c.grid.ib = ib;
  return c;
};

describe('switching plants off', () => {
  it('swaps one plant for another when the grid is full', () => {
    let g = scarce();
    g.grid.ib = PLANTS.solar.mw;
    fails(g, { type: 'connectGrid', siteId: 'ib0' }, 'noGridCapacity');
    const before = worth(g, g.players[0]!);
    const off = ok(g, { type: 'switchOff', siteId: 'ib1' });
    expect(off.events).toEqual([{ type: 'plantSwitched', playerId: 0, siteId: 'ib1', on: false, mw: PLANTS.solar.mw }]);
    // the connection stays on the books
    expect(worth(off.state, off.state.players[0]!)).toBe(before);
    g = connect(off.state, 'ib0');
    expect(site(g, 'ib0').gridMw).toBe(PLANTS.solar.mw);
    fails(g, { type: 'connectGrid', siteId: 'ib1' }, 'noGridCapacity');
    // and back again: free of charge and without a puzzle
    g = ok(g, { type: 'switchOff', siteId: 'ib0' }).state;
    const cash = g.players[0]!.cash;
    const on = ok(g, { type: 'connectGrid', siteId: 'ib1' });
    expect(on.challenge).toBeFalsy();
    expect(on.state.players[0]!.cash).toBe(cash);
    expect(site(on.state, 'ib1')).toMatchObject({ grid: true });
    expect(site(on.state, 'ib1').off).toBeUndefined();
  });
  it('a plant that is off produces nothing', async () => {
    const g = newGame();
    setupSite(g, 'ib1', 0, 'operating', 'solar');
    const q = await endQuarter(ok(g, { type: 'switchOff', siteId: 'ib1' }).state, []);
    expect(q.report.gen).toBe(0);
    expect(site(q.state, 'ib1')).toMatchObject({ off: true, grid: false });
  });
  it('only works for own connected plants that are not out of operation', () => {
    const g = newGame();
    setupSite(g, 'ib0', 0, 'built', 'batt');
    setupSite(g, 'ib1', 1, 'operating', 'solar');
    setupSite(g, 'ib2', 0, 'operating', 'solar').offline = 1;
    fails(g, { type: 'switchOff', siteId: 'ib0' }, 'invalidState');
    fails(g, { type: 'switchOff', siteId: 'ib1' }, 'notOwner');
    fails(g, { type: 'switchOff', siteId: 'ib2' }, 'invalidState');
  });
});

describe('plot rating', () => {
  it('rises with the yield and falls with the lease and the solar load', () => {
    const x = { wind: 6, sun: 1600, lease: 5e5 };
    const r = (y: Partial<typeof x>, load = 0) => plotReturn({ ...x, ...y }, 'solar', 15e6, 85, load);
    expect(r({ sun: 1800 })).toBeGreaterThan(r({}));
    expect(r({ lease: 1e6 })).toBeLessThan(r({}));
    expect(r({}, 200)).toBeLessThan(r({}));
    expect(plotReturn(x, 'batt', 24e6, 85, 0)).toBe(0);
  });
});
