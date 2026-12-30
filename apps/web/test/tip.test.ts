import { describe, expect, it } from 'vitest';
import { keepInside } from '../src/ui/tip.js';

describe('explanations behind an (i)', () => {
  it('stay where they are when there is room, and move inside the card otherwise', () => {
    expect(keepInside(100, 200, 10, 400)).toBe(100);
    expect(keepInside(-90, 200, 10, 400)).toBe(10);
    expect(keepInside(300, 200, 10, 400)).toBe(200);
  });
});
