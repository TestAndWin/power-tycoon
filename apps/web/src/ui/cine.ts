/**
 * Cinematic moments: short full-screen shots of a landscape for the big moments of the game (a plant is
 * finished, a plant goes on the grid, the quarter runs by, a milestone makes the front page, the finale).
 * Every shot can be skipped with a click or Escape; with reduced motion they are left out.
 */
import {
  clamp,
  GAME_YEARS,
  PLANTS,
  type PlayerView,
  type QuarterReport,
  type RegionKey,
  type SiteView,
} from '@power-tycoon/engine';
import { esc, money, mwh, qStr } from '../format.js';
import { registerScenes, setSceneFx, type SceneFx } from '../scene/index.js';
import { along, cablePath, drawCable, drawPulse } from '../scene/flow.js';
import type { Frame, Plot } from '../scene/frame.js';
import { SND } from '../sound.js';
import { isPhone, RMO } from '../state.js';
import { PLANT_NAME, REGION_TEXT, siteName } from '../texts.js';
import { crest, portrait } from './companies.js';
import { byRank } from './rivals.js';

const ease = (x: number): number => {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};

let seq = 0;

/**
 * Shows `html` in the cinematic layer until `seconds` have passed or the player skips. `tick` runs every
 * frame with the seconds since the start (captions, counters, sounds).
 */
function shot(html: string, seconds: number, tick?: (s: number, el: HTMLElement) => void, cls = ''): Promise<void> {
  const el = document.createElement('div');
  el.className = 'cine ' + cls;
  el.innerHTML = html + `<span class="cine-skip">${isPhone() ? 'Tippen' : 'Klicken'} zum Überspringen</span>`;
  document.body.appendChild(el);
  registerScenes();
  const t0 = performance.now();
  return new Promise((resolve) => {
    let raf = 0;
    const done = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', key, true);
      el.classList.add('out');
      setTimeout(() => {
        el.remove();
        registerScenes();
      }, 260);
      resolve();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        done();
      }
    };
    el.addEventListener('click', done, { once: true });
    window.addEventListener('keydown', key, true);
    const step = (now: number) => {
      const s = (now - t0) / 1000;
      if (s >= seconds) return done();
      tick?.(s, el);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  });
}

/** Registers a scene fx under a fresh key and returns the canvas markup for it. */
function fxCanvas(r: RegionKey, fx: SceneFx, cls = 'cine-cv'): { key: string; html: string } {
  const key = 'cine' + ++seq;
  setSceneFx(key, fx);
  return { key, html: `<canvas class="${cls}" data-scene="${r}" data-fx="${key}" aria-hidden="true"></canvas>` };
}

/** Runs `fn` once when the shot passes `at` seconds. */
function once(): (s: number, at: number, fn: () => void) => void {
  const fired = new Set<number>();
  return (s, at, fn) => {
    if (s >= at && !fired.has(at)) {
      fired.add(at);
      fn();
    }
  };
}

function caption(kicker: string, title: string, sub = ''): string {
  return `<div class="cine-cap"><span class="label" data-k>${kicker}</span><h2 data-t>${title}</h2><p data-s>${sub}</p></div>`;
}
function setCap(el: HTMLElement, k: string | null, t: string | null, sub?: string): void {
  if (k !== null) el.querySelector('[data-k]')!.textContent = k;
  if (t !== null) {
    const h = el.querySelector<HTMLElement>('[data-t]')!;
    if (h.textContent !== t) {
      h.textContent = t;
      h.classList.remove('pop');
      void h.offsetWidth;
      h.classList.add('pop');
    }
  }
  if (sub !== undefined) el.querySelector('[data-s]')!.innerHTML = sub;
}

/** Dust and a white flash around a plot (the construction is finished). */
function drawDust(fr: Frame, p: Plot, f: number): void {
  const { ctx } = fr,
    u = p.qd.bw,
    x = p.qd.cx,
    y = p.qd.y1 - (p.qd.y1 - p.qd.y0) * 0.22;
  ctx.save();
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2,
      r = u * (0.15 + f * 0.55),
      px = x + Math.cos(a) * r,
      py = y + Math.sin(a) * r * 0.32 - f * u * 0.08;
    ctx.fillStyle = `rgba(226,210,180,${0.75 * (1 - f)})`;
    ctx.beginPath();
    ctx.arc(px, py, u * (0.05 + f * 0.09), 0, 7);
    ctx.fill();
  }
  if (f < 0.35) {
    const rg = ctx.createRadialGradient(x, y - u * 0.3, 0, x, y - u * 0.3, u * 0.9);
    rg.addColorStop(0, `rgba(255,252,235,${0.85 * (1 - f / 0.35)})`);
    rg.addColorStop(1, 'rgba(255,252,235,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - u, y - u * 1.3, u * 2, u * 2);
  }
  ctx.restore();
}

