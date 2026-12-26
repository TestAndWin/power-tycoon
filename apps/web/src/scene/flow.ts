/**
 * Power on its way to the grid: a substation at the back of every region and glowing pulses that run from
 * each producing plant along the farm tracks (offshore: along the sea cable) to it. Their number follows the
 * capacity, their speed the wind, their brightness the output; on a full grid they turn red and queue up.
 */
import { clamp, PLANTS, producing } from '@power-tycoon/engine';
import { h1 } from './color.js';
import type { Frame, Plot } from './frame.js';
import type { Pt } from './geometry.js';

/** Where the cables of a region meet: the junction of the middle track with the first row border. */
export function substationAt(fr: Frame): Pt {
  const y = fr.g.Y[0]!;
  return [fr.g.X(0.5, y), y];
}

/** Path of a plot's cable: to the nearest inner track, along it to the back, then to the substation. */
export function cablePath(fr: Frame, { qd }: Plot): Pt[] {
  const { g } = fr,
    ut = qd.c === 0 ? 0.25 : qd.c === 3 ? 0.75 : 0.5,
    y0 = g.Y[0]!,
    sub = substationAt(fr);
  const P: Pt[] = [[qd.cx, qd.cy], [g.X(ut, qd.cy), qd.cy], [g.X(ut, y0), y0], sub];
  return P.filter((p, i) => i === 0 || Math.hypot(p[0] - P[i - 1]![0], p[1] - P[i - 1]![1]) > 0.5);
}

/** Point at fraction f (0..1) of the length of a polyline, plus its total length. */
export function along(P: Pt[], f: number): Pt {
  const seg = P.slice(1).map((p, i) => Math.hypot(p[0] - P[i]![0], p[1] - P[i]![1]));
  let d = Math.max(0, Math.min(1, f)) * seg.reduce((a, b) => a + b, 0);
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i]! || i === seg.length - 1) {
      const k = seg[i]! ? Math.min(1, d / seg[i]!) : 0;
      return [P[i]![0] + (P[i + 1]![0] - P[i]![0]) * k, P[i]![1] + (P[i + 1]![1] - P[i]![1]) * k];
    }
    d -= seg[i]!;
  }
  return P[P.length - 1]!;
}

/** Relative output of a producing plant right now (0..1.4): wind, sun or water. */
function output(fr: Frame, x: Plot['x']): number {
  const cls = x.type ? PLANTS[x.type].cls : 'wind';
  if (cls === 'solar') return fr.d * (fr.r === 'ib' ? 1.2 : 0.9);
  if (cls === 'wind') return 0.35 + fr.wf * ((x.wind ?? 7) / 9);
  if (cls === 'hydro') return 0.8;
  return 0.5;
}

/** A partly drawn cable (for the connection shot): faint line from the plant up to fraction `f`. */
export function drawCable(fr: Frame, P: Pt[], f = 1, glow = 0): void {
  const { ctx, W, r } = fr,
    lw = Math.max(1, W * 0.0022);
  const n = 40,
    pts = Array.from({ length: Math.round(n * f) + 1 }, (_, i) => along(P, i / n));
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  if (glow) {
    ctx.shadowColor = '#ffd76a';
    ctx.shadowBlur = 12 * glow;
    ctx.strokeStyle = `rgba(255,215,106,${0.8 * glow})`;
    ctx.lineWidth = lw * 2.4;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  ctx.strokeStyle = r === 'ns' ? 'rgba(10,40,60,.35)' : 'rgba(42,32,22,.32)';
  ctx.lineWidth = lw;
  ctx.setLineDash(r === 'ns' ? [lw * 3, lw * 3] : []);
  ctx.stroke();
  ctx.restore();
}

/** One glowing pulse. */
export function drawPulse(fr: Frame, p: Pt, size: number, col: string, a: number): void {
  const { ctx } = fr;
  ctx.shadowColor = `rgb(${col})`;
  ctx.shadowBlur = size * 4;
  ctx.fillStyle = `rgba(${col},${a})`;
  ctx.beginPath();
  ctx.arc(p[0], p[1], size, 0, 7);
  ctx.fill();
  ctx.fillStyle = `rgba(255,255,250,${a})`;
  ctx.beginPath();
  ctx.arc(p[0], p[1], size * 0.45, 0, 7);
  ctx.fill();
  ctx.shadowBlur = 0;
}

/** Pulses of a plant: few, because the cables of a region share the middle track. */
export const pulseCount = (mw: number): number => (mw >= 120 ? 3 : mw >= 50 ? 2 : 1);

/**
 * Position (0..1) of pulse `k` of `n` on a cable of length `len` (in scene widths) at time `t`. All pulses
 * cover about the same distance per second, however long the cable is. `pace` must stay constant during a
 * quarter: `t` grows without limit, so a pace that follows the daylight would make the pulses race.
 */
export function pulseAt(
  t: number,
  k: number,
  n: number,
  len: number,
  pace: number,
  congested: boolean,
  seed = 0,
): number {
  const speed = (0.035 * pace * (congested ? 0.4 : 1)) / Math.max(0.15, len),
    f = (t * speed + k / n + seed) % 1;
  // on a full grid the pulses slow down and queue in front of the substation
  return congested ? 1 - Math.pow(1 - f, 1.8) : f;
}

/** Cables and pulses of all producing plants of the region. */
export function drawGridFlow(fr: Frame, plots: Plot[], congested: boolean): void {
  const { t, still, W, g } = fr;
  const live = plots.filter((p) => p.x.owner >= 0 && producing(p.x) && p.x.type && PLANTS[p.x.type].cls !== 'store');
  if (!live.length) return;
  for (const p of live) drawCable(fr, cablePath(fr, p));
  for (const p of live) {
    const P = cablePath(fr, p),
      out = output(fr, p.x);
    if (out < 0.05) continue;
    const n = pulseCount(p.x.mw),
      len = P.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - P[i]![0], q[1] - P[i]![1]), 0) / W,
      pace = PLANTS[p.x.type!].cls === 'wind' ? clamp(0.5 + out * 0.5, 0.7, 1.3) : 1,
      col = congested ? '255,120,80' : '255,214,90';
    for (let k = 0; k < n; k++) {
      const f = still ? (k + 0.5) / n : pulseAt(t, k, n, len, pace, congested, h1(p.x.i + 40)),
        pt = along(P, f),
        size = Math.max(1.6, W * 0.0042 * g.sc(pt[1]));
      drawPulse(fr, pt, size, col, Math.min(1, out * 1.5) * (f > 0.96 ? (1 - f) * 25 : 1));
    }
  }
}

