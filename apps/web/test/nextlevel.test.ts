import { describe, expect, it } from 'vitest';
import {
  createGame,
  playerView,
  type GameEvent,
  type PlayerSummary,
  type PlayerView,
  type QuarterReport,
} from '@power-tycoon/engine';
import { musicMood } from '../src/music.js';
import { decorAt, parsePrefs } from '../src/prefs.js';
import { houseCount } from '../src/scene/settlement.js';
import { SITUATION_TEXT } from '../src/texts.js';
import { feud, situation } from '../src/ui/feud.js';
import { filmScenes, workScenes, workState } from '../src/ui/film.js';
import { layout, outage } from '../src/ui/news.js';
import { S } from '../src/state.js';

const base = (): PlayerView => playerView(createGame({ companyName: 'T', autoMinigames: true, seed: 1 }), 0);
const rep = (...events: GameEvent[]) => ({ events, gen: 1000, year: 2026, q: 0 }) as unknown as QuarterReport;
const trick = (actorId: number | null, targetId: number, suspected: boolean): GameEvent => ({
  type: 'trickSucceeded',
  actorId,
  targetId,
  trick: 'bi',
  siteId: 'nd0',
  suspected,
});
const lease = (playerId: number, siteId: string): GameEvent =>
  ({ type: 'siteLeased', playerId, siteId, amount: 1 }) as GameEvent;

describe('film of the quarter', () => {
  it('has no scene after a quiet quarter', () => {
    expect(filmScenes(base(), rep(), [{ playerId: 1, events: [lease(1, 'nd0')] }])).toEqual([]);
  });
  it('shows the storm in the North Sea and hides an unknown attacker', () => {
    const s = filmScenes(base(), rep({ type: 'worldEvent', key: 'stormSeries' }, trick(null, 0, false)), []);
    expect(s.map((x) => x.kind)).toEqual(['world', 'hit']);
    expect(s[0]).toMatchObject({ r: 'ns', weather: 'storm', title: 'Orkanserie über der Nordsee' });
    expect(s[1]).not.toHaveProperty('pid');
  });
  it('names a suspected attacker and shows a land grab', () => {
    const ids = ['ib0', 'ib1', 'ib2', 'ib3', 'ib4'];
    const s = filmScenes(base(), rep(trick(2, 0, true)), [{ playerId: 2, events: ids.map((i) => lease(2, i)) }]);
    expect(s[0]).toMatchObject({ kind: 'hit', pid: 2 });
    expect(s[1]).toMatchObject({ kind: 'rivals', r: 'ib', pops: ids });
  });
});

describe('own building work in the film', () => {
  const v = base(),
    plant = (id: string, over: object = {}) => {
      const x = v.sites.find((s) => s.id === id)!;
      Object.assign(x, { owner: v.playerId, type: 'wind', built: true, grid: true, size: 'std', mw: 18, ...over });
      return x;
    };
  it('has one scene per region, the busiest first, and follows a single plant', () => {
    plant('nd0');
    plant('ib1', { type: 'solar' });
    plant('ib2', { grid: false });
    const s = workScenes(v, { nd0: ['built', 'grid'], ib1: ['grid'], ib2: ['built'] });
    expect(s.map((x) => [x.r, x.pops, x.focus])).toEqual([
      ['ib', ['ib1', 'ib2'], undefined],
      ['nd', ['nd0'], 'nd0'],
    ]);
    expect(s[0]!.sub).toContain('wartet auf den Netzanschluss');
    expect(s[1]!.title).toBe('Neu am Netz: Windpark');
  });
  it('leaves out plots that were sold again, and a quarter without work has no scene', () => {
    plant('nd0', { owner: -1 });
    expect(workScenes(v, { nd0: ['built'] })).toEqual([]);
    expect(workScenes(v, {})).toEqual([]);
  });
  it('shows the construction site, then the plant, then the plant on the grid', () => {
    const x = plant('nd3'),
      at = (t: number) => workState(x, ['built', 'grid'], t);
    expect([at(-0.1), at(0.1), at(3)].map((y) => [y.built, y.grid])).toEqual([
      [false, false],
      [true, false],
      [true, true],
    ]);
    expect(workState(x, ['grid'], -0.1)).toMatchObject({ built: true, grid: false });
  });
});