/** The construction site turns into the finished plant. */
export function playBuild(x: SiteView): Promise<void> {
  if (RMO || !x.type) return Promise.resolve();
  const name = PLANT_NAME[x.type],
    DONE = 1.7;
  const { key, html } = fxCanvas(x.r, {
    start: performance.now(),
    focus: x.id,
    zoom: (s) => 1 + 1.15 * ease(s / 1.4),
    site: (y, s) => (y.id === x.id && s < DONE ? { ...y, built: false } : y),
    over: (fr, plots, s) => {
      const p = plots.find((q) => q.x.id === x.id);
      if (p && s > DONE && s < DONE + 1.1) drawDust(fr, p, (s - DONE) / 1.1);
    },
  });
  const at = once();
  return shot(
    `<div class="cine-stage">${html}${caption('Baustelle ' + siteName(x) + ' · ' + REGION_TEXT[x.r].name, 'Die Montage läuft …')}</div>`,
    3.6,
    (s, el) => {
      at(s, 0.35, () => SND.clank());
      at(s, 0.95, () => SND.clank());
      at(s, DONE, () => {
        SND.stamp();
        SND.ok();
        setCap(el, null, name + ' steht!', `${x.mw} MW · jetzt fehlt nur noch der Netzanschluss`);
      });
    },
  ).finally(() => setSceneFx(key, null));
}

/** The cable runs from the plant to the substation, the plant starts and the power flows. */
export function playConnect(x: SiteView): Promise<void> {
  if (RMO || !x.type) return Promise.resolve();
  const ON = 2.0,
    est = x.own?.genEstimate ?? 0,
    store = PLANTS[x.type].cls === 'store';
  const { key, html } = fxCanvas(x.r, {
    start: performance.now(),
    focus: x.id,
    zoom: (s) => (s < 0.9 ? 1.35 + 0.45 * ease(s / 0.9) : 1.8 - 0.62 * ease((s - 1.0) / 1.3)),
    site: (y, s) => (y.id === x.id && s < ON ? { ...y, grid: false } : y),
    over: (fr, plots, s) => {
      const p = plots.find((q) => q.x.id === x.id);
      if (!p) return;
      const P = cablePath(fr, p);
      if (s > 0.9) drawCable(fr, P, ease((s - 0.9) / (ON - 0.9)), s < ON ? 1 : Math.max(0.25, 1 - (s - ON) / 1.2));
      if (s > 0.9 && s < ON) drawPulse(fr, along(P, ease((s - 0.9) / (ON - 0.9))), fr.W * 0.006, '255,236,140', 1);
      if (s >= ON) {
        // a ring of light around the plant and a burst of pulses towards the substation
        const f = Math.min(1, (s - ON) / 0.8);
        const { ctx } = fr;
        ctx.save();
        ctx.strokeStyle = `rgba(255,222,110,${1 - f})`;
        ctx.lineWidth = fr.W * 0.004 * (1 - f) + 1;
        ctx.beginPath();
        ctx.ellipse(p.qd.cx, p.qd.cy, p.qd.bw * (0.2 + f * 0.6), p.qd.bw * (0.07 + f * 0.2), 0, 0, 7);
        ctx.stroke();
        ctx.restore();
        for (let k = 0; k < 6; k++) {
          const g = (s - ON) * 0.55 - k * 0.09;
          if (g > 0 && g < 1) drawPulse(fr, along(P, g), fr.W * 0.0045, '255,214,90', 1 - g * 0.5);
        }
      }
    },
  });
  const at = once();
  return shot(
    `<div class="cine-stage">${html}${caption(siteName(x) + ' · ' + REGION_TEXT[x.r].name, 'Kabel wird verlegt …')}</div>`,
    4.6,
    (s, el) => {
      at(s, 0.9, () => SND.whoosh());
      at(s, ON, () => {
        SND.zap();
        SND.ok();
        setCap(
          el,
          null,
          'Am Netz!',
          `${PLANT_NAME[x.type!]} · ${x.mw} MW${est && !store ? ' · erwartet <b>' + mwh(est) + '</b> je Quartal' : ''}`,
        );
      });
    },
  ).finally(() => setSceneFx(key, null));
}

