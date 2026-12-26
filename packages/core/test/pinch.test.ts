import { describe, expect, it } from 'vitest';
import { aabb, center, normalizeAngle, pinch, surfaceToLocal } from '../src';
import { framesEqual, rotatePoint } from '../src/geometry';
import { satisfiesConstraints } from '../src/constraints';
import type { Frame, PointPair } from '../src';

const frame: Frame = { x: 100, y: 100, width: 100, height: 50, rotation: 0 };
const middle = center(frame);

function fingers(distance: number, angle = 0, x = middle.x, y = middle.y): PointPair {
  const place = (offset: number) => rotatePoint({ x: x + offset, y }, { x, y }, angle);
  return [place(-distance / 2), place(distance / 2)];
}

function seededRandom(seed: number): (min: number, max: number) => number {
  let state = seed;
  return (min, max) => {
    state = (state * 48271) % 2147483647;
    return min + (state / 2147483647) * (max - min);
  };
}

function expectCenter(actual: Frame, x: number, y: number) {
  expect(center(actual).x).toBeCloseTo(x);
  expect(center(actual).y).toBeCloseTo(y);
}

describe('pinch', () => {
  it('scales uniformly around the midpoint', () => {
    const scaled = pinch(frame, fingers(50), fingers(100));
    expect(framesEqual(scaled, { x: 50, y: 75, width: 200, height: 100, rotation: 0 })).toBe(true);
  });

  it('rotates with the fingers', () => {
    const rotated = pinch({ ...frame, rotation: 10 }, fingers(50, 20), fingers(50, 65));
    expect(rotated.rotation).toBeCloseTo(55);
    expect(rotated.width).toBeCloseTo(100);
    expectCenter(rotated, middle.x, middle.y);
  });

  it('does not jump when the fingers cross the half turn', () => {
    const start = fingers(50, 168);
    for (let angle = 168; angle <= 260; angle += 4) {
      const rotated = pinch(frame, start, fingers(50, angle));
      expect(normalizeAngle(rotated.rotation - (angle - 168))).toBeCloseTo(0);
      const stepped = pinch(frame, start, fingers(50, angle), { rotationStep: 50 });
      expect(stepped.rotation).toBe(Math.round((angle - 168) / 50) * 50);
    }
  });

  it('follows the midpoint', () => {
    const moved = pinch(frame, fingers(50), fingers(50, 0, middle.x + 30, middle.y - 12));
    expect(framesEqual(moved, { ...frame, x: 130, y: 88 })).toBe(true);
  });

  it('returns the same geometry when the fingers do not move', () => {
    const tilted = { ...frame, rotation: 33 };
    expect(framesEqual(pinch(tilted, fingers(40, 12), fingers(40, 12)), tilted)).toBe(true);
  });

  it('keeps both fingers on the same local points of the frame', () => {
    const random = seededRandom(3);
    const randomPoint = () => ({ x: random(-500, 500), y: random(-500, 500) });
    for (let round = 0; round < 500; round++) {
      const initial = {
        ...randomPoint(),
        width: random(1, 300),
        height: random(1, 300),
        rotation: random(-180, 180),
      };
      const start: PointPair = [randomPoint(), randomPoint()];
      const current: PointPair = [randomPoint(), randomPoint()];
      const pinched = pinch(initial, start, current);
      const scale = pinched.width / initial.width;
      expect(pinched.height / initial.height).toBeCloseTo(scale);
      for (const finger of [0, 1] as const) {
        const before = surfaceToLocal(initial, start[finger]);
        const after = surfaceToLocal(pinched, current[finger]);
        expect(after.x).toBeCloseTo(before.x * scale, 5);
        expect(after.y).toBeCloseTo(before.y * scale, 5);
      }
    }
  });

  it('never produces NaN or Infinity', () => {
    const point = { x: 120, y: 110 };
    const moved = { x: 150, y: 130 };
    const degenerate: [PointPair, PointPair][] = [
      [[point, point], fingers(80, 30)],
      [
        [point, point],
        [moved, moved],
      ],
      [fingers(80, 30), [moved, moved]],
      [[point, { x: point.x, y: point.y + Number.MIN_VALUE }], fingers(80)],
    ];
    const limits = { minWidth: 10, minHeight: 10, maxWidth: 0, bounds: { ...frame } };
    for (const [start, current] of degenerate) {
      for (const width of [0, 100]) {
        for (const constraints of [undefined, limits, { minWidth: 0, minHeight: 20 }]) {
          const pinched = pinch({ ...frame, width }, start, current, constraints);
          expect(Object.values(pinched).every(Number.isFinite)).toBe(true);
        }
      }
    }
    const translated = pinch(frame, [point, point], [moved, { x: moved.x + 40, y: moved.y }]);
    expect(translated).toMatchObject({ width: 100, height: 50, rotation: 0 });
    expectCenter(translated, middle.x + 50, middle.y + 20);
  });
});

