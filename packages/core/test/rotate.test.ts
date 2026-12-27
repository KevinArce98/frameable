import { describe, expect, it } from 'vitest';
import { aabb, center, normalizeAngle, rotate, rotationFromPointer } from '../src';
import { framesEqual, rotatePoint } from '../src/geometry';
import { satisfiesConstraints } from '../src/constraints';
import type { Frame } from '../src';
import { seededRandom } from './random';
import type { Random } from './random';

const frame: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };
const tightBounds: Frame = { x: 0, y: 0, width: 120, height: 70, rotation: 0 };
const limitAngle =
  90 - (Math.atan2(50, 100) + Math.acos(70 / Math.hypot(100, 50))) * (180 / Math.PI);

function boxFits(candidate: Frame, rotation: number, bounds: Frame, tolerance = 1e-9): boolean {
  const box = aabb({ ...candidate, x: 0, y: 0, rotation });
  return box.width <= bounds.width + tolerance && box.height <= bounds.height + tolerance;
}

function isInside(candidate: Frame, bounds: Frame): boolean {
  return satisfiesConstraints(candidate, { bounds });
}

function angleBetween(a: number, b: number): number {
  return Math.abs(normalizeAngle(a - b));
}

function randomFrame(random: Random): Frame {
  return {
    x: random(-600, 600),
    y: random(-600, 600),
    width: random(1, 400),
    height: random(1, 400),
    rotation: random(-180, 180),
  };
}

function boundsAround(initial: Frame, random: Random): Frame {
  const box = aabb(initial);
  return {
    x: random(-500, 500),
    y: random(-500, 500),
    width: box.width * random(0.95, 1.3),
    height: box.height * random(0.95, 1.3),
    rotation: 0,
  };
}

describe('rotate without bounds', () => {
  it('only changes the rotation', () => {
    for (let to = -720; to <= 720; to += 7.3) {
      expect(rotate(frame, { to })).toEqual({ ...frame, rotation: normalizeAngle(to) });
      expect(rotate(frame, { to, step: 0 })).toEqual({ ...frame, rotation: normalizeAngle(to) });
      expect(rotate(frame, { to, step: 15 })).toEqual({
        ...frame,
        rotation: normalizeAngle(Math.round(to / 15) * 15),
      });
    }
  });
});

