/**
 * The film of the quarter: up to three short scenes of what really happened (weather, blows against the
 * player, permits, a rivals' land grab) before the report. A quiet quarter has no film. A click goes on to the
 * next scene, Escape or the button skips the rest, and it can be switched off for good.
 */
import type {
  GameEvent,
  PlayerView,
  QuarterReport,
  RegionKey,
  RivalActionLog,
  SiteView,
  TrickType,
  WorldEventKey,
} from '@power-tycoon/engine';
import { esc, mwh, qStr } from '../format.js';
import { ambience } from '../music.js';
import { toast } from '../modal.js';
import { PREFS, savePrefs } from '../prefs.js';
import { registerScenes, setSceneFx } from '../scene/index.js';
import type { Weather } from '../scene/weather.js';
import { SND } from '../sound.js';
import { isPhone, RMO } from '../state.js';
import {
  CALL_TEXT,
  HIST_TEXT,
  MILESTONE_NAME,
  newsTexts,
  PLANT_NAME,
  REGION_TEXT,
  rivalSummaryText,
  siteName,
  worldText,
} from '../texts.js';
import { portrait } from './companies.js';
import { biggestRegion } from './moments.js';

export interface FilmScene {
  kind: 'world' | 'hit' | 'permit' | 'fault' | 'rivals';
  r: RegionKey;
  /** Plain text; the player's film escapes it. */
  kicker: string;
  title: string;
  sub: string;
  weather?: Weather;
  /** Plot the camera moves to. */
  focus?: string;
  /** Rival whose portrait and words are shown (only if the player may know who it was). */
  pid?: number;
  quote?: string;
  stamp?: 'ok' | 'no';
  /** Plots that changed, in the order in which they appear. */
  pops?: string[];
}

/** Headline of a trick from the victim's side. */
const HIT_TITLE: Record<TrickType, string> = {
  klage: 'Klage gegen dich',
  bi: 'Bürger protestieren',
  hack: 'Hackerangriff',
};

const MAX_SCENES = 3;
/** So many moves of the rivals in one region are worth a scene. */
const LAND_GRAB = 5;

const WORLD: Record<WorldEventKey, { r: RegionKey | null; weather?: Weather }> = {
  darkDoldrums: { r: null, weather: 'dark' },
  recordSummer: { r: 'ib', weather: 'heat' },
  lull: { r: 'nd', weather: 'calm' },
  stormSeries: { r: 'ns', weather: 'storm' },
  gasShock: { r: null },
  gridExpansion: { r: null },
  drought: { r: 'al', weather: 'heat' },
  industryDip: { r: null },
};

/** "Dunkelflaute: Kein Wind …" or two sentences: headline and the rest. */
function split(t: string): [string, string] {
  const m = /^(.+?)(?::|\.) (.+)$/.exec(t);
  return m ? [m[1]!, m[2]![0]!.toUpperCase() + m[2]!.slice(1)] : [t, ''];
}
const plain = (html: string): string => {
  const t = html.replace(/<[^>]+>/g, '');
  return t
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
};
const movedSite = (e: GameEvent): string | null =>
  e.type === 'siteLeased' || e.type === 'plantBuilt' || e.type === 'buildStarted' || e.type === 'gridConnected'
    ? e.siteId
    : null;