describe('feud', () => {
  const withNews = (...events: GameEvent[]): PlayerView => ({
    ...base(),
    news: events.map((event) => ({ year: 2026, q: 0 as const, event })),
  });
  it('heats up with known blows; a secret attack of the player stays unnoticed', () => {
    expect(feud(withNews(trick(0, 1, false)), 1)).toMatchObject({ level: 0, mine: 1, last: null });
    expect(feud(withNews(trick(0, 1, true), trick(1, 0, true)), 1)).toMatchObject({ level: 2, last: 'me', theirs: 1 });
    expect(feud(withNews(trick(null, 0, false)), 1).theirs).toBe(0);
  });
  it('the last blow decides what the rival talks about', () => {
    const p = { out: false, worth: 100 } as PlayerSummary;
    expect(situation(p, 'leads', feud(withNews(trick(0, 1, true)), 1), 5)).toBe('revenge');
    expect(situation(p, 'leads', feud(withNews(trick(1, 0, true)), 1), 5)).toBe('taunt');
    expect(situation(p, 'leads', feud(withNews(), 1), -20)).toBe('falling');
  });
  it('every rival has words for every situation', () => {
    for (const t of Object.values(SITUATION_TEXT))
      for (const l of Object.values(t)) expect(l.length).toBeGreaterThan(0);
  });
});

describe('settings', () => {
  it('falls back to defaults for broken or unknown values', () => {
    expect(parsePrefs('{oops').film).toBe(true);
    expect(parsePrefs('{"music":7,"film":false,"decor":{"pet":"dragon"}}')).toMatchObject({
      music: 1,
      film: false,
      decor: { pet: 'none' },
    });
  });
  it('locked decoration needs the headquarters', () => {
    const d = { ...parsePrefs(null).decor, pet: 'gull' };
    expect(decorAt(1, d).pet).toBe('none');
    expect(decorAt(2, d).pet).toBe('gull');
  });
});

describe('surroundings', () => {
  it('the village grows with the plants up to its limit', () => {
    expect(houseCount(0)).toBeLessThan(houseCount(5));
    expect(houseCount(16)).toBe(houseCount(40));
  });
  it('the music follows the situation', () => {
    const o = { cash: 5e6, loan: 0, creditLimit: 1e7, rank: 1, players: 4, turn: 10 };
    expect(musicMood(o)).toBe('bright');
    expect(musicMood({ ...o, rank: 4 })).toBe('tense');
    expect(musicMood({ ...o, turn: 0 })).toBe('calm');
    expect(musicMood({ ...o, cash: 0, loan: 1e7 })).toBe('tense');
  });
});

describe('newspaper', () => {
  it('puts the weightiest news of the last two quarters on top and drops nothing', () => {
    S.view = base();
    const story = (d: string, event: GameEvent) => ({ d, event, kind: 'info' as const, text: '' });
    const world = story('Q4', { type: 'worldEvent', key: 'lull' }),
      old = story('Q1', { type: 'worldEvent', key: 'gasShock' }),
      list = [story('Q4', lease(1, 'nd0')), world, story('Q3', lease(1, 'nd1')), old];
    const { top, rest } = layout(list);
    expect(top[0]).toBe(world);
    expect(rest).toEqual([old]);
  });
  it('tells whether a reported outage of an own plant is still open', () => {
    const v = (S.view = base()),
      x = v.sites.find((s) => s.id === 'nd0')!,
      hack: GameEvent = { ...trick(1, 0, true), trick: 'hack' } as GameEvent,
      older: GameEvent = { type: 'plantFault', playerId: 0, siteId: 'nd0', cause: 'technical' },
      list = [{ event: hack }, { event: older }];
    expect(outage(hack, list)).toBeNull(); // not an own plant
    Object.assign(x, { owner: 0, type: 'wind', built: true, grid: true, fault: true });
    expect([outage(hack, list), outage(older, list)]).toEqual(['open', 'over']);
    x.fault = false;
    expect(outage(hack, list)).toBe('over');
    expect(outage(trick(1, 0, true), list)).toBeNull(); // a citizens' initiative is no outage
  });
});