describe('pinch operations', () => {
  const start = fingers(50, 0, 120, 110);
  const current = fingers(100, 30, 160, 150);

  it('keeps the size without resize', () => {
    const pinched = pinch(frame, start, current, { operations: ['move', 'rotate'], minWidth: 400 });
    expect(pinched).toMatchObject({ width: 100, height: 50 });
    expect(pinched.rotation).toBeCloseTo(30);
    const grabbed = surfaceToLocal(frame, { x: 120, y: 110 });
    expect(surfaceToLocal(pinched, { x: 160, y: 150 }).x).toBeCloseTo(grabbed.x);
    expect(surfaceToLocal(pinched, { x: 160, y: 150 }).y).toBeCloseTo(grabbed.y);
  });

  it('keeps the rotation without rotate', () => {
    const tilted = { ...frame, rotation: 7 };
    const pinched = pinch(tilted, start, current, {
      operations: ['move', 'resize'],
      rotationStep: 15,
    });
    expect(pinched.rotation).toBe(7);
    expect(pinched.width).toBeCloseTo(200);
  });

  it('keeps the center without move', () => {
    const pinched = pinch(frame, start, current, { operations: ['resize', 'rotate'] });
    expect(pinched.width).toBeCloseTo(200);
    expect(pinched.rotation).toBeCloseTo(30);
    expectCenter(pinched, middle.x, middle.y);
  });

  it('changes nothing without operations', () => {
    expect(framesEqual(pinch(frame, start, current, { operations: [] }), frame)).toBe(true);
  });
});

describe('pinch limits', () => {
  it('clamps the uniform scale to the size limits', () => {
    const size = (distance: number, constraints: Parameters<typeof pinch>[3]) => {
      const { width, height } = pinch(frame, fingers(100), fingers(distance), constraints);
      return [width, height];
    };
    expect(size(300, { maxWidth: 150 })).toEqual([150, 75]);
    expect(size(300, { maxWidth: 250, maxHeight: 60 })).toEqual([120, 60]);
    expect(size(10, { minWidth: 40 })).toEqual([40, 20]);
    expect(size(10, { minWidth: 40, minHeight: 25 })).toEqual([50, 25]);
    expect(size(100, { minWidth: 150, maxHeight: 60 })).toEqual([120, 60]);
  });

  it('keeps the grabbed point under the midpoint while the size is clamped', () => {
    const start = fingers(50, 0, 110, 105);
    const pinched = pinch(frame, start, fingers(500, 0, 110, 105), { maxWidth: 200 });
    expect(pinched.width).toBe(200);
    expectCenter(pinched, 190, 145);
  });

  it('rounds the final rotation to the step', () => {
    const tilted = { ...frame, rotation: 7 };
    const rotation = (angle: number) =>
      pinch(tilted, fingers(50), fingers(50, angle), { rotationStep: 15 }).rotation;
    expect(rotation(20)).toBe(30);
    expect(rotation(0)).toBe(0);
    expect(rotation(-40)).toBe(-30);
  });

  it('stops growing when the rotated box reaches the bounds', () => {
    const bounds = { x: 0, y: 0, width: 300, height: 300, rotation: 0 };
    const pinched = pinch(frame, fingers(50), fingers(500, 90), { bounds });
    expect(pinched.rotation).toBeCloseTo(90);
    expect(pinched.width).toBeCloseTo(300);
    expect(pinched.height).toBeCloseTo(150);
    expect(satisfiesConstraints(pinched, { bounds })).toBe(true);
  });

  it('pushes the frame back inside the bounds', () => {
    const bounds = { x: 0, y: 0, width: 300, height: 300, rotation: 0 };
    const pinched = pinch(frame, fingers(50), fingers(50, 0, 900, middle.y), { bounds });
    expect(framesEqual(pinched, { ...frame, x: 200 })).toBe(true);
  });

  it('does not limit the scale of a frame that starts larger than the bounds', () => {
    const bounds = { x: 0, y: 0, width: 80, height: 80, rotation: 0 };
    const pinched = pinch(frame, fingers(50), fingers(100), { bounds });
    expect(pinched).toMatchObject({ x: 0, y: 0, width: 200, height: 100 });
  });

  it('limits the rotation instead of the scale when it cannot resize', () => {
    const bounds = { x: 90, y: 90, width: 120, height: 70, rotation: 0 };
    const pinched = pinch(frame, fingers(50), fingers(50, 80), {
      bounds,
      operations: ['move', 'rotate'],
    });
    expect(pinched).toMatchObject({ width: 100, height: 50 });
    expect(aabb(pinched).height).toBeCloseTo(70);
    expect(satisfiesConstraints(pinched, { bounds })).toBe(true);
  });

  it('always ends inside the bounds when the initial frame fits', () => {
    const random = seededRandom(5);
    let checked = 0;
    for (let round = 0; round < 1000; round++) {
      const bounds = {
        x: -50,
        y: 20,
        width: random(50, 400),
        height: random(50, 400),
        rotation: 0,
      };
      const initial = {
        x: random(0, 100),
        y: random(0, 100),
        width: random(1, 200),
        height: random(1, 200),
        rotation: random(-180, 180),
      };
      const box = aabb(initial);
      if (box.width > bounds.width || box.height > bounds.height) continue;
      checked++;
      const start = fingers(random(10, 200), random(-180, 180), random(0, 200), random(0, 200));
      const current = fingers(random(10, 400), random(-180, 180), random(0, 200), random(0, 200));
      const pinched = pinch(initial, start, current, { bounds });
      expect(satisfiesConstraints(pinched, { bounds }, initial.width / initial.height)).toBe(true);
    }
    expect(checked).toBeGreaterThan(300);
  });
});

