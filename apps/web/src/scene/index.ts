/**
 * Animated region landscapes (ported from legacy/src/scene.js). Every `canvas[data-scene]` on the page
 * is registered and redrawn about 30 times per second; with reduced motion it is drawn once.
 */
import { clamp, SEASON } from '@power-tycoon/engine';
import { playerMark } from '../players.js';
import { RMO, S, UI } from '../state.js';
import { mix } from './color.js';
import {
  drawAtmosphere,
  drawAviationLights,
  drawCloudShadows,
  drawHaze,
  drawNightFrames,
  drawNightLights,
  drawTexture,
  drawVignette,
  noiseCanvas,
} from './effects.js';
import type { SiteView } from '@power-tycoon/engine';
import { drawGridFlow, drawSubstation } from './flow.js';
import type { Ctx, Frame, Plot } from './frame.js';
import { drawLife } from './life.js';
import { geo, quad } from './geometry.js';
import { drawFarScenery, drawGround } from './landscape.js';
import { drawObject, drawOwnerFlag } from './objects.js';
import { DEFAULT_PLAYER_COLORS, FIELDS, SEASONS } from './palette.js';
import { drawFields, drawPlotFrames } from './plots.js';
import { showcase } from './showcase.js';
import { drawCrew, drawPasture, drawProtest, drawSettlement, drawShips } from './settlement.js';
import { drawSky } from './sky.js';
import { drawWeather, WEATHER_WIND, type Weather } from './weather.js';

export { geo, quad } from './geometry.js';

interface Scene {
  cv: HTMLCanvasElement;
  ctx: Ctx;
  W: number;
  H: number;
  r: Frame['r'];
  mini: boolean;
  /** The full-screen landscape of the start screen: no hover or selection, made-up plants in an empty region. */
  backdrop: boolean;
  pat?: CanvasPattern | null;
  /** Cinematic settings of this canvas (`data-fx`), see `setSceneFx`. */
  fx?: SceneFx;
}

/**
 * A cinematic scene: its own clock, a time lapse, a camera move onto one plot, per-site overrides and
 * extra drawing on top. Registered under a key and picked up by a canvas with `data-fx="<key>"`.
 */
export interface SceneFx {
  /** performance.now() when the shot started. */
  start: number;
  /** Speed of the day/night cycle (time lapse); other animations run at `anim`. */
  day?: number;
  /** Time of day at the start (0..1, sunrise at 0, sunset at 0.5); otherwise the running clock's. */
  dayAt?: number;
  anim?: number;
  /** Season of the shot (the quarter it shows, not the running one). */
  q?: number;
  weather?: Weather;
  /** Camera: plot to look at and zoom factor over the seconds since the start. */
  focus?: string;
  zoom?: (s: number) => number;
  /** Changes a site for this frame (e.g. not yet connected, not yet built). */
  site?: (x: SiteView, s: number) => SiteView | null;
  /** Height of the object on a plot, 0..1 (it grows out of the ground); 1 = as usual. */
  grow?: (id: string, s: number) => number;
  /** Drawn after the objects, in scene coordinates (zoomed with the camera). */
  over?: (fr: Frame, plots: Plot[], s: number) => void;
}
const FX = new Map<string, SceneFx>();
/** Registers (or with null removes) the cinematic settings for canvases with `data-fx="key"`. */
export function setSceneFx(key: string, fx: SceneFx | null): void {
  if (fx) FX.set(key, fx);
  else FX.delete(key);
}

/* ---------- close-up of a plot on the map table ---------- */

/** Zoom of the close-up and how long the camera takes. */
const NEAR = 2.3;
const CAM_MS = 900;
interface Cam {
  z: number;
  /** Centre of the picture, relative to the scene. */
  u: number;
  v: number;
}
const WIDE: Cam = { z: 1, u: 0.5, v: 0.5 };
let near: string | null = null;
let camFrom = WIDE;
let camNow = WIDE;
let camT0 = -1e9;