/** The scenes of a quarter, the most telling first; empty after a quiet one. */
export function filmScenes(after: PlayerView, rep: QuarterReport, rivals: RivalActionLog[]): FilmScene[] {
  const me = after.playerId,
    site = (id: string) => after.sites.find((x) => x.id === id),
    home = biggestRegion(after, 'nd'),
    out: FilmScene[] = [];

  const world = rep.events.find((e) => e.type === 'worldEvent' || e.type === 'historicEvent');
  if (world?.type === 'worldEvent') {
    const W = WORLD[world.key],
      [title, sub] = split(worldText(world.key, world.region));
    out.push({
      kind: 'world',
      r: world.region ?? W.r ?? home,
      kicker: W.weather ? 'Wetterlage' : 'Energiemarkt',
      title,
      sub,
      ...(W.weather ? { weather: W.weather } : {}),
    });
  } else if (world?.type === 'historicEvent')
    out.push({
      kind: 'world',
      r: home,
      kicker: 'Energiepolitik',
      title: MILESTONE_NAME[world.key],
      sub: HIST_TEXT[world.key]!,
    });

  const hit = rep.events.find((e) => e.type === 'trickSucceeded' && e.targetId === me);
  if (hit?.type === 'trickSucceeded') {
    const x = site(hit.siteId),
      known = hit.actorId !== null && hit.actorId !== me && !hit.caught;
    if (x)
      out.push({
        kind: 'hit',
        r: x.r,
        focus: x.id,
        kicker: 'Angriff auf ' + siteName(x),
        title: HIT_TITLE[hit.trick],
        sub: plain(newsTexts(after, hit)[0]?.text ?? ''),
        ...(known ? { pid: hit.actorId!, quote: CALL_TEXT[hit.actorId!]?.tricked ?? '' } : {}),
      });
  }

  const permits = rep.events.filter((e) => e.type === 'permitDecided' && e.playerId === me),
    // a rejection matters more than a permit: it needs a decision
    p = permits.find((e) => e.type === 'permitDecided' && !e.approved) ?? permits[0];
  if (p?.type === 'permitDecided') {
    const x = site(p.siteId),
      more = permits.length - 1;
    if (x)
      out.push({
        kind: 'permit',
        r: x.r,
        focus: x.id,
        kicker: 'Post vom Amt · ' + siteName(x),
        title: p.approved ? 'Genehmigung erteilt' : 'Antrag abgelehnt',
        sub: `${PLANT_NAME[p.plantType]} in ${REGION_TEXT[x.r].name}${more ? ` · und ${more} ${more > 1 ? 'weitere Bescheide' : 'weiterer Bescheid'}` : ''}`,
        stamp: p.approved ? 'ok' : 'no',
      });
  }

  const fault = rep.events.find((e) => e.type === 'plantFault' && e.playerId === me);
  if (fault?.type === 'plantFault') {
    const x = site(fault.siteId);
    if (x)
      out.push({
        kind: 'fault',
        r: x.r,
        focus: x.id,
        kicker: siteName(x) + ' · ' + REGION_TEXT[x.r].name,
        title: fault.cause === 'storm' ? 'Sturmschaden' : 'Technische Störung',
        sub: 'Die Anlage steht still, bis sie repariert ist.',
        ...(fault.cause === 'storm' ? { weather: 'storm' as const } : {}),
      });
  }

  // the region where the rivals moved most
  const by = new Map<RegionKey, Set<string>>();
  for (const e of rivals.flatMap((l) => l.events)) {
    const id = movedSite(e),
      x = id ? site(id) : undefined;
    if (x) by.set(x.r, (by.get(x.r) ?? new Set()).add(x.id));
  }
  const [r, pops] = [...by].sort((a, b) => b[1].size - a[1].size)[0] ?? [];
  if (r && pops && pops.size >= LAND_GRAB) {
    const lines = rivals.flatMap((l) => {
      const here = l.events.filter((e) => {
        const id = movedSite(e);
        return !!id && pops.has(id);
      });
      return here.length ? [`${after.players[l.playerId]!.name}: ${rivalSummaryText(here)}`] : [];
    });
    out.push({
      kind: 'rivals',
      r,
      kicker: 'Die Konkurrenz · ' + REGION_TEXT[r].name,
      title: `${pops.size} Flächen in Bewegung`,
      sub: lines.join('\n'),
      pops: [...pops],
    });
  }
  return out.slice(0, MAX_SCENES);
}

const SECONDS: Record<FilmScene['kind'], number> = { world: 4, hit: 4.4, permit: 3.2, fault: 3.2, rivals: 4.2 };
/** When the plot with index `k` in `pops` changes (seconds into the scene). */
const popAt = (k: number, n: number): number => 0.7 + k * Math.min(0.32, 2.2 / n);

