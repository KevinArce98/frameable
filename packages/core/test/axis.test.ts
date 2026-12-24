import { describe, expect, it } from 'vitest';
import { move, pinch } from '../src';
import type { Frame } from '../src';

const base: Frame = { x: 100, y: 100, width: 100, height: 50, rotation: 0 };

describe('a locked axis', () => {
  it('ignores the other direction, also when it dominates', () => {
    expect(move(base, { x: 5, y: 40 }, { axis: 'x' })).toEqual({ ...base, x: 105 });
    expect(move(base, { x: 5, y: 40 }, { axis: 'y' })).toEqual({ ...base, y: 140 });
    expect(move(base, { x: 5, y: 40 }, { axis: 'x', axisLock: true })).toEqual({ ...base, x: 105 });
  });

  it('keeps the center of a pinch on that axis', () => {
    const start = [
      { x: 100, y: 125 },
      { x: 200, y: 125 },
    ] as const;
    const moved = [
      { x: 130, y: 165 },
      { x: 230, y: 165 },
    ] as const;
    expect(pinch(base, start, moved, { axis: 'x' })).toEqual({ ...base, x: 130 });
    expect(pinch(base, start, moved, { axis: 'y' })).toEqual({ ...base, y: 140 });
  });
});
