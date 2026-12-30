/** Weather of a cinematic shot, drawn in front of the finished landscape: storm, calm fog, dark doldrums, heat. */
import { h1 } from './color.js';
import type { Frame } from './frame.js';

export type Weather = 'storm' | 'calm' | 'dark' | 'heat';

/** Factor on the wind during the weather (clouds, waves, rotors). */
export const WEATHER_WIND: Record<Weather, number> = { storm: 2.6, calm: 0.25, dark: 0.12, heat: 0.6 };

export function drawWeather(fr: Frame, w: Weather, s: number): void {
  const { ctx, W, H, pad } = fr;
  const fill = (c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(-pad, 0, W + 2 * pad, H + pad);
  };
  const on = Math.min(1, s / 0.6);
  ctx.save();
  if (w === 'storm') {
    fill(`rgba(20,32,52,${0.42 * on})`);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(214,230,245,.55)';
    ctx.lineWidth = Math.max(1, W * 0.0014);
    ctx.beginPath();
    for (let i = 0; i < 150 * on; i++) {
      const l = H * (0.035 + h1(i + 9) * 0.045),
        x = ((h1(i) * W * 1.3 + s * W * (0.75 + h1(i + 3) * 0.4)) % (W * 1.3)) - W * 0.15,
        y = ((h1(i + 77) + s * (1.1 + h1(i + 5) * 0.6)) % 1.1) * H;
      ctx.moveTo(x, y);
      ctx.lineTo(x + l * 0.75, y + l);
    }
    ctx.stroke();
    // two flashes of lightning with a bolt above the horizon
    for (const [at, u] of [
      [0.9, 0.3],
      [2.1, 0.72],
    ] as const) {
      const f = s - at;
      if (f < 0 || f > 0.35) continue;
      fill(`rgba(236,242,255,${0.5 * (1 - f / 0.35)})`);
      ctx.strokeStyle = `rgba(255,252,225,${1 - f / 0.35})`;
      ctx.lineWidth = Math.max(2, W * 0.004);
      ctx.beginPath();
      let x = u * W;
      ctx.moveTo(x, 0);
      for (let k = 1; k <= 6; k++) ctx.lineTo((x += (h1(k + at * 10) - 0.5) * W * 0.05), (fr.g.hz * k) / 6);
      ctx.stroke();
    }
  } else if (w === 'heat') {
    fill(`rgba(255,150,40,${0.2 * on})`);
    const g = ctx.createRadialGradient(W * 0.5, 0, 0, W * 0.5, 0, H);
    g.addColorStop(0, `rgba(255,236,150,${0.55 * on})`);
    g.addColorStop(1, 'rgba(255,236,150,0)');
    fill('rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-pad, 0, W + 2 * pad, H);
    // shimmering air above the ground
    ctx.strokeStyle = 'rgba(255,246,214,.35)';
    ctx.lineWidth = Math.max(1.5, H * 0.004);
    for (let k = 0; k < 9; k++) {
      const y = fr.g.hz + ((H - fr.g.hz) * (k + ((s * 0.5) % 1))) / 9;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 14) {
        const yy = y + Math.sin(x / 26 + s * 5 + k) * H * 0.004;
        if (x) ctx.lineTo(x, yy);
        else ctx.moveTo(x, yy);
      }
      ctx.stroke();
    }
  } else {
    fill(w === 'dark' ? `rgba(38,46,62,${0.62 * on})` : `rgba(196,206,212,${0.26 * on})`);
    const col = w === 'dark' ? '150,160,176' : '236,241,243';
    for (let i = 0; i < 9; i++) {
      const y = H * (0.24 + 0.08 * i),
        x = ((h1(i + 4) * 1.6 * W + s * W * 0.03 * (i % 2 ? 1 : -1) + 1.6 * W) % (1.6 * W)) - 0.3 * W,
        rx = W * (0.35 + h1(i) * 0.25),
        ry = H * 0.07;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(${col},${0.55 * on})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, 7);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}
