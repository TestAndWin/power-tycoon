import { describe, expect, it } from 'vitest';
import { geo } from '../src/scene/geometry.js';
import { carAt, coversRoad, roadHalf, roadLine, spot, VILLAGE } from '../src/scene/village.js';

const W = 970,
  H = 660,
  g = geo(W, H);

describe.each(['nd', 'ib', 'al'] as const)('village %s', (r) => {
  const plan = VILLAGE[r];

  it('has as many house sites as the others, none of them on the road', () => {
    expect(plan.houses.length).toBe(VILLAGE.nd.houses.length);
    const line = roadLine(g, H, plan.road);
    for (const p of [plan.church, ...plan.houses].map((s) => spot(g, H, s)))
      for (const q of line)
        if (Math.abs(p.x - q.x) < W * 0.012) {
          // neither does the house stand on the road nor the road run behind its walls
          const above = p.y - q.y;
          expect(above < -roadHalf(g, W, q.y) || above > W * 0.014, `${p.x},${p.y} at ${q.x},${q.y}`).toBe(true);
        }
  });

  it.each([
    [970, 582],
    [970, 660],
    [820, 820],
  ])('keeps walls and roofs off the roads at %i × %i', (w, h) => {
    const view = geo(w, h),
      line = roadLine(view, h, plan.road),
      covering = (s: [number, number], left: number, right: number, height: number): boolean => {
        const p = spot(view, h, s),
          u = w * 0.021 * view.sc(p.y);
        return coversRoad(view, w, line, {
          left: p.x - u * left,
          right: p.x + u * right,
          top: p.y - u * height,
          bottom: p.y,
        });
      };
    expect(plan.houses.filter((s) => covering(s, 0.95, 0.95, 1.4))).toEqual([]);
    expect(covering(plan.church, 0.65, 1.68, 2.3)).toBe(false);
  });

  it('lets the car enter and leave outside the picture and never jump', () => {
    const seen: ({ x: number; y: number; no: number } | null)[] = [];
    for (let t = 0; t < 60; t += 0.05) seen.push(carAt(g, W, H, plan.road, t));
    for (let i = 1; i < seen.length; i++) {
      const a = seen[i - 1]!,
        b = seen[i]!;
      if (a && b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(W * 0.02);
      if (!a && b) expect(b.x).toBeLessThan(-W * 0.015);
      if (a && !b) expect(a.y).toBeGreaterThan(H * 1.03);
    }
    expect(seen.some((c) => c === null)).toBe(true);
    expect(carAt(g, W, H, plan.road, -0.01)?.no).toBe(0);
  });
});
