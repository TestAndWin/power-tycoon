/**
 * The region around the plots lives and grows with its plants: a village beside the fields (chalets, white
 * houses, brick farms), an overhead line and a factory on the other side, offshore more and more ships. Plus
 * animals on free fields, protesters with signs and a service crew for the close-up. Purely visual.
 */
import type { RegionKey } from '@power-tycoon/engine';
import { h1, mix, shade } from './color.js';
import type { Ctx, Frame, Plot } from './frame.js';
import { substationAt } from './flow.js';
import { edgeTrees } from './landscape.js';
import { carAt, spot, VILLAGE, type Car } from './village.js';

const INK = 'rgba(42,32,22,.85)';
const SLOTS = VILLAGE.nd.houses.length;

/** Houses in the village of a region with `plants` plants of all companies. */
export const houseCount = (plants: number): number => Math.min(SLOTS, 3 + plants);
/** Plants from which on the region has a factory. */
export const FACTORY_FROM = 6;

const HOUSE: Partial<Record<RegionKey, { walls: string[]; roof: string[] }>> = {
  nd: { walls: ['#c2694a', '#e9dcc0', '#b65a40'], roof: ['#7d3a2c', '#5a4a44'] },
  ib: { walls: ['#fbf4e6', '#f4e6c8', '#fdf9f0'], roof: ['#c9683f', '#b9572f'] },
  al: { walls: ['#a8713f', '#8d5b32', '#e9dcc4'], roof: ['#5d3b22', '#6e4a30'] },
};

function outlined(ctx: Ctx, fill: string, path: () => void): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  path();
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function house(fr: Frame, x: number, y: number, s: number, k: number): void {
  const { ctx, r, d, q, t, still, L } = fr,
    H = HOUSE[r]!,
    w = s * (1.15 + h1(k + 5) * 0.5),
    h = s * 0.8,
    roof = r === 'ib' ? s * 0.35 : r === 'al' ? s * 0.62 : s * 0.75,
    over = r === 'al' ? s * 0.22 : s * 0.08;
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.ellipse(x + s * 0.2, y, w * 0.7, s * 0.14, 0, 0, 7);
  ctx.fill();
  ctx.lineWidth = Math.max(0.7, s * 0.06);
  ctx.strokeStyle = INK;
  outlined(ctx, L(H.walls[k % H.walls.length]!), () => ctx.rect(x - w / 2, y - h, w, h));
  outlined(ctx, L(q === 0 && r !== 'ib' ? '#eef3f6' : H.roof[k % 2]!), () => {
    ctx.moveTo(x - w / 2 - over, y - h);
    ctx.lineTo(x - w * 0.22, y - h - roof);
    ctx.lineTo(x + w * 0.22, y - h - roof);
    ctx.lineTo(x + w / 2 + over, y - h);
  });
  // windows, lit in the evening
  const lit = d < 0.6;
  ctx.fillStyle = lit ? '#ffd97a' : L('#5f7f93');
  for (const dx of [-0.26, 0.16]) ctx.fillRect(x + dx * w, y - h * 0.68, w * 0.16, h * 0.32);
  // smoke in the cold quarters
  if ((q === 0 || q === 3) && k % 3 === 0)
    for (let i = 0; i < 3; i++) {
      const f = still ? i / 3 : (t * 0.22 + i / 3 + h1(k)) % 1;
      ctx.fillStyle = `rgba(240,240,240,${0.5 * (1 - f)})`;
      ctx.beginPath();
      ctx.arc(x + w * 0.2 + f * s * 0.8, y - h - roof - f * s * 1.3, s * (0.1 + f * 0.2), 0, 7);
      ctx.fill();
    }
}

