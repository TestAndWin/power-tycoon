import { describe, expect, it } from 'vitest';
import { pulseAt, pulseCount } from '../src/scene/flow.js';

describe('power pulses', () => {
  it('keep the same calm pace on short and long cables, also after an hour', () => {
    for (const len of [0.2, 0.5, 0.9])
      for (const t of [0, 600, 3600]) {
        const step = (pulseAt(t + 1, 0, 1, len, 1, false) - pulseAt(t, 0, 1, len, 1, false) + 1) % 1;
        expect(step * len).toBeCloseTo(0.035, 5);
      }
  });
  it('slow down towards the substation on a full grid', () => {
    const at = (t: number) => pulseAt(t, 0, 1, 0.5, 1, true);
    expect(at(1) - at(0)).toBeGreaterThan(at(31) - at(30));
  });
  it('stay few', () => {
    expect([24, 36, 72, 200].map(pulseCount)).toEqual([1, 1, 2, 3]);
  });
});
