/**
 * Small life in the landscape: a service van that drives along the farm tracks to the plants (offshore: a
 * crew boat between the turbines). Purely visual, it only shows up once a region has plants.
 */
import { h1 } from './color.js';
import type { Frame, Plot } from './frame.js';
import type { Pt } from './geometry.js';
import { along } from './flow.js';

/** Back and forth along a route: position 0..1 and direction (1 = away from the viewer). */
function shuttle(t: number, period: number, pause: number): { f: number; dir: number } {
  const k = (t % period) / period,
    run = 0.5 - pause;
  if (k < run) return { f: ease(k / run), dir: 1 };
  if (k < 0.5) return { f: 1, dir: 1 };
  if (k < 0.5 + run) return { f: 1 - ease((k - 0.5) / run), dir: -1 };
  return { f: 0, dir: -1 };
}
const ease = (x: number): number => x * x * (3 - 2 * x);

export function drawLife(fr: Frame, plots: Plot[]): void {
  const built = plots.filter((p) => p.x.owner >= 0 && p.x.built);
  if (!built.length) return;
  if (fr.r === 'ns') drawBoat(fr, built);
  else drawVan(fr, built);
}

/** The van drives from the front edge up the middle track to the row of the busiest plant and back. */
function drawVan(fr: Frame, built: Plot[]): void {
  const { ctx, W, H, g, t, still, d, L } = fr;
  const target = built[Math.floor(h1(Math.floor(t / 46)) * built.length)]!,
    yEnd = (target.qd.y0 + target.qd.y1) / 2;
  const route: Pt[] = [
    [g.X(0.5, H + 20), H + 20],
    [g.X(0.5, yEnd), yEnd],
  ];
  const { f, dir } = still ? { f: 0.6, dir: 1 } : shuttle(t, 46, 0.12);
  const [x, y] = along(route, f),
    s = W * 0.011 * g.sc(y);
  // a little dust behind it on dry tracks
  if (!still && f > 0 && f < 1 && fr.q !== 0) {
    ctx.fillStyle = 'rgba(214,190,150,.35)';
    for (let k = 1; k <= 3; k++) {
      ctx.beginPath();
      ctx.arc(x + Math.sin(t * 3 + k) * s * 0.3, y + dir * s * (0.9 + k * 0.6), s * (0.35 + k * 0.18), 0, 7);
      ctx.fill();
    }
  }
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(0.8, s * 0.12);
  ctx.strokeStyle = 'rgba(42,32,22,.9)';
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.ellipse(x, y + s * 0.15, s * 0.8, s * 0.28, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = L('#f4efe2');
  ctx.fillRect(x - s * 0.6, y - s * 1.1, s * 1.2, s * 1.2);
  ctx.strokeRect(x - s * 0.6, y - s * 1.1, s * 1.2, s * 1.2);
  ctx.fillStyle = L('#e38b1f');
  ctx.fillRect(x - s * 0.6, y - s * 0.55, s * 1.2, s * 0.2);
  // windscreen when it comes towards us, rear doors when it drives away
  ctx.fillStyle = L(dir < 0 ? '#7fa6c2' : '#d9d2c2');
  ctx.fillRect(x - s * 0.42, y - s * 0.98, s * 0.84, s * 0.34);
  ctx.fillStyle = '#ffb02e';
  ctx.fillRect(x - s * 0.25, y - s * 1.28, s * 0.5, s * 0.16);
  if (d < 0.7 && dir < 0) {
    // headlights at night
    const n = 1 - d / 0.7;
    const lg = ctx.createRadialGradient(x, y + s * 0.4, 0, x, y + s * 2, s * 3);
    lg.addColorStop(0, `rgba(255,236,180,${0.55 * n})`);
    lg.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(x - s * 3, y - s * 1, s * 6, s * 5);
  }
  ctx.restore();
}

/** The crew boat crosses between two rows of turbines and leaves a wake. */
function drawBoat(fr: Frame, built: Plot[]): void {
  const { ctx, W, g, t, still, L } = fr;
  const row = built[Math.floor(h1(Math.floor(t / 52) + 5) * built.length)]!.qd.r;
  const y = g.Y[Math.min(4, row + 1)]! - 2;
  const route: Pt[] = [
    [g.X(-0.08, y), y],
    [g.X(1.08, y), y],
  ];
  const { f, dir } = still ? { f: 0.4, dir: 1 } : shuttle(t, 52, 0.08);
  const [x] = along(route, f),
    s = W * 0.012 * g.sc(y);
  ctx.save();
  if (!still && f > 0 && f < 1) {
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = Math.max(0.8, s * 0.14);
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(x - dir * s * 0.9, y - s * 0.05 + k * s * 0.12);
      ctx.lineTo(x - dir * s * (2.6 + k * 0.9), y + s * (0.05 + k * 0.28));
      ctx.stroke();
    }
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(0.8, s * 0.12);
  ctx.strokeStyle = 'rgba(42,32,22,.9)';
  ctx.fillStyle = L('#e9e4d8');
  ctx.beginPath();
  ctx.moveTo(x - s * 1.1, y - s * 0.45);
  ctx.lineTo(x + s * 1.1, y - s * 0.45);
  ctx.lineTo(x + dir * s * 0.8, y + s * 0.05);
  ctx.lineTo(x - dir * s * 0.9, y + s * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = L('#e38b1f');
  ctx.fillRect(x - s * 0.5, y - s * 0.95, s * 1, s * 0.5);
  ctx.strokeRect(x - s * 0.5, y - s * 0.95, s * 1, s * 0.5);
  ctx.restore();
}