/** Moves the camera of the map table onto a plot, or with null back to the whole region. */
export function focusCamera(id: string | null, jump = false): void {
  if (id === near) return;
  near = id;
  camFrom = camNow;
  camT0 = jump || RMO ? -1e9 : performance.now();
  redrawStill();
}
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Applies the close-up to the context; true while the picture is zoomed. */
function applyCamera(sc: Scene, plots: Plot[]): void {
  const p = near ? plots.find((x) => x.x.id === near) : undefined;
  const to: Cam = p
    ? { z: NEAR, u: p.qd.cx / sc.W, v: clamp((p.qd.cy - p.qd.bw * 0.12) / sc.H, 0.5 / NEAR, 1 - 0.5 / NEAR) }
    : WIDE;
  const f = clamp((performance.now() - camT0) / CAM_MS, 0, 1),
    k = f * f * (3 - 2 * f);
  camNow = { z: lerp(camFrom.z, to.z, k), u: lerp(camFrom.u, to.u, k), v: lerp(camFrom.v, to.v, k) };
  if (camNow.z <= 1.001) return;
  sc.ctx.translate(sc.W / 2, sc.H / 2);
  sc.ctx.scale(camNow.z, camNow.z);
  sc.ctx.translate(-camNow.u * sc.W, -camNow.v * sc.H);
}
/** The landscape on the map table: the only one the close-up applies to. */
const isTable = (sc: Scene): boolean => !sc.mini && !sc.backdrop && !sc.fx;

const SC: Scene[] = [];
const T0 = performance.now();
let raf = 0;
let last = 0;
let colors = DEFAULT_PLAYER_COLORS;
let hovered: string | null = null;

/** Highlights the plot under the pointer. */
export function setHover(id: string | null): void {
  if (id !== hovered) {
    hovered = id;
    if (RMO) SC.forEach((sc) => drawScene(sc, 0));
  }
}

/** Redraws the still scenes (reduced motion) after a change the animation loop would otherwise pick up. */
export function redrawStill(): void {
  if (RMO) SC.forEach((sc) => drawScene(sc, 0));
}

/**
 * Replaces `el`'s content with `html`, but moves the existing scene canvases into the new markup
 * (matched by region and size class). The landscapes keep running instead of going blank for a frame.
 */
export function swapKeepingScenes(el: HTMLElement, html: string): void {
  const key = (cv: HTMLCanvasElement) => cv.dataset.scene + '|' + (cv.dataset.mini ?? '');
  const old = new Map<string, HTMLCanvasElement[]>();
  el.querySelectorAll<HTMLCanvasElement>('canvas[data-scene]').forEach((cv) => {
    const k = key(cv);
    old.set(k, [...(old.get(k) ?? []), cv]);
  });
  el.innerHTML = html;
  el.querySelectorAll<HTMLCanvasElement>('canvas[data-scene]').forEach((cv) => {
    const keep = old.get(key(cv))?.shift();
    if (keep) {
      keep.className = cv.className;
      cv.replaceWith(keep);
    }
  });
}

/** Finds all scene canvases on the page (call after every render). */
export function registerScenes(): void {
  SC.length = 0;
  const fresh: Scene[] = [];
  document.querySelectorAll<HTMLCanvasElement>('canvas[data-scene]').forEach((cv) => {
    const W = cv.clientWidth,
      H = cv.clientHeight;
    if (!W || !H) return;
    const d = Math.min(2, window.devicePixelRatio || 1),
      cw = Math.round(W * d),
      ch = Math.round(H * d);
    // setting the size clears the canvas, so only touch it when it really changed (kept canvases stay drawn)
    const cleared = cv.width !== cw || cv.height !== ch;
    if (cv.width !== cw) cv.width = cw;
    if (cv.height !== ch) cv.height = ch;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const fx = cv.dataset.fx ? FX.get(cv.dataset.fx) : undefined;
    SC.push({
      cv,
      ctx,
      W,
      H,
      r: cv.dataset.scene as Frame['r'],
      mini: !!cv.dataset.mini,
      backdrop: 'backdrop' in cv.dataset,
      ...(fx ? { fx } : {}),
    });
    if (cleared) fresh.push(SC[SC.length - 1]!);
  });
  readCols();
  if (RMO) {
    SC.forEach((sc) => drawScene(sc, 0));
    return;
  }
  // a new or resized canvas is blank until the loop draws it, and the loop pauses in a hidden tab
  for (const sc of fresh) drawScene(sc, (performance.now() - T0) / 1000);
  if (!raf) raf = requestAnimationFrame(loop);
}

