import { describe, expect, it } from 'vitest';
import {
  aabb,
  corners,
  moveCorner,
  toStyle,
  toWarpedStyle,
  warpedBounds,
  warpedCorners,
} from '../src';
import type { Frame, Point, Warp } from '../src';

const box: Frame = { x: 100, y: 50, width: 200, height: 100, rotation: 0 };

function project(transform: string, point: Point): Point {
  const values = /matrix3d\((.+)\)$/.exec(transform)?.[1]?.split(', ').map(Number) ?? [];
  const at = (index: number) => values[index] ?? NaN;
  const w = at(3) * point.x + at(7) * point.y + at(15);
  return {
    x: (at(0) * point.x + at(4) * point.y + at(12)) / w,
    y: (at(1) * point.x + at(5) * point.y + at(13)) / w,
  };
}

function expectPoints(actual: readonly Point[], expected: readonly Point[]) {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((point, index) => {
    expect(point.x).toBeCloseTo(expected[index]?.x ?? NaN, 6);
    expect(point.y).toBeCloseTo(expected[index]?.y ?? NaN, 6);
  });
}

describe('warpedCorners', () => {
  it('equals the corners of the frame without a warp', () => {
    expectPoints(warpedCorners(box), [
      { x: 100, y: 50 },
      { x: 300, y: 50 },
      { x: 300, y: 150 },
      { x: 100, y: 150 },
    ]);
  });

  it('offsets each corner by a fraction of the frame size', () => {
    const warp: Warp = { ne: { x: -0.25, y: 0.1 }, sw: { x: 0.5, y: 0 } };
    expectPoints(warpedCorners(box, warp), [
      { x: 100, y: 50 },
      { x: 250, y: 60 },
      { x: 300, y: 150 },
      { x: 200, y: 150 },
    ]);
  });

  it('follows the rotation and the skew of the frame', () => {
    const frame: Frame = { ...box, rotation: 30, skewX: 20 };
    expectPoints(warpedCorners(frame), corners(frame));
  });
});

describe('moveCorner', () => {
  it('moves one corner by the delta in surface units and keeps the others', () => {
    const warp = moveCorner(box, { se: { x: 0.1, y: 0.1 } }, 'nw', { x: 20, y: -10 });
    expect(warp).toEqual({ se: { x: 0.1, y: 0.1 }, nw: { x: 0.1, y: -0.1 } });
  });

  it.each<[string, Partial<Frame>]>([
    ['rotated', { rotation: 50 }],
    ['skewed', { skewX: 25, skewY: 10 }],
    ['rotated and skewed', { rotation: -70, skewX: -30 }],
  ])('keeps the corner under the pointer on a %s frame', (_, shape) => {
    const frame = { ...box, ...shape };
    const [before] = warpedCorners(frame);
    const [after] = warpedCorners(frame, moveCorner(frame, {}, 'nw', { x: 12, y: 7 }));
    expectPoints([after], [{ x: before.x + 12, y: before.y + 7 }]);
  });

  it('stops before the shape folds over itself', () => {
    const warp = moveCorner(box, {}, 'nw', { x: 100, y: 200 });
    expect(warp.nw?.x).toBeCloseTo(0.196);
    expect(warp.nw?.y).toBeCloseTo(0.784);
  });

  it('can leave the limit again', () => {
    const stuck = moveCorner(box, {}, 'nw', { x: 100, y: 200 });
    const [nw] = warpedCorners(box, moveCorner(box, stuck, 'nw', { x: -10, y: -20 }));
    expect(nw.x).toBeCloseTo(129.2);
  });

  it('leaves a frame without an area as it is', () => {
    expect(moveCorner({ ...box, width: 0 }, {}, 'nw', { x: 5, y: 5 })).toEqual({});
  });
});

