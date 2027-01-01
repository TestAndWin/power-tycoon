/**
 * Plan of the village beside the plots, different in every region: where the road runs, where houses stand and
 * how the car drives. Positions are `[a, f]`: `a` from the left edge (0) to the plots (1), `f` from the horizon
 * (0) to the lower edge (1). Pure geometry, so it can be tested without a canvas.
 */
import type { RegionKey } from '@power-tycoon/engine';
import type { Geo } from './geometry.js';

type Spot = [a: number, f: number];
export interface Village {
  /** The road from outside the picture to the farm track; curves run smoothly through these points. */
  road: Spot[];
  /** House sites in the order in which they are built on. */
  houses: Spot[];
  church: Spot;
  /** Second landmark: windmill (north), none on the hill (south), pond (Alps). */
  extra: Spot;
}

export const VILLAGE: Record<Exclude<RegionKey, 'ns'>, Village> = {
  // a village along its straight road: two rows of brick houses, a windmill outside
  nd: {
    road: [
      [-0.15, 0.285],
      [0.45, 0.275],
      [1, 0.27],
    ],
    houses: [
      [0.3, 0.215],
      [0.74, 0.21],
      [0.17, 0.375],
      [0.12, 0.22],
      [0.44, 0.38],
      [0.87, 0.2],
      [0.72, 0.385],
      [0.3, 0.12],
      [0.64, 0.11],
      [0.14, 0.51],
      [0.86, 0.1],
      [0.45, 0.52],
      [0.48, 0.06],
    ],
    church: [0.54, 0.2],
    extra: [0.11, 0.1],
  },
  // a white village stacked on a hill, the road runs around its foot
  ib: {
    road: [
      [-0.15, 0.37],
      [0.3, 0.385],
      [0.66, 0.4],
      [0.8, 0.47],
      [1, 0.5],
    ],
    houses: [
      [0.3, 0.2],
      [0.56, 0.2],
      [0.42, 0.265],
      [0.18, 0.265],
      [0.66, 0.265],
      [0.3, 0.33],
      [0.54, 0.33],
      [0.08, 0.33],
      [0.77, 0.33],
      [0.3, 0.135],
      [0.55, 0.135],
      [0.3, 0.5],
      [0.12, 0.56],
    ],
    church: [0.44, 0.095],
    extra: [0.43, 0.35],
  },
  // scattered chalets on both sides of a winding road, a chapel above and a pond below
  al: {
    road: [
      [-0.15, 0.1],
      [0.35, 0.11],
      [0.62, 0.15],
      [0.59, 0.22],
      [0.3, 0.27],
      [0.17, 0.35],
      [0.45, 0.43],
      [1, 0.5],
    ],
    houses: [
      [0.4, 0.2],
      [0.82, 0.3],
      [0.57, 0.36],
      [0.12, 0.21],
      [0.87, 0.13],
      [0.16, 0.5],
      [0.55, 0.075],
      [0.79, 0.41],
      [0.05, 0.3],
      [0.2, 0.07],
      [0.42, 0.33],
      [0.7, 0.07],
      [0.12, 0.76],
    ],
    church: [0.79, 0.22],
    extra: [0.36, 0.61],
  },
};

export interface Pt {
  x: number;
  y: number;
}

export function spot(g: Geo, H: number, [a, f]: Spot): Pt {
  const y = g.hz + (H - g.hz) * f;
  return { x: a * g.X(0, y), y };
}

/** Half the height of the road at `y`: it gets wider towards the viewer. */
export const roadHalf = (g: Geo, W: number, y: number): number => Math.max(2.5, W * 0.0078 * g.sc(y));

/** The road as a dense line of points (Catmull–Rom through the plan's points). */
export function roadLine(g: Geo, H: number, road: Spot[]): Pt[] {
  const p = road.map((s) => spot(g, H, s)),
    at = (i: number): Pt => p[Math.max(0, Math.min(p.length - 1, i))]!,
    out: Pt[] = [];
  const STEPS = 12;
  for (let i = 0; i < p.length - 1; i++)
    for (let k = 0; k < STEPS; k++) {
      const t = k / STEPS,
        mixed = (key: 'x' | 'y'): number => {
          const [a, b, c, d] = [at(i - 1)[key], at(i)[key], at(i + 1)[key], at(i + 2)[key]];
          return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
        };
      out.push({ x: mixed('x'), y: mixed('y') });
    }
  out.push(at(p.length - 1));
  return out;
}

/** What something standing on the ground covers in the picture. */
export interface Box {
  left: number;
  right: number;
  top: number;
  /** Where it stands. */
  bottom: number;
}

/** Does it stand on or hide the village road (`line`, see `roadLine`) or one of the outer farm tracks? */
export function coversRoad(g: Geo, W: number, line: Pt[], b: Box): boolean {
  // the tracks lean inwards, so beside the plots the foot is the part closest to them
  if (b.right > g.X(-0.012, b.bottom) && b.left < g.X(1.012, b.bottom)) return true;
  return line.some((p) => {
    const half = roadHalf(g, W, p.y);
    return p.x > b.left && p.x < b.right && p.y + half > b.top && p.y - half < b.bottom;
  });
}

export interface Car extends Pt {
  /** Which side we see: driving right or left, or its front when it comes towards us. */
  view: 'right' | 'left' | 'front';
}

/** Seconds between two cars. */
const PAUSE = 7;

/**
 * The car at time `t`, or null between two cars. It enters from outside the picture, follows the road, turns
 * onto the farm track and leaves over the lower edge, so it never appears or disappears in view.
 */
export function carAt(g: Geo, W: number, H: number, road: Spot[], time0: number): (Car & { no: number }) | null {
  const t = Math.max(0, time0);
  const line = roadLine(g, H, road),
    path = [...line];
  path.unshift({ x: -W * 0.03, y: line[0]!.y });
  for (let y = line[line.length - 1]!.y; y < H * 1.06; y += H * 0.02) path.push({ x: g.X(0, y), y });
  // time per piece: the same speed on the ground is slower on screen in the distance
  const pace = W * 0.062,
    time = path.slice(1).map((b, i) => {
      const a = path[i]!;
      return Math.hypot(b.x - a.x, (b.y - a.y) * 1.4) / (pace * g.sc((a.y + b.y) / 2));
    }),
    total = time.reduce((a, b) => a + b, 0);
  let left = t % (total + PAUSE);
  const no = Math.floor(t / (total + PAUSE));
  for (let i = 0; i < time.length; i++) {
    if (left > time[i]!) {
      left -= time[i]!;
      continue;
    }
    const a = path[i]!,
      b = path[i + 1]!,
      k = left / time[i]!,
      dx = b.x - a.x,
      dy = b.y - a.y;
    return {
      x: a.x + dx * k,
      y: a.y + dy * k,
      view: dy > Math.abs(dx) * 0.9 ? 'front' : dx < 0 ? 'left' : 'right',
      no,
    };
  }
  return null;
}