/** The quarter runs by in a time lapse over the player's biggest region; generation and cash count up. */
export function playQuarter(rep: QuarterReport, view: PlayerView, r: RegionKey): Promise<void> {
  if (RMO) return Promise.resolve();
  const { key, html } = fxCanvas(r, { start: performance.now(), day: 60, dayAt: 0.08, anim: 4 });
  const from = qStr(rep.year, rep.q),
    to = qStr(view.year, view.q),
    D = 3.8;
  const at = once();
  return shot(
    `<div class="cine-stage">${html}<div class="cine-cap"><span class="label">${esc(REGION_TEXT[r].name)}</span><h2 data-t>${from}</h2><p class="cine-count"><span>Erzeugung <b data-g>0 MWh</b></span><span>Kasse <b data-c>${money(rep.startCash)}</b></span></p></div><div class="cine-clock" aria-hidden="true"><i data-h></i></div></div>`,
    D,
    (s, el) => {
      at(s, 0, () => SND.whoosh());
      const k = ease(s / (D - 0.7));
      el.querySelector('[data-g]')!.textContent = mwh(Math.round(rep.gen * k));
      el.querySelector('[data-c]')!.textContent = money(Math.round(rep.startCash + (rep.endCash - rep.startCash) * k));
      el.querySelector<HTMLElement>('[data-h]')!.style.transform = `rotate(${s * 520}deg)`;
      at(s, D - 0.7, () => {
        SND.stamp();
        setCap(el, null, to);
      });
    },
    'tl',
  ).finally(() => setSceneFx(key, null));
}

/* ---------- confetti ---------- */

/** Paper confetti in the company colours over `host` for `seconds`. */
export function confetti(host: HTMLElement, seconds = 4): void {
  if (RMO) return;
  const cv = document.createElement('canvas');
  cv.className = 'confetti';
  host.appendChild(cv);
  const W = (cv.width = host.clientWidth),
    H = (cv.height = host.clientHeight),
    c = cv.getContext('2d')!,
    cs = getComputedStyle(document.documentElement),
    cols = ['--c0', '--c1', '--c2', '--c3', '--gold'].map((v) => cs.getPropertyValue(v).trim() || '#f2b53a');
  const P = Array.from({ length: 150 }, (_, i) => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3,
    y: H * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -6 - Math.random() * 12,
    r: Math.random() * 6,
    vr: (Math.random() - 0.5) * 0.4,
    w: 6 + Math.random() * 7,
    h: 4 + Math.random() * 5,
    col: cols[i % cols.length]!,
    ph: Math.random() * 6,
  }));
  const t0 = performance.now();
  const step = (now: number) => {
    const s = (now - t0) / 1000;
    if (s > seconds || !cv.isConnected) return cv.remove();
    c.clearRect(0, 0, W, H);
    c.globalAlpha = Math.min(1, (seconds - s) * 1.5);
    for (const p of P) {
      p.vy += 0.32;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx + Math.sin(s * 3 + p.ph) * 0.8;
      p.y += p.vy;
      p.r += p.vr;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.r);
      c.scale(1, Math.cos(s * 6 + p.ph));
      c.fillStyle = p.col;
      c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      c.strokeStyle = 'rgba(42,32,22,.6)';
      c.lineWidth = 1;
      c.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h);
      c.restore();
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- milestones on the front page ---------- */

export interface Moment {
  headline: string;
  sub: string;
  r: RegionKey;
}

/** A milestone as the front page of the Energie-Kurier, spinning in with confetti. */
export function showFrontPage(m: Moment, view: PlayerView): Promise<void> {
  const html = `<div class="paper-wrap"><article class="frontpage">
      <header><span class="mono">${qStr(view.year, view.q)}</span><b>ENERGIE-KURIER</b><span class="mono">Sonderausgabe</span></header>
      <h2>${esc(m.headline)}</h2>
      <div class="fp-body"><canvas data-scene="${m.r}" data-mini="1" aria-hidden="true"></canvas><p>${esc(m.sub)}</p></div>
      <footer><span class="lines"></span><span class="lines"></span></footer>
    </article><span class="cine-skip">Klicken zum Weiterlesen</span></div>`;
  const el = document.createElement('div');
  el.className = 'cine fp' + (RMO ? ' still' : '');
  el.innerHTML = html;
  document.body.appendChild(el);
  registerScenes();
  SND.paper();
  setTimeout(
    () => {
      SND.ok();
      confetti(el, 4.5);
    },
    RMO ? 0 : 750,
  );
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener('keydown', key, true);
      el.classList.add('out');
      setTimeout(() => {
        el.remove();
        registerScenes();
      }, 260);
      resolve();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        done();
      }
    };
    // the paper needs a moment to land before a click counts
    setTimeout(() => el.addEventListener('click', done, { once: true }), RMO ? 0 : 600);
    window.addEventListener('keydown', key, true);
  });
}