/** The village's landmark: brick church, white bell tower or onion dome. */
function church(fr: Frame, x: number, y: number, s: number): void {
  const { ctx, r, L } = fr,
    wall = L({ nd: '#b9583c', ib: '#fdf6e6', al: '#f6efe0', ns: '#ffffff' }[r]);
  ctx.lineWidth = Math.max(0.8, s * 0.06);
  ctx.strokeStyle = INK;
  outlined(ctx, wall, () => ctx.rect(x, y - s, s * 1.5, s));
  outlined(ctx, L(HOUSE[r]!.roof[0]!), () => {
    ctx.moveTo(x - s * 0.05, y - s);
    ctx.lineTo(x + s * 0.2, y - s * 1.65);
    ctx.lineTo(x + s * 1.35, y - s * 1.65);
    ctx.lineTo(x + s * 1.6, y - s);
  });
  outlined(ctx, wall, () => ctx.rect(x - s * 0.55, y - s * 2.2, s * 0.65, s * 2.2));
  const tx = x - s * 0.22,
    ty = y - s * 2.2;
  if (r === 'al')
    outlined(ctx, L('#4f7a64'), () => {
      ctx.moveTo(tx - s * 0.36, ty);
      ctx.bezierCurveTo(tx - s * 0.75, ty - s * 0.55, tx - s * 0.1, ty - s * 0.6, tx, ty - s * 1.1);
      ctx.bezierCurveTo(tx + s * 0.1, ty - s * 0.6, tx + s * 0.75, ty - s * 0.55, tx + s * 0.36, ty);
    });
  else
    outlined(ctx, L(r === 'ib' ? '#c9683f' : '#4d6b5c'), () => {
      ctx.moveTo(tx - s * 0.42, ty);
      ctx.lineTo(tx, ty - s * (r === 'ib' ? 0.45 : 1.3));
      ctx.lineTo(tx + s * 0.42, ty);
    });
  ctx.fillStyle = L('#3c4d57');
  ctx.fillRect(tx - s * 0.1, y - s * 1.9, s * 0.2, s * 0.35);
}