/** The substation (offshore: a converter platform) where the cables of the region meet. */
export function drawSubstation(fr: Frame): void {
  const { ctx, W, r, g, d, L, t, still } = fr;
  const [x, y] = substationAt(fr),
    s = W * 0.026 * g.sc(y),
    ink = 'rgba(42,32,22,.9)';
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, s * 0.09);
  ctx.strokeStyle = ink;
  if (r === 'ns') {
    // platform on four legs with a yellow module and a helideck
    ctx.fillStyle = L('#5d6670');
    for (const dx of [-0.8, -0.3, 0.3, 0.8]) ctx.fillRect(x + dx * s - s * 0.06, y - s * 0.5, s * 0.12, s * 0.62);
    ctx.fillStyle = L('#e3b53a');
    ctx.fillRect(x - s, y - s * 1.25, s * 2, s * 0.75);
    ctx.strokeRect(x - s, y - s * 1.25, s * 2, s * 0.75);
    ctx.fillStyle = L('#7a8590');
    ctx.fillRect(x - s * 1.1, y - s * 1.38, s * 2.2, s * 0.13);
    ctx.strokeRect(x - s * 1.1, y - s * 1.38, s * 2.2, s * 0.13);
  } else {
    // fenced yard with two transformers and a portal
    ctx.fillStyle = L('#b9b3a3');
    ctx.fillRect(x - s * 1.3, y - s * 0.35, s * 2.6, s * 0.45);
    ctx.fillStyle = L('#6f7a68');
    for (const dx of [-0.75, 0.15]) {
      ctx.fillRect(x + dx * s, y - s * 0.95, s * 0.6, s * 0.65);
      ctx.strokeRect(x + dx * s, y - s * 0.95, s * 0.6, s * 0.65);
    }
    ctx.beginPath();
    ctx.moveTo(x - s * 1.2, y - s * 0.3);
    ctx.lineTo(x - s * 1.2, y - s * 1.5);
    ctx.lineTo(x + s * 1.2, y - s * 1.5);
    ctx.lineTo(x + s * 1.2, y - s * 0.3);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(42,32,22,.5)';
    ctx.setLineDash([s * 0.12, s * 0.12]);
    ctx.strokeRect(x - s * 1.3, y - s * 0.35, s * 2.6, s * 0.45);
    ctx.setLineDash([]);
  }
  // a light on top that blinks at dusk and night
  if (d < 0.8 && (still || Math.floor(t * 1.3) % 2 === 0)) {
    ctx.fillStyle = '#ffd76a';
    ctx.shadowColor = '#ffd76a';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(x, y - s * (r === 'ns' ? 1.45 : 1.6), Math.max(1.2, s * 0.12), 0, 7);
    ctx.fill();
  }
  ctx.restore();
}
