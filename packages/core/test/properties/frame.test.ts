import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  SKEW_HANDLES,
  aabb,
  applyBounds,
  constrain,
  corners,
  localToSurface,
  resize,
  rotate,
  skew,
  surfaceToLocal,
} from '../../src';
import { satisfiesConstraints } from '../../src/constraints';
import { frameContains, framesIntersect } from '../../src/selection';
import { angles, anyFrames, handles, points, sizes, turnedFrames } from './arbitraries';
import { anchorOf, expectSamePoint, forAll, roomAround } from './helpers';

const skewHandles = fc.constantFrom(...SKEW_HANDLES);
const drags = fc.record({
  handle: handles,
  skewHandle: skewHandles,
  delta: points,
  flip: fc.boolean(),
  fromCenter: fc.boolean(),
});

describe('any frame', () => {
  it('takes a point inside and back out', () =>
    forAll(anyFrames, points, (frame, point) => {
      expectSamePoint(localToSurface(frame, surfaceToLocal(frame, point)), point);
      expectSamePoint(surfaceToLocal(frame, localToSurface(frame, point)), point);
    }));

  it('touches the four sides of its box', () =>
    forAll(anyFrames, frame => {
      const { x, y, width, height } = aabb(frame);
      const xs = corners(frame).map(corner => corner.x);
      const ys = corners(frame).map(corner => corner.y);
      expect(Math.min(...xs)).toBeCloseTo(x);
      expect(Math.max(...xs)).toBeCloseTo(x + width);
      expect(Math.min(...ys)).toBeCloseTo(y);
      expect(Math.max(...ys)).toBeCloseTo(y + height);
    }));

  it('intersects the same frames that intersect it, and all that it contains', () =>
    forAll(anyFrames, anyFrames, (a, b) => {
      expect(framesIntersect(a, b)).toBe(framesIntersect(b, a));
      if (frameContains(a, b)) expect(framesIntersect(a, b)).toBe(true);
    }));
});

describe('a change of any frame', () => {
  it('resizes without moving its anchor', () =>
    forAll(anyFrames, handles, points, fc.boolean(), (frame, handle, delta, fromCenter) => {
      const resized = resize(frame, { handle, delta, fromCenter });
      expectSamePoint(anchorOf(resized, handle, fromCenter), anchorOf(frame, handle, fromCenter));
    }));

  it('skews without moving the opposite side or going flat', () =>
    forAll(anyFrames, skewHandles, points, (frame, handle, delta) => {
      const skewed = skew(frame, { handle, delta });
      expectSamePoint(anchorOf(skewed, handle), anchorOf(frame, handle));
      const slope = (angle = 0) => Math.tan((angle * Math.PI) / 180);
      expect(1 - slope(skewed.skewX) * slope(skewed.skewY)).toBeGreaterThan(0.049);
    }));

  it('stays inside its bounds, also flipped, slanted and from the center', () =>
    forAll(anyFrames, sizes, angles, drags, (frame, slack, to, { skewHandle, ...drag }) => {
      const bounds = roomAround(frame, slack);
      const changed = [
        resize(frame, { ...drag, bounds }),
        skew(frame, { ...drag, handle: skewHandle, bounds }),
        rotate(frame, { to, bounds }),
      ];
      for (const next of changed) expect(satisfiesConstraints(next, { bounds })).toBe(true);
    }));

  it('is put inside its bounds once and for all', () =>
    forAll(anyFrames, anyFrames, (frame, bounds) => {
      const inside = applyBounds(frame, bounds);
      expectSamePoint(applyBounds(inside, bounds), inside);
    }));

  it('respects every limit when it comes from code', () =>
    forAll(turnedFrames, sizes, sizes, fc.boolean(), (frame, slack, wanted, isLocked) => {
      const constraints = {
        bounds: roomAround(frame, slack),
        minWidth: 1,
        minHeight: 1,
        ...(isLocked ? { aspectRatio: 'preserve' as const } : {}),
      };
      const ratio = isLocked ? frame.width / frame.height : undefined;
      const changed = constrain(frame, wanted, constraints);
      expect(satisfiesConstraints(changed, constraints, ratio)).toBe(true);
    }));
});