/** Reads the player colours from the CSS. */
export function readCols(): void {
  const cs = getComputedStyle(document.documentElement);
  colors = [0, 1, 2, 3].map((i) => cs.getPropertyValue('--c' + i).trim() || colors[i]!);
}

function loop(now: number): void {
  raf = requestAnimationFrame(loop);
  if (now - last < 33 || document.hidden) return;
  last = now;
  // the first animation frame can carry a time stamp from just before the page's own start
  const t = Math.max(0, now - T0) / 1000;
  for (const sc of SC) if (sc.cv.isConnected) drawScene(sc, t);
}

/** Time of day, light and everything else that is the same for all layers of one frame. */
function frame(sc: Scene, t: number, q: number, tDay = t): Frame {
  const { ctx, W, H, r, mini } = sc,
    se = SEASONS[q]!;
  const p = RMO ? 0.27 : (tDay / 150 + 0.18) % 1,
    e = Math.sin(p * Math.PI * 2),
    d = clamp(e * 2 + 0.8, 0, 1);
  const low = p < 0.5 ? clamp(1 - e * 1.7, 0, 1) : 0; // morning/evening light
  const sunX = W * (0.05 + 0.9 * (p / 0.5));
  const onSites = UI.tab === 'sites' && !sc.backdrop;
  return {
    ctx,
    W,
    H,
    pad: sc.fx?.focus || (isTable(sc) && (near || camNow.z > 1.001)) ? Math.max(W, H) * 0.3 : 0,
    r,
    mini,
    still: RMO,
    q,
    se,
    g: geo(W, H),
    t,
    p,
    e,
    d,
    low,
    wf: SEASON.wind[q]! * (sc.fx?.weather ? WEATHER_WIND[sc.fx.weather] : 1),
    hzc: mix(se.sky[1], '#ff9a5c', low * 0.85),
    shx: p < 0.5 ? clamp((W / 2 - sunX) / (W / 2), -1, 1) * (1 - e * 0.5) : 0,
    F: (FIELDS[r] || [])[q] || se.fields,
    L: (c) => mix('#1a2618', c, d * 0.85 + 0.15),
    colors,
    label: playerMark,
    hover: onSites ? hovered : null,
    selected: onSites ? UI.sel : null,
    lights: [],
  };
}

/**
 * Zoom from which on a cinematic camera has its plot in the centre. Sideways later: the hills at the horizon
 * end at the edge of the scene.
 */
const CENTRED_AT = { x: 1.8, y: 1.4 };