/** An old windmill, the northern village's second landmark. */
function windmill(fr: Frame, x: number, y: number, s: number): void {
  const { ctx, L, t, still } = fr,
    top = y - s * 2;
  ctx.lineWidth = Math.max(0.8, s * 0.06);
  ctx.strokeStyle = INK;
  outlined(ctx, L('#b9583c'), () => {
    ctx.moveTo(x - s * 0.62, y);
    ctx.lineTo(x - s * 0.36, top);
    ctx.lineTo(x + s * 0.36, top);
    ctx.lineTo(x + s * 0.62, y);
  });
  outlined(ctx, L('#4a3a30'), () => ctx.arc(x, top, s * 0.42, Math.PI, 0));
  ctx.save();
  ctx.translate(x, top - s * 0.05);
  ctx.rotate(still ? 0.4 : t * 0.35);
  for (let k = 0; k < 4; k++) {
    ctx.rotate(Math.PI / 2);
    outlined(ctx, L('#f4ead2'), () => ctx.rect(s * 0.06, -s * 1.45, s * 0.3, s * 1.15));
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -s * 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

/** The car from the side or, on its way towards us, from the front; `x`, `y` = where the wheels stand. */
function drawCar(fr: Frame, { x, y, view }: Car, s: number, no: number): void {
  const { ctx, L } = fr,
    paint = L(['#c64a34', '#2f5bd3', '#e3b53a'][no % 3]!),
    dark = L('#2e2a26'),
    glass = L('#cfe0ea');
  ctx.save();
  ctx.translate(x, y + s * 0.2);
  ctx.fillStyle = 'rgba(0,0,0,.2)';
  ctx.beginPath();
  ctx.ellipse(0, 0, s * (view === 'front' ? 0.75 : 1.15), s * 0.2, 0, 0, 7);
  ctx.fill();
  ctx.lineWidth = Math.max(0.8, s * 0.09);
  ctx.strokeStyle = INK;
  if (view === 'front') {
    ctx.fillStyle = dark;
    for (const dx of [-0.58, 0.32]) ctx.fillRect(dx * s, -s * 0.3, s * 0.26, s * 0.34);
    outlined(ctx, paint, () => ctx.roundRect(-s * 0.46, -s * 1.22, s * 0.92, s * 0.62, s * 0.18));
    outlined(ctx, glass, () => ctx.rect(-s * 0.34, -s * 1.08, s * 0.68, s * 0.36));
    outlined(ctx, paint, () => ctx.roundRect(-s * 0.62, -s * 0.74, s * 1.24, s * 0.56, s * 0.14));
    ctx.fillStyle = '#fff3b0';
    for (const dx of [-0.44, 0.44]) {
      ctx.beginPath();
      ctx.arc(dx * s, -s * 0.48, s * 0.11, 0, 7);
      ctx.fill();
    }
  } else {
    ctx.scale(view === 'left' ? -1 : 1, 1);
    outlined(ctx, glass, () => {
      ctx.moveTo(-s * 0.72, -s * 0.66);
      ctx.lineTo(-s * 0.5, -s * 1.12);
      ctx.lineTo(s * 0.22, -s * 1.12);
      ctx.lineTo(s * 0.52, -s * 0.66);
    });
    outlined(ctx, paint, () => ctx.roundRect(-s, -s * 0.72, s * 2, s * 0.52, s * 0.16));
    for (const dx of [-0.55, 0.55]) outlined(ctx, dark, () => ctx.arc(dx * s, -s * 0.18, s * 0.22, 0, 7));
  }
  ctx.restore();
}

function factory(fr: Frame, x: number, y: number, s: number): void {
  const { ctx, L, d, t, still } = fr;
  ctx.lineWidth = Math.max(0.8, s * 0.05);
  ctx.strokeStyle = INK;
  outlined(ctx, L('#c9cdc6'), () => {
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - s);
    for (let k = 0; k < 3; k++) {
      ctx.lineTo(x + s * (k * 0.8 + 0.8), y - s * 1.45);
      ctx.lineTo(x + s * (k * 0.8 + 0.8), y - s);
    }
    ctx.lineTo(x + s * 2.4, y);
  });
  outlined(ctx, L('#dfe5e6'), () => ctx.rect(x + s * 2.5, y - s * 1.5, s * 0.7, s * 1.5));
  ctx.fillStyle = d < 0.6 ? '#ffd97a' : L('#7fa6c2');
  for (let k = 0; k < 4; k++) ctx.fillRect(x + s * (0.2 + k * 0.55), y - s * 0.65, s * 0.32, s * 0.25);
  // steam of the hydrogen plant
  for (let i = 0; i < 4; i++) {
    const f = still ? i / 4 : (t * 0.16 + i / 4) % 1;
    ctx.fillStyle = `rgba(255,255,255,${0.55 * (1 - f)})`;
    ctx.beginPath();
    ctx.arc(x + s * (2.85 + f * 0.8), y - s * (1.6 + f * 1.4), s * (0.16 + f * 0.3), 0, 7);
    ctx.fill();
  }
}

/** Overhead line from the substation along the horizon; `side` 1 = to the right, −1 = to the village. */
function powerLine(fr: Frame, side: 1 | -1): void {
  const { ctx, W, H, g, L } = fr,
    [sx] = substationAt(fr),
    y = g.hz + (H - g.hz) * 0.035,
    h = W * 0.042,
    xs = [0.09, 0.2, 0.31, 0.42, 0.55].map((u) => sx + side * W * u);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = L('#4c5560');
  ctx.lineWidth = Math.max(0.8, W * 0.0014);
  for (const x of xs) {
    ctx.beginPath();
    ctx.moveTo(x - h * 0.16, y);
    ctx.lineTo(x, y - h);
    ctx.lineTo(x + h * 0.16, y);
    ctx.moveTo(x - h * 0.1, y - h * 0.35);
    ctx.lineTo(x + h * 0.06, y - h * 0.65);
    ctx.moveTo(x + h * 0.1, y - h * 0.35);
    ctx.lineTo(x - h * 0.06, y - h * 0.65);
    for (const [f, w] of [
      [0.86, 0.26],
      [0.66, 0.34],
    ] as const) {
      ctx.moveTo(x - h * w, y - h * f);
      ctx.lineTo(x + h * w, y - h * f);
    }
    ctx.stroke();
  }
  ctx.lineWidth = Math.max(0.5, W * 0.0007);
  const from = [sx, ...xs];
  for (const f of [0.86, 0.66])
    for (let k = 0; k < xs.length; k++) {
      const a = from[k]!,
        b = from[k + 1]!,
        ya = k ? y - h * f : y - h * 0.5;
      ctx.beginPath();
      ctx.moveTo(a, ya);
      ctx.quadraticCurveTo((a + b) / 2, y - h * f + h * 0.32, b, y - h * f);
      ctx.stroke();
    }
  ctx.restore();
}

function ship(fr: Frame, x: number, y: number, s: number, dir: number, k: number): void {
  const { ctx, L } = fr;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.lineWidth = Math.max(0.8, s * 0.05);
  ctx.strokeStyle = INK;
  outlined(ctx, L(['#b8402c', '#2f4a6b', '#3f7a5a'][k % 3]!), () => {
    ctx.moveTo(-s * 1.5, -s * 0.4);
    ctx.lineTo(s * 1.6, -s * 0.4);
    ctx.lineTo(s * 1.2, s * 0.06);
    ctx.lineTo(-s * 1.35, s * 0.06);
  });
  outlined(ctx, L('#f4efe2'), () => ctx.rect(-s * 1.3, -s * 1.05, s * 0.6, s * 0.65));
  const box = ['#e2a33a', '#4f86b8', '#c65b3f', '#6f9a62'];
  for (let i = 0; i < 4; i++)
    outlined(ctx, L(box[(i + k) % 4]!), () => ctx.rect(-s * 0.55 + i * s * 0.42, -s * 0.7, s * 0.4, s * 0.3));
  ctx.restore();
}

/** Traffic at sea: ships far out at the horizon, behind the platform; one more for every four plants. */
export function drawShips(fr: Frame, plants: number): void {
  const { ctx, W, H, g, r, t, still } = fr,
    at = (f: number) => g.hz + (H - g.hz) * f;
  if (r !== 'ns') return;
  ctx.save();
  ctx.lineJoin = 'round';
  for (let k = 0; k < Math.min(4, 1 + Math.floor(plants / 4)); k++) {
    const dir = k % 2 ? -1 : 1,
      span = W * 1.3,
      u = still ? h1(k + 3) * span : (h1(k + 3) * span + t * W * (0.006 + h1(k) * 0.005)) % span,
      x = dir > 0 ? u - W * 0.15 : W * 1.15 - u;
    ship(fr, x, at(0.012 + k * 0.012), W * (0.011 + k * 0.002), dir, k);
  }
  ctx.restore();
}

/** Everything around the plots; `plants` = finished plants of all companies in the region. */
export function drawSettlement(fr: Frame, plants: number): void {
  const { ctx, W, H, g, r, t, still } = fr,
    at = (f: number) => g.hz + (H - g.hz) * f;
  if (r === 'ns') return;
  ctx.save();
  ctx.lineJoin = 'round';
  if (plants > 0) powerLine(fr, 1);
  if (plants >= 4) powerLine(fr, -1);
  // everything standing on the ground, drawn back to front: trees, houses, factory, the car on the road
  const all = edgeTrees(fr),
    add = (y: number, draw: () => void): void => void all.push({ y, draw }),
    plan = VILLAGE[r],
    size = (y: number): number => W * 0.021 * g.sc(y);
  const car = plants >= 2 && !still ? carAt(g, W, H, plan.road, t) : null;
  if (car) add(car.y, () => drawCar(fr, car, W * 0.0125 * g.sc(car.y), car.no));
  // houses fill their sites in a fixed order
  plan.houses.slice(0, houseCount(plants)).forEach((p, k) => {
    const { x, y } = spot(g, H, p);
    add(y, () => house(fr, x, y, size(y), k));
  });
  const c = spot(g, H, plan.church);
  add(c.y, () => church(fr, c.x, c.y, size(c.y) * 1.05));
  if (r === 'nd') {
    const m = spot(g, H, plan.extra);
    add(m.y, () => windmill(fr, m.x, m.y, size(m.y) * 1.1));
  }
  if (plants >= FACTORY_FROM) {
    const y = at(0.13),
      s = W * 0.03 * g.sc(y);
    add(y, () => factory(fr, g.X(1.04, y) + s * 0.6, y, s));
  }
  for (const e of all.sort((a, b) => a.y - b.y)) e.draw();
  ctx.restore();
}

/* ---------- on the plots ---------- */

/** Animals or trees on a free field, different in every region; most fields stay empty. */
export function drawPasture(fr: Frame, { x, qd }: Plot): void {
  const { ctx, r, q, t, still, g, L } = fr;
  if (r === 'ns' || h1(x.i + 21) > 0.5) return;
  if (r !== 'ib' && q === 0) return;
  ctx.save();
  ctx.strokeStyle = INK;
  for (let k = 0; k < 5; k++) {
    const y = qd.y0 + (qd.y1 - qd.y0) * (0.3 + h1(x.i * 5 + k) * 0.55),
      walk = still ? 0 : Math.sin(t * 0.12 + k * 2 + x.i) * 0.05,
      px = g.X(qd.u0 + (qd.u1 - qd.u0) * (0.14 + 0.17 * k + walk), y),
      s = qd.bw * (r === 'ib' ? 0.045 : 0.026);
    ctx.lineWidth = Math.max(0.6, s * 0.14);
    if (r === 'ib') {
      // an olive grove
      ctx.fillStyle = 'rgba(0,0,0,.16)';
      ctx.beginPath();
      ctx.ellipse(px + s * 0.3, y, s * 1.1, s * 0.3, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = L('#6b5138');
      ctx.fillRect(px - s * 0.12, y - s, s * 0.24, s);
      outlined(ctx, L(k % 2 ? '#7f8f55' : '#8b9a62'), () => ctx.ellipse(px, y - s * 1.5, s, s * 0.8, 0, 0, 7));
      continue;
    }
    const dir = Math.cos(t * 0.12 + k * 2 + x.i) >= 0 ? 1 : -1,
      cow = r === 'al';
    ctx.fillStyle = L('#3a332c');
    for (const dx of [-0.6, 0.5]) ctx.fillRect(px + dx * s, y - s * 0.6, s * 0.22, s * 0.6);
    outlined(ctx, L(cow ? '#a8693d' : '#fbf7ec'), () => ctx.ellipse(px, y - s, s, s * 0.6, 0, 0, 7));
    if (cow) {
      ctx.fillStyle = L('#fbf3e4');
      ctx.beginPath();
      ctx.ellipse(px - s * 0.2, y - s * 1.05, s * 0.35, s * 0.28, 0, 0, 7);
      ctx.fill();
    }
    outlined(ctx, L(cow ? '#8d5530' : '#4b443d'), () =>
      ctx.ellipse(px + dir * s * 1.05, y - s * 1.2, s * 0.35, s * 0.3, 0, 0, 7),
    );
  }
  ctx.restore();
}

function person(ctx: Ctx, x: number, y: number, s: number, coat: string, head: string): void {
  outlined(ctx, coat, () => ctx.roundRect(x - s * 0.32, y - s * 1.25, s * 0.64, s * 1.25, s * 0.25));
  outlined(ctx, head, () => ctx.arc(x, y - s * 1.55, s * 0.32, 0, 7));
}
const COATS = ['#c64a34', '#2f7d6b', '#e3b53a', '#4f6fb0', '#8a4f86'];
const SKIN = ['#f1c7a5', '#d9a27a', '#a86f4c'];

/** Citizens with signs in front of a disputed plant (offshore they come in a dinghy). */
export function drawProtest(fr: Frame, { x, qd }: Plot): void {
  const { ctx, t, still, r, L, mini } = fr;
  if (mini) return;
  const s = qd.bw * 0.05,
    y0 = qd.y1 - (qd.y1 - qd.y0) * 0.06,
    x0 = qd.cx - qd.bw * 0.4;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(0.7, s * 0.12);
  for (let k = 0; k < 5; k++) {
    const hop = still ? 0 : Math.abs(Math.sin(t * 3.2 + k * 1.3)) * s * 0.35,
      px = x0 + k * s * 1.25,
      y = y0 - (k % 2) * s * 0.5 - hop;
    if (k % 2 === 0) {
      // the sign on its stick, swinging a little
      ctx.save();
      ctx.translate(px + s * 0.35, y - s * 1.1);
      ctx.rotate(still ? 0 : Math.sin(t * 2.6 + k) * 0.14);
      ctx.fillStyle = L('#8a6a45');
      ctx.fillRect(-s * 0.07, -s * 1.7, s * 0.14, s * 1.9);
      outlined(ctx, k === 2 ? '#ffe07a' : '#fffdf4', () => ctx.rect(-s * 0.95, -s * 2.8, s * 1.9, s * 1.15));
      ctx.fillStyle = '#b3261e';
      ctx.font = `800 ${s * 0.72}px Manrope,sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(['NEIN', '', 'STOPP', '', 'NEIN'][k]!, 0, -s * 2.2, s * 1.7);
      ctx.restore();
    }
    person(ctx, px, y, s, L(COATS[(k + x.i) % 5]!), L(SKIN[(k + x.i) % 3]!));
  }
  if (r === 'ns') outlined(ctx, L('#e3702f'), () => ctx.roundRect(x0 - s, y0 - s * 0.35, s * 7, s * 0.8, s * 0.4));
  ctx.restore();
}

/** Two technicians with helmets at an own plant: details for the close-up. */
export function drawCrew(fr: Frame, { x, qd }: Plot): void {
  const { ctx, t, still, r, L } = fr;
  if (r === 'ns' || !x.built) return;
  const s = qd.bw * 0.032,
    y = qd.y1 - (qd.y1 - qd.y0) * 0.1;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(0.5, s * 0.1);
  for (let k = 0; k < 2; k++) {
    const px = qd.cx - qd.bw * 0.06 + k * s * 1.7 + (still ? 0 : Math.sin(t * 0.5 + k) * s * 0.3);
    person(ctx, px, y, s, L('#f08a24'), L(SKIN[k]!));
    ctx.fillStyle = L('#fff3b0');
    ctx.fillRect(px - s * 0.32, y - s * 0.85, s * 0.64, s * 0.14);
    outlined(ctx, L('#f7d23e'), () => ctx.arc(px, y - s * 1.62, s * 0.36, Math.PI, 0));
  }
  // their tool box
  outlined(ctx, L(mix('#c0392b', shade('#c0392b', 0.8), 0.3)), () =>
    ctx.rect(qd.cx - qd.bw * 0.06 + s * 3, y - s * 0.4, s * 0.8, s * 0.4),
  );
  ctx.restore();
}