/* ---------- finale ---------- */

/**
 * End of the game: the four regions fill up with the plants of the whole game in a time lapse while the
 * years run by, then the four CEOs step onto the podium.
 */
export async function playFinale(view: PlayerView): Promise<void> {
  if (!RMO) await finaleLapse(view);
  await podium(view);
}

function finaleLapse(view: PlayerView): Promise<void> {
  const D = 6.5,
    quarters = Math.max(4, (view.endYear - view.startYear) * 4 || GAME_YEARS * 4);
  // own plants appear by their age, the rivals' spread over the years (their age is not known)
  const when = (x: SiteView): number => {
    if (x.owner < 0) return 2;
    if (x.own) return clamp(1 - x.own.age / quarters, 0.02, 0.95);
    const h = Math.sin((x.i + 1) * 12.9898 + x.r.charCodeAt(0) * 78.233) * 43758.5453;
    return 0.05 + (h - Math.floor(h)) * 0.85;
  };
  const keys: string[] = [];
  const start = performance.now();
  const cells = (['nd', 'ns', 'ib', 'al'] as RegionKey[])
    .map((r) => {
      const { key, html } = fxCanvas(r, {
        start,
        day: 7,
        dayAt: 0.06,
        anim: 1.5,
        site: (x, s) => (when(x) * (D - 1.2) <= s ? x : { ...x, owner: -1, type: null, built: false, grid: false }),
      });
      keys.push(key);
      return `<figure>${html}<figcaption>${REGION_TEXT[r].name}</figcaption></figure>`;
    })
    .join('');
  const at = once();
  return shot(
    `<div class="cine-stage fin"><div class="fin-grid">${cells}</div><div class="cine-cap"><span class="label">${view.endYear - view.startYear} Jahre Energiewende</span><h2 data-t>${view.startYear}</h2></div></div>`,
    D,
    (s, el) => {
      at(s, 0, () => SND.whoosh());
      const y =
        view.startYear +
        Math.min(view.endYear - view.startYear - 1, Math.floor((s / (D - 1.2)) * (view.endYear - view.startYear)));
      setCap(el, null, String(Math.max(view.startYear, y)));
      at(s, D - 1.0, () => SND.stamp());
    },
    'fin-lapse',
  ).finally(() => keys.forEach((k) => setSceneFx(k, null)));
}

function podium(view: PlayerView): Promise<void> {
  const rank = view.players.slice().sort(byRank),
    won = view.over !== 'bankrupt' && rank[0]!.human;
  // classic podium order: 2nd, 1st, 3rd, then 4th a step lower
  const order = [1, 0, 2, 3].filter((i) => rank[i]);
  const steps = order
    .map((i) => {
      const p = rank[i]!;
      return `<div class="step s${i + 1}${p.human ? ' me' : ''}" style="--oc:var(--c${p.id});--d:${(3 - i) * 0.25}s">
        <div class="who">${portrait(p.id, i === 0 ? 96 : 72, p.human ? null : i === 0 ? 'grin' : i === 3 ? 'sad' : null)}<b>${esc(p.name)}</b><span class="mono">${p.out ? 'insolvent' : money(p.worth, true)}</span></div>
        <div class="block">${crest(p.id, 30)}<span class="place">${i + 1}</span></div></div>`;
    })
    .join('');
  const el = document.createElement('div');
  el.className = 'cine podium-wrap';
  el.innerHTML = `<div class="podium-card"><span class="label">Endstand ${view.endYear - 1}</span><h2>${won ? 'Du führst die Energiewende an!' : view.over === 'bankrupt' ? 'Dein Konzern ist insolvent' : 'Das Rennen ist gelaufen'}</h2><div class="podium">${steps}</div><div class="foot"><button class="btn primary big" data-podium>Ergebnis ansehen</button></div></div>`;
  document.body.appendChild(el);
  SND.ok();
  setTimeout(
    () => {
      if (won) {
        SND.coin();
        confetti(el, 6);
      }
    },
    RMO ? 0 : 1100,
  );
  return new Promise((resolve) => {
    const btn = el.querySelector<HTMLButtonElement>('[data-podium]')!;
    btn.focus({ preventScroll: true });
    btn.addEventListener('click', () => {
      el.remove();
      resolve();
    });
  });
}