describe('warpedBounds', () => {
  it('is the box around the moved corners', () => {
    const warp = moveCorner(box, {}, 'ne', { x: 40, y: -30 });
    expect(warpedBounds(box, warp)).toEqual({
      x: 100,
      y: 20,
      width: 240,
      height: 130,
      rotation: 0,
    });
  });

  it('equals aabb without a warp', () => {
    const frame = { ...box, rotation: 45 };
    expect(warpedBounds(frame)).toEqual(aabb(frame));
    expect(warpedBounds(frame, {})).toEqual(aabb(frame));
  });
});

describe('toWarpedStyle', () => {
  it('equals toStyle without a warp or without an area', () => {
    expect(toWarpedStyle(box)).toEqual(toStyle(box));
    expect(toWarpedStyle(box, { nw: { x: 0, y: 0 } })).toEqual(toStyle(box));
    const flat = { ...box, height: 0 };
    expect(toWarpedStyle(flat, { nw: { x: 0.1, y: 0 } })).toEqual(toStyle(flat));
  });

  it('puts the warp after the rotation and the skew', () => {
    const { transform } = toWarpedStyle(
      { ...box, rotation: 30, skewX: 10 },
      { nw: { x: 0.1, y: 0 } }
    );
    expect(transform).toMatch(/^rotate\(30deg\) skew\(10deg, 0deg\) matrix3d\(/);
  });

  it.each<[string, Warp]>([
    ['one corner', { ne: { x: -0.2, y: 0.3 } }],
    ['a trapezoid', { nw: { x: 0.2, y: 0 }, ne: { x: -0.2, y: 0 } }],
    ['a parallelogram', { nw: { x: 0.2, y: 0 }, ne: { x: 0.2, y: 0 } }],
    [
      'the four corners',
      {
        nw: { x: -0.1, y: 0.05 },
        ne: { x: 0.2, y: -0.15 },
        se: { x: 0.1, y: 0.3 },
        sw: { x: 0.15, y: -0.1 },
      },
    ],
  ])('projects the box onto the moved corners: %s', (_, warp) => {
    const { transform } = toWarpedStyle(box, warp);
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const projected = [
      { x: -100, y: -50 },
      { x: 100, y: -50 },
      { x: 100, y: 50 },
      { x: -100, y: 50 },
    ].map(corner => {
      const { x, y } = project(transform, corner);
      return { x: middle.x + x, y: middle.y + y };
    });
    expectPoints(projected, warpedCorners(box, warp));
  });
});

it('slides along the limit instead of getting stuck at it', () => {
  const frame: Frame = { x: 0, y: 0, width: 200, height: 100, rotation: 0 };
  const pressed = moveCorner(frame, {}, 'nw', { x: 100, y: 200 });
  const { x = 0, y = 0 } = pressed.nw ?? {};
  const slid = moveCorner(frame, pressed, 'nw', { x: 40, y: 0 }).nw ?? { x, y };
  expect(slid.x).toBeGreaterThan(x);
  expect(slid.y).toBeLessThan(y);
  const quad = warpedCorners(frame, { nw: slid });
  const [a, b, c] = [quad[3], quad[0], quad[1]];
  const turn = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  expect(turn / (frame.width * frame.height)).toBeCloseTo(0.02);
  expect(moveCorner(frame, pressed, 'nw', { x: 0, y: 0 })).toEqual(pressed);
});

it('slides smoothly, one small step per pixel of the pointer', () => {
  const wide: Frame = { x: 0, y: 0, width: 200, height: 100, rotation: 0 };
  const cornerAt = (x: number) => moveCorner(wide, {}, 'se', { x, y: -80 }).se ?? { x: 0, y: 0 };
  let previous = cornerAt(-100);
  for (let x = -101; x >= -139; x -= 1) {
    const corner = cornerAt(x);
    const step = Math.hypot(
      (corner.x - previous.x) * wide.width,
      (corner.y - previous.y) * wide.height
    );
    expect(step, `at ${x}`).toBeLessThan(2);
    previous = corner;
  }
});
