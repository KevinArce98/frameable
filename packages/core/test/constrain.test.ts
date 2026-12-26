import { describe, expect, it } from 'vitest';
import { aabb, constrain } from '../src';
import { satisfiesConstraints } from '../src/constraints';
import { fitsInside } from '../src/geometry';
import type { Constraints, Frame } from '../src';

const frame: Frame = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };
const bounds: Frame = { x: 0, y: 0, width: 300, height: 200, rotation: 0 };

describe('constrain', () => {
  it('applies the changes as they are without constraints', () => {
    const changes = { x: 5, width: 20, rotation: 30, flipX: true, skewY: 10 };
    expect(constrain(frame, changes)).toEqual({ ...frame, ...changes });
  });

  it('limits only the size that changes', () => {
    const limits = { minWidth: 150, maxHeight: 40 };
    expect(constrain(frame, { x: 0 }, limits)).toEqual({ ...frame, x: 0 });
    expect(constrain(frame, { width: 20, height: 90 }, limits)).toEqual({
      ...frame,
      width: 150,
      height: 40,
    });
  });

  it('completes the other side of a locked ratio', () => {
    const preserve: Constraints = { aspectRatio: 'preserve' };
    expect(constrain(frame, { width: 200 }, preserve)).toMatchObject({ width: 200, height: 100 });
    expect(constrain(frame, { height: 25 }, preserve)).toMatchObject({ width: 50, height: 25 });
    expect(constrain(frame, { width: 200 }, { ...preserve, maxHeight: 60 })).toMatchObject({
      width: 120,
      height: 60,
    });
    expect(constrain(frame, { height: 40 }, { aspectRatio: 1 })).toMatchObject({
      width: 40,
      height: 40,
    });
  });

  it('stops at the bounds one side at a time', () => {
    expect(constrain(frame, { width: 9999, height: 80 }, { bounds })).toEqual({
      ...frame,
      x: 0,
      width: 300,
      height: 80,
    });
    expect(constrain(frame, { x: 9999, y: -5 }, { bounds })).toEqual({ ...frame, x: 200, y: 0 });
  });

  it('rounds the rotation to its step', () => {
    expect(constrain(frame, { rotation: 40 }, { rotationStep: 15 }).rotation).toBe(45);
  });

  it('drops what the operations and the axis do not allow', () => {
    const changes = { x: 50, y: 50, width: 10, rotation: 90, skewX: 10, flipX: true };
    expect(constrain(frame, changes, { operations: ['move'], axis: 'x' })).toEqual({
      ...frame,
      x: 50,
    });
    expect(constrain(frame, changes, { operations: [] })).toEqual(frame);
  });

  it('measures a new size at the new angle', () => {
    const upright = { x: 30, y: 60, width: 60, height: 50, rotation: 90 };
    const room = { x: 0, y: 0, width: 130, height: 390, rotation: 0 };
    expect(constrain(upright, { height: 240, rotation: 0 }, { bounds: room })).toMatchObject({
      width: 60,
      height: 240,
      rotation: 0,
    });
  });

  it('grows both sides of a turned frame as far as they fit', () => {
    const upright = { x: 20, y: -40, width: 30, height: 30, rotation: 90 };
    const room = { x: 0, y: 0, width: 280, height: 80, rotation: 0 };
    const grown = constrain(upright, { width: 120, height: 350 }, { bounds: room });
    expect(grown.width).toBeCloseTo(80);
    expect(grown.height).toBeCloseTo(280);
  });

  it('leaves the side that did not change alone', () => {
    const tilted = { x: 100, y: 60, width: 80, height: 60, rotation: 30 };
    expect(constrain(tilted, { width: 900 }, { bounds }).height).toBe(60);
  });

  it('keeps every random frame inside the limits', () => {
    let state = 7;
    const random = (min: number, max: number) => {
      state = (state * 48271) % 2147483647;
      return min + (state / 2147483647) * (max - min);
    };
    for (let round = 0; round < 3000; round++) {
      const initial: Frame = {
        x: random(0, 100),
        y: random(0, 50),
        width: random(20, 90),
        height: random(20, 90),
        rotation: random(-180, 180),
        ...(round % 3 === 0 ? { skewX: random(-40, 40) } : {}),
      };
      if (!fitsInside(initial, bounds)) continue;
      const isLocked = round % 2 === 0;
      const constraints: Constraints = {
        bounds,
        minWidth: 10,
        minHeight: 10,
        maxWidth: 250,
        ...(isLocked ? { aspectRatio: 'preserve' as const } : {}),
      };
      const changed = constrain(
        initial,
        {
          x: random(-500, 500),
          width: random(-10, 600),
          ...(round % 5 === 0 ? { height: random(-10, 600) } : {}),
          rotation: random(-400, 400),
        },
        constraints
      );
      const ratio = isLocked ? initial.width / initial.height : undefined;
      const isAllowed = satisfiesConstraints(changed, constraints, ratio);
      expect(isAllowed, JSON.stringify({ initial, changed, box: aabb(changed) })).toBe(true);
    }
  });
});