describe('rotate within bounds', () => {
  it('leaves the position alone when the rotated frame is already inside', () => {
    const bounds = { x: 0, y: 0, width: 500, height: 500, rotation: 0 };
    const centered = { ...frame, x: 200, y: 200 };
    expect(rotate(centered, { to: 90, bounds })).toEqual({ ...centered, rotation: 90 });
  });

  it('pushes a frame that touches an edge back inside', () => {
    const bounds = { x: 0, y: 0, width: 500, height: 500, rotation: 0 };
    const atTop = { ...frame, x: 200, y: 0 };
    const rotated = rotate(atTop, { to: 90, bounds });
    expect(rotated.rotation).toBe(90);
    expect(rotated.x).toBe(200);
    expect(aabb(rotated).y).toBeCloseTo(0);
  });

  it('stops at the closest angle that fits', () => {
    const rotated = rotate(frame, { to: 90, bounds: tightBounds });
    expect(Math.abs(rotated.rotation - limitAngle)).toBeLessThan(1e-6);
    expect(aabb(rotated).height).toBeCloseTo(70, 9);
    expect(isInside(rotated, tightBounds)).toBe(true);
  });

  it('stops on the side of the initial rotation when both sides are equally close', () => {
    const to = (rotation: number, angle: number) =>
      rotate({ ...frame, rotation }, { to: angle, bounds: tightBounds }).rotation;
    expect(to(0, 90)).toBeCloseTo(limitAngle, 6);
    expect(to(0, -90)).toBeCloseTo(-limitAngle, 6);
    expect(to(180, 90)).toBeCloseTo(180 - limitAngle, 6);
    expect(to(180, -90)).toBeCloseTo(limitAngle - 180, 6);
  });

  it('keeps the exact rotation when the frame fills the bounds', () => {
    const bounds = { ...frame };
    expect(rotate(frame, { to: 40, bounds })).toEqual(frame);
  });

  it('uses the closest multiple of the step that fits', () => {
    const rotation = (to: number, step: number) =>
      rotate(frame, { to, step, bounds: tightBounds }).rotation;
    expect(rotation(90, 5)).toBe(10);
    expect(rotation(100, 5)).toBe(170);
    expect(rotation(11, 5)).toBe(10);
    expect(rotation(90, 15)).toBe(0);
  });

  it('keeps the initial rotation when no multiple of the step fits', () => {
    const filling = { x: 0, y: 0, width: 100, height: 20, rotation: 45 };
    const bounds = { x: 0, y: 0, width: 90, height: 90, rotation: 0 };
    expect(rotate(filling, { to: 80, step: 90, bounds }).rotation).toBe(45);
  });

  it('does not limit the angle of a frame that does not fit at its initial rotation', () => {
    const bounds = { x: 0, y: 0, width: 80, height: 80, rotation: 0 };
    const rotated = rotate(frame, { to: 10, bounds });
    expect(rotated.rotation).toBe(10);
    expect(aabb(rotated).x).toBeCloseTo(0);
    expect(rotated.y).toBe(10);
  });

  it('always ends inside, on the closest fitting angle, and is idempotent', () => {
    const random = seededRandom(7);
    let limited = 0;
    for (let round = 0; round < 1500; round++) {
      const initial = randomFrame(random);
      const bounds = boundsAround(initial, random);
      const to = random(-400, 400);
      const rotated = rotate(initial, { to, bounds });
      const again = rotate(rotated, { to, bounds });
      expect(framesEqual(rotated, again)).toBe(true);
      if (!boxFits(initial, initial.rotation, bounds)) {
        expect(rotated.rotation).toBe(normalizeAngle(to));
        continue;
      }
      expect(isInside(rotated, bounds)).toBe(true);
      const distance = angleBetween(rotated.rotation, to);
      if (distance > 1e-6) limited++;
      for (let nearer = 0; nearer < distance - 1e-6; nearer += Math.max(distance / 40, 1e-6)) {
        expect(boxFits(initial, to + nearer, bounds, 0)).toBe(false);
        expect(boxFits(initial, to - nearer, bounds, 0)).toBe(false);
      }
      if (distance > 2e-6) {
        expect(boxFits(initial, to + distance - 1e-6, bounds, 0)).toBe(false);
        expect(boxFits(initial, to - distance + 1e-6, bounds, 0)).toBe(false);
      }
    }
    expect(limited).toBeGreaterThan(500);
  });

  it('matches a search over every multiple of the step', () => {
    const random = seededRandom(11);
    let limited = 0;
    for (let round = 0; round < 1500; round++) {
      const step = [1, 5, 15, 22.5, 45, 90][round % 6] ?? 15;
      const initial = randomFrame(random);
      const bounds = boundsAround(initial, random);
      if (!boxFits(initial, initial.rotation, bounds)) continue;
      const to = random(-180, 180);
      const rotated = rotate(initial, { to, step, bounds });
      expect(isInside(rotated, bounds)).toBe(true);
      expect(framesEqual(rotated, rotate(rotated, { to, step, bounds }))).toBe(true);
      let closest = Infinity;
      for (let turns = 0; turns * step < 360; turns++) {
        const multiple = turns * step;
        if (boxFits(initial, multiple, bounds))
          closest = Math.min(closest, angleBetween(multiple, to));
      }
      if (closest === Infinity) expect(rotated.rotation).toBe(initial.rotation);
      else expect(angleBetween(rotated.rotation, to)).toBeCloseTo(closest, 6);
      if (closest > step / 2) limited++;
    }
    expect(limited).toBeGreaterThan(500);
  });
});

describe('rotationFromPointer within bounds', () => {
  const start = { x: 60, y: -100 };
  const pointerAt = (degrees: number) => rotatePoint(start, center(frame), degrees);

  it('limits the pointer sweep to the bounds', () => {
    const rotated = rotationFromPointer(frame, start, pointerAt(80), { bounds: tightBounds });
    expect(rotated.rotation).toBeCloseTo(limitAngle, 6);
    expect(isInside(rotated, tightBounds)).toBe(true);
  });

  it('combines the step with the bounds', () => {
    expect(
      rotationFromPointer(frame, start, pointerAt(80), { step: 5, bounds: tightBounds }).rotation
    ).toBe(10);
  });

  it('ignores the bounds when none are given', () => {
    expect(rotationFromPointer(frame, start, pointerAt(80)).rotation).toBeCloseTo(80);
    expect(rotationFromPointer(frame, start, pointerAt(80), { step: 15 }).rotation).toBe(75);
  });

  it('stops at the obstacles, as rotate does', () => {
    const obstacles = [{ ...frame, y: frame.y + frame.height + 5 }];
    const free = rotationFromPointer(frame, start, pointerAt(80));
    const stopped = rotationFromPointer(frame, start, pointerAt(80), { obstacles });
    const expected = rotate(frame, { to: 80, obstacles });
    expect(stopped.y).toBeCloseTo(expected.y, 6);
    expect(stopped.rotation).toBeCloseTo(expected.rotation, 6);
    expect(Math.abs(stopped.y - free.y)).toBeGreaterThan(1);
  });
});
