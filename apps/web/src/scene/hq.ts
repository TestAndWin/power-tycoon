/**
 * The company headquarters from the outside, one building per level: small pictures in the board folder and on
 * the rivals' boards (`canvas[data-hq]`), and the stage of the move into a new one (`ui/move.ts`).
 */
import type { HqLevel } from '@power-tycoon/engine';
import { readPlayerColors } from '../players.js';
import { h1 } from './color.js';

type Ctx = CanvasRenderingContext2D;
const INK = '#2a2016';

export interface HqPicture {
  level: HqLevel;
  /** Company colour (flags, awning, sign, lorry). */
  col: string;
  /** Name on the sign; empty: no sign. */
  name: string;
  /** Seconds for the moving parts, 0 for a still picture. */
  t: number;
  /** Share of the windows that are lit (0..1). */
  lights: number;
  /** Position of the removal van (0 left edge … 1 right edge), null without one. */
  van: number | null;
  /** Height of the ground line (share of the picture, default 0.8). */
  base?: number;
  /** Evening sky instead of daylight. */
  dusk?: boolean;
}

/** Draws the picture into a stage of `W` × `H`. */
export function drawHq(c: Ctx, W: number, H: number, o: HqPicture): void {
  const gy = H * (o.base ?? 0.8),
    u = Math.min(W / 160, gy / 80),
    cx = W / 2,
    lw = Math.max(1, u * 0.55);
  c.save();
  c.lineJoin = c.lineCap = 'round';
  c.lineWidth = lw;
  c.strokeStyle = INK;
  const box = (x: number, y: number, w: number, h: number, f: string | CanvasGradient, r = 0): void => {
    c.fillStyle = f;
    c.beginPath();
    c.roundRect(cx + x * u, gy + y * u, w * u, h * u, r * u);
    c.fill();
    c.stroke();
  };
  const poly = (pts: [number, number][], f: string): void => {
    c.fillStyle = f;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(cx + x * u, gy + y * u) : c.moveTo(cx + x * u, gy + y * u)));
    c.closePath();
    c.fill();
    c.stroke();
  };
  // sky, sun or moon, far skyline and ground
  const sky = c.createLinearGradient(0, 0, 0, gy);
  sky.addColorStop(0, o.dusk ? '#27315e' : '#5fa3d6');
  sky.addColorStop(1, o.dusk ? '#e99a6b' : '#e4f1f6');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, gy);
  c.fillStyle = o.dusk ? '#ffd9a0' : '#ffe07a';
  c.beginPath();
  c.arc(W * 0.84, H * (o.dusk ? 0.5 : 0.2), u * 6, 0, 7);
  c.fill();
  c.fillStyle = o.dusk ? '#4a4470' : '#a9c6cf';
  if (o.level === 0) {
    c.beginPath();
    c.moveTo(0, gy);
    for (let i = 0; i <= 10; i++) c.lineTo((W * i) / 10, gy - u * (10 + 6 * Math.sin(i * 1.1)));
    c.lineTo(W, gy);
    c.fill();
  } else
    for (let i = 0; i < 26; i++) {
      const h = u * (8 + h1(i) * (o.level === 3 ? 26 : 14)),
        w = W / 24;
      c.fillRect(i * w, gy - h, w * 0.92, h);
    }
  c.fillStyle = o.dusk ? '#6f6a5c' : o.level === 0 ? '#c7a768' : '#b9b2a2';
  c.fillRect(0, gy, W, H - gy);
  if (o.level > 0) {
    c.fillStyle = o.dusk ? '#3f3e44' : '#77757a';
    c.fillRect(0, gy + u * 6, W, H);
    c.fillStyle = 'rgba(255,255,255,.7)';
    for (let i = 0; i < 12; i++) c.fillRect((W * (i + 0.2)) / 12, gy + u * 12, W / 24, u * 0.8);
  }
  let k = 0;
  const day = o.dusk ? '#53637f' : '#9cc3d6';
  const win = (x: number, y: number, w: number, h: number): void =>
    box(x, y, w, h, h1(k++ * 3 + 11) < o.lights ? '#ffd97a' : day);
  const sign = (y: number, w: number): void => {
    if (!o.name) return;
    box(-w / 2, y, w, 7, o.col, 1.5);
    c.fillStyle = '#fff';
    c.font = `700 ${u * 4}px Unbounded, "Arial Black", sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(o.name, cx, gy + (y + 3.7) * u, (w - 4) * u);
  };
  if (o.level === 0) {
    // site container on blocks, a turbine under construction behind it
    c.lineWidth = lw * 1.6;
    c.beginPath();
    c.moveTo(cx + 44 * u, gy);
    c.lineTo(cx + 44 * u, gy - 52 * u);
    c.strokeStyle = o.dusk ? '#b9bccb' : '#f7f5ef';
    c.stroke();
    for (let i = 0; i < 3; i++) {
      const a = o.t * 0.9 + i * 2.094;
      c.beginPath();
      c.moveTo(cx + 44 * u, gy - 52 * u);
      c.lineTo(cx + (44 + Math.cos(a) * 19) * u, gy - (52 - Math.sin(a) * 19) * u);
      c.stroke();
    }
    c.strokeStyle = INK;
    c.lineWidth = lw;
    for (const x of [-34, 18]) box(x, -3, 6, 3, '#7a6a55');
    box(-38, -27, 62, 24, '#9db0ab', 1);
    c.strokeStyle = 'rgba(42,32,22,.25)';
    for (let i = 1; i < 14; i++) {
      c.beginPath();
      c.moveTo(cx + (-38 + i * 4.43) * u, gy - 26 * u);
      c.lineTo(cx + (-38 + i * 4.43) * u, gy - 4 * u);
      c.stroke();
    }
    c.strokeStyle = INK;
    win(-32, -21, 15, 9);
    box(6, -22, 10, 19, '#5f6e6b');
    sign(-36, 52);
  } else if (o.level === 1) {
    // old town house: stucco front, mansard roof, awning in the company colour
    poly(
      [
        [-35, -50],
        [-28, -64],
        [28, -64],
        [35, -50],
      ],
      o.dusk ? '#5a3a38' : '#9a4a38',
    );
    for (const x of [-20, -4, 12]) {
      box(x, -61, 8, 9, '#f1e5c6', 1);
      win(x + 1.6, -59.5, 4.8, 6);
    }
    box(-32, -50, 64, 50, o.dusk ? '#c9ab86' : '#efdcae');
    box(-34, -52, 68, 4, '#f8eed2');
    box(-34, -20, 68, 2.5, '#f8eed2');
    for (const y of [-45, -34]) for (let i = 0; i < 5; i++) win(-28 + i * 12, y, 7, 9);
    box(-5, -14, 10, 14, '#6e4528', 1);
    win(-27, -13, 15, 9);
    win(12, -13, 15, 9);
    poly(
      [
        [-30, -17],
        [30, -17],
        [33, -12],
        [-33, -12],
      ],
      o.col,
    );
    sign(-26.5, 44);
  } else if (o.level === 2) {
    // own office building with ribbon windows
    box(-42, -58, 84, 58, o.dusk ? '#a79f90' : '#e8dfca');
    box(-45, -61, 90, 4, '#cfc4ab');
    for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) win(-38 + i * 8.6, -53 + r * 10.5, 7, 6.8);
    box(-12, -11, 24, 11, '#7fa6c2');
    box(-15, -13.5, 30, 3, o.col);
    sign(-71, 56);
    for (const x of [-52, 50]) {
      box(x, -8, 2, 8, '#5b4632');
      c.fillStyle = o.dusk ? '#33543e' : '#5b9a52';
      c.beginPath();
      c.arc(cx + (x + 1) * u, gy - 12 * u, 7 * u, 0, 7);
      c.fill();
      c.stroke();
    }
  } else {
    // glass tower with a turbine on the roof
    const g = c.createLinearGradient(cx - 24 * u, 0, cx + 24 * u, 0);
    g.addColorStop(0, o.dusk ? '#3f5c86' : '#6fa9cc');
    g.addColorStop(1, o.dusk ? '#22365c' : '#3b7ba8');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(cx - 24 * u, gy);
    c.lineTo(cx - 20 * u, gy - 66 * u);
    c.quadraticCurveTo(cx, gy - 74 * u, cx + 20 * u, gy - 66 * u);
    c.lineTo(cx + 24 * u, gy);
    c.closePath();
    c.fill();
    c.stroke();
    for (let r = 0; r < 10; r++) {
      const w = 40 - r * 0.6;
      for (let i = 0; i < 7; i++) {
        const lit = h1(k++ * 3 + 11) < o.lights;
        c.fillStyle = lit ? '#ffd97a' : 'rgba(255,255,255,.2)';
        c.fillRect(cx + (-w / 2 + (i * w) / 7) * u, gy - (12 + r * 5.6) * u, (w / 7 - 0.9) * u, 3.7 * u);
      }
    }
    box(-46, -13, 22, 13, o.dusk ? '#7d8791' : '#cfd8dc');
    box(24, -13, 22, 13, o.dusk ? '#7d8791' : '#cfd8dc');
    box(-9, -8, 18, 8, '#243b53');
    c.strokeStyle = o.dusk ? '#dfe3ee' : '#fdfbf6';
    c.lineWidth = lw * 1.5;
    c.beginPath();
    c.moveTo(cx, gy - 70 * u);
    c.lineTo(cx, gy - 77 * u);
    for (let i = 0; i < 3; i++) {
      const a = o.t * 2 + i * 2.094;
      c.moveTo(cx, gy - 77 * u);
      c.lineTo(cx + Math.cos(a) * 6 * u, gy - (77 - Math.sin(a) * 6) * u);
    }
    c.stroke();
    c.strokeStyle = INK;
    c.lineWidth = lw;
    sign(-22, 56);
  }
  if (o.van !== null) {
    const x = (o.van * W - cx) / u,
      y = o.level > 0 ? 9 : 5,
      hop = o.t ? Math.abs(Math.sin(o.t * 9)) * 0.4 : 0;
    box(x - 17, y - 16 - hop, 24, 14, '#fff8ea', 1);
    c.fillStyle = o.col;
    c.fillRect(cx + (x - 16.5) * u, gy + (y - 9.5 - hop) * u, 23 * u, 3 * u);
    poly(
      [
        [x + 7, y - 2 - hop],
        [x + 7, y - 12 - hop],
        [x + 12, y - 12 - hop],
        [x + 16, y - 7 - hop],
        [x + 16, y - 2 - hop],
      ],
      o.col,
    );
    box(x + 8.5, y - 10.5 - hop, 4, 3.6, '#cfe6f0');
    for (const dx of [-10, 10]) {
      c.fillStyle = '#26221e';
      c.beginPath();
      c.arc(cx + (x + dx) * u, gy + (y - 1.5) * u, 3 * u, 0, 7);
      c.fill();
      c.stroke();
    }
  }
  c.restore();
}

/** Draws the still pictures on the page: `<canvas data-hq="level" data-pid="player" data-name="sign">`. */
export function mountHqPictures(): void {
  const cols = readPlayerColors();
  document.querySelectorAll<HTMLCanvasElement>('canvas[data-hq]').forEach((cv) => {
    const W = cv.clientWidth,
      H = cv.clientHeight,
      d = Math.min(2, window.devicePixelRatio || 1),
      c = cv.getContext('2d');
    if (!W || !H || !c) return;
    cv.width = Math.round(W * d);
    cv.height = Math.round(H * d);
    c.setTransform(d, 0, 0, d, 0, 0);
    const col = cols[Number(cv.dataset.pid ?? 0)] ?? '#2f5bd3';
    drawHq(c, W, H, {
      level: Number(cv.dataset.hq) as HqLevel,
      col,
      name: cv.dataset.name ?? '',
      t: 0.4,
      lights: 0.25,
      van: null,
    });
  });
}