/** Plays the film; resolves when it is over or skipped. `before` = the view when the quarter was ended. */
export function playFilm(scenes: FilmScene[], before: PlayerView, rep: QuarterReport): Promise<void> {
  if (RMO || !PREFS.film || !scenes.length) return Promise.resolve();
  const total = scenes.reduce((a, s) => a + SECONDS[s.kind], 0),
    old = new Map(before.sites.map((x) => [x.id, x])),
    key = 'film',
    el = document.createElement('div');
  el.className = 'cine film';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Quartalsfilm');
  el.innerHTML = `<div class="cine-stage"><canvas class="cine-cv" data-scene="${scenes[0]!.r}" data-fx="${key}" aria-hidden="true"></canvas>
    <div class="film-segs" aria-hidden="true">${scenes.map((s) => `<i style="flex:${SECONDS[s.kind]}"><u></u></i>`).join('')}</div>
    <div class="film-meter"><span class="label">Erzeugt in ${qStr(rep.year, rep.q)}</span><b class="mono" data-m>${mwh(0)}</b></div>
    <div class="film-body" aria-live="polite"></div></div>
    <div class="film-foot"><span>${isPhone() ? 'Tippen' : 'Klicken'} für die nächste Szene</span><button class="btn small" data-film="skip">Überspringen</button><button class="btn small" data-film="off">Film ausschalten</button></div>`;
  document.body.appendChild(el);
  const cv = el.querySelector('canvas')!,
    body = el.querySelector<HTMLElement>('.film-body')!,
    meter = el.querySelector('[data-m]')!,
    bars = [...el.querySelectorAll<HTMLElement>('.film-segs u')];

  return new Promise((resolve) => {
    let i = -1,
      t0 = 0,
      raf = 0,
      popped = 0,
      past = 0;
    const show = (k: number): void => {
      if (i >= 0) {
        past += SECONDS[scenes[i]!.kind];
        bars[i]!.style.width = '100%';
      }
      i = k;
      const c = scenes[k];
      if (!c) return finish();
      t0 = performance.now();
      popped = 0;
      const pops = c.pops ?? [];
      cv.dataset.scene = c.r;
      setSceneFx(key, {
        start: t0,
        dayAt: 0.2,
        q: rep.q,
        ...(c.weather ? { weather: c.weather } : {}),
        ...(c.focus ? { focus: c.focus, zoom: (s: number) => 1 + 1.1 * ease(s / 1.3) } : {}),
        // a changed plot looks like before until its turn
        site: (x: SiteView, s: number) => {
          const n = pops.indexOf(x.id);
          return n >= 0 && s < popAt(n, pops.length) ? (old.get(x.id) ?? x) : x;
        },
        over: (fr, plots, s) => {
          pops.forEach((id, n) => {
            const f = (s - popAt(n, pops.length)) / 0.7,
              p = plots.find((q) => q.x.id === id);
            if (!p || f < 0 || f > 1) return;
            fr.ctx.strokeStyle = `rgba(255,255,255,${1 - f})`;
            fr.ctx.lineWidth = fr.W * 0.006 * (1 - f) + 1;
            fr.ctx.beginPath();
            fr.ctx.ellipse(p.qd.cx, p.qd.cy, p.qd.bw * (0.2 + f * 0.5), p.qd.bw * (0.07 + f * 0.17), 0, 0, 7);
            fr.ctx.stroke();
          });
        },
      });
      registerScenes();
      ambience(c.r, c.weather);
      body.innerHTML = `<div class="cine-cap k-${c.kind}"><span class="label">${esc(c.kicker)}</span><h2 class="pop">${esc(c.title)}</h2><p>${esc(c.sub).replace(/\n/g, '<br>')}</p></div>
        ${c.stamp ? `<span class="film-stamp ${c.stamp}">${c.stamp === 'ok' ? 'Genehmigt' : 'Abgelehnt'}</span>` : ''}
        ${c.pid !== undefined ? `<div class="film-foe" style="--oc:var(--c${c.pid})">${portrait(c.pid, 132, 'grin')}<q>${esc(c.quote ?? '')}</q></div>` : ''}`;
      if (c.stamp) setTimeout(() => el.isConnected && i === k && SND.stamp(), 700);
      else if (c.kind === 'hit' || c.kind === 'fault') SND.alarm();
      else SND.whoosh();
    };
    const finish = (): void => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
      el.classList.add('out');
      ambience(null);
      setTimeout(() => {
        el.remove();
        setSceneFx(key, null);
        registerScenes();
      }, 260);
      resolve();
    };
    const onKey = (e: KeyboardEvent): void => {
      const onButton = (e.target as HTMLElement).closest?.('.film button');
      if (e.key === 'Tab') {
        // the focus stays on the film's two buttons
        e.preventDefault();
        const b = [...el.querySelectorAll<HTMLElement>('[data-film]')];
        b[b[0] === document.activeElement ? 1 : 0]!.focus();
        return;
      }
      if (onButton && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') finish();
      else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') show(i + 1);
    };
    el.addEventListener('click', (e) => {
      if (el.classList.contains('out')) return;
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-film]')?.dataset.film;
      if (b === 'off') {
        PREFS.film = false;
        savePrefs();
        toast('Der Quartalsfilm ist aus. Du kannst ihn in den Einstellungen wieder einschalten.');
      }
      if (b) finish();
      else show(i + 1);
    });
    window.addEventListener('keydown', onKey, true);
    const step = (now: number): void => {
      const c = scenes[i];
      if (!c || el.classList.contains('out')) return;
      const s = Math.max(0, (now - t0) / 1000),
        D = SECONDS[c.kind];
      bars[i]!.style.width = Math.min(100, (s / D) * 100) + '%';
      meter.textContent = mwh(Math.round(rep.gen * Math.min(1, (past + s) / (total - 0.4))));
      while (c.pops && popped < c.pops.length && s >= popAt(popped, c.pops.length)) {
        SND.place();
        popped++;
      }
      if (s >= D) show(i + 1);
      raf = requestAnimationFrame(step);
    };
    show(0);
    el.querySelector<HTMLElement>('[data-film="skip"]')!.focus({ preventScroll: true });
    raf = requestAnimationFrame(step);
  });
}
const ease = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