it('limits the turn, not the size, when the frame is already as small as it can be', () => {
  const banner: Frame = { x: 10, y: 100, width: 300, height: 40, rotation: 0 };
  const bounds: Frame = { x: 0, y: 0, width: 320, height: 240, rotation: 0 };
  const start = [
    { x: 110, y: 120 },
    { x: 210, y: 120 },
  ] as const;
  const turned = [
    { x: 160, y: 70 },
    { x: 160, y: 170 },
  ] as const;
  const pinched = pinch(banner, start, turned, { bounds, minWidth: 300 });
  expect(pinched.width).toBe(300);
  expect(pinched.rotation).toBeGreaterThan(5);
  expect(pinched.rotation).toBeLessThan(60);
  expect(pinch(banner, start, turned, { bounds }).width).toBeLessThan(300);
});

describe('the threshold of a turn', () => {
  const square: Frame = { x: 0, y: 0, width: 100, height: 100, rotation: 0 };
  const turnedBy = (angle: number, rotationThreshold?: number) =>
    pinch(square, fingers(100, 0), fingers(100, angle), { rotationThreshold }).rotation;

  it('leaves a small turn out and goes on from there without a jump', () => {
    expect(turnedBy(8)).toBeCloseTo(8);
    expect(turnedBy(8, 10)).toBe(0);
    expect(turnedBy(-10, 10)).toBeCloseTo(0);
    expect(turnedBy(12, 10)).toBeCloseTo(2.1, 1);
    expect(turnedBy(-30, 10)).toBeCloseTo(-21.2, 1);
    expect(turnedBy(90, 180)).toBe(0);
  });

  it('turns without a jump all the way round', () => {
    let previous = turnedBy(0, 10);
    for (let angle = 1; angle <= 360; angle += 1) {
      const rotation = turnedBy(angle, 10);
      expect(Math.abs(normalizeAngle(rotation - previous))).toBeLessThan(1.1);
      previous = rotation;
    }
    expect(Math.abs(turnedBy(180, 10))).toBeCloseTo(180);
  });

  it('does not hold the size back', () => {
    const pinched = pinch(square, fingers(100, 0), fingers(150, 5), { rotationThreshold: 10 });
    expect(pinched.width).toBeCloseTo(150);
    expect(pinched.rotation).toBe(0);
  });
});
