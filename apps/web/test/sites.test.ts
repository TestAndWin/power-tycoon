import { describe, expect, it } from 'vitest';
import { createGame, playerView } from '@power-tycoon/engine';
import { S, UI } from '../src/state.js';
import { vSites } from '../src/ui/sites.js';

describe('site detail', () => {
  it('puts the missing-money hint of the repowering below the button, not beside it', () => {
    const g = createGame({ companyName: 'Test AG', autoMinigames: true, seed: 7 });
    Object.assign(
      g.sites.find((x) => x.id === 'nd1')!,
      {
        owner: 0,
        type: 'wind',
        permit: 'approved',
        built: true,
        grid: true,
      },
    );
    g.players[0]!.cash = 1e6;
    S.view = playerView(g, 0);
    Object.assign(UI, { region: 'nd', sel: 'nd1' });
    const html = vSites();
    expect(html).toContain('Es fehlen');
    expect(html).toMatch(/<div class="withinfo">(?:(?!<\/div>).)*data-act="repower"/s);
    expect(html).not.toMatch(/<div class="withinfo">(?:(?!<\/div>).)*Es fehlen/s);
  });

  it('offers a partial connection and switching off, and says what they mean', () => {
    const g = createGame({ companyName: 'Test AG', autoMinigames: true, seed: 7 });
    const plant = { owner: 0, permit: 'approved', built: true };
    Object.assign(
      g.sites.find((x) => x.id === 'ib0')!,
      { ...plant, type: 'batt' },
    );
    Object.assign(
      g.sites.find((x) => x.id === 'ib1')!,
      { ...plant, type: 'solar', grid: true },
    );
    g.grid.ib = 55;
    const html = (id: string) => {
      S.view = playerView(g, 0);
      Object.assign(UI, { region: 'ib', sel: id });
      return vSites();
    };
    expect(html('ib0')).toContain('Es sind nur 25 von 50 MW frei');
    expect(html('ib1')).toContain('data-act="switchOff"');
    Object.assign(
      g.sites.find((x) => x.id === 'ib0')!,
      { grid: true, gridMw: 25 },
    );
    expect(html('ib0')).toContain('25 von 50 MW</dd>');
    Object.assign(
      g.sites.find((x) => x.id === 'ib1')!,
      { grid: false, off: true },
    );
    expect(html('ib1')).toContain('Wieder einschalten');
    expect(html('ib0')).toContain('Einspeisung erhöhen: +25 MW');
  });

  it('says why a plant delivers nothing, also after the end of the game', () => {
    const g = createGame({ companyName: 'Test AG', autoMinigames: true, seed: 7 });
    const x = g.sites.find((s) => s.id === 'ns1')!;
    Object.assign(x, { owner: 0, type: 'off', permit: 'approved', built: true, grid: true });
    const html = () => {
      S.view = playerView(g, 0);
      Object.assign(UI, { region: 'ns', sel: 'ns1' });
      return vSites();
    };
    expect(html()).not.toContain('Steht still');
    g.over = 'time';
    expect(html()).not.toContain('Steht still');
    x.fault = true;
    expect(html()).toContain('<dt>Steht still</dt><dd>Störung</dd>');
    Object.assign(g, { year: 2036, q: 0 });
    g.news.unshift({
      year: 2035,
      q: 3,
      event: { type: 'trickSucceeded', actorId: 1, targetId: 0, trick: 'hack', siteId: 'ns1', suspected: true },
    });
    expect(html()).toContain('<dt>Steht still</dt><dd>Hackerangriff · Q4 2035</dd>');
    expect(html()).toContain('Außer Betrieb</span>');
    g.over = false;
    x.outage = { cause: 'storm', year: 2035, q: 2 };
    expect(html()).toContain('<dt>Steht still</dt><dd>Sturmschaden · Q3 2035</dd>');
    expect(html()).toContain('Störung!</span>');
  });
});