function drawScene(sc: Scene, t: number): void {
  const view = S.view,
    fx = sc.fx;
  // a cinematic shot runs on its own clock from its start
  const s = fx ? Math.max(0, (performance.now() - fx.start) / 1000) : 0;
  const tA = fx ? (fx.start - T0) / 1000 + s * (fx.anim ?? 1) : t,
    tD = fx ? (fx.dayAt !== undefined ? (fx.dayAt - 0.18) * 150 : (fx.start - T0) / 1000) + s * (fx.day ?? 1) : t;
  let sites = view ? view.sites.filter((x) => x.r === sc.r) : [];
  const show = sc.backdrop ? showcase(sites) : null;
  if (show) sites = show;
  if (fx?.site) sites = sites.map((x) => fx.site!(x, s)).filter((x): x is SiteView => !!x);
  // the made-up landscape of the start screen is in summer
  const fr = frame(sc, tA, fx?.q ?? (view && !show ? view.q : 2), tD);
  const plots: Plot[] = sites.map((x) => ({ x, qd: quad(fr.g, x.i) }));
  const ctx = sc.ctx;
  ctx.save();
  if (fx?.focus && fx.zoom) {
    const fp = plots.find((p) => p.x.id === fx.focus);
    const z = fx.zoom(s);
    if (fp && z !== 1) {
      // move the plot into the centre while zooming in (a bit higher: the caption covers the lower edge)
      const k = clamp((z - 1) / (CENTRED_AT.x - 1), 0, 1),
        ky = clamp((z - 1) / (CENTRED_AT.y - 1), 0, 1),
        cx = fp.qd.cx * k + (sc.W / 2) * (1 - k),
        cy = (fp.qd.cy - fp.qd.bw * 0.2 + (sc.H * 0.05) / z) * ky + (sc.H / 2) * (1 - ky);
      ctx.translate(sc.W / 2, sc.H / 2);
      ctx.scale(z, z);
      ctx.translate(-cx, -cy);
    }
  }
  if (isTable(sc)) applyCamera(sc, plots);
  drawWorld(sc, fr, plots, !show && gridCongested(fr.r, plots), fx?.grow && ((id) => fx.grow!(id, s)));
  if (fx?.weather) drawWeather(fr, fx.weather, s);
  if (fx?.over) fx.over(fr, plots, s);
  drawAviationLights(fr);
  ctx.restore();
  drawVignette(fr);
}

function drawWorld(
  sc: Scene,
  fr: Frame,
  plots: Plot[],
  congested: boolean,
  grow: (id: string) => number = () => 1,
): void {
  const clouds = drawSky(fr);
  drawFarScenery(fr);
  drawGround(fr);
  drawHaze(fr);
  drawFields(fr, plots);
  if (!sc.pat) sc.pat = sc.ctx.createPattern(noiseCanvas(), 'repeat');
  drawTexture(fr, sc.pat);
  drawPlotFrames(fr, plots);
  drawNightFrames(fr, plots);
  const plants = plots.filter((p) => p.x.built).length;
  if (!fr.mini) {
    drawShips(fr, plants);
    drawGridFlow(fr, plots, congested);
    drawSubstation(fr);
  }
  // the surroundings follow the region's plants
  if (!fr.mini) drawSettlement(fr, plants);
  // objects back to front
  for (const plot of plots) {
    if (!fr.mini && plot.x.owner < 0) drawPasture(fr, plot);
    const h = grow(plot.x.id);
    if (h === 1) drawObject(fr, plot);
    else if (h > 0) {
      const y = plot.qd.y1 - (plot.qd.y1 - plot.qd.y0) * 0.22;
      fr.ctx.save();
      fr.ctx.translate(0, y);
      fr.ctx.scale(1, h);
      fr.ctx.translate(0, -y);
      drawObject(fr, plot);
      fr.ctx.restore();
    }
  }
  for (const plot of plots) drawOwnerFlag(fr, plot);
  if (!fr.mini) {
    drawLife(fr, plots);
    if (!sc.backdrop) for (const plot of plots) if (disputed(plot.x)) drawProtest(fr, plot);
    if (isTable(sc) && camNow.z > 1.4) for (const plot of plots) if (plot.x.id === near) drawCrew(fr, plot);
  }
  drawCloudShadows(fr, clouds);
  drawAtmosphere(fr);
  drawNightLights(fr);
}

/** Rejection risk of a running application from which on citizens stand in front of the plot. */
const PROTEST_RISK = 0.3;
/** Citizens protest: against a curtailed plant, a contested own project or one with a high rejection risk. */
function disputed(x: SiteView): boolean {
  if (x.owner < 0) return false;
  const card = S.view?.me.decision;
  return (
    x.curtail > 0 ||
    (card?.key === 'citizens' && card.siteId === x.id) ||
    (x.permit === 'pending' && (x.own?.permitRisk ?? 0) >= PROTEST_RISK)
  );
}

/** The region's grid is full (or plants are curtailed): the power queues up. */
function gridCongested(r: Frame['r'], plots: Plot[]): boolean {
  const g = S.view?.grid[r];
  return plots.some((p) => p.x.curtail > 0) || (!!g && g.free <= 0);
}
